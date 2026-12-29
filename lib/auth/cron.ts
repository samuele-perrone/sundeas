import type { NextRequest } from "next/server";

/** True only for Vercel's cron calls. An unset CRON_SECRET must never match "Bearer undefined". */
export function isCronRequest(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  return !!secret && request.headers.get("authorization") === `Bearer ${secret}`;
}
