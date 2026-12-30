"use client";

import { useState } from "react";

import { Micro, Para, Row } from "@/components/ui/kit";
import { LetterPaper, PastLetters, SealedEnvelope } from "@/features/anniversary/sections";
import { SealRevealOnTop, SealedLetter } from "@/features/birthday/film";
import type { Couple, NewYear } from "@/lib/api/types";
import { longDate } from "@/lib/dates";
import { routes } from "@/lib/routes";
import { letterRead, markLetterRead, opensWhen } from "./derive";

/**
 * The letters for a new year: theirs behind its seal until the day, mine to
 * write or change, and the ones from years gone by. The seal is the server's;
 * a letter that is not open is simply not here.
 */
export function NewYearLetters({ n, couple }: { n: NewYear; couple: Couple }) {
  const me = couple.me.display_name.split(" ")[0];
  const partner = couple.partner?.display_name.split(" ")[0] ?? "your partner";
  const nameOf = (id: string) => (id === couple.me.id ? me : partner);
  const s = n.season;
  const open = s?.days_until === 0;
  // A letter already read on this phone is shown as it was left: out of its envelope.
  const [opened, setOpened] = useState(() => letterRead(n.theirs?.id));
  // The first opening is an occasion: the wax breaks and the letter comes out.
  const [revealing, setRevealing] = useState(false);
  const paper = n.theirs ? (
    <LetterPaper letter={n.theirs} from={partner} to={me} tone="birthday" />
  ) : null;
  const close = () => setRevealing(false);

  return (
    <>
      <header className="pt-3">
        <Micro>New Year letters</Micro>
        <h1 className="m-0 mt-2 font-text text-display">
          {s ? `For ${s.year}` : "A letter each, every new year"}
        </h1>
        <Para className="mt-1.5">
          {!s
            ? "Written in the last days of December and opened on 1 January. The next ones can be written from 26 December."
            : open
              ? `Open since 1 January. One can still be written or put right until ${longDate(s.until)}.`
              : `A letter each for the year ahead. Both stay sealed until ${opensWhen(s)}.`}
        </Para>
      </header>

      {s ? (
        <div className="mt-8 flex flex-col gap-4">
          {n.theirs ? (
            opened ? (
              paper
            ) : (
              <SealedLetter
                title={`To ${me}, for ${s.year}`}
                note="Tap to break the seal"
                onOpen={() => {
                  if (n.theirs) markLetterRead(n.theirs.id);
                  setOpened(true);
                  setRevealing(true);
                }}
              />
            )
          ) : n.theirs_sealed ? (
            <SealedEnvelope tone="birthday" from={partner} note={`Opens ${opensWhen(s)}`} />
          ) : (
            <Para size="support" className="text-center">
              {open
                ? `If ${partner} writes you one, it will be here.`
                : `If ${partner} writes you one, it will wait here, sealed.`}
            </Para>
          )}

          <section className="pebble px-[18px] py-1">
            {n.mine ? (
              <Row
                icon="letter"
                title={`Your letter to ${partner}`}
                sub={
                  open
                    ? `${partner} can read it now · tap to change it`
                    : `Sealed until ${opensWhen(s)} · tap to change it`
                }
                href={routes.newYearLetter}
                last
              />
            ) : (
              <Row
                icon="pencil"
                title={`Write ${partner} a letter`}
                sub={
                  open
                    ? "They can read it as soon as you keep it."
                    : `Kept sealed until ${opensWhen(s)}.`
                }
                href={routes.newYearLetter}
                last
              />
            )}
          </section>
        </div>
      ) : null}

      {revealing && paper ? (
        <SealRevealOnTop
          label={`A letter from ${partner}`}
          onClose={close}
          action={{ label: "Keep it", onClick: close }}
        >
          {paper}
        </SealRevealOnTop>
      ) : null}

      <PastLetters
        letters={n.past}
        nameOf={nameOf}
        className="mt-12"
        heading={
          <h2 className="m-0 mb-3 font-text text-[20px] font-[500] tracking-[-0.01em]">
            {s ? "From other years" : "Your letters"}
          </h2>
        }
      />
    </>
  );
}
