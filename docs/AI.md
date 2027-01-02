# AI in Amorae

Optional, free, and never the only way to do something. With no keys at all the
app works in full.

Everything goes through one service in the Go API,
`apps/api/internal/platform/ai`. Features ask it for a capability (write,
answer in JSON, draw) and never name a provider. The web app knows neither.
Why it is built this way: [ADR 0006](adr/0006-ai-providers.md).

## What uses it

| Feature | What is sent | Asks first |
| --- | --- | --- |
| "Type it and we’ll set it up", in the + menu | The line, today's date and the lists of occasions and looks | The person typing |
| Help me start, in Studio's words | A few notes, the kind of text and the tone | The person typing |
| Design a card, on a card’s front, and Design this flyer | The occasion, a few notes and, when changing one, the design so far. Never the card’s own words | The person typing |
| Create an image, in Studio's photos | One line about the scene, and a style | The person typing |
| Reading a guess in "guess my answer" | The question, one answer, one guess | Both |
| Ideas for challenges | Past challenges, ideas let go and shared goals, by title, and any change asked for | Both |
| Ideas for prayer points | Recent prayer points, answered prayers and requests, coming events, goals and challenges, and what was asked for | Both |
| Choosing highlights for the year | Short lines from shared questions, notes to each other and journal entries, marked A and B | Both |

The last four send things the couple has written, so nothing goes until both of
them have agreed, and it stops for both as soon as either withdraws. The
services check this themselves through `ai.Permission`, on the schedule as well
as on request, and no answer counts as a no. Until then the year's highlights
are chosen by the rules, guesses are shown without a reading, and ideas are
refused with `ai_not_agreed`. The agreement is kept in `ai_shared_consents`,
per couple, with the providers it named.

No name, email or id is attached, but a name written inside the words stays in.
They need a provider but not `STUDIO_AI_ENABLED`. In local development with no
provider, stand-ins answer and nothing is sent, so there is nothing to agree to.

The first four also need `STUDIO_AI_ENABLED=true`. They take the two
names, emails, links and long numbers out of what was typed. Saved letters,
photos and prayers are never part of theirs. Names are matched as they are
spelled in the app, so a nickname stays in: the screen says to leave out
anything private.

Agreement to those four is kept per person in `ai_consents`, with the providers
it named. Adding a provider asks everybody again. Settings has a switch for each
kind.

Each person gets 5 lines, 10 drafts, 10 rounds of card designs and 5 pictures a
day. Failed tries count.

A design is never markup. The model picks from the lists under `card` in the
Studio manifest and mixes four colours; anything else is replaced, and a colour
too faint to read on its paper is darkened or lightened until it isn’t.

## Providers

Checked against each provider's own pages on 2027-01-01. Free plans change, so
check again before relying on one.

| Provider | Set | Private words | On when its key is set |
| --- | --- | --- | --- |
| Groq | `GROQ_API_KEY` | Yes | Yes |
| Cloudflare Workers AI | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | Yes | Yes |
| OpenRouter | `OPENROUTER_API_KEY` | Yes, only to hosts that keep nothing | Yes |
| Ollama | `OLLAMA_BASE_URL`, `OLLAMA_MODEL` | Yes, it is your own computer | Yes |
| Google Gemini | `GEMINI_API_KEY` | **Never** | No, only when listed in `AI_PROVIDERS` |
| Mistral | `MISTRAL_API_KEY` | **Never** | Never used: its free plan has no API |

**Groq.** Create a key at console.groq.com/keys. Turn on Zero Data Retention
under Data Controls. Stay on the Free plan: a Developer plan is billed from the
first request, and nothing in the app can tell the two apart.

**Cloudflare.** The only one that draws. Copy the account ID from the dashboard
and create a token with Workers AI Read and Edit. Stay on Workers Free, where
going over the daily 10,000 neurons is refused. On Workers Paid it is billed,
so the app stops itself at 9,000.

**OpenRouter.** Only models ending in `:free` are asked for, with a maximum
price of zero. Not every free model has a host that keeps nothing. When none
does, the request is refused and the next provider is tried.

**Gemini.** On the free plan what you send improves Google's products and
people may read it, with no way to opt out. The terms also rule out consumer
apps, and free use for people in the EEA, UK or Switzerland. So it is off, and
if it is turned on it is only given requests marked as holding nothing private.
No feature sends one today. Use a project without billing.

**Ollama.** For development, or a computer you already own. It is tried first.

## Settings

| Variable | |
| --- | --- |
| `AI_PROVIDERS` | Exactly which to use, separated by commas. `none` turns all of it off. Empty means every one with a key that is on by default |
| `GROQ_MODEL` | Replaces Groq's text model. Optional |
| `AI_REGISTRY_FILE` | A file to use in place of `registry.json` |

Models, limits, prices and the order providers are tried in live in
[`registry.json`](../apps/api/internal/platform/ai/registry.json) and nowhere
else. To retire a model, change it there.

## Staying free

- A provider or model that isn't marked free is never called, with a key or
  without one.
- Each request is counted in Postgres before it is sent, against limits set
  below the provider's own. If it can't be counted it isn't sent.
- "Out of quota" rests that provider until the next UTC day. There is no paid
  fallback to reach.

The app can't see what plan an account is on. Keeping a card off the account is
the real guarantee.

## When something is wrong

A provider that fails three times in a row is rested for 1 to 15 minutes and
the next one is tried. If none answers, the feature says so and its manual way
stays open. On the metrics port:

| Metric | |
| --- | --- |
| `amorae_ai_requests_total` | By provider, capability and outcome |
| `amorae_ai_request_duration_seconds` | |
| `amorae_ai_usage_total` | Tokens and units |
| `amorae_ai_provider_ready` | 0 while a provider is resting |

Prompts, replies and keys are never logged.

## Supported but not used

The service can also chat, transcribe, speak, describe a picture, compute
embeddings and stream. No feature uses those yet, so nothing is sent for them.
