import { http } from "@/lib/api/http";
import type { QuestionEntry, QuestionPage } from "@/lib/api/types";

export const questionsApi = {
  today: () => http.get<QuestionEntry>("/questions/today").then((r) => r.data),
  // PUT: answering again the same day is an edit, not a second answer.
  // `guess` is left out when there is nothing to say about it, which is how
  // rewriting an answer leaves an earlier guess standing.
  answer: ({ text, guess }: { text: string; guess?: string }) =>
    http
      .put<QuestionEntry>("/questions/today", guess === undefined ? { text } : { text, guess })
      .then((r) => r.data),
  // POST, not GET: it spends a call to a model and writes down what came back.
  reading: () => http.post<QuestionEntry>("/questions/today/reading", {}).then((r) => r.data),
  past: (before?: string) =>
    http.get<QuestionPage>("/questions", { params: { before, limit: 20 } }).then((r) => r.data),
};
