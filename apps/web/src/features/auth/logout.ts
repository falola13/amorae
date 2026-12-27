import type { QueryClient } from "@tanstack/react-query";
import { unstable_rethrow } from "next/navigation";

import { NETWORK_ERROR_MESSAGE } from "@/lib/api/envelope";
import { clearSignedInState } from "@/lib/query/persist";
import { notify } from "@/lib/store/toast";
import { logoutAction } from "./actions";

/** Logs out, then forgets what's on this device. A logout that never reached
 *  the server leaves everything in place, including unsent changes. */
export async function logOut(qc: QueryClient): Promise<void> {
  try {
    await logoutAction();
  } catch (error) {
    try {
      // A server action's redirect arrives as a rejection: that is success.
      unstable_rethrow(error);
    } catch (redirect) {
      clearSignedInState(qc);
      throw redirect;
    }
    notify(NETWORK_ERROR_MESSAGE);
    return;
  }
  clearSignedInState(qc);
}
