"use client";

import { useEffect } from "react";

import { buttonClass } from "@/components/ui/kit";

// The service worker serves this page at the URL the user requested, so reload retries that exact page.
export function RetryLink() {
  // The connection coming back is the retry; nobody should have to notice and press.
  useEffect(() => {
    const again = () => window.location.reload();
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, []);
  return (
    <button
      type="button"
      className={buttonClass("primary")}
      onClick={() => window.location.reload()}
    >
      Try again
    </button>
  );
}
