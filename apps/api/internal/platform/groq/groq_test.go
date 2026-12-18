package groq

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// A local server stands in for Groq: the request has to carry the key, the
// model and json_object, and the reply's first choice is what comes back.
func TestJSON_SendsTheShapeAndReturnsTheFirstChoice(t *testing.T) {
	var got request
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer k" {
			t.Errorf("Authorization = %q", r.Header.Get("Authorization"))
		}
		if err := json.NewDecoder(r.Body).Decode(&got); err != nil {
			t.Errorf("decoding the request: %v", err)
		}
		_, _ = w.Write([]byte(`{"choices":[{"message":{"role":"assistant","content":"{\"ok\":true}"}}]}`))
	}))
	defer srv.Close()

	c := New("k", "m")
	c.url = srv.URL
	out, err := c.JSON(context.Background(), []Message{{Role: "system", Content: "s"}, {Role: "user", Content: "u"}}, 0.3)
	if err != nil {
		t.Fatal(err)
	}
	if out != `{"ok":true}` {
		t.Errorf("content = %q", out)
	}
	if got.Model != "m" || got.ResponseFormat.Type != "json_object" || got.Temperature != 0.3 || len(got.Messages) != 2 {
		t.Errorf("request = %+v", got)
	}
}

// A refusal keeps the status and the model's name, never the body, which can
// quote the prompt back.
func TestJSON_ARefusalKeepsOnlyTheStatus(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNotFound)
		_, _ = w.Write([]byte(`{"error":"the secret prompt"}`))
	}))
	defer srv.Close()

	c := New("k", "gone-model")
	c.url = srv.URL
	_, err := c.JSON(context.Background(), nil, 0)
	if err == nil || !strings.Contains(err.Error(), "gone-model answered 404") || strings.Contains(err.Error(), "secret") {
		t.Errorf("err = %v", err)
	}
}

func TestJSON_NoChoicesIsAnError(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"choices":[]}`))
	}))
	defer srv.Close()

	c := New("k", "m")
	c.url = srv.URL
	if _, err := c.JSON(context.Background(), nil, 0); err == nil {
		t.Error("an empty reply was taken as an answer")
	}
}
