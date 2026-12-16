import "server-only";
import { toLocalDate } from "@/lib/dates";
import { getTimezone } from "@/server/db/profiles";
import { isValidTimeZone } from "../auth/timezone";

/** The student's timezone (UTC if none is set or it is not valid). */
export async function studentTimeZone(userId: string) {
  const timezone = await getTimezone(userId);
  return timezone && isValidTimeZone(timezone) ? timezone : "UTC";
}

/** Today's date in the student's timezone (UTC if none is set). */
export async function localToday(userId: string) {
  return toLocalDate(new Date(), await studentTimeZone(userId));
}
