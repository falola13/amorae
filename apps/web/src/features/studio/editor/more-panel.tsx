"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { SettingRow } from "@/components/ui/kit";
import { useReplace } from "@/lib/hooks/use-go-back";
import { routes } from "@/lib/routes";
import { notify } from "@/lib/store/toast";
import { useEditing } from "./context";
import { DeleteSheet, DuplicateSheet, StopSheet } from "./copies";
import { Frame } from "./frame";

export function MorePanel() {
  const { session, snap, doc, show, partner } = useEditing();
  const router = useRouter();
  const replace = useReplace();
  const [asking, setAsking] = useState<"copy" | "stop" | "delete" | null>(null);
  const { draft } = snap;
  const scheduled = draft.state === "published";
  /** All three work on the saved copy. */
  const ask = async (what: "copy" | "stop") => {
    if (await session.flush()) setAsking(what);
    else notify("Your last changes haven’t saved yet. Try again in a moment.");
  };
  return (
    <Frame title="More">
      <div className="-mt-2 flex flex-col">
        <SettingRow
          icon="calendar"
          label="Title and dates"
          onClick={() => show({ on: "details" })}
        />
        <SettingRow
          icon="pin"
          label="Calendar event"
          value={draft.source ? "Linked" : undefined}
          onClick={() => show({ on: "event" })}
        />
        {draft.state === "draft" && (
          <SettingRow
            icon="pencil"
            label="Go step by step"
            onClick={() => void session.flush().then(() => replace(routes.studioMake(draft.id)))}
          />
        )}
        <SettingRow icon="clock" label="Saved versions" onClick={() => show({ on: "versions" })} />
        <SettingRow
          icon="copy"
          label="Use it again for another day"
          onClick={() => void ask("copy")}
        />
        {scheduled && (
          <SettingRow
            icon="x"
            label="Stop what hasn’t opened"
            chevron={false}
            onClick={() => void ask("stop")}
          />
        )}
        {!draft.discovered && (
          <SettingRow
            icon="trash"
            label="Delete"
            tone="red"
            chevron={false}
            last
            onClick={() => setAsking("delete")}
          />
        )}
      </div>
      {asking === "copy" && (
        <DuplicateSheet
          from={{
            id: draft.id,
            title: doc.title,
            date: doc.event_date,
            timezone: doc.timezone,
          }}
          onClose={() => setAsking(null)}
          onDone={(d) => router.push(routes.studioMake(d.id))}
        />
      )}
      {asking === "stop" && (
        <StopSheet
          id={draft.id}
          revision={draft.revision}
          discovered={draft.discovered}
          partner={partner}
          onClose={() => setAsking(null)}
          onDone={(d) => {
            session.accept(d);
            setAsking(null);
            notify("Stopped. Nothing more will open.");
          }}
        />
      )}
      {asking === "delete" && (
        <DeleteSheet
          id={draft.id}
          title={doc.title}
          scheduled={scheduled}
          onClose={() => setAsking(null)}
          onDone={() => {
            session.stop();
            replace(routes.studio);
          }}
        />
      )}
    </Frame>
  );
}
