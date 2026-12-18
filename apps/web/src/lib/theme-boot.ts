/**
 * The theme's first paint, kept out of lib/theme.ts because that module is
 * client-only and the root layout (a server component) inlines this string.
 */
export const KEY = "amorae-theme";
export const DARK = "(prefers-color-scheme: dark)";

/** Runs in <head> before first paint (app/layout.tsx), so it is plain ES5. */
export const THEME_BOOT = `(function(){try{var c=localStorage.getItem("${KEY}")||"system";var d=c==="dark"||(c!=="light"&&matchMedia("${DARK}").matches);document.documentElement.setAttribute("data-theme",d?"dark":"light")}catch(e){document.documentElement.setAttribute("data-theme","light")}})()`;
