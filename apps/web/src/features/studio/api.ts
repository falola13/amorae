import { z } from "zod";

import { apiPath, http } from "@/lib/api/http";
import type { PhotoTicket } from "@/lib/api/types";
import type { Reaction, Slot } from "./registry";
import {
  assetSchema,
  designSummarySchema,
  draftSchema,
  pageOf,
  parseWith,
  readerSchema,
  receivedSummarySchema,
  reviewSchema,
  savedDesignSchema,
  summarySchema,
  versionSchema,
  type Anchor,
  type Design,
  type DesignSummary,
  type StudioDocument,
} from "./schemas";

const withKey = (key: string) => ({ headers: { "Idempotency-Key": key } });

/** How a calendar event's date is taken: move to its time, or only remember it. */
export type LinkMode = "use_event_time" | "keep_schedule";

export type NewExperience = {
  occasion: string;
  occasion_label?: string;
  title: string;
  event_date: string;
  timezone: string;
  final_local_time: string;
  countdown_days: number;
  template_id: string;
  template_version?: number;
  blank?: boolean;
  atelier_pages?: "sample" | "blank";
  slots?: Slot[];
  source?: { event_id: string; reviewed_anchor: Anchor; mode: LinkMode };
};

const draft = (r: { data: unknown }) => parseWith(draftSchema, r.data);
const done = () => undefined;

const catalogueSchema = z.object({ editing: z.boolean(), photos: z.boolean() });
const entriesSchema = z.object({
  mine: z.array(z.object({ id: z.uuid(), title: z.string(), state: z.string() })),
  received: z.array(receivedSummarySchema),
});
export type Entries = z.infer<typeof entriesSchema>;
const publishedSchema = z.object({
  published_revision: z.number(),
  discovery_at: z.string(),
  final_at: z.string(),
  release_count: z.number(),
});

export const studioApi = {
  /** Whether new things can be made here, and whether they can hold photographs. */
  status: () => http.get("/studio/occasions").then((r) => catalogueSchema.parse(r.data)),

  list: (cursor?: string) =>
    http
      .get("/studio/experiences", { params: { cursor } })
      .then((r) => pageOf(summarySchema).parse(r.data)),
  create: (body: NewExperience, key: string) =>
    http.post("/studio/experiences", body, withKey(key)).then(draft),
  get: (id: string) => http.get(apiPath`/studio/experiences/${id}`).then(draft),
  remove: (id: string) => http.delete(apiPath`/studio/experiences/${id}`).then(done),
  save: (id: string, expected_revision: number, document: StudioDocument) =>
    http.put(apiPath`/studio/experiences/${id}/draft`, { expected_revision, document }).then(draft),

  checkpoint: (id: string, expected_revision: number) =>
    http.post(apiPath`/studio/experiences/${id}/checkpoints`, { expected_revision }).then(done),
  versions: (id: string) =>
    http
      .get(apiPath`/studio/experiences/${id}/versions`)
      .then((r) => z.array(versionSchema).parse(r.data)),
  restore: (id: string, version_id: string, expected_revision: number) =>
    http
      .post(apiPath`/studio/experiences/${id}/restore`, { version_id, expected_revision })
      .then(draft),

  validate: (id: string, expected_revision: number) =>
    http
      .post(apiPath`/studio/experiences/${id}/validate`, { expected_revision })
      .then((r) => reviewSchema.parse(r.data)),
  publish: (id: string, expected_revision: number, release_now_ids: string[], key: string) =>
    http
      .post(
        apiPath`/studio/experiences/${id}/publish`,
        { expected_revision, release_now_ids, confirm: true },
        withKey(key),
      )
      .then((r) => publishedSchema.parse(r.data)),
  cancel: (id: string, expected_revision: number) =>
    http
      .post(apiPath`/studio/experiences/${id}/cancel`, { expected_revision, confirm: true })
      .then(draft),
  duplicate: (
    id: string,
    body: { event_date: string; timezone: string; title: string; copy_media: boolean },
    key: string,
  ) => http.post(apiPath`/studio/experiences/${id}/duplicate`, body, withKey(key)).then(draft),

  link: (
    id: string,
    body: {
      event_id: string;
      reviewed_anchor: Anchor;
      mode: LinkMode;
      expected_revision: number;
      document: StudioDocument;
    },
  ) => http.put(apiPath`/studio/experiences/${id}/event-link`, body).then(draft),
  unlink: (id: string, expected_revision: number) =>
    http
      .delete(apiPath`/studio/experiences/${id}/event-link`, { params: { expected_revision } })
      .then(draft),
  /** One person's own view of an event; never says the other has made something. */
  entries: (eventId: string) =>
    http.get(apiPath`/studio/events/${eventId}/entries`).then((r) => entriesSchema.parse(r.data)),

  assets: (id: string) =>
    http
      .get(apiPath`/studio/experiences/${id}/assets`)
      .then((r) => z.array(assetSchema).parse(r.data)),
  reserve: (id: string, photo: Blob) =>
    http
      .post<{ id: string; ticket: PhotoTicket }>(apiPath`/studio/experiences/${id}/assets`, {
        kind: "image",
        mime_type: photo.type,
        byte_count: photo.size,
      })
      .then((r) => r.data),
  // The API fetches the photograph back to check it, which takes its time.
  confirm: (id: string, asset: string) =>
    http
      .put(apiPath`/studio/experiences/${id}/assets/${asset}/confirm`, undefined, {
        timeout: 30_000,
      })
      .then((r) => assetSchema.parse(r.data)),
  removeAsset: (id: string, asset: string) =>
    http.delete(apiPath`/studio/experiences/${id}/assets/${asset}`).then(done),

  /** All of them: there are never many, and they are picked from by name. */
  designs: async () => {
    const all: DesignSummary[] = [];
    let cursor: string | undefined;
    do {
      const r = await http.get("/studio/designs", { params: { cursor } });
      const page = pageOf(designSummarySchema).parse(r.data);
      all.push(...page.items);
      cursor = page.next_cursor;
    } while (cursor);
    return all;
  },
  design: (id: string) =>
    http.get(apiPath`/studio/designs/${id}`).then((r) => parseWith(savedDesignSchema, r.data)),
  addDesign: (name: string, design: Design, key: string) =>
    http
      .post("/studio/designs", { name, design }, withKey(key))
      .then((r) => savedDesignSchema.parse(r.data)),
  saveDesign: (id: string, expected_revision: number, name: string, design: Design) =>
    http
      .put(apiPath`/studio/designs/${id}`, { expected_revision, name, design })
      .then((r) => savedDesignSchema.parse(r.data)),
  removeDesign: (id: string, expected_revision: number) =>
    http.delete(apiPath`/studio/designs/${id}`, { params: { expected_revision } }).then(done),

  received: (cursor?: string) =>
    http
      .get("/studio/received", { params: { cursor } })
      .then((r) => pageOf(receivedSummarySchema).parse(r.data)),
  receivedOne: (id: string) =>
    http.get(apiPath`/studio/received/${id}`).then((r) => parseWith(readerSchema, r.data)),
  open: (id: string, release: string) =>
    http.post(apiPath`/studio/received/${id}/releases/${release}/open`).then(done),
  react: (id: string, release: string, reaction: Reaction | null) =>
    http.put(apiPath`/studio/received/${id}/releases/${release}/reaction`, { reaction }).then(done),
};
