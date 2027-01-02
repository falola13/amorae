package ai

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"strings"
)

// gemini is Google's own shape. On its free plan what is sent may be read by
// people and used to improve its products, so the router only ever gives it
// Generic requests, and it is off unless it is turned on by name.
type gemini struct {
	base, key string
	client    *http.Client
}

type geminiPart struct {
	Text       string        `json:"text,omitempty"`
	InlineData *geminiInline `json:"inlineData,omitempty"`
}
type geminiInline struct {
	MIMEType string `json:"mimeType"`
	Data     string `json:"data"`
}
type geminiContent struct {
	Role  string       `json:"role,omitempty"`
	Parts []geminiPart `json:"parts"`
}
type geminiReply struct {
	Candidates []struct {
		Content      geminiContent `json:"content"`
		FinishReason string        `json:"finishReason"`
	} `json:"candidates"`
	PromptFeedback struct {
		BlockReason string `json:"blockReason"`
	} `json:"promptFeedback"`
	Usage struct {
		In    int `json:"promptTokenCount"`
		Total int `json:"totalTokenCount"`
	} `json:"usageMetadata"`
}

// The key goes in a header: in the address it would end up in logs.
func (p *gemini) header() http.Header {
	h := http.Header{}
	h.Set("X-Goog-Api-Key", p.key)
	return h
}

func (p *gemini) body(req Request) map[string]any {
	var system []geminiPart
	var contents []geminiContent
	for _, m := range req.Messages {
		part := geminiPart{Text: m.Content}
		if m.Role == "system" {
			system = append(system, part)
			continue
		}
		c := geminiContent{Role: "user", Parts: []geminiPart{part}}
		if m.Role == "assistant" {
			c.Role = "model"
		}
		if m.Image != nil {
			c.Parts = append(c.Parts, geminiPart{InlineData: &geminiInline{m.Image.MIME, base64.StdEncoding.EncodeToString(m.Image.Data)}})
		}
		contents = append(contents, c)
	}
	config := map[string]any{"temperature": req.Temperature, "maxOutputTokens": maxTokens(req)}
	if req.JSON {
		config["responseMimeType"] = "application/json"
	}
	out := map[string]any{"contents": contents, "generationConfig": config}
	if system != nil {
		out["systemInstruction"] = geminiContent{Parts: system}
	}
	return out
}

// read takes the words out of a reply, or says why there are none.
func (r geminiReply) read() (string, string, error) {
	if r.PromptFeedback.BlockReason != "" {
		return "", "", &Error{Fault: Refused}
	}
	if len(r.Candidates) == 0 {
		return "", "", nil
	}
	c := r.Candidates[0]
	switch c.FinishReason {
	case "SAFETY", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "RECITATION":
		return "", "", &Error{Fault: Refused}
	case "", "STOP":
	default:
		return "", "", &Error{Fault: Unfit, Status: http.StatusOK}
	}
	var s strings.Builder
	for _, part := range c.Content.Parts {
		s.WriteString(part.Text)
	}
	return s.String(), c.FinishReason, nil
}

func (r geminiReply) usage() Usage {
	return Usage{TokensIn: r.Usage.In, TokensOut: max(0, r.Usage.Total-r.Usage.In)}
}

func (p *gemini) Do(ctx context.Context, m Model, req Request) (Result, error) {
	switch req.Capability {
	case Embed:
		return p.embed(ctx, m, req)
	case DrawImage, Speak, Transcribe:
		return Result{}, &Error{Fault: Unfit}
	}
	raw, _, err := postJSON(ctx, p.client, p.base+"/models/"+m.ID+":generateContent", p.header(), p.body(req))
	if err != nil {
		return Result{}, err
	}
	var out geminiReply
	bad := &Error{Fault: Unfit, Status: http.StatusOK}
	if json.Unmarshal(raw, &out) != nil {
		return Result{}, bad
	}
	text, _, err := out.read()
	if err != nil {
		return Result{}, err
	}
	if strings.TrimSpace(text) == "" {
		return Result{}, bad
	}
	return Result{Text: text, Usage: out.usage()}, nil
}

func (p *gemini) Stream(ctx context.Context, m Model, req Request, emit func(string) error) (Result, error) {
	raw, err := json.Marshal(p.body(req))
	if err != nil {
		return Result{}, &Error{Fault: Unfit}
	}
	res, err := open(ctx, p.client, p.base+"/models/"+m.ID+":streamGenerateContent?alt=sse", "application/json", p.header(), bytes.NewReader(raw))
	if err != nil {
		return Result{}, err
	}
	defer func() { _ = res.Body.Close() }()
	var all strings.Builder
	var use Usage
	ended := false
	err = events(ctx, res.Body, func(data []byte) error {
		var part geminiReply
		if json.Unmarshal(data, &part) != nil {
			return &Error{Fault: Unfit}
		}
		text, finish, err := part.read()
		if err != nil {
			return err
		}
		ended = ended || finish != ""
		if part.Usage.Total > 0 {
			use = part.usage()
		}
		all.WriteString(text)
		if text == "" {
			return nil
		}
		return emit(text)
	})
	if err == nil && (!ended || all.Len() == 0) {
		err = &Error{Fault: Down}
	}
	return Result{Text: all.String(), Usage: use}, err
}

func (p *gemini) embed(ctx context.Context, m Model, req Request) (Result, error) {
	asks := make([]map[string]any, len(req.Texts))
	for i, t := range req.Texts {
		asks[i] = map[string]any{"model": "models/" + m.ID, "content": geminiContent{Parts: []geminiPart{{Text: t}}}}
	}
	raw, _, err := postJSON(ctx, p.client, p.base+"/models/"+m.ID+":batchEmbedContents", p.header(), map[string]any{"requests": asks})
	if err != nil {
		return Result{}, err
	}
	var out struct {
		Embeddings []struct {
			Values []float32 `json:"values"`
		} `json:"embeddings"`
	}
	if json.Unmarshal(raw, &out) != nil || len(out.Embeddings) != len(req.Texts) {
		return Result{}, &Error{Fault: Unfit, Status: http.StatusOK}
	}
	vectors := make([][]float32, len(out.Embeddings))
	for i, e := range out.Embeddings {
		vectors[i] = e.Values
	}
	return Result{Vectors: vectors}, nil
}
