import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/errors";
import valentine from "../contract/fixtures/valentine.json";
import { documentSchema, type Draft, type StudioDocument } from "../schemas";
import { updateRelease } from "./commands";
import { DraftSession } from "./session";

const document = documentSchema.parse(valentine);
const draft = (change: Partial<Draft> = {}): Draft => ({
  id: "00000000-0000-4000-8000-000000000001",
  recipient_id: "00000000-0000-4000-8000-000000000002",
  revision: 1,
  document,
  state: "draft",
  updated_at: "2027-01-01T00:00:00Z",
  published_revision: null,
  unpublished_changes: false,
  opened: { releases: [], blocks: [] },
  discovered: false,
  published_schedule: [],
  reactions: {},
  server_now: "2027-01-01T00:00:00Z",
  ...change,
});
const title = (t: string) => (d: StudioDocument) => ({ ...d, title: t });
const conflict = () => new ApiError(409, "studio_revision_conflict", "Changed elsewhere.");

function open(
  save = vi.fn(async (_id: string, revision: number, doc: StudioDocument) =>
    draft({ revision: revision + 1, document: doc }),
  ),
  load = vi.fn(async () => draft()),
  online = () => true,
) {
  const s = new DraftSession(draft(), { save, load, online, now: () => Date.now() });
  return { s, save, load };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("saving", () => {
  it("waits for a pause, then sends once", async () => {
    const { s, save } = open();
    s.run(title("A"), "title");
    s.run(title("Ab"), "title");
    expect(s.getSnapshot().save).toBe("waiting");
    await vi.advanceTimersByTimeAsync(700);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][2].title).toBe("Ab");
    expect(s.getSnapshot()).toMatchObject({ save: "saved", draft: { revision: 2 } });
  });

  it("sends one at a time, and never says saved over newer words", async () => {
    let finish: (d: Draft) => void = () => {};
    const save = vi.fn<(id: string, revision: number, doc: StudioDocument) => Promise<Draft>>(
      () => new Promise((done) => (finish = done)),
    );
    const { s } = open(save);
    s.run(title("First"));
    const sending = s.flush();
    s.run(title("Second"));
    void s.flush();
    expect(save).toHaveBeenCalledTimes(1);
    finish(draft({ revision: 2 }));
    await vi.advanceTimersByTimeAsync(0);
    expect(s.getSnapshot().save).not.toBe("saved");
    expect(s.getSnapshot().document.title).toBe("Second");
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1][1]).toBe(2);
    finish(draft({ revision: 3 }));
    expect(await sending).toBe(true);
    expect(s.getSnapshot().save).toBe("saved");
  });

  it("keeps the words and says so when offline, then sends on return", async () => {
    let online = false;
    const { s, save } = open(undefined, undefined, () => online);
    s.run(title("Kept"));
    expect(await s.flush()).toBe(false);
    expect(s.getSnapshot()).toMatchObject({ save: "offline", document: { title: "Kept" } });
    expect(s.dirty).toBe(true);
    online = true;
    s.retry();
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledTimes(1);
    expect(s.dirty).toBe(false);
  });

  it("keeps trying when the phone says it's online but nothing gets through", async () => {
    const save = vi
      .fn(async (_id: string, revision: number, doc: StudioDocument) =>
        draft({ revision: revision + 1, document: doc }),
      )
      .mockRejectedValueOnce(new ApiError(0, "network", "No connection."))
      .mockRejectedValueOnce(new ApiError(0, "network", "No connection."));
    const { s } = open(save);
    const seen: string[] = [];
    s.run(title("Kept"));
    await s.flush();
    s.subscribe(() => seen.push(s.getSnapshot().save));
    await vi.advanceTimersByTimeAsync(8000);
    expect(save).toHaveBeenCalledTimes(2);
    expect(seen).not.toContain("saving");
    await vi.advanceTimersByTimeAsync(8000);
    expect(s.getSnapshot()).toMatchObject({ save: "saved", document: { title: "Kept" } });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(save).toHaveBeenCalledTimes(3);
  });

  it("shows the server's reason and keeps the change", async () => {
    const save = vi.fn().mockRejectedValue(
      new ApiError(400, "studio_invalid_document", "Some fields are invalid.", {
        a: "Too long.",
      }),
    );
    const { s } = open(save);
    s.run(title("x"));
    expect(await s.flush()).toBe(false);
    expect(s.getSnapshot()).toMatchObject({ save: "failed", problem: "Too long." });
    expect(s.dirty).toBe(true);
  });
});

describe("two windows", () => {
  const theirs = draft({ revision: 5, document: { ...document, title: "Theirs" } });
  const clash = async () => {
    const save = vi
      .fn(async (_id: string, revision: number, doc: StudioDocument) =>
        draft({ revision: revision + 1, document: doc }),
      )
      .mockRejectedValueOnce(conflict());
    const x = open(
      save,
      vi.fn(async () => theirs),
    );
    x.s.run(title("Mine"));
    await x.s.flush();
    return x;
  };
  it("stops and asks, sending nothing more until they choose", async () => {
    const { s, save } = await clash();
    expect(s.getSnapshot()).toMatchObject({ save: "conflict", document: { title: "Mine" } });
    s.run(title("Mine still"));
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(1);
  });
  it("keeps mine, on top of theirs", async () => {
    const { s, save } = await clash();
    s.choose("mine");
    await vi.advanceTimersByTimeAsync(0);
    expect(save.mock.calls[1].slice(1)).toMatchObject([5, { title: "Mine" }]);
    expect(s.getSnapshot().save).toBe("saved");
  });
  it("takes theirs, and mine is one step back", async () => {
    const { s } = await clash();
    s.choose("theirs");
    expect(s.getSnapshot()).toMatchObject({ save: "saved", document: { title: "Theirs" } });
    s.undo();
    expect(s.getSnapshot().document.title).toBe("Mine");
  });
});

describe("stepping back", () => {
  it("undoes typing as one, and other changes one by one", () => {
    const { s } = open();
    for (const t of ["H", "He", "Hey"]) s.run(title(t), "title");
    s.run((d) => ({ ...d, countdown_days: 9 }));
    s.undo();
    expect(s.getSnapshot().document).toMatchObject({ title: "Hey", countdown_days: 7 });
    s.undo();
    expect(s.getSnapshot()).toMatchObject({ document: { title: document.title }, canUndo: false });
    s.redo();
    s.redo();
    expect(s.getSnapshot()).toMatchObject({ document: { countdown_days: 9 }, canRedo: false });
  });
  it("remembers thirty", () => {
    const { s } = open();
    for (let i = 0; i < 40; i++) s.run(title(`${i}`));
    let steps = 0;
    for (; s.getSnapshot().canUndo; steps++) s.undo();
    expect(steps).toBe(30);
  });
});

describe("a chapter that opens while it is being edited", () => {
  const note = document.releases[0];
  const opened = draft({ opened: { releases: [note], blocks: [document.blocks[0]] } });
  it("goes back to how it was sent, and the rest of the work stays", async () => {
    const save = vi
      .fn(async (_id: string, revision: number, doc: StudioDocument) =>
        draft({ ...opened, revision: revision + 1, document: doc }),
      )
      .mockRejectedValueOnce(new ApiError(409, "studio_release_opened", "Opened."));
    const { s } = open(
      save,
      vi.fn(async () => opened),
    );
    s.run((d) => updateRelease(title("New title")(d), note.id, { local_date: "2027-02-09" }));
    await s.flush();
    await vi.advanceTimersByTimeAsync(1000);
    expect(s.getSnapshot()).toMatchObject({ save: "saved", document: { title: "New title" } });
    expect(s.getSnapshot().document.releases[0].local_date).toBe("2027-02-07");
    s.undo();
    expect(s.getSnapshot().document.releases[0]).toEqual(note);
  });
});
