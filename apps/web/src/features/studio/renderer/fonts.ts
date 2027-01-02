import localFont from "next/font/local";

// The book serif, only loaded where a Studio design is drawn. The other two
// faces a design may use are already the app's own (app/layout.tsx).
export const newsreader = localFont({
  src: [
    { path: "../../../fonts/newsreader-latin-variable.woff2", weight: "200 800", style: "normal" },
    {
      path: "../../../fonts/newsreader-latin-italic-variable.woff2",
      weight: "200 800",
      style: "italic",
    },
  ],
  variable: "--font-newsreader",
  display: "swap",
  preload: false,
});

export const caveat = localFont({
  src: "../../../fonts/Caveat_400Regular.ttf",
  variable: "--font-atelier-caveat",
  display: "swap",
  preload: false,
});

export const bebas = localFont({
  src: "../../../fonts/BebasNeue_400Regular.ttf",
  variable: "--font-atelier-bebas",
  display: "swap",
  preload: false,
});

const SERIF = 'Georgia, "Times New Roman", serif';
export const FACES = {
  caveat: "var(--font-atelier-caveat), cursive",
  bebas: "var(--font-atelier-bebas), Impact, sans-serif",
  fraunces: `var(--font-fraunces), ${SERIF}`,
  cormorant: `var(--font-occasion), ${SERIF}`,
  newsreader: `var(--font-newsreader), ${SERIF}`,
  manrope: "var(--font-manrope), system-ui, sans-serif",
} as const;
