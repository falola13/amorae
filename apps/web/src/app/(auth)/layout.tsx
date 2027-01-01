import type { ReactNode } from "react";

import { Screen } from "@/components/layout/screen";

// From a tablet up the column moves into the empty paper on the left, so the
// season's wide artwork (features/season/backdrop) has the right of the
// window to itself. Out of season the offset is just a calm left margin.
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <Screen className="md:mx-0 md:ml-[6vw] xl:ml-[10vw]">
      <main className="flex grow flex-col">{children}</main>
    </Screen>
  );
}
