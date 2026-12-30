package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
	"runtime"
	"time"
)

func main() {
	if len(os.Args) != 2 {
		os.Exit(2)
	}
	if os.Args[1] == "--version" {
		fmt.Println("DJI-WASAPI/1")
		return
	}
	if err := run(os.Args[1]); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(mode string) error {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	code, _, _ := ole.NewProc("CoInitializeEx").Call(0, 2)
	if int32(code) < 0 {
		return fmt.Errorf("COM initialization failed")
	}
	defer ole.NewProc("CoUninitialize").Call()
	enumerator, err := devices()
	if err != nil {
		return err
	}
	defer enumerator.release()
	var inputs, outputs endpointList
	defer inputs.close()
	defer outputs.close()
	if err = inputs.load(enumerator, 1); err != nil {
		return err
	}
	if err = outputs.load(enumerator, 0); err != nil {
		return err
	}
	if mode == "--probe" {
		return json.NewEncoder(os.Stdout).Encode(map[string]any{"inputs": inputs.names, "outputs": outputs.names})
	}
	if mode == "--sip-bridge" {
		return runSipBridge(&inputs, &outputs)
	}
	if mode != "--bridge" && mode != "--check" {
		return fmt.Errorf("unknown mode")
	}
	scanner := bufio.NewScanner(os.Stdin)
	var selection selection
	if !scanner.Scan() || json.Unmarshal(scanner.Bytes(), &selection) != nil {
		return fmt.Errorf("missing device selection")
	}
	// EOF on the parent pipe, STOP or lease expiry all stop capture.
	done := make(chan struct{})
	pulse := make(chan struct{}, 1)
	go func() {
		defer close(done)
		for scanner.Scan() {
			if scanner.Text() != "PING" {
				return
			}
			select {
			case pulse <- struct{}{}:
			default:
			}
		}
	}()
	var up, down pathAudio
	defer up.close()
	defer down.close()
	if err = down.input.open(&inputs, selection.ModemIn, true, true); err != nil {
		return err
	}
	if err = up.output.open(&outputs, selection.ModemOut, true, false); err != nil {
		return err
	}
	if err = down.output.open(&outputs, selection.Speaker, false, false); err != nil {
		return err
	}
	if err = up.input.open(&inputs, selection.Mic, false, true); err != nil {
		return err
	}
	// Test shared-mode format negotiation without starting capture or playback.
	if mode == "--check" {
		fmt.Println("WASAPI_FORMAT_OK")
		return nil
	}
	select {
	case <-done:
		return nil
	default:
	}
	for _, s := range []*stream{&up.output, &down.output, &down.input, &up.input} {
		if err = s.start(); err != nil {
			return err
		}
	}
	if _, err = fmt.Println("READY"); err != nil {
		return err
	}
	tick := time.NewTicker(5 * time.Millisecond)
	defer tick.Stop()
	heartbeat, last := time.Now(), time.Now()
	for {
		select {
		case <-done:
			return nil
		case <-pulse:
			heartbeat = time.Now()
		case now := <-tick.C:
			if now.Sub(heartbeat) > 6*time.Second {
				return fmt.Errorf("audio lease expired")
			}
			if err = up.pump(); err != nil {
				return err
			}
			if err = down.pump(); err != nil {
				return err
			}
			if now.Sub(last) >= 250*time.Millisecond {
				a, b := &up.samples, &down.samples
				_, err = fmt.Printf("LEVEL %d %d %d %d %d %d\n", a.Peak, b.Peak, a.Captured, b.Captured, a.Dropped, b.Dropped)
				if err != nil {
					return err
				}
				a.Peak, b.Peak = 0, 0
				last = now
			}
		}
	}
}
