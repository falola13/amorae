package ai

import (
	"bufio"
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"mime/multipart"
	"net/http"
	"strings"
)

// openAI speaks the shape OpenAI set and most others copied: Groq,
// OpenRouter, Cloudflare's text models, Mistral and Ollama.
type openAI struct {
	base   string
	key    string
	client *http.Client
	// extra is added to every chat request.
	extra map[string]any
}

type chatReply struct {
	Choices []struct {
		Message struct {
			Content string `json:"content"`
			Refusal string `json:"refusal"`
		} `json:"message"`
		Delta struct {
			Content string `json:"content"`
		} `json:"delta"`
		FinishReason string `json:"finish_reason"`
	} `json:"choices"`
	Usage struct {
		In  int `json:"prompt_tokens"`
		Out int `json:"completion_tokens"`
	} `json:"usage"`
}

func (p *openAI) Do(ctx context.Context, m Model, req Request) (Result, error) {
	switch req.Capability {
	case Transcribe:
		return p.transcribe(ctx, m, req)
	case Speak:
		return p.speak(ctx, m, req)
	case Embed:
		return p.embed(ctx, m, req)
	case DrawImage:
		return Result{}, &Error{Fault: Unfit}
	}
	raw, _, err := postJSON(ctx, p.client, p.base+"/chat/completions", bearer(p.key), p.chat(m, req, false))
	if err != nil {
		return Result{}, err
	}
	var out chatReply
	if err := json.Unmarshal(raw, &out); err != nil || len(out.Choices) == 0 {
		return Result{}, &Error{Fault: Unfit, Status: http.StatusOK}
	}
	c := out.Choices[0]
	if c.FinishReason == "content_filter" || c.Message.Refusal != "" {
		return Result{}, &Error{Fault: Refused}
	}
	// A reply cut off at the limit is half a letter, or JSON that won't read.
	if c.FinishReason == "length" || strings.TrimSpace(c.Message.Content) == "" {
		return Result{}, &Error{Fault: Unfit, Status: http.StatusOK}
	}
	return Result{Text: c.Message.Content, Usage: Usage{TokensIn: out.Usage.In, TokensOut: out.Usage.Out}}, nil
}

func (p *openAI) chat(m Model, req Request, stream bool) map[string]any {
	messages := make([]map[string]any, 0, len(req.Messages))
	for _, x := range req.Messages {
		var content any = x.Content
		if x.Image != nil {
			content = []map[string]any{
				{"type": "text", "text": x.Content},
				{"type": "image_url", "image_url": map[string]string{
					"url": "data:" + x.Image.MIME + ";base64," + base64.StdEncoding.EncodeToString(x.Image.Data),
				}},
			}
		}
		messages = append(messages, map[string]any{"role": x.Role, "content": content})
	}
	body := map[string]any{
		"model": m.ID, "messages": messages, "temperature": req.Temperature, "max_tokens": maxTokens(req),
	}
	if req.JSON {
		body["response_format"] = map[string]string{"type": "json_object"}
	}
	if stream {
		body["stream"] = true
		body["stream_options"] = map[string]bool{"include_usage": true}
	}
	for k, v := range p.extra {
		body[k] = v
	}
	return body
}

func (p *openAI) Stream(ctx context.Context, m Model, req Request, emit func(string) error) (Result, error) {
	raw, err := json.Marshal(p.chat(m, req, true))
	if err != nil {
		return Result{}, &Error{Fault: Unfit}
	}
	res, err := open(ctx, p.client, p.base+"/chat/completions", "application/json", bearer(p.key), bytes.NewReader(raw))
	if err != nil {
		return Result{}, err
	}
	defer func() { _ = res.Body.Close() }()
	var all strings.Builder
	var use Usage
	ended := false
	err = events(ctx, res.Body, func(data []byte) error {
		if string(data) == "[DONE]" {
			ended = true
			return nil
		}
		var part chatReply
		if json.Unmarshal(data, &part) != nil {
			return &Error{Fault: Unfit}
		}
		if part.Usage.In+part.Usage.Out > 0 {
			use = Usage{TokensIn: part.Usage.In, TokensOut: part.Usage.Out}
		}
		for _, c := range part.Choices {
			switch c.FinishReason {
			case "content_filter":
				return &Error{Fault: Refused}
			case "error":
				return &Error{Fault: Down}
			case "":
			default:
				ended = true
			}
			if c.Delta.Content != "" {
				all.WriteString(c.Delta.Content)
				if err := emit(c.Delta.Content); err != nil {
					return err
				}
			}
		}
		return nil
	})
	if err == nil && (!ended || all.Len() == 0) {
		err = &Error{Fault: Down}
	}
	return Result{Text: all.String(), Usage: use}, err
}

// events reads server-sent events, handing over each one's data.
func events(ctx context.Context, r io.Reader, each func([]byte) error) error {
	scan := bufio.NewScanner(io.LimitReader(r, maxReply))
	scan.Buffer(nil, 1<<20)
	for scan.Scan() {
		data, ok := bytes.CutPrefix(scan.Bytes(), []byte("data:"))
		if !ok {
			continue
		}
		if err := each(bytes.TrimSpace(data)); err != nil {
			return err
		}
	}
	if err := scan.Err(); err != nil {
		if errors.Is(err, bufio.ErrTooLong) {
			return &Error{Fault: Unfit}
		}
		return network(ctx, err)
	}
	return nil
}

func (p *openAI) transcribe(ctx context.Context, m Model, req Request) (Result, error) {
	if req.Audio == nil {
		return Result{}, &Error{Fault: Unfit}
	}
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	file, err := form.CreateFormFile("file", "audio"+extension(req.Audio.MIME))
	if err == nil {
		_, err = file.Write(req.Audio.Data)
	}
	err = errors.Join(err, form.WriteField("model", m.ID), form.WriteField("response_format", "json"), form.Close())
	if err != nil {
		return Result{}, &Error{Fault: Unfit}
	}
	raw, _, err := post(ctx, p.client, p.base+"/audio/transcriptions", form.FormDataContentType(), bearer(p.key), &body)
	if err != nil {
		return Result{}, err
	}
	var out struct {
		Text *string `json:"text"`
	}
	if json.Unmarshal(raw, &out) != nil || out.Text == nil {
		return Result{}, &Error{Fault: Unfit, Status: http.StatusOK}
	}
	return Result{Text: strings.TrimSpace(*out.Text)}, nil
}

// The service goes by the file's name to tell what it was given.
func extension(mime string) string {
	base, _, _ := strings.Cut(mime, ";")
	switch base {
	case "audio/mpeg":
		return ".mp3"
	case "audio/mp4", "audio/x-m4a":
		return ".m4a"
	case "audio/ogg":
		return ".ogg"
	case "audio/wav", "audio/x-wav":
		return ".wav"
	}
	return ".webm"
}

func (p *openAI) speak(ctx context.Context, m Model, req Request) (Result, error) {
	raw, _, err := postJSON(ctx, p.client, p.base+"/audio/speech", bearer(p.key), map[string]any{
		"model": m.ID, "input": req.Text, "voice": voice(m, req), "response_format": "wav",
	})
	if err != nil {
		return Result{}, err
	}
	return sound(raw)
}

func voice(m Model, req Request) string {
	if req.Voice != "" {
		return req.Voice
	}
	return m.Voice
}

// sound goes by the bytes, because providers disagree on the header.
func sound(raw []byte) (Result, error) {
	mime := http.DetectContentType(raw)
	switch {
	case mime == "audio/wave":
		mime = "audio/wav"
	case mime == "audio/mpeg":
	// An MP3 without a tag starts on its first frame, which isn't detected.
	case len(raw) > 2 && raw[0] == 0xff && raw[1]&0xe0 == 0xe0:
		mime = "audio/mpeg"
	default:
		return Result{}, &Error{Fault: Unfit, Status: http.StatusOK}
	}
	return Result{File: &Blob{MIME: mime, Data: raw}}, nil
}

func (p *openAI) embed(ctx context.Context, m Model, req Request) (Result, error) {
	raw, _, err := postJSON(ctx, p.client, p.base+"/embeddings", bearer(p.key), map[string]any{"model": m.ID, "input": req.Texts})
	if err != nil {
		return Result{}, err
	}
	var out struct {
		Data []struct {
			Index     int       `json:"index"`
			Embedding []float32 `json:"embedding"`
		} `json:"data"`
		Usage struct {
			In int `json:"prompt_tokens"`
		} `json:"usage"`
	}
	bad := &Error{Fault: Unfit, Status: http.StatusOK}
	if json.Unmarshal(raw, &out) != nil || len(out.Data) != len(req.Texts) {
		return Result{}, bad
	}
	vectors := make([][]float32, len(req.Texts))
	for _, d := range out.Data {
		if d.Index < 0 || d.Index >= len(vectors) || len(d.Embedding) == 0 {
			return Result{}, bad
		}
		vectors[d.Index] = d.Embedding
	}
	return Result{Vectors: vectors, Usage: Usage{TokensIn: out.Usage.In}}, nil
}

// openRouter holds every request to a free model at a free price, from a host
// that neither keeps nor learns from it. With no such host it fails, and the
// next provider is asked.
func openRouter(base, key string, client *http.Client) Provider {
	return freeOnly{&openAI{base: base, key: key, client: client, extra: map[string]any{
		"provider": map[string]any{
			"data_collection": "deny", "zdr": true, "allow_fallbacks": false,
			"max_price": map[string]int{"prompt": 0, "completion": 0},
		},
	}}}
}

type freeOnly struct{ *openAI }

func (p freeOnly) Do(ctx context.Context, m Model, req Request) (Result, error) {
	if !strings.HasSuffix(m.ID, ":free") {
		return Result{}, &Error{Fault: Spent}
	}
	return p.openAI.Do(ctx, m, req)
}

func (p freeOnly) Stream(ctx context.Context, m Model, req Request, emit func(string) error) (Result, error) {
	if !strings.HasSuffix(m.ID, ":free") {
		return Result{}, &Error{Fault: Spent}
	}
	return p.openAI.Stream(ctx, m, req, emit)
}
