// The COM signatures and vtable order follow mmdeviceapi.h and audioclient.h.
// The x64 ABI passes REFERENCE_TIME in a single word. No cgo or SDK is needed.
package main

import (
	"fmt"
	"os"
	"path/filepath"
	"syscall"
	"unsafe"
)

var ole = syscall.NewLazyDLL(filepath.Join(os.Getenv("SystemRoot"), "System32", "ole32.dll"))
var propClear = ole.NewProc("PropVariantClear")

func guid(s string) syscall.GUID {
	var id syscall.GUID
	text, err := syscall.UTF16PtrFromString("{" + s + "}")
	if err != nil {
		panic(err)
	}
	code, _, _ := ole.NewProc("CLSIDFromString").Call(uintptr(unsafe.Pointer(text)), uintptr(unsafe.Pointer(&id)))
	if int32(code) < 0 {
		panic("invalid WASAPI interface ID")
	}
	return id
}

var (
	enumeratorClass = guid("BCDE0395-E52F-467C-8E3D-C4579291692E")
	enumeratorIID   = guid("A95664D2-9614-4F35-A746-DE8DB63617E6")
	clientIID       = guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2")
	captureIID      = guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317")
	renderIID       = guid("F294ACFC-3146-4483-A7BF-ADDCA7C260E2")
	friendlyName    = struct {
		fmtid syscall.GUID
		pid   uint32
	}{guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"), 14}
)

type com struct{ vt *[16]uintptr }

//go:uintptrescapes
func (c *com) invoke(index int, args ...uintptr) error {
	code, _, _ := syscall.SyscallN(c.vt[index], append([]uintptr{uintptr(unsafe.Pointer(c))}, args...)...)
	if int32(code) < 0 {
		return fmt.Errorf("WASAPI method %d: HRESULT 0x%08x", index, uint32(code))
	}
	return nil
}
func (c *com) release() {
	if c != nil {
		c.invoke(2)
	}
}

func devices() (*com, error) {
	var dev *com
	code, _, _ := ole.NewProc("CoCreateInstance").Call(uintptr(unsafe.Pointer(&enumeratorClass)), 0, 1,
		uintptr(unsafe.Pointer(&enumeratorIID)), uintptr(unsafe.Pointer(&dev)))
	if int32(code) < 0 {
		return nil, fmt.Errorf("MMDeviceEnumerator: 0x%08x", uint32(code))
	}
	return dev, nil
}

type endpointList struct {
	endpoints []*com
	names     []string
}

func (l *endpointList) close() {
	for _, d := range l.endpoints {
		d.release()
	}
}

func nameOf(device *com) (string, error) {
	var store *com
	if err := device.invoke(4, 0, uintptr(unsafe.Pointer(&store))); err != nil {
		return "", err
	}
	defer store.release()
	var value struct {
		kind     uint16
		reserved [3]uint16
		ptr      *uint16
		extra    uintptr
	}
	if err := store.invoke(5, uintptr(unsafe.Pointer(&friendlyName)), uintptr(unsafe.Pointer(&value))); err != nil {
		return "", err
	}
	defer propClear.Call(uintptr(unsafe.Pointer(&value)))
	if value.kind != 31 || value.ptr == nil {
		return "", fmt.Errorf("no device friendly name")
	}
	var chars []uint16
	for i := 0; i < 1024; i++ {
		c := *(*uint16)(unsafe.Add(unsafe.Pointer(value.ptr), 2*i))
		if c == 0 {
			return syscall.UTF16ToString(chars), nil
		}
		chars = append(chars, c)
	}
	return "", fmt.Errorf("invalid device friendly name")
}

func (l *endpointList) load(enumerator *com, flow uintptr) error {
	var collection *com
	if err := enumerator.invoke(3, flow, 1, uintptr(unsafe.Pointer(&collection))); err != nil {
		return err
	}
	defer collection.release()
	var count uint32
	if err := collection.invoke(3, uintptr(unsafe.Pointer(&count))); err != nil {
		return err
	}
	for i := uint32(0); i < count; i++ {
		var device *com
		if err := collection.invoke(4, uintptr(i), uintptr(unsafe.Pointer(&device))); err != nil {
			return err
		}
		l.endpoints = append(l.endpoints, device)
		name, err := nameOf(device)
		if err != nil {
			return err
		}
		l.names = append(l.names, name)
	}
	return nil
}

type stream struct {
	client, service *com
	frames          uint32
	started         bool
}

func (s *stream) close() {
	if s.started {
		s.client.invoke(11)
	}
	s.service.release()
	s.client.release()
}

func (s *stream) open(list *endpointList, wanted string, modem, capture bool) error {
	i, err := pick(list.names, wanted, modem)
	if err != nil {
		return err
	}
	err = list.endpoints[i].invoke(3, uintptr(unsafe.Pointer(&clientIID)), 1, 0, uintptr(unsafe.Pointer(&s.client)))
	if err != nil {
		return err
	}
	// Shared mode, AUTOCONVERTPCM + SRC_DEFAULT_QUALITY. The audio engine
	// converts each endpoint's native mix format to/from 8 kHz signed PCM.
	format := struct {
		tag, channels      uint16
		rate, bytes        uint32
		align, bits, extra uint16
	}{1, 1, rate, rate * 2, 2, 16, 0}
	if err = s.client.invoke(3, 0, 0x88000000, 400000, 0, uintptr(unsafe.Pointer(&format)), 0); err != nil {
		return err
	}
	if err = s.client.invoke(4, uintptr(unsafe.Pointer(&s.frames))); err != nil {
		return err
	}
	if s.frames == 0 || s.frames > rate*2 {
		return fmt.Errorf("invalid device buffer")
	}
	iid := &renderIID
	if capture {
		iid = &captureIID
	}
	return s.client.invoke(14, uintptr(unsafe.Pointer(iid)), uintptr(unsafe.Pointer(&s.service)))
}
func (s *stream) start() error {
	err := s.client.invoke(10)
	s.started = err == nil
	return err
}

type pathAudio struct {
	input, output stream
	samples       queue
	silent        [rate * 2]int16
}

func (p *pathAudio) close() { p.input.close(); p.output.close() }
func (p *pathAudio) pump() error {
	for n := 0; n < 8; n++ {
		var next uint32
		if err := p.input.service.invoke(5, uintptr(unsafe.Pointer(&next))); err != nil {
			return err
		}
		if next == 0 {
			break
		}
		var data *int16
		var frames, flags uint32
		err := p.input.service.invoke(3, uintptr(unsafe.Pointer(&data)), uintptr(unsafe.Pointer(&frames)), uintptr(unsafe.Pointer(&flags)), 0, 0)
		if err != nil {
			return err
		}
		if frames == 0 {
			break
		}
		if frames > p.input.frames || (flags&2 == 0 && data == nil) {
			p.input.service.invoke(4, 0)
			return fmt.Errorf("invalid capture packet")
		}
		if flags&2 != 0 {
			p.samples.push(p.silent[:frames])
		} else {
			p.samples.push(unsafe.Slice(data, frames))
		}
		if err = p.input.service.invoke(4, uintptr(frames)); err != nil {
			return err
		}
	}
	var padding uint32
	if err := p.output.client.invoke(6, uintptr(unsafe.Pointer(&padding))); err != nil {
		return err
	}
	wanted := min(p.output.frames, target)
	if padding >= wanted {
		return nil
	}
	n := wanted - padding
	var buffer *int16
	if err := p.output.service.invoke(3, uintptr(n), uintptr(unsafe.Pointer(&buffer))); err != nil {
		return err
	}
	if buffer == nil {
		return fmt.Errorf("invalid render buffer")
	}
	p.samples.pull(unsafe.Slice(buffer, n))
	return p.output.service.invoke(4, uintptr(n), 0)
}
