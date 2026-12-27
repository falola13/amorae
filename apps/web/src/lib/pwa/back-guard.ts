"use client";

/**
 * Lets the phone's Back (Android's button, iOS's edge swipe) close whatever is
 * open over the page instead of leaving the page. Opening something puts one
 * extra entry on the history, a guard, for the same address; Back then lands
 * on the page's own entry and closes the thing on top.
 *
 * Closed any other way, the guard is taken off again a moment later. Not at
 * once: closing is often followed straight away by going somewhere, and
 * stepping back mid-navigation would undo it. If that happens the guard stays
 * underneath and is removed when someone comes back to it.
 */

const MARK = "amoraeGuard";
const SETTLE_MS = 400;

type Close = () => void;

const open: Close[] = [];
let listening = false;
/** Whether the entry we are on is a guard, as of the last move. */
let guarded = false;
/** The address the guard was put over. */
let page = "";
/** The step back under way is ours, not theirs. */
let stepping = false;
/** What to do once the guard is off, when leaving from under something open. */
let exit: (() => void) | null = null;
let timer: number | undefined;

const onGuard = () => Boolean((window.history.state as Record<string, unknown> | null)?.[MARK]);

function put() {
  if (!onGuard()) {
    // The page's own entry must not restore an old scroll position when the
    // guard comes off: nobody left the page.
    window.history.scrollRestoration = "manual";
    window.history.pushState({ ...window.history.state, [MARK]: true }, "");
    window.history.scrollRestoration = "auto";
  }
  guarded = true;
  page = window.location.href;
}

function settle() {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    if (open.length > 0 || !onGuard()) return;
    stepping = true;
    window.history.back();
  }, SETTLE_MS);
}

function onPop(event: PopStateEvent) {
  const was = guarded;
  const ours = stepping;
  guarded = onGuard();
  stepping = false;

  if (guarded) {
    // Back on a page that was left with its guard still on.
    page = window.location.href;
    if (open.length === 0) settle();
    return;
  }
  if (!was || window.location.href !== page) return;

  // From the guard to the page itself. Nothing about the page changed, so the
  // router isn't told: hearing of it would cancel a navigation under way.
  event.stopImmediatePropagation();
  // Later, because the browser reads it to restore the scroll after this event.
  window.setTimeout(() => {
    if (!onGuard()) window.history.scrollRestoration = "auto";
  }, 100);
  if (exit) {
    const go = exit;
    exit = null;
    go();
    return;
  }
  if (ours) {
    // Something may have opened while the step back was on its way.
    if (open.length > 0) put();
    return;
  }
  const top = open.at(-1);
  if (!top) {
    // Pressed before the guard was off: they meant to leave the page.
    window.history.back();
    return;
  }
  top();
  // It may have asked "discard?" instead of closing, or been one of two.
  window.setTimeout(() => {
    if (open.length > 0) put();
  }, 60);
}

/**
 * Leaves the page on purpose, through `go`, from a button in something that is
 * open over it. Takes the guard off first, or a step back would only reach the
 * page itself, and a replaced address would leave the page sitting underneath.
 */
export function leavePage(go: () => void) {
  window.clearTimeout(timer);
  if (!onGuard()) {
    go();
    return;
  }
  exit = go;
  if (!stepping) window.history.back();
}

/** Closes via `close` on Back until the returned function is called. */
export function closeOnBack(close: Close): () => void {
  if (!listening) {
    listening = true;
    // Capture, to run before the router's own listener.
    window.addEventListener("popstate", onPop, { capture: true });
  }
  window.clearTimeout(timer);
  open.push(close);
  put();
  return () => {
    const at = open.lastIndexOf(close);
    if (at >= 0) open.splice(at, 1);
    if (open.length === 0) settle();
  };
}
