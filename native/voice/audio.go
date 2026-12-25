package main

import (
	"fmt"
	"regexp"
	"strings"
)

const rate = 8000
const target = rate / 50 // 20 ms of mono PCM in the render client

// Independent capture/render clocks may drift. Bound the backlog to 40 ms,
// discard the oldest samples on overflow, and fill starvation with silence.
type queue struct {
	data            [2 * target]int16
	head, size      int
	Dropped, Filled int64
	Peak            int
	Captured        int64
}

func (q *queue) push(samples []int16) {
	q.Captured += int64(len(samples))
	for _, s := range samples {
		if q.size == len(q.data) {
			q.head = (q.head + 1) % len(q.data)
			q.size--
			q.Dropped++
		}
		q.data[(q.head+q.size)%len(q.data)] = s
		q.size++
		q.Peak = max(q.Peak, int(s), -int(s))
	}
}

func (q *queue) pull(dst []int16) {
	n := min(q.size, len(dst))
	first := copy(dst[:n], q.data[q.head:])
	copy(dst[first:n], q.data[:n-first])
	q.head = (q.head + n) % len(q.data)
	q.size -= n
	q.Filled += int64(len(dst) - n)
	clear(dst[n:])
}

type selection struct {
	Mic, Speaker, ModemIn, ModemOut string
}

var usbSuffix = regexp.MustCompile("(?i) [(][0-9a-f]{4}:[0-9a-f]{4}[)]$")
var modemName = regexp.MustCompile("(?i)quectel|qdc507|baiwang|\\ba[cs] interface\\b")

func label(s string) string {
	return strings.ToLower(usbSuffix.ReplaceAllString(strings.TrimSpace(s), ""))
}

// Never choose a default device, or guess when two endpoints share a name.
func pick(names []string, wanted string, modem bool) (int, error) {
	match := -1
	normalized := label(wanted)
	if normalized == "" || modemName.MatchString(normalized) != modem {
		return -1, fmt.Errorf("invalid device role")
	}
	for i, name := range names {
		if label(name) == normalized {
			if match >= 0 {
				return -1, fmt.Errorf("ambiguous device")
			}
			match = i
		}
	}
	if match < 0 {
		return -1, fmt.Errorf("device not found")
	}
	return match, nil
}
