import { LinkCapError } from "@/server/ai/usage";
import { PlaylistTooLargeError, YouTubeApiError, type PlaylistData } from "@/server/youtube/client";
import { parsePlaylistLink, type PlaylistLinkProblem } from "@/server/youtube/parse";
import { MAX_SUBJECT_LENGTH } from "./input";
import { planErrorMessage } from "./messages";

/** What the preview card shows for a pasted playlist. */
export interface LinkSummary {
  playlistId: string;
  title: string;
  channelTitle: string;
  videoCount: number;
  totalSec: number;
  /** Each video's length in seconds, in playlist order (numbers only), for the days estimate. */
  videoSeconds: number[];
  skipped: number;
  /** The suggested plan subject: the playlist title, tidied and cut to the subject limit. */
  subject: string;
}

export const NOT_PLAYLIST_MESSAGE =
  "That doesn’t look like a YouTube playlist link. Open the playlist on YouTube and copy the address, or use Share → Copy link.";
export const NOT_FOUND_MESSAGE =
  "This playlist is private or not found. Check the link, or ask its owner to make it public or unlisted.";
export const NO_VIDEOS_MESSAGE = "That playlist has no videos we can use. Please choose another.";

/** Why a pasted link was refused before YouTube was called. */
export function linkProblemMessage(problem: PlaylistLinkProblem): string {
  switch (problem) {
    case "mix":
      return "That’s a YouTube Mix. YouTube makes these for each viewer, so they can’t become a plan. Paste a link to a regular playlist.";
    case "liked":
      return "That’s your Liked videos list, which only you can see. Paste a link to a public or unlisted playlist.";
    case "watch_later":
      return "That’s your Watch later list, which only you can see. Paste a link to a public or unlisted playlist.";
    default:
      return NOT_PLAYLIST_MESSAGE;
  }
}

/** Says how many videos the playlist has and what the limit is. */
export function tooLargeMessage(videoCount: number, limit: number): string {
  return `This playlist has ${videoCount} videos. The limit is ${limit} videos per plan, so try a shorter playlist or one part of the course.`;
}

export function linkCapMessage(error: LinkCapError): string {
  return error.code === "YT004"
    ? "Adding playlists by link is paused for everyone until tomorrow. You can still search by subject."
    : "You’ve checked 10 playlist links today. You can check more tomorrow.";
}

/** A student-safe message for a failed link check or plan preview. Nothing from YouTube is shown. */
export function linkErrorMessage(error: unknown, showSetupDetail = false): string {
  if (error instanceof PlaylistTooLargeError) return tooLargeMessage(error.videoCount, error.limit);
  if (error instanceof LinkCapError) return linkCapMessage(error);
  if (error instanceof YouTubeApiError && error.status === 404) return NOT_FOUND_MESSAGE;
  if (error instanceof YouTubeApiError) return "We couldn’t check that playlist just now. Please try again in a few minutes.";
  return planErrorMessage(error, showSetupDetail);
}

/** The playlist title as a plan subject: one line, cut to the subject limit. */
export function subjectFromTitle(title: string): string {
  const tidy = title.replace(/\s+/g, " ").trim();
  const cut = tidy.length > MAX_SUBJECT_LENGTH ? tidy.slice(0, MAX_SUBJECT_LENGTH).trimEnd() : tidy;
  return cut.length >= 2 ? cut : "My playlist";
}

export function linkSummary(playlist: PlaylistData): LinkSummary {
  return {
    playlistId: playlist.id,
    title: playlist.title,
    channelTitle: playlist.channelTitle,
    videoCount: playlist.videos.length,
    totalSec: playlist.totalSec,
    videoSeconds: playlist.videos.map((v) => v.durationSec),
    skipped: playlist.skipped,
    subject: subjectFromTitle(playlist.title),
  };
}

/** "3 videos skipped (private, deleted or unavailable)", or null if none were. */
export function skippedText(skipped: number): string | null {
  if (skipped <= 0) return null;
  return `${skipped} ${skipped === 1 ? "video" : "videos"} skipped (private, deleted or unavailable).`;
}

export type LinkCheck =
  | { ok: true; summary: LinkSummary }
  | { ok: false; message: string; outcome: LinkOutcome };

/** Fixed categories, the only thing logged about a link check. */
export type LinkOutcome = "format" | "mix" | "liked" | "watch_later" | "cap" | "not_found" | "too_large" | "no_videos" | "youtube" | "other";

export interface LinkCheckDeps {
  /**
   * Fetches the playlist by id. `beforeApiCall` must run just before the first YouTube call
   * (not at all when the playlist is cached); it counts the check and throws at a cap.
   */
  fetchPlaylist(playlistId: string, beforeApiCall: () => Promise<unknown>): Promise<PlaylistData>;
  /** Counts one link check against the daily caps (consume_usage('playlist_link')). */
  countCheck(): Promise<unknown>;
  showSetupDetail?: boolean;
}

/**
 * Checks a pasted playlist link. Only the playlist id is ever sent on: the pasted text is
 * parsed, never fetched. A link refused by the format check (junk, a Mix, Liked videos, Watch
 * later) makes no YouTube call and does not count against the student's daily checks.
 */
export async function checkPlaylistLink(raw: unknown, deps: LinkCheckDeps): Promise<LinkCheck> {
  const link = parsePlaylistLink(typeof raw === "string" ? raw : "");
  if (!link.ok) {
    const outcome: LinkOutcome = link.problem === "not_playlist" ? "format" : link.problem;
    return { ok: false, message: linkProblemMessage(link.problem), outcome };
  }
  try {
    const playlist = await deps.fetchPlaylist(link.id, () => deps.countCheck());
    if (playlist.videos.length === 0) return { ok: false, message: NO_VIDEOS_MESSAGE, outcome: "no_videos" };
    return { ok: true, summary: linkSummary(playlist) };
  } catch (error) {
    return { ok: false, message: linkErrorMessage(error, deps.showSetupDetail), outcome: outcomeOf(error) };
  }
}

function outcomeOf(error: unknown): LinkOutcome {
  if (error instanceof LinkCapError) return "cap";
  if (error instanceof PlaylistTooLargeError) return "too_large";
  if (error instanceof YouTubeApiError) return error.status === 404 ? "not_found" : "youtube";
  return "other";
}
