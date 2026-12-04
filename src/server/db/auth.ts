import { cache } from "react";
import { createClient } from "./supabase-server";

/**
 * The signed-in user, confirmed by the Supabase Auth server (getUser), never
 * taken from the cookie alone. Cached for the duration of one request.
 */
export const getVerifiedUser = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  return error ? null : data.user;
});
