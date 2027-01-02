"use client";

import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";

import { Main } from "@/components/layout/screen";
import {
  Button,
  EmptyState,
  Field,
  LinkButton,
  Para,
  Row,
  Sheet,
  Skeleton,
  Title,
  TopBar,
} from "@/components/ui/kit";
import { inPage, QueryState } from "@/components/ui/query-state";
import { useGoBack } from "@/lib/hooks/use-go-back";
import { readableMessage } from "@/lib/query/client";
import { keys } from "@/lib/query/keys";
import { routes } from "@/lib/routes";
import { notify } from "@/lib/store/toast";
import { studioApi } from "../api";
import type { Kind } from "../blocks/content";
import { Sample } from "../editor/look-controls";
import { DESIGN_KINDS } from "../editor/look-panel";
import { KIND_NAMES, LAYOUT_NAMES } from "../editor/words";
import { useDesigns, useRemoveDesign, useSaveDesign } from "../hooks";
import { lookOf } from "../renderer/look";
import type { DesignSummary, SavedDesign } from "../schemas";

export function DesignsScreen() {
  const designs = useDesigns();
  const { bar } = useGoBack(routes.studio);
  const [open, setOpen] = useState<DesignSummary | null>(null);
  return (
    <>
      <TopBar {...bar} />
      <QueryState queries={[designs]} frame={inPage}>
        {(all) => (
          <Main className="pb-16">
            <Title>My designs</Title>
            <Para size="support" className="mt-2">
              Looks to use again. They never hold your words, photos or dates.
            </Para>
            {all.length === 0 ? (
              <div className="pt-8">
                <EmptyState
                  ghost="frames"
                  title="None saved yet"
                  text="While you’re making something, open Design and choose “Save this design”."
                  cta={
                    <LinkButton variant="secondary" href={routes.studio}>
                      Back to Studio
                    </LinkButton>
                  }
                />
              </div>
            ) : (
              <div className="pebble mt-6 px-[18px] py-1">
                {all.map((d, i) => (
                  <Row
                    key={d.id}
                    title={d.name}
                    sub={DESIGN_KINDS[d.kind]}
                    onClick={() => setOpen(d)}
                    last={i === all.length - 1}
                  />
                ))}
              </div>
            )}
          </Main>
        )}
      </QueryState>
      {open && <DesignSheet of={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function DesignSheet({ of, onClose }: { of: DesignSummary; onClose: () => void }) {
  const id = useId();
  const design = useQuery({
    queryKey: [...keys.studioDesigns, "one", of.id, of.revision],
    queryFn: () => studioApi.design(of.id),
  });
  return (
    <Sheet open title={of.name} onClose={onClose} labelledBy={id}>
      <QueryState queries={[design]} loading={<Skeleton lines={4} />}>
        {(saved) => <DesignForm saved={saved} onClose={onClose} />}
      </QueryState>
    </Sheet>
  );
}

function DesignForm({ saved, onClose }: { saved: SavedDesign; onClose: () => void }) {
  const save = useSaveDesign();
  const remove = useRemoveDesign();
  const [name, setName] = useState(saved.name);
  const [asking, setAsking] = useState(false);
  const { design } = saved;
  const done = (words: string) => ({
    onSuccess: () => {
      notify(words);
      onClose();
    },
    onError: (e: unknown) => notify(readableMessage(e)),
  });
  return (
    <>
      <div inert className="h-36 overflow-hidden rounded-[14px] ring-1 ring-inset ring-line">
        <Sample
          look={lookOf(design.theme)}
          title="For you"
          line="Your words would be set like this."
        />
      </div>
      {design.patterns.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-support text-stone">
          {design.patterns.map((p, i) => (
            <li key={i}>
              {LAYOUT_NAMES[p.layout].name}:{" "}
              {p.slots.map((s) => KIND_NAMES[s.kind as Kind]?.name ?? "Something").join(", ")}
            </li>
          ))}
        </ul>
      )}
      <Field
        label="Name"
        name="design-name"
        value={name}
        maxLength={80}
        onChange={(e) => setName(e.target.value)}
      />
      {asking ? (
        <div className="flex flex-col gap-1">
          <Para size="support">
            Anything you already made with it stays exactly as it is. This only removes it from your
            list.
          </Para>
          <Button
            variant="danger"
            loading={remove.isPending}
            onClick={() =>
              remove.mutate({ id: saved.id, revision: saved.revision }, done("Deleted"))
            }
          >
            Delete it
          </Button>
          <Button variant="text" onClick={() => setAsking(false)}>
            Keep it
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <Button
            loading={save.isPending}
            disabled={!name.trim() || name.trim() === saved.name}
            onClick={() =>
              save.mutate(
                { id: saved.id, revision: saved.revision, name: name.trim(), design },
                done("Renamed"),
              )
            }
          >
            Save the name
          </Button>
          <Button variant="text" onClick={() => setAsking(true)}>
            Delete
          </Button>
        </div>
      )}
    </>
  );
}
