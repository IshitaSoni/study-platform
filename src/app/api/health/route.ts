import { connection } from "next/server";
import { databaseReachable } from "@/server/db/health";

// Keep-alive and uptime check. The body says only "ok" or "unavailable": no data, no errors.
export async function GET() {
  await connection();
  const ok = await databaseReachable();
  return Response.json(
    { status: ok ? "ok" : "unavailable" },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
