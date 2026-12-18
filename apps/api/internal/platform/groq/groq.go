// Package groq is the one way Amorae talks to a model: Groq's
// OpenAI-compatible chat completions, asked for a JSON object back. It knows
// nothing about what is being asked; each caller builds its own prompt and
// decides for itself what may go into it.
//
// Zero data retention is a setting on the Groq account under Data Controls,
// not something a request can ask for — sending the key does not turn it on.
// Turn it on there before putting a key in the environment.
package groq

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"
)

const (
	endpoint = "https://api.groq.com/openai/v1/chat/completions"
	timeout  = 20 * time.Second
)

// Message is one turn of a conversation: "system", "user" or "assistant".
type Message struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

// Client sends chat completions with a key and a model name. It is only ever
// constructed when both are configured.
type Client struct {
	key    string
	model  string
	url    string
	client *http.Client
}

func New(key, model string) *Client {
	return &Client{key: key, model: model, url: endpoint, client: &http.Client{Timeout: timeout}}
}

type request struct {
	Model          string    `json:"model"`
	Messages       []Message `json:"messages"`
	Temperature    float64   `json:"temperature"`
	ResponseFormat struct {
		Type string `json:"type"`
	} `json:"response_format"`
}

type response struct {
	Choices []struct {
		Message Message `json:"message"`
	} `json:"choices"`
}

// JSON sends the conversation and returns what the model replied, which it
// was told must be a JSON object. Whether it is one, and whether it says
// anything worth believing, is the caller's to check.
func (c *Client) JSON(ctx context.Context, messages []Message, temperature float64) (string, error) {
	var body request
	body.Model = c.model
	body.Temperature = temperature
	body.ResponseFormat.Type = "json_object"
	body.Messages = messages

	encoded, err := json.Marshal(body)
	if err != nil {
		return "", fmt.Errorf("building the request: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.url, bytes.NewReader(encoded))
	if err != nil {
		return "", fmt.Errorf("building the request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+c.key)
	req.Header.Set("Content-Type", "application/json")

	res, err := c.client.Do(req)
	if err != nil {
		return "", fmt.Errorf("asking the model: %w", err)
	}
	defer res.Body.Close()
	// Capped: a wrong URL can answer with something very large, and none of
	// it is worth reading.
	raw, err := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if err != nil {
		return "", fmt.Errorf("reading the reply: %w", err)
	}
	if res.StatusCode != http.StatusOK {
		// The body can quote the prompt back, so only the status is kept.
		// The model's name is configuration, not anything the couple wrote,
		// and a refusal is nearly always a name that no longer exists.
		return "", fmt.Errorf("%s answered %d", c.model, res.StatusCode)
	}

	var reply response
	if err := json.Unmarshal(raw, &reply); err != nil {
		return "", fmt.Errorf("the reply was not the shape expected: %w", err)
	}
	if len(reply.Choices) == 0 {
		return "", errors.New("the reply held no answer")
	}
	return reply.Choices[0].Message.Content, nil
}
