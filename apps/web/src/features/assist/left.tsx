import { clockTime } from "@/lib/dates";
import type { Left } from "./api";

const again = (left: Left) => clockTime(new Date(left.resets_at));

/** Short enough for a button: what is left of today's. */
export const leftLine = (left: Left) =>
  left.remaining === 0
    ? `None left until ${again(left)}`
    : `${left.remaining} of ${left.limit} left today`;

/** What pressing the button will use, said before it is pressed. */
export function RequestsLeft({ left, what }: { left: Left; what: "image" | "design" }) {
  return (
    <p role="status" className="m-0 text-support text-stone">
      {left.remaining === 0
        ? `You’ve used all ${left.limit} of today’s ${what} requests. You can ask again after ${again(left)}.`
        : `${left.remaining} of ${left.limit} ${what} requests left today. Each try uses one, even if it fails.`}
    </p>
  );
}
