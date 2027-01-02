import { designs, styleOf } from "./catalog.mjs";

// A renderer factory shared by React and the offline gallery. Only one scene enters this
// function. Never supply the author document to the recipient surface.
export function artwork(h, style, scene, asset, animated = false) {
  const { key, heading, motion, scale, card } = styleOf(style);
  const { kind } = scene;
  const plate = designs[key];
  const box = (cls, ...kids) => h("div", { className: "at-" + cls }, ...kids);
  const img = (name, cls) =>
    h("img", { className: "at-" + cls, alt: "", src: asset("art/" + name), draggable: false });
  const photo = scene.photo
    ? h("img", {
        className: "at-photo",
        src: scene.photo.src,
        alt: scene.photo.alt,
        draggable: false,
        ...(scene.photo.css && { style: scene.photo.css }),
      })
    : img(plate.art, "photo");
  const medallion = () =>
    img({ print: "post", tide: "tidal", bloom: "sprig", orbit: "orbits" }[key] + ".svg", "mark");
  const title = () => {
    // Still to be written, or a picture that says it all.
    if (!scene.title.trim()) return "";
    const lines = scene.title.split("\n");
    return h(
      "h2",
      { className: "at-title", dir: "auto" },
      ...lines.map((line, i) => h("span", { key: i }, line)),
    );
  };
  // Every line as wide as the page, so short words come out enormous.
  const poster = () =>
    scene.title.trim() &&
    h(
      "h2",
      { className: "at-title", dir: "auto" },
      ...posterLines(scene.title).flatMap((line, i) => [
        h("span", { key: i, style: { "--n": Math.max(3, [...line].length) } }, line),
        " ",
      ]),
    );
  const kicker = () => box("kicker", scene.eyebrow);
  const stamp = () => box("stamp", img("tower.jpg", "stampImage"), medallion());
  const border = () => box("border");
  // Pattern, or their photo in its place. The arrangement is all in the CSS.
  const pane = () => box("pane", ...(scene.photo ? [photo] : []));
  const cover = {
    bloom: () => [photo, border(), kicker(), box("heading", title(), medallion())],
    print: () => [
      box("postal", kicker(), stamp()),
      box("printPhoto", photo),
      box("heading", title()),
      box("airmail"),
    ],
    tide: () => [photo, box("heading", title()), box("coast", medallion(), kicker())],
    orbit: () => [photo, medallion(), kicker(), box("heading", title())],
    snap: () => [photo, box("heading", title()), kicker()],
    party: () => [
      ...(scene.photo ? [box("band", photo)] : []),
      box("heading", poster()),
      box("sticker", kicker()),
    ],
    ribbon: () => [
      img(plate.art, "photo"),
      ...(scene.photo ? [box("keepsake", photo)] : []),
      box("heading", title()),
      kicker(),
    ],
    candle: () => [photo, kicker(), box("heading", title())],
    made: () => [
      pane(),
      box("plate", box("heading", card.layout === "poster" ? poster() : title()), kicker()),
    ],
  };
  const letter = () => {
    const ornaments = {
      bloom: () => [medallion()],
      print: () => [img("seine.jpg", "panorama")],
      tide: () => [img(plate.art, "panorama")],
      orbit: () => [box("star", "✧")],
      snap: () => [],
      party: () => [],
      ribbon: () => [],
      candle: () => [img(plate.art, "panorama")],
      made: () => [box("pane")],
    };
    return [
      h(
        "div",
        { className: "at-letterScroll", tabIndex: 0, "aria-label": "Scroll to read the letter" },
        box(
          "paper",
          ...ornaments[key](),
          h("h2", { className: "at-greeting", dir: "auto" }, scene.greeting),
          ...scene.paragraphs.map((paragraph, i) => h("p", { key: i, dir: "auto" }, paragraph)),
        ),
      ),
    ];
  };
  const final = () => {
    const ornaments = {
      bloom: () => [img(plate.art, "photo"), border(), medallion()],
      print: () => [box("souvenir", img("seine.jpg", "photo")), medallion(), box("airmail")],
      tide: () => [img(plate.art, "photo"), medallion()],
      orbit: () => [img(plate.art, "photo"), medallion()],
      snap: () => [],
      party: () => [],
      ribbon: () => [img(plate.art, "photo")],
      candle: () => [img("candle-out.webp", "photo")],
      made: () => [box("pane")],
    };
    return [
      ...ornaments[key](),
      box("ending", h("h2", { className: "at-end", dir: "auto" }, scene.end)),
    ];
  };
  const details = () => [
    box(
      "paper",
      ...(scene.day ? [h("h2", { className: "at-greeting" }, scene.day)] : []),
      ...["time", "place", "reply"].flatMap((part) =>
        scene[part]
          ? [h("p", { key: part, className: "at-" + part, dir: "auto" }, scene[part])]
          : [],
      ),
    ),
  ];
  const nodes =
    kind === "cover"
      ? cover[key]()
      : kind === "letter"
        ? letter()
        : kind === "final"
          ? final()
          : kind === "details"
            ? details()
            : null;
  if (!nodes) throw new Error("Unknown scene type");
  return h(
    "article",
    {
      className: [
        "at-sheet",
        "at-" + key,
        "at-" + kind,
        // The same paper and ink as the look's own letter.
        kind === "details" ? "at-letter" : "",
        "at-type-" + heading,
        animated && motion ? "at-live" : "",
        kind === "letter" ? "at-reading-" + scene.body : "",
        scene.photo ? "at-own" : "",
        ...(card ? Object.entries(card).map(([part, value]) => `at-${part}-${value}`) : []),
      ].join(" "),
      ...(scale !== 1 && { style: { "--at-scale": scale } }),
      key: kind,
    },
    ...nodes,
    img("paper.svg", "texture"),
  );
}

/** Words stacked in lines no longer than the longest of them. */
export function posterLines(title) {
  const words = title.split(/\s+/u).filter(Boolean);
  const length = (s) => [...s].length;
  const most = Math.max(5, ...words.map(length));
  const lines = [];
  for (const word of words) {
    const last = lines.at(-1);
    if (last !== undefined && length(last) + 1 + length(word) <= most)
      lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

// Safe natural-height fallback for long, translated or zoomed text.
// The container can scroll when a legible minimum size still does not fit.
export function fitArtwork(root) {
  const fit = () => {
    const scale = root.clientWidth / 360;
    if (!scale) return;
    for (const text of root.querySelectorAll(".at-title,.at-end,.at-kicker")) {
      const container = text.parentElement;
      text.style.removeProperty("font-size");
      text.classList.remove("at-wrap");
      const cap = text.classList.contains("at-kicker") ? 9 : 21;
      let size = parseFloat(getComputedStyle(text).fontSize);
      while (
        (text.scrollHeight > container.clientHeight + 1 ||
          text.scrollWidth > container.clientWidth + 1) &&
        size > cap * scale + 1
      ) {
        size = Math.max(cap * scale, size * 0.94);
        text.style.fontSize = size + "px";
      }
      if (text.scrollWidth > container.clientWidth + 1) text.classList.add("at-wrap");
      if (
        !root.closest("[aria-hidden=true]") &&
        text.parentElement.matches(".at-heading,.at-ending")
      ) {
        container.tabIndex = container.scrollHeight > container.clientHeight + 1 ? 0 : -1;
      }
    }
  };
  const observer = new ResizeObserver(fit);
  observer.observe(root);
  document.fonts.addEventListener("loadingdone", fit);
  fit();
  return () => {
    observer.disconnect();
    document.fonts.removeEventListener("loadingdone", fit);
  };
}
