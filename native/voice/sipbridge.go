package main

import (
	"encoding/base64"
	"encoding/binary"
	"fmt"
)

// Wire format for --sip-bridge: one ASCII line "PCM <base64>" per 20 ms frame.
// Samples are signed little-endian int16, 8000 Hz, mono, exactly 160 samples.
func encodeSipPCM(samples []int16) string {
	raw := make([]byte, len(samples)*2)
	for i, sample := range samples {
		binary.LittleEndian.PutUint16(raw[i*2:], uint16(sample))
	}
	return base64.StdEncoding.EncodeToString(raw)
}

func decodeSipPCM(text string) ([]int16, error) {
	raw, err := base64.StdEncoding.DecodeString(text)
	if err != nil {
		return nil, err
	}
	if len(raw) != target*2 {
		return nil, fmt.Errorf("PCM frame must be %d bytes, got %d", target*2, len(raw))
	}
	samples := make([]int16, target)
	for i := range samples {
		samples[i] = int16(binary.LittleEndian.Uint16(raw[i*2:]))
	}
	return samples, nil
}
