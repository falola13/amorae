"use client";

import { useEffect, useSyncExternalStore } from "react";

import { useUI } from "@/lib/store/ui";

const noop = () => () => {};
const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as unknown as { standalone?: boolean }).standalone === true;
// iPadOS calls itself a Mac; the touch points give it away.
const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

// The browser offers its install prompt once, often before anyone reaches the
// install screen, so this is mounted once for the whole app (Providers).
export function useInstallPrompt() {
  const setPrompt = useUI((s) => s.setInstallPrompt);
  useEffect(() => {
    const offered = (raw: globalThis.Event) => {
      const e = raw as globalThis.Event & { prompt?: () => Promise<void> };
      e.preventDefault();
      setPrompt(async () => {
        await e.prompt?.();
        // Each offer works only once.
        setPrompt(null);
      });
    };
    const installed = () => setPrompt(null);
    window.addEventListener("beforeinstallprompt", offered);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("beforeinstallprompt", offered);
      window.removeEventListener("appinstalled", installed);
    };
  }, [setPrompt]);
}

// Standalone detection and the Android install prompt. iOS has no prompt API,
// so the install screen shows the Add to Home Screen steps there instead.
export function useInstall() {
  const standalone = useSyncExternalStore(noop, isStandalone, () => false);
  const ios = useSyncExternalStore(noop, isIOS, () => false);
  const prompt = useUI((s) => s.installPrompt);
  return { standalone, ios, prompt };
}
