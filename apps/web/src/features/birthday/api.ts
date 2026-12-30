import { apiPath, http } from "@/lib/api/http";
import type {
  BirthdayLetter,
  BirthdayPhoto,
  Birthdays,
  BirthdaySurprises,
  BirthdayWish,
  KeptBirthdays,
  PhotoTicket,
  SurpriseInput,
  SurpriseItem,
} from "@/lib/api/types";

/** A create's idempotency key, as a request header: a replayed send gets the first answer back. */
const withKey = (key?: string) => (key ? { headers: { "Idempotency-Key": key } } : undefined);

export const birthdayApi = {
  get: () => http.get<Birthdays>("/birthday").then((r) => r.data),
  /** Writes this person's letter for the partner's next birthday, or replaces it. */
  writeLetter: (text: string) =>
    http.put<BirthdayLetter>("/birthday/letter", { text }).then((r) => r.data),
  /** A birthday cheer: a nudge that says "Happy birthday.", from the same allowance. */
  cheer: () => http.post<{ left: number }>("/nudge", { style: "birthday" }).then((r) => r.data),

  /** The birthday week: what I'm planning for my partner, and what has opened for me. */
  surprises: () => http.get<BirthdaySurprises>("/birthday/surprises").then((r) => r.data),
  /** Birthdays gone by: mine whole, and what I gave for my partner's. */
  kept: () => http.get<KeptBirthdays>("/birthday/kept").then((r) => r.data),
  addSurprise: (input: SurpriseInput, key?: string) =>
    http.post<SurpriseItem>("/birthday/surprises", input, withKey(key)).then((r) => r.data),
  /** New words, and for a note or a moment perhaps a new morning or time. Sealed ones only. */
  changeSurprise: (id: string, input: Omit<SurpriseInput, "kind">) =>
    http.put<SurpriseItem>(apiPath`/birthday/surprises/${id}`, input).then((r) => r.data),
  removeSurprise: (id: string) =>
    http.delete<void>(apiPath`/birthday/surprises/${id}`).then(() => undefined),
  /** The birthday person has read it. Set once; asking again changes nothing. */
  openSurprise: (id: string) =>
    http.post<SurpriseItem>(apiPath`/birthday/surprises/${id}/open`).then((r) => r.data),

  /** Room for one more photograph in the opening, and permission to upload it. */
  addPhoto: () =>
    http.post<{ id: string; ticket: PhotoTicket }>("/birthday/photos").then((r) => r.data),
  attachPhoto: (id: string) =>
    http.put<BirthdayPhoto>(apiPath`/birthday/photos/${id}`).then((r) => r.data),
  /** A few words under it, or none to wipe it clean. */
  captionPhoto: (id: string, text: string) =>
    http.put<BirthdayPhoto>(apiPath`/birthday/photos/${id}/caption`, { text }).then((r) => r.data),
  /** The one the opening ends on, in place of whichever was. */
  closePhoto: (id: string, closing: boolean) =>
    http
      .put<BirthdayPhoto>(apiPath`/birthday/photos/${id}/closing`, { closing })
      .then((r) => r.data),
  removePhoto: (id: string) =>
    http.delete<void>(apiPath`/birthday/photos/${id}`).then(() => undefined),
  /** My own wish, on my own birthday. Words can follow the candle; once written, they stand. */
  makeWish: (text: string) =>
    http.put<BirthdayWish>("/birthday/wish", { text }).then((r) => r.data),
};
