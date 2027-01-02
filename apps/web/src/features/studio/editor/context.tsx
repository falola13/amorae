"use client";

import { createContext, use } from "react";

import type { Kind } from "../blocks/content";
import type { Asset, StudioDocument } from "../schemas";
import type { DraftSession, Snapshot } from "./session";

/** What the panel beside the canvas is showing. */
export type Panel =
  | { on: "outline" }
  | { on: "block"; id: string }
  | { on: "add"; release: string; scene?: string }
  | { on: "chapter"; id: string }
  | { on: "scene"; release: string; id: string }
  | { on: "days" }
  | { on: "look" }
  | { on: "details" }
  | { on: "event" }
  | { on: "versions" }
  | { on: "review" }
  | { on: "more" };

export type Editing = {
  session: DraftSession;
  snap: Snapshot;
  doc: StudioDocument;
  run: (change: (d: StudioDocument) => StudioDocument, typing?: string) => void;
  assets: Asset[];
  /** Photographs can be added here. */
  photos: boolean;
  /** Chapters they have already been shown, which can't change. */
  opened: Set<string>;
  partner: string;
  chapter: string | null;
  setChapter: (id: string) => void;
  show: (panel: Panel | null) => void;
  /** Adds a block and opens it, making a chapter first if there isn't one. */
  add: (kind: Kind, release?: string, scene?: string) => void;
};

const Context = createContext<Editing | null>(null);
export const EditingProvider = Context.Provider;

export function useEditing(): Editing {
  const editing = use(Context);
  if (!editing) throw new Error("a Studio panel was drawn outside the editor");
  return editing;
}
