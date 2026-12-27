"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * A notification tapped while the app is open: the worker (sw.js) asks the
 * page to go there, rather than reloading the whole app onto the address.
 */
export function OpenFromPush() {
  const router = useRouter();
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent<{ type?: string; path?: string }>) => {
      const { type, path } = event.data ?? {};
      if (type !== "open" || !path?.startsWith("/") || path.startsWith("//")) return;
      event.ports[0]?.postMessage("ok");
      if (path !== window.location.pathname + window.location.search) router.push(path);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [router]);
  return null;
}
