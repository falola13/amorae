import type { QuestionEntry } from "@/lib/api/types";
import { keys } from "@/lib/query/keys";
import { defineWrite } from "@/lib/query/mutations";
import { questionsApi } from "./api";

export const questionWrites = {
  answer: defineWrite({
    mutationKey: ["questions", "answer"],
    mutationFn: (input: { text: string; guess?: string }) => questionsApi.answer(input),
    // Answering is also what unseals their answer, so the archive moves too.
    invalidates: [keys.questionToday, keys.questionsPast],
    idempotent: "one answer per person per day, so a replay rewrites the same text.",
  }),
  // Asked for and waited on, there and then: queueing it to send hours later
  // would spend a call to a model for a card nobody is looking at any more.
  reading: defineWrite<void, QuestionEntry>({
    mutationKey: ["questions", "reading"],
    mutationFn: () => questionsApi.reading(),
    invalidates: [keys.questionToday],
    onlineOnly: true,
  }),
};
