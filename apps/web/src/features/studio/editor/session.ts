import { isApiError } from "@/lib/api/errors";

import type { Draft, StudioDocument } from "../schemas";
import { pinOpened } from "./commands";

// One design open in the editor: what's on screen, what the server has, and
// the way back. Saves go one at a time, each naming the version it was made
// from, so two windows can't quietly write over each other. Nothing is kept on
// the phone: this is a surprise, and the phone may be shared.

const UNDO_STEPS = 30;
/** Keystrokes closer together than this undo as one. */
const TYPING_MS = 1200;
const AGAIN_MS = 8000;

export type SaveState =
  | "saved"
  | "waiting" // changed, and about to be sent
  | "saving"
  | "offline"
  | "failed"
  /** Saved from somewhere else since. Nothing is sent until they choose. */
  | "conflict";

export type Snapshot = {
  document: StudioDocument;
  /** What the server last said about it, apart from the document itself. */
  draft: Draft;
  save: SaveState;
  /** Why a save failed, in words to show. */
  problem: string | null;
  /** The other version, while there is a choice to make. */
  theirs: Draft | null;
  canUndo: boolean;
  canRedo: boolean;
};

type Deps = {
  save: (id: string, revision: number, document: StudioDocument) => Promise<Draft>;
  load: (id: string) => Promise<Draft>;
  delay?: number;
  /** How long between tries while nothing gets through. */
  again?: number;
  online?: () => boolean;
  now?: () => number;
};

const GENERIC = "That didn’t save. Your changes are still here.";

export class DraftSession {
  private snap: Snapshot;
  private past: StudioDocument[] = [];
  private future: StudioDocument[] = [];
  private lastEdit = { key: "", at: 0 };
  private sent: StudioDocument;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<boolean> | null = null;
  private listeners = new Set<() => void>();

  constructor(
    draft: Draft,
    private deps: Deps,
  ) {
    this.sent = draft.document;
    this.snap = {
      document: draft.document,
      draft,
      save: "saved",
      problem: null,
      theirs: null,
      canUndo: false,
      canRedo: false,
    };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getSnapshot = () => this.snap;

  /** Anything on screen the server doesn't have. */
  get dirty() {
    return this.snap.document !== this.sent;
  }

  private set(change: Partial<Snapshot>) {
    this.snap = {
      ...this.snap,
      ...change,
      canUndo: this.past.length > 0,
      canRedo: this.future.length > 0,
    };
    for (const l of this.listeners) l();
  }

  /** Makes a change. Edits sharing a `typing` key close together are one step back. */
  run(change: (d: StudioDocument) => StudioDocument, typing = "") {
    const next = change(this.snap.document);
    if (next === this.snap.document) return;
    const at = (this.deps.now ?? Date.now)();
    const same = typing !== "" && typing === this.lastEdit.key && at - this.lastEdit.at < TYPING_MS;
    if (!same) this.past = [...this.past, this.snap.document].slice(-UNDO_STEPS);
    this.lastEdit = { key: typing, at };
    this.future = [];
    this.changed(next);
  }

  undo = () => this.step(this.past, this.future);
  redo = () => this.step(this.future, this.past);

  private step(from: StudioDocument[], to: StudioDocument[]) {
    const next = from.pop();
    if (!next) return;
    to.push(this.snap.document);
    this.lastEdit = { key: "", at: 0 };
    // A chapter may have opened since; stepping back can't unsend it.
    this.changed(pinOpened(next, this.snap.draft.opened));
  }

  private changed(document: StudioDocument) {
    const held = this.snap.save === "conflict";
    this.set({ document, save: held ? "conflict" : "waiting", problem: null });
    if (!held) this.schedule();
  }

  private schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.deps.delay ?? 750);
  }

  /** Sends whatever is waiting. True once the server has everything on screen. */
  flush = (): Promise<boolean> => {
    clearTimeout(this.timer);
    this.running ??= this.send().finally(() => {
      this.running = null;
    });
    return this.running;
  };

  private async send(): Promise<boolean> {
    while (this.dirty) {
      if (this.snap.save === "conflict") return false;
      if (this.deps.online && !this.deps.online()) {
        this.offline();
        return false;
      }
      const document = this.snap.document;
      // A quiet try while offline isn't announced until it works.
      if (this.snap.save !== "offline") this.set({ save: "saving", problem: null });
      try {
        const draft = await this.deps.save(this.snap.draft.id, this.snap.draft.revision, document);
        this.sent = document;
        // The words on screen stay as typed: the server trims, and taking its
        // copy back mid-sentence would eat the space they just typed.
        this.set({ draft, save: this.dirty ? "waiting" : "saved" });
      } catch (error) {
        return this.refused(error);
      }
    }
    if (this.snap.save !== "saved") this.set({ save: "saved", problem: null });
    return true;
  }

  private async refused(error: unknown): Promise<false> {
    const code = isApiError(error) ? error.code : "";
    if (code === "studio_revision_conflict" || code === "studio_release_opened") {
      try {
        const latest = await this.deps.load(this.snap.draft.id);
        if (latest.revision === this.snap.draft.revision) {
          // Not another window: a chapter opened while it was being changed.
          this.accept(latest);
          return false;
        }
        this.set({ save: "conflict", theirs: latest, problem: null });
        return false;
      } catch {
        // Fall through: say it failed, and let them try again.
      }
    }
    if (isApiError(error) && error.status === 0) this.offline();
    else this.set({ save: "failed", problem: isApiError(error) ? sentence(error) : GENERIC });
    return false;
  }

  /** A phone can say it's online with nothing getting through, so this keeps trying by itself. */
  private offline() {
    this.set({ save: "offline", problem: GENERIC });
    clearTimeout(this.timer);
    this.timer = setTimeout(this.retry, this.deps.again ?? AGAIN_MS);
  }

  /** The connection is back, or they pressed "Try again". */
  retry = () => {
    if (this.dirty && this.snap.save !== "conflict") void this.flush();
  };

  /** Settles a conflict: keep what's on this screen, or take the other one. */
  choose(which: "mine" | "theirs") {
    const theirs = this.snap.theirs;
    if (!theirs) return;
    if (which === "theirs") {
      this.adopt(theirs);
      return;
    }
    const document = pinOpened(this.snap.document, theirs.opened);
    this.set({ draft: theirs, document, save: "waiting", theirs: null });
    void this.flush();
  }

  /** News about the draft that isn't a new document: it was published, or a chapter opened. */
  accept(draft: Draft) {
    const document = pinOpened(this.snap.document, draft.opened);
    const clean = !this.dirty;
    this.set({ draft, document: clean ? draft.document : document });
    if (clean) this.sent = draft.document;
    else {
      this.set({ save: "waiting" });
      this.schedule();
    }
  }

  /** The server made a whole new document (a restore, a link's new dates). One step back. */
  adopt(draft: Draft) {
    clearTimeout(this.timer);
    this.past = [...this.past, this.snap.document].slice(-UNDO_STEPS);
    this.future = [];
    this.lastEdit = { key: "", at: 0 };
    this.sent = draft.document;
    this.set({ draft, document: draft.document, save: "saved", problem: null, theirs: null });
  }

  stop() {
    clearTimeout(this.timer);
  }
}

function sentence(error: { message: string; fields?: Record<string, string> }) {
  const fields = Object.values(error.fields ?? {}).filter(Boolean);
  return fields.length ? fields.join(" ") : error.message;
}
