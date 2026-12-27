"use client";

import { usePathname } from "next/navigation";

import { cx } from "@/components/ui/cx";
import { useSeason } from "./hooks";

/* ---------- Christmas, on the page itself ----------
   One photographed arrangement, shot from above: a fir branch reaching in
   from the top right as if from a larger arrangement just out of frame, a
   burgundy satin bow, and one brushed champagne-gold bauble. Light from the
   upper left, shadows down and to the right. A day frame on ivory paper and
   a night frame on aubergine-black, each composed twice: tall for a phone,
   wide for a tablet or a desk (public/season, ~40 KB each).

   Each screen gets the part that suits it:
     hero    welcome and sign-in: the whole arrangement; on a wide screen it
             fills the window and the form sits in the empty paper beside it.
             On a phone only welcome has room for it; the forms get the tip
     corner  Home: the branch and bauble over the greeting, faded out before
             the first card
     sprig   Together and Settings: just the tip of the branch in the corner
   Screens deeper in get none; neither do legal pages, sheets and the tab bar.

   The art is CSS backgrounds (globals.css, .season-art), not <img>, so the
   browser only fetches the one frame the theme and screen width call for.
   Edges are masked into the page rather than cut, so the paper of the photo
   and the paper of the app meet without a seam. Only one thing moves: now
   and then a glint crosses the bauble. */

type Variant = "hero" | "corner" | "sprig";

// The tabs with that corner free: Prayers needs the whole line for its title,
// and Our story has its buttons there. Not the
// screens deeper in: there the top right corner holds Save, Send and Done, and
// nothing may lie under those.
const TAB_ROOTS = ["/together", "/settings"];

function variantFor(path: string): Variant | null {
  if (path.startsWith("/terms") || path.startsWith("/privacy") || path.startsWith("/legal"))
    return null;
  if (
    path.startsWith("/welcome") ||
    path.startsWith("/login") ||
    path.startsWith("/signup") ||
    path.startsWith("/register") ||
    path.startsWith("/forgot") ||
    path.startsWith("/reset")
  )
    return "hero";
  if (path === "/" || path.startsWith("/onboarding") || path.startsWith("/pair")) return "corner";
  return TAB_ROOTS.includes(path) ? "sprig" : null;
}

/**
 * Mounted once in Screen, behind everything on it (a negative layer of the
 * screen's own stacking context). Christmas only: Advent through Epiphany.
 * Off when the couple turns seasonal touches off.
 */
export function SeasonBackdrop() {
  const season = useSeason();
  const path = usePathname();
  if (!season || (season.kind !== "advent" && season.kind !== "christmastide")) return null;
  const v = variantFor(path);
  if (!v) return null;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 overflow-hidden md:overflow-visible"
    >
      <div
        className={cx(
          "season-art",
          `season-art--${v}`,
          v === "hero" && path !== "/welcome" && "season-art--form",
        )}
      >
        {/* The bauble's highlight, placed on the bauble in the tall frame. */}
        <span className="season-art__glint" />
      </div>
    </div>
  );
}
