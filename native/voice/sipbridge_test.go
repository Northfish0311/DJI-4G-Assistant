package main

import "testing"

func TestSipPCMRoundTrip(t *testing.T) {
	samples := make([]int16, target)
	for i := range samples {
		samples[i] = int16(i*97 - 8000)
	}
	encoded := encodeSipPCM(samples)
	decoded, err := decodeSipPCM(encoded)
	if err != nil {
		t.Fatal(err)
	}
	if len(decoded) != target {
		t.Fatalf("decoded %d samples", len(decoded))
	}
	for i := range samples {
		if decoded[i] != samples[i] {
			t.Fatalf("sample %d: got %d want %d", i, decoded[i], samples[i])
		}
	}
}

func TestSipPCMRejectsWrongLengthAndEncoding(t *testing.T) {
	if _, err := decodeSipPCM("not-base64!"); err == nil {
		t.Fatal("accepted invalid base64")
	}
	if _, err := decodeSipPCM(encodeSipPCM(make([]int16, target-1))); err == nil {
		t.Fatal("accepted a short frame")
	}
}
