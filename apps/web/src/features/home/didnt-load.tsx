import { Button } from "@/components/ui/kit";

/** A part of Home that failed on its own: say so in its place, with a way to try again. */
export function DidntLoad({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="status" className="flex min-h-14 items-center justify-between gap-3">
      <span className="text-support text-stone">{what} didn’t load.</span>
      <span className="shrink-0">
        <Button variant="text" className="w-auto px-0" onClick={onRetry}>
          Try again
        </Button>
      </span>
    </div>
  );
}
