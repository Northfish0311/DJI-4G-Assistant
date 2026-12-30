package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"time"
	"unsafe"
)

// --sip-bridge: module UAC capture/output only, no local microphone or speaker.
// The parent (Node) exchanges PCM lines over stdin/stdout and does RTP itself.

func captureInto(s *stream, q *queue, silent []int16) error {
	for n := 0; n < 8; n++ {
		var next uint32
		if err := s.service.invoke(5, uintptr(unsafe.Pointer(&next))); err != nil {
			return err
		}
		if next == 0 {
			break
		}
		var data *int16
		var frames, flags uint32
		err := s.service.invoke(3, uintptr(unsafe.Pointer(&data)), uintptr(unsafe.Pointer(&frames)), uintptr(unsafe.Pointer(&flags)), 0, 0)
		if err != nil {
			return err
		}
		if frames == 0 {
			break
		}
		if frames > s.frames || (flags&2 == 0 && data == nil) {
			s.service.invoke(4, 0)
			return fmt.Errorf("invalid capture packet")
		}
		if flags&2 != 0 {
			q.push(silent[:frames])
		} else {
			q.push(unsafe.Slice(data, frames))
		}
		if err = s.service.invoke(4, uintptr(frames)); err != nil {
			return err
		}
	}
	return nil
}

func renderFrom(s *stream, q *queue) error {
	var padding uint32
	if err := s.client.invoke(6, uintptr(unsafe.Pointer(&padding))); err != nil {
		return err
	}
	wanted := min(s.frames, target)
	if padding >= wanted {
		return nil
	}
	n := wanted - padding
	var buffer *int16
	if err := s.service.invoke(3, uintptr(n), uintptr(unsafe.Pointer(&buffer))); err != nil {
		return err
	}
	if buffer == nil {
		return fmt.Errorf("invalid render buffer")
	}
	q.pull(unsafe.Slice(buffer, n))
	return s.service.invoke(4, uintptr(n), 0)
}

func runSipBridge(inputs, outputs *endpointList) error {
	scanner := bufio.NewScanner(os.Stdin)
	scanner.Buffer(make([]byte, 1024), 1<<20)
	if !scanner.Scan() {
		return fmt.Errorf("missing device selection")
	}
	var selection selection
	if json.Unmarshal(scanner.Bytes(), &selection) != nil {
		return fmt.Errorf("invalid device selection")
	}

	var capture, render stream
	defer capture.close()
	defer render.close()
	if err := capture.open(inputs, selection.ModemIn, true, true); err != nil {
		return err
	}
	if err := render.open(outputs, selection.ModemOut, true, false); err != nil {
		return err
	}
	if err := capture.start(); err != nil {
		return err
	}
	if err := render.start(); err != nil {
		return err
	}
	if _, err := fmt.Println("READY"); err != nil {
		return err
	}

	done := make(chan struct{})
	incoming := make(chan []int16, 64)
	go func() {
		defer close(done)
		for scanner.Scan() {
			line := strings.TrimSpace(scanner.Text())
			if line == "QUIT" {
				return
			}
			if !strings.HasPrefix(line, "PCM ") {
				continue
			}
			samples, err := decodeSipPCM(strings.TrimSpace(line[4:]))
			if err != nil {
				continue
			}
			incoming <- samples
		}
	}()

	var play, record queue
	silent := make([]int16, rate*2)
	tick := time.NewTicker(5 * time.Millisecond)
	defer tick.Stop()
	sendTick := time.NewTicker(20 * time.Millisecond)
	defer sendTick.Stop()
	frame := make([]int16, target)
	for {
		select {
		case <-done:
			return nil
		case samples := <-incoming:
			play.push(samples)
		case <-tick.C:
			if err := captureInto(&capture, &record, silent); err != nil {
				return err
			}
			if err := renderFrom(&render, &play); err != nil {
				return err
			}
		case <-sendTick.C:
			record.pull(frame)
			if _, err := fmt.Println("PCM " + encodeSipPCM(frame)); err != nil {
				return err
			}
		}
	}
}
