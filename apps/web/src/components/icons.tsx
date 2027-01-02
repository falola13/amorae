import type { SVGProps } from "react";

const PATHS: Record<string, string> = {
  home: "M3.5 10.5 12 3.5l8.5 7V19a1.5 1.5 0 0 1-1.5 1.5h-4.5v-6h-5v6H5A1.5 1.5 0 0 1 3.5 19z",
  together:
    "M4.64 16.25A8.5 8.5 0 0 1 12 3.5a3.5 3.5 0 0 1 0 7M19.36 7.75A8.5 8.5 0 0 1 12 20.5a3.5 3.5 0 0 1 0-7",
  book: "M12 7.5C10.5 5.8 8 5 3.5 5v13c4.5 0 7 .8 8.5 2.5 1.5-1.7 4-2.5 8.5-2.5V5C16 5 13.5 5.8 12 7.5zM12 7.5v13",
  clock: "M12 7.5V12l3 2",
  sliders: "M4 7h9M18 7h2M4 17h2M11 17h9",
  check: "M5 12.5l4.5 4.5L19 7.5",
  right: "M9.5 6l6 6-6 6",
  left: "M14.5 6l-6 6 6 6",
  down: "M12 5v14M6 13l6 6 6-6",
  plus: "M12 5v14M5 12h14",
  grip: "M9 6.5h.01M15 6.5h.01M9 12h.01M15 12h.01M9 17.5h.01M15 17.5h.01",
  more: "",
  bell: "M6 9.5a6 6 0 0 1 12 0c0 5.5 2 7 2 7H4s2-1.5 2-7zM10 19.5a2 2 0 0 0 4 0",
  share:
    "M12 3.5v11M8 7.5l4-4 4 4M7.5 11H6a1.5 1.5 0 0 0-1.5 1.5v6A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5v-6A1.5 1.5 0 0 0 18 11h-1.5",
  addsq: "M12 8.5v7M8.5 12h7",
  offline:
    "M4 4l16 16M8.5 16a5 5 0 0 1 5.5-1M5.5 12.5a9 9 0 0 1 4-2.3M14 10.1a9 9 0 0 1 4.5 2.4M2.5 9a13.5 13.5 0 0 1 3.7-2.5M10.5 5.1A13.5 13.5 0 0 1 21.5 9M12 19.5h.01",
  sync: "M19.5 11a7.5 7.5 0 0 0-13.7-3.5M4.5 4.5v3.5H8M4.5 13a7.5 7.5 0 0 0 13.7 3.5M19.5 19.5V16H16",
  undo: "M8.5 5l-4 4 4 4M4.5 9H14a5.5 5.5 0 0 1 0 11h-3",
  redo: "M15.5 5l4 4-4 4M19.5 9H10a5.5 5.5 0 0 0 0 11h3",
  copy: "M15 5.5V5A1.5 1.5 0 0 0 13.5 3.5H5A1.5 1.5 0 0 0 3.5 5v8.5A1.5 1.5 0 0 0 5 15h.5",
  x: "M6.5 6.5l11 11M17.5 6.5l-11 11",
  user: "M4.5 20a7.5 7.5 0 0 1 15 0",
  users: "M2.5 19.5a6.5 6.5 0 0 1 13 0M17.5 15.2a4.5 4.5 0 0 1 4 4.3",
  globe: "M3.5 12h17M12 3.5c3 3 3 14 0 17M12 3.5c-3 3-3 14 0 17",
  lock: "M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5",
  logout: "M9.5 4H6.5A1.5 1.5 0 0 0 5 5.5v13A1.5 1.5 0 0 0 6.5 20h3M15 8l4 4-4 4M19 12H10",
  trash: "M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7",
  pencil: "M4.5 19.5l1-4L16 5l3 3L8.5 18.5z",
  moon: "M19.5 14.5A8 8 0 1 1 9.5 4.5a6.5 6.5 0 0 0 10 10z",
  alert: "M12 8v4.5M12 16h.01",
  phone: "M11 18h2",
  calendar: "M4 10h16M8.5 3.5v3M15.5 3.5v3",
  pin: "M12 21s6.5-5.6 6.5-10.5a6.5 6.5 0 0 0-13 0C5.5 15.4 12 21 12 21z",
  target: "M12 12h.01",
  flag: "M6 21V4M6 4.5h11.5l-2.5 4 2.5 4H6",
  image: "M4 16l4.5-4.5 4 4 2.5-2.5 5 5",
  note: "M5 4.5h14A1.5 1.5 0 0 1 20.5 6v9a1.5 1.5 0 0 1-1.5 1.5h-8L7 20v-3.5H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5z",
  bookmark: "M7 4h10v16.5l-5-4-5 4z",
  letter: "M4 7.5l8 5.5 8-5.5",
  heart:
    "M12 19.5C6.5 15.8 4 12.4 4 9.3 4 6.7 6.1 4.5 8.6 4.5c1.5 0 2.8.8 3.4 2 .6-1.2 1.9-2 3.4-2C17.9 4.5 20 6.7 20 9.3c0 3.1-2.5 6.5-8 10.2z",
  cake: "M4 20.5h16M5 20.5v-5.5a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v5.5M8 14v-2.2c0-.7.5-1.3 1-1.8.5.5 1 1.1 1 1.8V14M14 14v-2.2c0-.7.5-1.3 1-1.8.5.5 1 1.1 1 1.8V14M12 8.5V6",
  gift: "M12 6v14.5M9 6c-1.4 0-3-1.1-3-2.5S7.4 1.5 9 1.5c1.8 0 2.7 2.2 3 4.3.3-2.1 1.2-4.3 3-4.3 1.6 0 3 1.1 3 2.5S16.8 6 15 6",
};

const EXTRA: Record<string, React.ReactNode> = {
  clock: <circle cx="12" cy="12" r="8.5" />,
  sliders: (
    <>
      <circle cx="15.5" cy="7" r="2.5" />
      <circle cx="8.5" cy="17" r="2.5" />
    </>
  ),
  addsq: <rect x="4" y="4" width="16" height="16" rx="4" />,
  copy: <rect x="9" y="9" width="11" height="11" rx="2.5" />,
  // Drawn as dots, not points: at the usual stroke a point all but vanishes.
  more: (
    <g fill="currentColor" stroke="none">
      <circle cx="5.5" cy="12" r="1.6" />
      <circle cx="12" cy="12" r="1.6" />
      <circle cx="18.5" cy="12" r="1.6" />
    </g>
  ),
  user: <circle cx="12" cy="8.5" r="3.75" />,
  users: (
    <>
      <circle cx="9" cy="9" r="3.25" />
      <circle cx="17" cy="10" r="2.75" />
    </>
  ),
  globe: <circle cx="12" cy="12" r="8.5" />,
  lock: <rect x="5" y="10.5" width="14" height="10" rx="2.5" />,
  alert: <circle cx="12" cy="12" r="8.5" />,
  phone: <rect x="7" y="3" width="10" height="18" rx="2.5" />,
  calendar: <rect x="4" y="5" width="16" height="15" rx="2.5" />,
  pin: <circle cx="12" cy="10.5" r="2.25" />,
  target: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
    </>
  ),
  image: (
    <>
      <rect x="4" y="5" width="16" height="14" rx="2.5" />
      <circle cx="15" cy="9.5" r="1.25" />
    </>
  ),
  cake: <circle cx="12" cy="5" r="1" />,
  letter: <rect x="3.5" y="5.5" width="17" height="13" rx="2" />,
  gift: (
    <>
      <rect x="4" y="6" width="16" height="3.5" rx="1" />
      <rect x="4" y="9.5" width="16" height="11" rx="1.5" />
    </>
  ),
};

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = 24,
  strokeWidth = 1.6,
  className,
  ...rest
}: { name: IconName; size?: number; strokeWidth?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className ?? ""}`}
      {...rest}
    >
      {EXTRA[name]}
      <path d={PATHS[name]} />
    </svg>
  );
}

// Split so AnimatedMark can draw each arc separately.
const [ARC_A, ARC_B] = PATHS.together.split(/(?=M19\.36)/);

const markStroke = (size: number) =>
  size >= 96 ? 1.5 : size >= 48 ? 1.7 : size >= 32 ? 2 : size >= 24 ? 2.2 : 2.6;

export function Mark({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={markStroke(size)}
      strokeLinecap="round"
      className={`shrink-0 ${className ?? ""}`}
    >
      <path d={PATHS.together} />
    </svg>
  );
}

/** The menu's middle button: a ring and the thread through it, drawn like a pen stroke. */
export function ThreadMark({ size = 30 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="currentColor"
      className="shrink-0"
    >
      <path d="M13.65 5.4A6.3 6.8 14 1 1 10.35 18.6A6.3 6.8 14 1 1 13.65 5.4ZM14.15 6.67A3.7 5.75 22 1 0 9.85 17.33A3.7 5.75 22 1 0 14.15 6.67Z" />
      <path d="M17 2.6C18.2 2 19.9 1.8 20.8 2.1C21.7 4.6 20.7 6.8 18.6 8.3C16.4 9.9 14.2 10.9 12 12.5C10.4 13.6 9 14.8 8 15.9C6.7 17.2 6.1 18.9 7 21.4C5.8 22 4.1 22.2 3.2 21.9C2.3 19.4 3.3 17.2 5.4 15.7C7.6 14.1 9.8 13.1 12 11.5C13.6 10.4 15 9.2 16 8.1C17.3 6.8 17.9 5.1 17 2.6Z" />
    </svg>
  );
}

/**
 * pathLength="1" normalises each arc so one dash-offset animates either. The
 * finished state is the base style, so `prefers-reduced-motion` just shows it.
 */
export function AnimatedMark({ size = 56, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={markStroke(size)}
      strokeLinecap="round"
      className={`shrink-0 animate-splash-mark ${className ?? ""}`}
    >
      <path d={ARC_A} pathLength={1} strokeDasharray={1} className="animate-splash-arc-a" />
      <path d={ARC_B} pathLength={1} strokeDasharray={1} className="animate-splash-arc-b" />
    </svg>
  );
}
