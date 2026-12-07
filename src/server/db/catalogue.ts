import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "@/lib/supabase/env";
import type { PlaylistData } from "@/server/youtube/client";
import { getVerifiedUser } from "./auth";
import type { Database, TablesInsert } from "./types";

/**
 * The shared YouTube catalogue (playlists and videos). Row-level security gives students
 * read access only, so these writes use the service role key. That key never leaves this
 * file: it is used for these two tables and nothing else, never for student-owned tables,
 * and never in browser code or in any sign-in flow.
 */

export class ServiceKeyMissingError extends Error {
  constructor() {
    super("SUPABASE_SERVICE_ROLE_KEY is not set");
    this.name = "ServiceKeyMissingError";
  }
}

const CHUNK = 500;

export interface CatalogueEntry {
  playlistRowId: string;
  /** YouTube video id -> catalogue row id, for every video of the playlist. */
  videoRowIds: Map<string, string>;
}

/** Stores a playlist and its videos (if not stored yet) and returns their row ids. */
export async function saveCatalogue(playlist: PlaylistData): Promise<CatalogueEntry> {
  // A signed-in student is required, checked with Supabase rather than read from a cookie.
  const user = await getVerifiedUser();
  if (!user) throw new Error("Not signed in");

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) throw new ServiceKeyMissingError();

  const { url } = supabaseEnv();
  const admin = createClient<Database>(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: playlistRow, error: playlistError } = await admin
    .from("playlists")
    .upsert(
      {
        youtube_playlist_id: playlist.id,
        title: playlist.title,
        channel_title: playlist.channelTitle,
        video_count: playlist.videos.length,
        total_duration_seconds: Math.round(playlist.totalSec),
        fetched_at: new Date().toISOString(),
      },
      { onConflict: "youtube_playlist_id" },
    )
    .select("id")
    .single();
  if (playlistError || !playlistRow) throw new Error("Could not save the playlist.");

  const { data: existing, error: existingError } = await admin
    .from("videos")
    .select("youtube_video_id, position")
    .eq("playlist_id", playlistRow.id);
  if (existingError) throw new Error("Could not save the playlist.");

  const known = new Set(existing.map((row) => row.youtube_video_id));
  // New videos go after any stored ones, so positions stay unique even if YouTube reordered the list.
  let nextPosition = existing.reduce((max, row) => Math.max(max, row.position), -1) + 1;
  const fresh: TablesInsert<"videos">[] = playlist.videos
    .filter((video) => !known.has(video.id))
    .map((video) => ({
      playlist_id: playlistRow.id,
      youtube_video_id: video.id,
      title: video.title,
      duration_seconds: Math.round(video.durationSec),
      position: nextPosition++,
    }));

  for (let i = 0; i < fresh.length; i += CHUNK) {
    const { error } = await admin
      .from("videos")
      .upsert(fresh.slice(i, i + CHUNK), {
        onConflict: "playlist_id,youtube_video_id",
        ignoreDuplicates: true,
      });
    if (error) throw new Error("Could not save the playlist.");
  }

  const { data: rows, error: rowsError } = await admin
    .from("videos")
    .select("id, youtube_video_id")
    .eq("playlist_id", playlistRow.id);
  if (rowsError) throw new Error("Could not save the playlist.");

  const videoRowIds = new Map(rows.map((row) => [row.youtube_video_id, row.id]));
  if (playlist.videos.some((video) => !videoRowIds.has(video.id))) {
    throw new Error("Could not save the playlist.");
  }
  return { playlistRowId: playlistRow.id, videoRowIds };
}
