package config

import (
	"errors"
	"fmt"
	"os"
	"strings"

	"github.com/falola13/amorae/apps/api/internal/platform/ai"
)

// AI is which providers there are keys for, and which of them may be used.
type AI struct {
	Registry    ai.Registry
	Credentials map[string]ai.Credential
	// Only is AI_PROVIDERS: exactly which to use, or empty for every one with
	// a key that is safe to turn on by itself.
	Only []string
}

func loadAI() (AI, error) {
	var errs []error
	registry, err := ai.BuiltIn()
	if path := getEnv("AI_REGISTRY_FILE", ""); path != "" {
		raw, readErr := os.ReadFile(path)
		if readErr != nil {
			return AI{}, errors.New("AI_REGISTRY_FILE: can't be read")
		}
		registry, err = ai.ParseRegistry(raw)
	}
	if err != nil {
		return AI{}, err
	}

	out := AI{Registry: registry, Credentials: map[string]ai.Credential{}}
	add := func(name string, c ai.Credential) {
		if c.Key != "" || c.BaseURL != "" {
			out.Credentials[name] = c
		}
	}

	groqKey, groqModel := getEnv("GROQ_API_KEY", ""), getEnv("GROQ_MODEL", "")
	if groqKey == "" && groqModel != "" {
		errs = append(errs, errors.New("GROQ_MODEL: needs GROQ_API_KEY"))
	}
	add("groq", ai.Credential{Key: groqKey, Model: groqModel})

	account, token := getEnv("CLOUDFLARE_ACCOUNT_ID", ""), getEnv("CLOUDFLARE_API_TOKEN", "")
	if (account == "") != (token == "") {
		errs = append(errs, errors.New("CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN: set both or neither"))
	}
	if strings.ContainsAny(account, "/?#% ") {
		errs = append(errs, errors.New("CLOUDFLARE_ACCOUNT_ID: must be the account ID alone"))
	}
	add("cloudflare", ai.Credential{Key: token, Account: account})

	add("gemini", ai.Credential{Key: getEnv("GEMINI_API_KEY", "")})
	add("openrouter", ai.Credential{Key: getEnv("OPENROUTER_API_KEY", "")})
	add("mistral", ai.Credential{Key: getEnv("MISTRAL_API_KEY", "")})

	ollamaURL, ollamaModel := getEnv("OLLAMA_BASE_URL", ""), getEnv("OLLAMA_MODEL", "")
	if (ollamaURL == "") != (ollamaModel == "") {
		errs = append(errs, errors.New("OLLAMA_BASE_URL and OLLAMA_MODEL: set both or neither"))
	}
	add("ollama", ai.Credential{BaseURL: ollamaURL, Model: ollamaModel})

	for name := range strings.SplitSeq(getEnv("AI_PROVIDERS", ""), ",") {
		name = strings.ToLower(strings.TrimSpace(name))
		if name == "" {
			continue
		}
		if _, ok := registry.Providers[name]; !ok && name != "none" {
			errs = append(errs, fmt.Errorf("AI_PROVIDERS: there is no provider called %q", name))
		}
		out.Only = append(out.Only, name)
	}
	return out, errors.Join(errs...)
}
