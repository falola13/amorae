"use client";

import { useEffect, useRef, useState } from "react";

import { Icon } from "@/components/icons";
import { cx } from "@/components/ui/kit";
import s from "../renderer/studio.module.css";
import { designs, type Design } from "./catalog.mjs";
import { ASSET_ROOT } from "./collection";

/** A short sound that goes with a cover. Never by itself: only when they tap. */
export function OpeningCue({ design }: { design: Design }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const player = audio.current;
    const stop = () => {
      if (!player) return;
      player.pause();
      player.currentTime = 0;
    };
    const onVisibility = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", stop);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", stop);
    };
  }, []);
  const toggle = () => {
    const player = audio.current;
    if (!player) return;
    if (!player.paused) return player.pause();
    player.currentTime = 0;
    // A phone that won't play it leaves the button as it was.
    player.play().catch(() => setPlaying(false));
  };
  return (
    <div className="flex justify-center">
      <button
        type="button"
        onClick={toggle}
        className={cx(s.button, s.quiet, "!min-h-11 !px-4 !text-support")}
      >
        <Icon name="bell" size={18} />
        {playing ? "Stop the sound" : designs[design].sound}
      </button>
      <audio
        ref={audio}
        preload="none"
        src={`${ASSET_ROOT}/audio/${design}.mp3`}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
    </div>
  );
}
