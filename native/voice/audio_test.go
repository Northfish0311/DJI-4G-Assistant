package main

import (
	"slices"
	"testing"
)

func TestTiming(t *testing.T) {
	var q queue
	input := make([]int16, rate/100)
	output := make([]int16, target)
	for i := range input {
		input[i] = int16(i - 40)
	}
	for i := 0; i < 3000; i++ {
		q.push(input)
		q.push(input)
		q.pull(output)
		if !slices.Equal(input, output[:len(input)]) || !slices.Equal(input, output[len(input):]) {
			t.Fatal("PCM reordered")
		}
	}
	if q.Captured != 60*rate || q.Filled != 0 || q.Dropped != 0 || q.Peak != 40 {
		t.Fatal("incorrect counts")
	}
}

func TestOverflowAndStarvation(t *testing.T) {
	var q queue
	samples := make([]int16, 900)
	for i := range samples {
		samples[i] = int16(i)
	}
	samples[0] = -32768
	q.push(samples)
	out := make([]int16, 340)
	out[339] = 1
	q.pull(out)
	if q.Dropped != 580 || q.Peak != 32768 || q.Filled != 20 || !slices.Equal(out[:320], samples[580:]) || !slices.Equal(out[320:], make([]int16, 20)) {
		t.Fatal("bad backlog policy")
	}
}

func TestEndpointSelection(t *testing.T) {
	names := []string{"麦克风 (AC Interface)", "Headset Mic"}
	if id, err := pick(names, "麦克风 (AC Interface) (2c7c:0125)", true); err != nil || id != 0 {
		t.Fatal("missing modem")
	}
	if id, err := pick(names, "Headset Mic", false); err != nil || id != 1 {
		t.Fatal("missing mic")
	}
	for _, bad := range []string{"", "default", "麦克风 (AC Interface)", "not present"} {
		if _, err := pick(names, bad, false); err == nil {
			t.Fatal("wrong endpoint")
		}
	}
	if _, err := pick(append(names, names[1]), names[1], false); err == nil {
		t.Fatal("ambiguous mic")
	}
}
