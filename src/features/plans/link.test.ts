import { describe, expect, it } from "vitest";
import { LinkCapError } from "@/server/ai/usage";
import { PlaylistTooLargeError, YouTubeApiError, type PlaylistData } from "@/server/youtube/client";
import { MAX_PLAYLIST_VIDEOS } from "./limits";
import {
  NOT_FOUND_MESSAGE,
  NOT_PLAYLIST_MESSAGE,
  NO_VIDEOS_MESSAGE,
  checkPlaylistLink,
  skippedText,
  subjectFromTitle,
  tooLargeMessage,
  type LinkCheckDeps,
} from "./link";

const ID = "PLblh5JKOoLUICTaGLRoHQDuF_7q2GfuJF";

function playlist(over: Partial<PlaylistData> = {}): PlaylistData {
  return {
    id: ID,
    title: "Linear Algebra Course",
    channelTitle: "Some Channel",
    description: "",
    videos: [{ id: "v1", title: "One", description: "", durationSec: 600, position: 0, publishedAt: null, channelTitle: "" }],
    totalSec: 600,
    skipped: 2,
    fetchedAt: "2026-12-26T00:00:00Z",
    ...over,
  };
}

/** Fake dependencies that record every call; the fetch runs beforeApiCall like the real client. */
function fake(result: () => Promise<PlaylistData> = async () => playlist(), count: () => Promise<unknown> = async () => 1) {
  const calls = { fetched: [] as string[], counted: 0 };
  const deps: LinkCheckDeps = {
    async fetchPlaylist(id, beforeApiCall) {
      await beforeApiCall();
      calls.fetched.push(id);
      return result();
    },
    async countCheck() {
      calls.counted += 1;
      return count();
    },
  };
  return { deps, calls };
}

describe("checking a pasted playlist link", () => {
  it("fetches only the playlist id and counts one check", async () => {
    const { deps, calls } = fake();
    const result = await checkPlaylistLink(`https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=${ID}&si=track`, deps);
    expect(result).toEqual({
      ok: true,
      summary: {
        playlistId: ID,
        title: "Linear Algebra Course",
        channelTitle: "Some Channel",
        videoCount: 1,
        totalSec: 600,
        videoSeconds: [600],
        skipped: 2,
        subject: "Linear Algebra Course",
      },
    });
    expect(calls.fetched).toEqual([ID]);
    expect(calls.counted).toBe(1);
  });

  it("makes no call and counts nothing for junk, Mixes, Liked videos and Watch later", async () => {
    const cases: [unknown, string][] = [
      ["hello", NOT_PLAYLIST_MESSAGE],
      ["", NOT_PLAYLIST_MESSAGE],
      [null, NOT_PLAYLIST_MESSAGE],
      [42, NOT_PLAYLIST_MESSAGE],
      [`https://evil.example/playlist?list=${ID}`, NOT_PLAYLIST_MESSAGE],
      ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ", "Mix"],
      ["https://www.youtube.com/playlist?list=LL", "Liked videos"],
      ["https://www.youtube.com/playlist?list=WL", "Watch later"],
    ];
    for (const [raw, expected] of cases) {
      const { deps, calls } = fake();
      const result = await checkPlaylistLink(raw, deps);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.message).toContain(expected);
      expect(calls).toEqual({ fetched: [], counted: 0 });
    }
  });

  it("stops at the daily caps before calling YouTube", async () => {
    for (const code of ["YT003", "YT004"] as const) {
      const { deps, calls } = fake(undefined, async () => {
        throw new LinkCapError(code);
      });
      const result = await checkPlaylistLink(ID, deps);
      expect(result).toMatchObject({ ok: false, outcome: "cap" });
      if (!result.ok) expect(result.message).toMatch(code === "YT003" ? /10 playlist links today/ : /paused for everyone/);
      expect(calls.fetched).toEqual([]);
    }
  });

  it("says when a playlist is private or not found", async () => {
    const { deps } = fake(async () => {
      throw new YouTubeApiError("Playlist not found or not public", 404);
    });
    expect(await checkPlaylistLink(ID, deps)).toEqual({ ok: false, message: NOT_FOUND_MESSAGE, outcome: "not_found" });
  });

  it("says how many videos a too-large playlist has and that the limit is 300", async () => {
    const { deps } = fake(async () => {
      throw new PlaylistTooLargeError(412, MAX_PLAYLIST_VIDEOS);
    });
    const result = await checkPlaylistLink(ID, deps);
    expect(result).toMatchObject({ ok: false, outcome: "too_large" });
    if (!result.ok) expect(result.message).toBe("This playlist has 412 videos. The limit is 300 videos per plan, so try a shorter playlist or one part of the course.");
    expect(MAX_PLAYLIST_VIDEOS).toBe(300);
    expect(tooLargeMessage(301, 300)).toContain("301 videos");
  });

  it("refuses a playlist with no playable videos", async () => {
    const { deps } = fake(async () => playlist({ videos: [], totalSec: 0, skipped: 5 }));
    expect(await checkPlaylistLink(ID, deps)).toEqual({ ok: false, message: NO_VIDEOS_MESSAGE, outcome: "no_videos" });
  });

  it("never shows YouTube's own error text", async () => {
    const { deps } = fake(async () => {
      throw new YouTubeApiError("YouTube API request to playlists failed (status 403) https://x?key=secret", 403);
    });
    const result = await checkPlaylistLink(ID, deps);
    if (!result.ok) {
      expect(result.message).not.toContain("secret");
      expect(result.message).not.toContain("http");
    }
  });
});

describe("subject from the playlist title", () => {
  it("is one line, cut to 100 characters", () => {
    expect(subjectFromTitle("  Physics \n Lectures  ")).toBe("Physics Lectures");
    expect(subjectFromTitle("x".repeat(150))).toHaveLength(100);
    expect(subjectFromTitle("a")).toBe("My playlist");
  });
});

describe("skipped videos text", () => {
  it("counts, or says nothing", () => {
    expect(skippedText(0)).toBeNull();
    expect(skippedText(1)).toBe("1 video skipped (private, deleted or unavailable).");
    expect(skippedText(4)).toBe("4 videos skipped (private, deleted or unavailable).");
  });
});
