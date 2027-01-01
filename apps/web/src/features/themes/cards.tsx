"use client";

import Link from "next/link";

import { Micro, Row } from "@/components/ui/kit";
import { routes } from "@/lib/routes";
import { activeTheme, newsLine } from "./derive";
import { useThemes } from "./hooks";

/**
 * Home: the year's theme, all year. The words stand beside the picture, never
 * on it. Nothing in a year that has no theme; the earlier ones are in the archive.
 */
export function ThemeHomeCard({ partner, todayIso }: { partner: string; todayIso: string }) {
  const theme = activeTheme(useThemes().data);
  if (!theme) return null;
  const detail = theme.artwork.card_url;
  const news = newsLine(theme.latest, partner, todayIso);
  return (
    <Link
      href={routes.theme(theme.year)}
      className="press pebble mt-6 flex min-h-[184px] overflow-hidden text-ink no-underline"
    >
      <span className="flex min-w-0 grow basis-0 flex-col justify-between gap-4 py-5 pl-[22px] pr-4">
        <span className="flex flex-col">
          <Micro>Our Season {theme.year}</Micro>
          <span className="mt-2 font-text text-[27px] font-[450] leading-[1.08] tracking-[-0.02em]">
            {theme.title}
          </span>
          <span className="mt-2 text-support text-stone">{theme.scripture.reference}</span>
        </span>
        <span className="text-[15px] font-semibold leading-[1.3] text-plum">
          {news ?? "Declare, pray, remember"}
        </span>
      </span>
      <span className="relative w-[43%] shrink-0">
        {/* eslint-disable-next-line @next/next/no-img-element -- already sized for this card */}
        <img
          src={detail ?? theme.artwork.url}
          alt=""
          className={`absolute inset-0 h-full w-full ${detail ? "object-cover" : "object-contain p-3"}`}
        />
      </span>
    </Link>
  );
}

/** Our story: the way to the themes, whatever the year, so an old one is never lost. */
export function ThemeShelf() {
  const themes = useThemes().data;
  if (!themes || themes.length === 0) return null;
  const now = activeTheme(themes);
  return (
    <section className="pebble mt-3 px-[18px] py-1">
      <Row
        icon="book"
        title="Our Season"
        sub={now ? `${now.year}: ${now.title}` : "The themes of the years behind you."}
        href={now ? routes.theme(now.year) : routes.themes}
        last
      />
    </section>
  );
}
