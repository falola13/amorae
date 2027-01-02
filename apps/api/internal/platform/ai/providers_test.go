package ai

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/database/dbtest"
)

var (
	jpeg = append([]byte{0xff, 0xd8, 0xff, 0xe0}, bytes.Repeat([]byte{1}, 20)...)
	mp3  = append([]byte("ID3"), bytes.Repeat([]byte{1}, 20)...)
)

// What each provider is sent, and that its answer is understood.
func TestShapes(t *testing.T) {
	b64 := base64.StdEncoding.EncodeToString
	for name, c := range map[string]struct {
		provider, path string
		req            Request
		reply, kind    string
		sent           []string
		ok             func(Result) bool
	}{
		"groq json": {"groq", "/groq/chat/completions", Request{Capability: Structured, JSON: true, Messages: []Message{{Role: "user", Content: "q"}}},
			`{"choices":[{"message":{"content":"{}"}}]}`, "", []string{`"response_format":{"type":"json_object"}`, `"model":"openai/gpt-oss-120b"`},
			func(r Result) bool { return r.Text == "{}" }},
		"groq whisper": {"groq", "/groq/audio/transcriptions", Request{Capability: Transcribe, Audio: &Blob{"audio/mp4", []byte("sound")}},
			`{"text":" hello "}`, "", []string{`filename="audio.m4a"`, "whisper-large-v3-turbo", "sound"}, func(r Result) bool { return r.Text == "hello" }},
		"cloudflare picture": {"cloudflare", "/cloudflare/run/@cf/black-forest-labs/flux-1-schnell", Request{Capability: DrawImage, Text: "a pear"},
			fmt.Sprintf(`{"success":true,"result":{"image":%q}}`, b64(jpeg)), "application/json", []string{`"prompt":"a pear"`},
			func(r Result) bool { return r.File.MIME == "image/jpeg" && bytes.Equal(r.File.Data, jpeg) }},
		"cloudflare voice": {"cloudflare", "/cloudflare/run/@cf/deepgram/aura-1", Request{Capability: Speak, Text: "hello"},
			string(mp3), "audio/mpeg", []string{`"text":"hello"`}, func(r Result) bool { return r.File.MIME == "audio/mpeg" }},
		"cloudflare voice in json": {"cloudflare", "/cloudflare/run/@cf/deepgram/aura-1", Request{Capability: Speak, Text: "hello"},
			fmt.Sprintf(`{"success":true,"result":{"audio":%q}}`, b64(mp3)), "application/json", nil, func(r Result) bool { return r.File.MIME == "audio/mpeg" }},
		"cloudflare whisper": {"cloudflare", "/cloudflare/run/@cf/openai/whisper-large-v3-turbo", Request{Capability: Transcribe, Audio: &Blob{"audio/webm", []byte("sound")}},
			`{"success":true,"result":{"text":"hello"}}`, "", []string{b64([]byte("sound"))}, func(r Result) bool { return r.Text == "hello" }},
		"cloudflare sees": {"cloudflare", "/cloudflare/v1/chat/completions", Request{Capability: SeeImage, Messages: []Message{{Role: "user", Content: "what", Image: &Blob{"image/jpeg", jpeg}}}},
			`{"choices":[{"message":{"content":"a pear"}}]}`, "", []string{"data:image/jpeg;base64," + b64(jpeg)}, func(r Result) bool { return r.Text == "a pear" }},
		"cloudflare vectors": {"cloudflare", "/cloudflare/v1/embeddings", Request{Capability: Embed, Texts: []string{"a", "b"}},
			`{"data":[{"index":1,"embedding":[2]},{"index":0,"embedding":[1]}]}`, "", nil, func(r Result) bool { return r.Vectors[0][0] == 1 && r.Vectors[1][0] == 2 }},
		"gemini": {"gemini", "/gemini/models/gemini-3.5-flash-lite:generateContent", Request{Capability: SeeImage, Sensitivity: Generic, JSON: true,
			Messages: []Message{{Role: "system", Content: "be kind"}, {Role: "user", Content: "what", Image: &Blob{"image/jpeg", jpeg}}}},
			`{"candidates":[{"content":{"parts":[{"text":"{}"}]},"finishReason":"STOP"}]}`, "",
			[]string{`"systemInstruction":{"parts":[{"text":"be kind"}]}`, `"inlineData":{"mimeType":"image/jpeg"`, `"responseMimeType":"application/json"`},
			func(r Result) bool { return r.Text == "{}" }},
		"gemini vectors": {"gemini", "/gemini/models/gemini-embedding-001:batchEmbedContents", Request{Capability: Embed, Sensitivity: Generic, Texts: []string{"a"}},
			`{"embeddings":[{"values":[1,2]}]}`, "", []string{`"model":"models/gemini-embedding-001"`}, func(r Result) bool { return len(r.Vectors[0]) == 2 }},
	} {
		x := newWorld(t, c.provider, nil)
		x.answers[c.provider] = func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path != c.path || strings.Contains(r.URL.RawQuery, "key-of") {
				t.Errorf("%s: asked %s?%s", name, r.URL.Path, r.URL.RawQuery)
			}
			if r.Header.Get("Authorization")+r.Header.Get("X-Goog-Api-Key") == "" {
				t.Errorf("%s: no key", name)
			}
			w.Header().Set("Content-Type", c.kind)
			_, _ = w.Write([]byte(c.reply))
		}
		res, err := x.s.Do(context.Background(), c.req)
		if err != nil || !c.ok(res) {
			t.Errorf("%s: %+v %v", name, res, err)
			continue
		}
		for _, want := range c.sent {
			if !strings.Contains(x.bodies[0], want) {
				t.Errorf("%s: %s is missing from %s", name, want, x.bodies[0])
			}
		}
		// The same thing answered with rubbish is an error and not a crash.
		x.answers[c.provider] = func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(`{"success":true,"result":{}}`)) }
		if _, err := x.s.Do(context.Background(), c.req); err == nil {
			t.Errorf("%s: rubbish was accepted", name)
		}
	}
}

func TestGeminiRefusals(t *testing.T) {
	for _, reply := range []string{`{"promptFeedback":{"blockReason":"SAFETY"}}`, `{"candidates":[{"finishReason":"PROHIBITED_CONTENT"}]}`} {
		x := newWorld(t, "gemini groq", nil)
		x.answers["gemini"] = func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(reply)) }
		if _, err := x.s.Do(context.Background(), say(Creative, Generic)); !errors.Is(err, ErrRefused) || x.called() != "gemini" {
			t.Errorf("%s: %v, called %q", reply, err, x.called())
		}
	}
}

func TestAKeyDoesNotFollowARedirect(t *testing.T) {
	x := newWorld(t, "groq", nil)
	x.answers["groq"] = func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "/cloudflare/x", http.StatusTemporaryRedirect)
	}
	if _, err := x.s.Do(context.Background(), say(Chat, Private)); err == nil || x.called() != "groq" {
		t.Errorf("%v, called %q", err, x.called())
	}
}

func TestOllama(t *testing.T) {
	x := newWorld(t, "groq", func(r *Registry, o *Options) {
		e := r.Providers["ollama"]
		base := strings.TrimSuffix(e.BaseURL, "/ollama")
		e.BaseURL = ""
		r.Providers["ollama"] = e
		o.Credentials["ollama"] = Credential{BaseURL: base + "/ollama", Model: "gemma4"}
		o.Only = nil
	})
	x.answers["ollama"] = chatOK("from home")
	res, err := x.s.Do(context.Background(), say(Creative, Private))
	var sent struct{ Model string }
	_ = json.Unmarshal([]byte(x.bodies[0]), &sent)
	if err != nil || res.Provider != "ollama" || sent.Model != "gemma4" {
		t.Errorf("%+v %v", res, err)
	}
}

func TestPostgresLedger(t *testing.T) {
	db := dbtest.New(t)
	ctx := context.Background()
	l := NewPostgresLedger(db)
	p := "test-" + uuid.NewString()
	t.Cleanup(func() { _, _ = db.Q(ctx).Exec(ctx, `DELETE FROM ai_provider_usage WHERE provider = $1`, p) })
	day := time.Date(2027, 1, 31, 0, 0, 0, 0, time.UTC)
	reserve := func(day time.Time, units float64, lim Limits, want bool) {
		t.Helper()
		if ok, err := l.Reserve(ctx, p, day, units, lim); err != nil || ok != want {
			t.Errorf("Reserve(%v, %v, %+v) = %v, %v", day.Format(time.DateOnly), units, lim, ok, err)
		}
	}
	reserve(day, 60, Limits{DayUnits: 100}, true)
	reserve(day, 60, Limits{DayUnits: 100}, false)
	if err := l.Settle(ctx, p, day, 60, Usage{TokensIn: 7, TokensOut: 3, Units: 10}); err != nil {
		t.Fatal(err)
	}
	reserve(day, 60, Limits{DayUnits: 100}, true)
	reserve(day, 0, Limits{DayRequests: 2}, false)
	reserve(day, 0, Limits{MonthRequests: 2}, false)
	reserve(day.AddDate(0, 0, 1), 0, Limits{MonthRequests: 2, DayRequests: 1}, true)
	reserve(day.AddDate(0, 0, 2), 101, Limits{DayUnits: 100}, false)

	// Many at once take exactly what there is.
	day = day.AddDate(0, 1, 0)
	got := make(chan bool, 20)
	for range 20 {
		go func() {
			ok, err := l.Reserve(ctx, p, day, 1, Limits{DayRequests: 5})
			got <- ok && err == nil
		}()
	}
	n := 0
	for range 20 {
		if <-got {
			n++
		}
	}
	if n != 5 {
		t.Errorf("%d got through a limit of 5", n)
	}
}
