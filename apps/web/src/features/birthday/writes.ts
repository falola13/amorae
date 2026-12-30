import type {
  BirthdaySurprises,
  KeptBirthdays,
  SurpriseInput,
  SurpriseItem,
} from "@/lib/api/types";
import { shrinkPhoto, uploadPhoto } from "@/lib/api/upload";
import { keys } from "@/lib/query/keys";
import { defineWrite } from "@/lib/query/mutations";
import { birthdayApi as api } from "./api";

export const birthdayWrites = {
  // Like a nudge: only meaningful now, so never queued for later.
  cheer: defineWrite({
    mutationKey: ["birthday", "cheer"],
    mutationFn: () => api.cheer(),
    invalidates: [],
    onlineOnly: true,
    // The screen says in place whether it reached them, refusals included.
    handlesError: true,
  }),
  writeLetter: defineWrite({
    mutationKey: ["birthday", "letter"],
    mutationFn: (text: string) => api.writeLetter(text),
    invalidates: [keys.birthday],
    idempotent: "the letter is replaced whole; the same text kept twice is the same letter.",
  }),

  // The birthday week. Each sheet says in place why something didn't keep
  // (a morning already taken, a seal already broken), so no toast.
  addSurprise: defineWrite({
    mutationKey: ["birthday", "surprise", "add"],
    mutationFn: ({ idempotencyKey, ...input }: SurpriseInput & { idempotencyKey?: string }) =>
      api.addSurprise(input, idempotencyKey),
    invalidates: [keys.birthdaySurprises],
    handlesError: true,
    keyed:
      "the API keeps the reply against the key, so a second send replays the first answer instead of adding a second surprise.",
  }),
  changeSurprise: defineWrite({
    mutationKey: ["birthday", "surprise", "change"],
    mutationFn: ({ id, ...input }: Omit<SurpriseInput, "kind"> & { id: string }) =>
      api.changeSurprise(id, input),
    invalidates: [keys.birthdaySurprises],
    handlesError: true,
    idempotent: "a PUT sets the words, and the morning or time, to what it carries.",
  }),
  removeSurprise: defineWrite({
    mutationKey: ["birthday", "surprise", "remove"],
    mutationFn: (id: string) => api.removeSurprise(id),
    invalidates: [keys.birthdaySurprises],
    handlesError: true,
    idempotent: "deleting something already gone leaves the same nothing behind.",
  }),
  // Ask for permission, upload, then record it: until the last, nobody sees it.
  addPhoto: defineWrite({
    mutationKey: ["birthday", "photo", "add"],
    mutationFn: async (photo: File) => {
      const file = await shrinkPhoto(photo);
      const { id, ticket } = await api.addPhoto();
      await uploadPhoto(ticket, file);
      return api.attachPhoto(id);
    },
    invalidates: [keys.birthdaySurprises],
    handlesError: true,
    // A File cannot survive the offline queue.
    onlineOnly: true,
  }),
  captionPhoto: defineWrite({
    mutationKey: ["birthday", "photo", "caption"],
    mutationFn: ({ id, text }: { id: string; text: string }) => api.captionPhoto(id, text),
    invalidates: [keys.birthdaySurprises],
    handlesError: true,
    idempotent: "a PUT sets the words under the photo to what it carries.",
  }),
  closePhoto: defineWrite({
    mutationKey: ["birthday", "photo", "closing"],
    mutationFn: ({ id, closing }: { id: string; closing: boolean }) => api.closePhoto(id, closing),
    invalidates: [keys.birthdaySurprises],
    handlesError: true,
    idempotent: "a PUT says which photo is last; saying it twice changes nothing.",
  }),
  removePhoto: defineWrite({
    mutationKey: ["birthday", "photo", "remove"],
    mutationFn: (id: string) => api.removePhoto(id),
    invalidates: [keys.birthdaySurprises],
    handlesError: true,
    idempotent: "removing a photo that is already gone leaves the same album behind.",
  }),
  makeWish: defineWrite({
    mutationKey: ["birthday", "wish"],
    mutationFn: (text: string) => api.makeWish(text),
    invalidates: [keys.birthdaySurprises],
    handlesError: true,
    idempotent: "the first words given to a wish stand; a second send is answered with them.",
  }),
  // Marking a surprise read. Shown as read at once (the plum dot goes), and
  // quietly: if it doesn't reach the server, it is only asked again next time.
  openSurprise: defineWrite({
    mutationKey: ["birthday", "surprise", "open"],
    mutationFn: (id: string) => api.openSurprise(id),
    invalidates: [keys.birthdaySurprises, keys.birthdaysKept],
    handlesError: true,
    idempotent: "the server sets opened_at once; a second open returns the same surprise.",
    optimistic: (qc, id) => {
      const read = (all: SurpriseItem[]) =>
        all.map((s) =>
          s.id === id && !s.opened_at ? { ...s, opened_at: new Date().toISOString() } : s,
        );
      qc.setQueryData<BirthdaySurprises>(keys.birthdaySurprises, (d) =>
        d?.for_me ? { ...d, for_me: { ...d.for_me, opened: read(d.for_me.opened) } } : d,
      );
      // One left sealed on the day can still be opened long after it.
      qc.setQueryData<KeptBirthdays>(keys.birthdaysKept, (d) =>
        d ? { ...d, mine: d.mine.map((k) => ({ ...k, opened: read(k.opened) })) } : d,
      );
    },
  }),
};
