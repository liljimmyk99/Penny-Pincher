package http

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/liljimmyk99/penny-pincher/backend/internal/api"
)

// openBackupEvents opens the event stream of backup id on srv with the token tok. The body is
// closed when the test ends.
func openBackupEvents(t *testing.T, srv *httptest.Server, id, tok string) *http.Response {
	t.Helper()
	req, _ := http.NewRequest("GET", srv.URL+"/v1/admin/backups/"+id+"/events", nil)
	req.Header.Set("Authorization", "Bearer "+tok)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { resp.Body.Close() })
	return resp
}

func TestBackupEventStream(t *testing.T) {
	release := make(chan struct{})
	unblock := sync.OnceFunc(func() { close(release) })
	a := newBackupAPI(t, release) // Put blocks until release
	srv := httptest.NewServer(a.h)
	defer srv.Close()
	defer unblock() // srv.Close waits for the stream, so a failure must end the backup first

	rec := a.call("POST", "/v1/admin/backups", tokAdmin, "")
	if rec.Code != 202 {
		t.Fatalf("start = %d %s", rec.Code, rec.Body)
	}
	started := decodeBackup(t, rec.Body.Bytes())
	resp := openBackupEvents(t, srv, started.Id, tokAdmin)
	if resp.StatusCode != 200 || !strings.HasPrefix(resp.Header.Get("Content-Type"), "text/event-stream") {
		t.Fatalf("status = %d type = %q", resp.StatusCode, resp.Header.Get("Content-Type"))
	}
	events := readEvents(t, resp)
	first := <-events
	if first.name != "progress" {
		t.Fatalf("first = %+v", first)
	}
	// The run may not have reached its first step yet: that event has no phase.
	for !strings.Contains(first.data, `"phase":"`) {
		var ok bool
		if first, ok = <-events; !ok || first.name != "progress" {
			t.Fatalf("no progress event with a phase, last = %+v", first)
		}
	}
	var p api.Backup
	if err := json.Unmarshal([]byte(first.data), &p); err != nil || p.Status != "running" || p.Id != started.Id {
		t.Fatalf("first progress = %s, %v", first.data, err)
	}
	if ph, err := p.Phase.Get(); err != nil || ph == "" {
		t.Fatalf("phase = %v, %v", ph, err)
	}
	unblock()

	var names []string
	var fin api.Backup
	for ev := range events {
		names = append(names, ev.name)
		if ev.name == "finished" {
			if err := json.Unmarshal([]byte(ev.data), &fin); err != nil {
				t.Fatal(err)
			}
		}
	}
	if len(names) == 0 || names[len(names)-1] != "finished" {
		t.Fatalf("events = %v", names)
	}
	for _, n := range names[:len(names)-1] {
		if n != "progress" {
			t.Fatalf("events = %v", names)
		}
	}
	if fin.Status != "succeeded" || fin.Id == started.Id || strings.HasPrefix(fin.Id, "run-") {
		t.Fatalf("finished = %+v", fin)
	}
	if d, err := fin.DurationMs.Get(); err != nil || d < 0 {
		t.Fatalf("duration = %v, %v", d, err)
	}
	if fin.Phase.IsSpecified() && !fin.Phase.IsNull() {
		t.Fatalf("phase after finish = %+v", fin.Phase)
	}

	// Late subscribers, by either id, get one finished event.
	for _, id := range []string{started.Id, fin.Id} {
		var again []string
		for ev := range readEvents(t, openBackupEvents(t, srv, id, tokAdmin)) {
			again = append(again, ev.name)
		}
		if len(again) != 1 || again[0] != "finished" {
			t.Fatalf("%s: events = %v", id, again)
		}
	}
	wantError(t, a.call("GET", "/v1/admin/backups/run-1-1/events", tokAdmin, ""), 404, api.ErrorErrorCodeNotFound)
	wantError(t, a.call("GET", "/v1/admin/backups/nope/events", tokAdmin, ""), 404, api.ErrorErrorCodeNotFound)
}
