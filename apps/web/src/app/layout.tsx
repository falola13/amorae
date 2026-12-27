import type { Metadata, Viewport } from "next";
import { Fraunces } from "next/font/google";
import localFont from "next/font/local";
import type { ReactNode } from "react";

import { OpenFromPush } from "@/components/pwa/open-from-push";
import { ServiceWorkerRegistrar } from "@/components/pwa/service-worker-registrar";
import { Providers } from "@/components/providers";
import { brand } from "@/lib/brand";
import { startupImages } from "@/lib/pwa/startup-images";
import { THEME_BOOT } from "@/lib/theme-boot";

import "./globals.css";

// Self-hosted so the offline PWA shell doesn't depend on a third-party font request.
const manrope = localFont({
  src: [{ path: "../fonts/manrope-latin-variable.woff2", weight: "200 800", style: "normal" }],
  variable: "--font-manrope",
  display: "swap",
});

// The text serif: headings and anything the couple wrote. Fraunces, with its
// SOFT axis for rounded terminals and opsz so each size gets its own cut.
// next/font downloads it at build time and serves it from this origin, so the
// offline PWA shell still needs no third-party request.
const fraunces = Fraunces({
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["SOFT", "opsz"],
  variable: "--font-fraunces",
  display: "swap",
});

// Only for an occasion's display type (the anniversary). Self-hosted like
// Manrope, so the day still looks like itself offline.
const occasionSerif = localFont({
  src: [
    {
      path: "../fonts/cormorant-garamond-latin-variable.woff2",
      weight: "300 700",
      style: "normal",
    },
    {
      path: "../fonts/cormorant-garamond-latin-italic-variable.woff2",
      weight: "300 700",
      style: "italic",
    },
  ],
  variable: "--font-occasion",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  applicationName: brand.name,
  title: { template: `%s · ${brand.name}`, default: brand.name },
  description: brand.description,
  icons: {
    icon: [
      { url: "/icons/favicon.ico", sizes: "48x48" },
      { url: "/icons/favicon.svg", type: "image/svg+xml" },
    ],
    // iOS rounds these itself, so they are square and opaque on purpose.
    apple: [
      { url: "/icons/apple-touch-icon.png", sizes: "180x180" },
      { url: "/icons/apple-touch-icon-167.png", sizes: "167x167" },
      { url: "/icons/apple-touch-icon-152.png", sizes: "152x152" },
      { url: "/icons/apple-touch-icon-120.png", sizes: "120x120" },
    ],
    other: [{ rel: "mask-icon", url: "/icons/safari-pinned-tab.svg", color: brand.colors.plum }],
  },
  appleWebApp: {
    capable: true,
    title: brand.name,
    statusBarStyle: "default",
    startupImage: startupImages,
  },
  other: { "apple-mobile-web-app-capable": "yes" },
  formatDetection: { telephone: false },
};

// Pinned to Frankfurt to stay next to the API (see app/api/v1/[...path]/route.ts).
export const preferredRegion = "fra1";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // Android shrinks the page for the keyboard instead of sliding it over the
  // bottom, so sheets and bottom buttons stay above it. iOS ignores this; see
  // useKeyboardInset for the other half.
  interactiveWidget: "resizes-content",
  // Per-scheme so the status bar/PWA chrome matches light vs dark.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: brand.colors.background },
    { media: "(prefers-color-scheme: dark)", color: brand.colors.backgroundDark },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${manrope.variable} ${fraunces.variable} ${occasionSerif.variable}`}
      // The theme script below sets data-theme before React hydrates.
      suppressHydrationWarning
    >
      <head>
        {/* Before first paint, so a night reader never sees a flash of day.
            Mirrors lib/theme.ts: the saved choice, else the phone's. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="flex min-h-dvh flex-col bg-bg font-sans text-ink antialiased">
        <Providers>{children}</Providers>
        <ServiceWorkerRegistrar />
        <OpenFromPush />
      </body>
    </html>
  );
}
