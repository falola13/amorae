package config

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestLoad_AI(t *testing.T) {
	gone := filepath.Join(t.TempDir(), "registry.json")
	if err := os.WriteFile(gone, []byte(`{"routes":{"chat":["nobody"]}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	for name, c := range map[string]struct {
		env  map[string]string
		want string // The credentials there are, or the variable an error names.
		bad  bool
	}{
		"nothing set":              {nil, "", false},
		"groq with a model":        {map[string]string{"GROQ_API_KEY": "k", "GROQ_MODEL": "m"}, "groq", false},
		"groq alone is enough":     {map[string]string{"GROQ_API_KEY": "k"}, "groq", false},
		"a model with no key":      {map[string]string{"GROQ_MODEL": "m"}, "GROQ_MODEL", true},
		"half of cloudflare":       {map[string]string{"CLOUDFLARE_API_TOKEN": "k"}, "CLOUDFLARE_ACCOUNT_ID", true},
		"an account with a path":   {map[string]string{"CLOUDFLARE_API_TOKEN": "k", "CLOUDFLARE_ACCOUNT_ID": "a/../b"}, "CLOUDFLARE_ACCOUNT_ID", true},
		"ollama with no model":     {map[string]string{"OLLAMA_BASE_URL": "http://localhost:11434"}, "OLLAMA_MODEL", true},
		"a provider nobody knows":  {map[string]string{"AI_PROVIDERS": "groq, openai"}, "AI_PROVIDERS", true},
		"none, and spaces":         {map[string]string{"AI_PROVIDERS": " none ,", "GEMINI_API_KEY": "k"}, "gemini", false},
		"a registry that is wrong": {map[string]string{"AI_REGISTRY_FILE": gone}, "nobody", true},
		"a registry not there":     {map[string]string{"AI_REGISTRY_FILE": gone + "x"}, "AI_REGISTRY_FILE", true},
	} {
		t.Run(name, func(t *testing.T) {
			for _, k := range []string{"GROQ_API_KEY", "GROQ_MODEL", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "GEMINI_API_KEY",
				"OPENROUTER_API_KEY", "MISTRAL_API_KEY", "OLLAMA_BASE_URL", "OLLAMA_MODEL", "AI_PROVIDERS", "AI_REGISTRY_FILE"} {
				t.Setenv(k, c.env[k])
			}
			got, err := loadAI()
			if c.bad {
				if err == nil || !strings.Contains(err.Error(), c.want) {
					t.Errorf("err = %v, want one naming %s", err, c.want)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if _, ok := got.Credentials[c.want]; len(got.Credentials) > 1 || (c.want != "" && !ok) {
				t.Errorf("%d credentials, %s missing", len(got.Credentials), c.want)
			}
		})
	}
}
