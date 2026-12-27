// Unsent writing kept on this device, so a phone locking or the OS
// reclaiming a backgrounded PWA doesn't take a half-written prayer with it.
// Storage can be missing or refuse (private mode, full), so every call is
// best-effort: a draft that can't be kept is the old behaviour, not an error.

export const DRAFT_PREFIX = "amorae:draft:";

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
