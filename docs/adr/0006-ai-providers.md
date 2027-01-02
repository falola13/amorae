# 0006: One service for every AI provider

Status: accepted, 2027-01-01

## Context

Four features called one provider directly. Help with making things needed
pictures as well, which that provider doesn't do, and a free plan runs out. The
words involved are private, and the cost has to be nothing.

## Decision

1. **One service in the API, asked for a capability.** Providers, models,
   limits and the order to try them are data, in one file.
2. **Private unless said otherwise.** A request that doesn't say is private,
   and a private request never goes to a provider whose terms let it learn
   from what it is sent. Forgetting to say costs a fallback and not a secret.
3. **Free is a property, not a setting.** A paid model can't be reached. Use
   is counted in the database before sending, and not counting means not
   sending.
4. **Consent names who receives the words.** It is stored with that list, so a
   new provider asks again. The server checks it, not only the screen.
5. **A suggestion is never saved by the API.** It goes back to the person, who
   uses it, changes it or doesn't.
6. **Pictures are ingredients.** A made picture is treated like any photo from
   the phone. Layout and type stay with Studio's own designs. People are never
   drawn: a made-up face in place of someone they love is worse than none.

## Consequences

- Gemini, a natural first choice for writing, gets no private words on its
  free plan, which leaves it without work today.
- Mistral is described but never called, because its free plan has no API.
- Streaming is supported and unused, since text is checked before it is shown.
- The older four features read what both people wrote, so they wait until both
  have agreed. They stop working for existing couples until then.
  With more keys set, another provider that doesn't learn may answer them.
