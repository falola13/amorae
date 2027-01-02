# ADR 0005: Amorae Studio, private drafts and immutable releases

- Status: accepted
- Date: 2027-01-01

## Context

Studio lets one partner design something for the other and schedule it to open
in chapters. Two things must hold whatever else changes: the recipient never
receives anything about a chapter that hasn't opened, and a chapter that has
opened never changes under them. It also has to run on what Amorae already
runs on, with no new service to pay for or keep awake.

## Decision

1. **A document, and releases cut from it.** The creator edits one JSON
   document under an optimistic revision. Publishing, in one transaction,
   writes a snapshot for each chapter to `studio_releases`. The recipient's
   endpoints read only those rows, and only the ones already due. The draft
   has no path to them.
2. **Time is checked on the read.** A chapter opens because the clock passed
   `opens_at`, not because a job ran. The worker only sends the notice, so a
   sleeping worker delays a push and never a surprise.
3. **Catalogue and registry are data.** `contract/manifest.json` and
   `contract/occasions.json` name every template, block, font, colour set and
   occasion. Go and the web each bundle a copy and a test fails when the two
   differ. A new occasion is a record. A new block version sits beside the old
   one, and released work keeps the version it was made with.
4. **An event link borrows a date and nothing more.** It lives in Studio's own
   table, which the Events module doesn't know about. Changing or deleting the
   event moves no delivery. The creator is asked which date to keep, and
   publishing waits for the answer.
5. **Photographs come through us.** They are stored privately with the
   provider, and the app streams them after checking who is asking and whether
   the chapter has opened. The provider's address is never sent to anyone, and
   neither the service worker nor the image optimiser keeps a copy.
6. **Saved designs are a separate shape.** They hold styling and blank slots,
   and have no field that could carry words, dates, names or photographs.
7. **Everyone who shouldn't see it gets the same 404**, the recipient of an
   unopened surprise included, so an address confirms nothing.

## Consequences

- Turning Studio off (`STUDIO_ENABLED`) stops making and scheduling only.
  Whatever was scheduled still opens and can be read or cancelled.
- "Archived" is worked out from the final time and never stored. "Unpublished
  changes" compares the draft with the published version and not their
  revision numbers, because linking an event also moves the revision.
- Deleting a photo's row queues its file through a database trigger, so no
  path, including account deletion, can forget one. A file shared by a copy
  stays until the last row goes.
- Streaming photographs costs the API bandwidth. For two people that is
  cheaper than an address that could be passed on.
- Once the recipient has discovered a surprise, stopping it is final. Starting
  again is a copy.

## Left out on purpose

- **Design suggestions from a model**, in the first version. They come from a
  local table of words, and every manual path works without a provider. Help
  with words, pictures and a first draft of the form came later, off by
  default: see [0006](0006-ai-providers.md).
- **Video, voice and sound.** Nothing in Studio plays audio, so it cannot
  overlap with a birthday or anniversary opening.
- **Importing birthday surprises already made.** They keep their own tables and
  screens, unchanged.
