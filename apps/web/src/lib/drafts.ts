// Unsent writing kept on this device, so a phone locking or the OS
// reclaiming a backgrounded PWA doesn't take a half-written prayer with it.
// Storage can be missing or refuse (private mode, full), so every call is
// best-effort: a draft that can't be kept is the old behaviour, not an error.

export const DRAFT_PREFIX = "amorae:draft:";
/** Studio surprises this phone has announced, by ID. Goes at sign-out too. */
export const ANNOUNCED_PREFIX = "amorae:announced:";

/** Cards this person has closed for good on this phone. Goes at sign-out too. */
const CLOSED = "closed:";
export const isClosed = (card: string) => readDraft<boolean>(CLOSED + card) === true;
export const closeCard = (card: string) => writeDraft(CLOSED + card, true);

export function readDraft<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(DRAFT_PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeDraft(key: string, value: unknown): void {
  try {
    localStorage.setItem(DRAFT_PREFIX + key, JSON.stringify(value));
  } catch {
    // Best-effort; see above.
  }
}

export function clearDraft(key: string): void {
  try {
    localStorage.removeItem(DRAFT_PREFIX + key);
  } catch {
    // Best-effort; see above.
  }
}
