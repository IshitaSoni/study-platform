import "server-only";
import { toLocalDate } from "@/lib/dates";
import { getTimezone } from "@/server/db/profiles";
import { isValidTimeZone } from "../auth/timezone";

/** Today's date in the student's timezone (UTC if none is set). */
export async function localToday(userId: string) {
  const timezone = await getTimezone(userId);
  return toLocalDate(new Date(), timezone && isValidTimeZone(timezone) ? timezone : "UTC");
}
