import { NextResponse, type NextRequest } from "next/server";

import { errorBody, NETWORK_ERROR_MESSAGE } from "@/lib/api/envelope";
import { visitorHeaders } from "@/lib/api/upstream";
import { getSessionToken } from "@/lib/auth/session";
import { env } from "@/lib/env";

// A Studio photograph, passed through as bytes (the catch-all proxy reads
// text). The browser only ever has this address: the API checks who is asking
// and what has opened to them every time, and no provider address is sent on.

export const preferredRegion = "fra1";

const TIMEOUT_MS = 20_000;
const WIDTHS = new Set(["480", "1200", "2000"]);
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const refuse = (status: number, code: string, message: string) =>
  NextResponse.json(errorBody(code, message), {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

const missing = () => refuse(404, "studio_not_found", "That photo isn’t here.");

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ experienceId: string; assetId: string }> },
) {
  const { experienceId, assetId } = await params;
  if (!ID.test(experienceId) || !ID.test(assetId)) return missing();

  const target = new URL(`${env.API_URL}/v1/studio/media/${experienceId}/${assetId}`);
  const width = request.nextUrl.searchParams.get("w");
  if (width !== null) {
    if (!WIDTHS.has(width)) return missing();
    target.searchParams.set("w", width);
  }

  const headers = visitorHeaders(request.headers);
  const token = await getSessionToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      headers,
      cache: "no-store",
      redirect: "error",
      // Stops paying for a photograph nobody is waiting for any more.
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });
  } catch {
    return refuse(502, "network_error", NETWORK_ERROR_MESSAGE);
  }

  const type = upstream.headers.get("content-type") ?? "";
  if (!upstream.ok || !type.startsWith("image/")) {
    await upstream.body?.cancel();
    if (upstream.status === 401) return refuse(401, "unauthorized", "Please sign in again.");
    if (upstream.status >= 500)
      return refuse(503, "studio_media_unavailable", "That photo can’t be reached just now.");
    return missing();
  }

  const out = new Headers({
    "Content-Type": type,
    "Cache-Control": "private, no-store",
    "Content-Disposition": "inline",
    "X-Content-Type-Options": "nosniff",
  });
  const length = upstream.headers.get("content-length");
  if (length) out.set("Content-Length", length);
  return new NextResponse(upstream.body, { status: 200, headers: out });
}
