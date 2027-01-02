// Turns what is on the screen into an image, on the phone itself: the words
// stay real type until the last moment, and nothing is sent anywhere.

const WIDE = 360;
const TALL = 640;
const TIMES = 3;

const FONTS = ["manrope", "fraunces", "occasion", "newsreader", "atelier-caveat", "atelier-bebas"];

const dataUrl = async (url: string): Promise<string> => {
  if (url.startsWith("data:")) return url;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`could not read part of the flyer (${r.status})`);
  const blob = await r.blob();
  return new Promise((done, failed) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result as string);
    reader.onerror = () => failed(reader.error ?? new Error("could not read part of the flyer"));
    reader.readAsDataURL(blob);
  });
};

/** Every address in some CSS, swapped for the thing itself: an image may not fetch. */
async function inlined(css: string, base: string): Promise<string> {
  const found = [...new Set([...css.matchAll(/url\("?([^")]+)"?\)/g)].map((m) => m[1]))];
  let out = css;
  for (const url of found) {
    const data = await dataUrl(url.startsWith("data:") ? url : new URL(url, base).href);
    out = out
      .replaceAll(`url("${url}")`, `url("${data}")`)
      .replaceAll(`url(${url})`, `url("${data}")`);
  }
  return out;
}

const family = (names: string) => names.split(",")[0].trim().replace(/["']/g, "");

/** The artwork's own rules, and the typefaces the flyer is set in. */
async function stylesFor(node: HTMLElement): Promise<string> {
  const used = new Set(
    [node, ...node.querySelectorAll<HTMLElement>("*")].map((el) =>
      family(getComputedStyle(el).fontFamily),
    ),
  );
  const parts: Promise<string>[] = [];
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // Another site's, which is none of ours.
    }
    const base = sheet.href ?? document.baseURI;
    for (const rule of rules) {
      const wanted =
        rule instanceof CSSFontFaceRule
          ? used.has(family(rule.style.getPropertyValue("font-family")))
          : rule instanceof CSSStyleRule && rule.selectorText.includes(".at-");
      if (wanted) parts.push(inlined(rule.cssText, base));
    }
  }
  return (await Promise.all(parts)).join("\n");
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The flyer as a JPEG, 1080 by 1920. */
export async function pictureOf(node: HTMLElement): Promise<Blob> {
  await document.fonts.ready;
  const copy = node.cloneNode(true) as HTMLElement;
  const [css] = await Promise.all([
    stylesFor(node),
    ...[...copy.querySelectorAll("img")].map(async (img) => {
      img.setAttribute("src", await dataUrl(img.src));
    }),
  ]);
  const near = getComputedStyle(node.querySelector(".at-frame") ?? node);
  for (const f of FONTS)
    copy.style.setProperty(`--font-${f}`, near.getPropertyValue(`--font-${f}`));
  const style = document.createElement("style");
  style.textContent = `*{box-sizing:border-box}img{display:block}\n${css}`;
  // Last, so it isn’t counted as the first part of the flyer.
  copy.append(style);

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDE * TIMES}" height="${TALL * TIMES}" viewBox="0 0 ${WIDE} ${TALL}">` +
    `<foreignObject width="${WIDE}" height="${TALL}">${new XMLSerializer().serializeToString(copy)}</foreignObject></svg>`;
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();

  const canvas = document.createElement("canvas");
  canvas.width = WIDE * TIMES;
  canvas.height = TALL * TIMES;
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("no canvas to draw the flyer on");
  // iPhones report an image as ready before its type and pictures are in it,
  // and have them by the second drawing.
  for (let i = 0; i < 2; i++) {
    pen.fillStyle = "#ffffff";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (i === 0) await pause(250);
  }
  const jpeg = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.93));
  if (!jpeg) throw new Error("the flyer came out empty");
  return jpeg;
}
