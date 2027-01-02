import { keys } from "@/lib/query/keys";
import { defineWrite } from "@/lib/query/mutations";
import { studioApi as api, type LinkMode, type NewExperience } from "./api";
import type { Reaction } from "./registry";
import type { Anchor, Design, StudioDocument } from "./schemas";

// Every one is sent now or not at all. A queued write is kept on the phone
// until it goes, and a phone two people share is no place for a surprise.
const now = { onlineOnly: true, handlesError: true } as const;
const all = [keys.studio];

type At = { id: string; revision: number };

export const studioWrites = {
  create: defineWrite({
    mutationKey: ["studio", "create"],
    mutationFn: (a: { body: NewExperience; key: string }) => api.create(a.body, a.key),
    invalidates: all,
    ...now,
  }),
  remove: defineWrite({
    mutationKey: ["studio", "remove"],
    mutationFn: (id: string) => api.remove(id),
    invalidates: all,
    ...now,
  }),
  checkpoint: defineWrite({
    mutationKey: ["studio", "checkpoint"],
    mutationFn: (a: At) => api.checkpoint(a.id, a.revision),
    invalidates: [keys.studioVersions],
    ...now,
  }),
  restore: defineWrite({
    mutationKey: ["studio", "restore"],
    mutationFn: (a: At & { version: string }) => api.restore(a.id, a.version, a.revision),
    invalidates: all,
    ...now,
  }),
  publish: defineWrite({
    mutationKey: ["studio", "publish"],
    mutationFn: (a: At & { openNow: string[]; key: string }) =>
      api.publish(a.id, a.revision, a.openNow, a.key),
    invalidates: all,
    ...now,
  }),
  cancel: defineWrite({
    mutationKey: ["studio", "cancel"],
    mutationFn: (a: At) => api.cancel(a.id, a.revision),
    invalidates: all,
    ...now,
  }),
  duplicate: defineWrite({
    mutationKey: ["studio", "duplicate"],
    mutationFn: (a: {
      id: string;
      date: string;
      timezone: string;
      title: string;
      photos: boolean;
      key: string;
    }) =>
      api.duplicate(
        a.id,
        { event_date: a.date, timezone: a.timezone, title: a.title, copy_media: a.photos },
        a.key,
      ),
    invalidates: all,
    ...now,
  }),
  link: defineWrite({
    mutationKey: ["studio", "link"],
    mutationFn: (
      a: At & { event: string; anchor: Anchor; mode: LinkMode; document: StudioDocument },
    ) =>
      api.link(a.id, {
        event_id: a.event,
        reviewed_anchor: a.anchor,
        mode: a.mode,
        expected_revision: a.revision,
        document: a.document,
      }),
    invalidates: all,
    ...now,
  }),
  unlink: defineWrite({
    mutationKey: ["studio", "unlink"],
    mutationFn: (a: At) => api.unlink(a.id, a.revision),
    invalidates: all,
    ...now,
  }),
  removeAsset: defineWrite({
    mutationKey: ["studio", "asset", "remove"],
    mutationFn: (a: { id: string; asset: string }) => api.removeAsset(a.id, a.asset),
    invalidates: [keys.studioAssets],
    ...now,
  }),
  addDesign: defineWrite({
    mutationKey: ["studio", "design", "add"],
    mutationFn: (a: { name: string; design: Design; key: string }) =>
      api.addDesign(a.name, a.design, a.key),
    invalidates: [keys.studioDesigns],
    ...now,
  }),
  saveDesign: defineWrite({
    mutationKey: ["studio", "design", "save"],
    mutationFn: (a: At & { name: string; design: Design }) =>
      api.saveDesign(a.id, a.revision, a.name, a.design),
    invalidates: [keys.studioDesigns],
    ...now,
  }),
  removeDesign: defineWrite({
    mutationKey: ["studio", "design", "remove"],
    mutationFn: (a: At) => api.removeDesign(a.id, a.revision),
    invalidates: [keys.studioDesigns],
    ...now,
  }),
  open: defineWrite({
    mutationKey: ["studio", "open"],
    mutationFn: (a: { id: string; release: string }) => api.open(a.id, a.release),
    invalidates: [keys.studioReceived],
    ...now,
  }),
  react: defineWrite({
    mutationKey: ["studio", "react"],
    mutationFn: (a: { id: string; release: string; reaction: Reaction | null }) =>
      api.react(a.id, a.release, a.reaction),
    invalidates: [keys.studioReceived],
    ...now,
  }),
};
