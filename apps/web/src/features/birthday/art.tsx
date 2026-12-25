/**
 * The birthday's photograph behind the top of a screen (globals.css,
 * .occasion-art). Rendered as a direct child of the screen, beside the top
 * bar rather than inside <Main>, so it is placed against the screen itself:
 * Main slides in with a transform, which would otherwise carry the photo
 * with it. A negative layer of the screen's own stacking context, so it sits
 * on the paper and under everything else. Its presence alone also hides the
 * Christmas backdrop and turns the stock to linen (both in globals.css).
 */
export function BirthdayArt() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 overflow-hidden md:overflow-visible"
    >
      <div className="occasion-art" />
    </div>
  );
}
