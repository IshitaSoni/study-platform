"use client";

import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Button, buttonVariants, wrappingButton } from "@/components/ui/button";
import { completeVideo, saveVideoPosition } from "./hub-actions";
import { useHub } from "./hub-context";
import { completes, type CompletionTrigger } from "./playback";
import { createPositionSaver, createSafePlayer } from "./safe-player";
import { PlayerState, loadYouTubeApi } from "./youtube-api";

export interface HubLink {
  href: string;
  title: string;
}

/** How often the position is checked while playing; it is saved only every SAVE_EVERY_SECONDS. */
const CHECK_EVERY_MS = 5_000;

/**
 * The YouTube player with Mark as complete and the offer of the next video when one ends.
 * The next video never starts by itself. Keyed by video on the page, so a new video mounts
 * a new player.
 */
export function HubPlayer({
  planId,
  videoId,
  youtubeId,
  title,
  startSeconds,
  initiallyDone,
  nextUnfinished,
}: {
  planId: string;
  videoId: string;
  youtubeId: string;
  title: string;
  startSeconds: number;
  initiallyDone: boolean;
  nextUnfinished: HubLink | null;
}) {
  const router = useRouter();
  const { setControls, videoScale } = useHub();
  const holder = useRef<HTMLDivElement>(null);
  // Kept from the first render: a page refresh brings a newer saved position, which must not
  // rebuild the player while the student is watching.
  const [initialStart] = useState(startSeconds);
  const done = useRef(initiallyDone);
  const [isDone, setIsDone] = useState(initiallyDone);
  const [ended, setEnded] = useState(false);
  const [playerError, setPlayerError] = useState("");
  const [message, setMessage] = useState("");
  const [completing, startCompleting] = useTransition();

  const complete = useCallback(
    (trigger: CompletionTrigger) => {
      if (!completes(trigger, done.current)) return;
      done.current = true;
      startCompleting(async () => {
        const result = await completeVideo({ planId, videoId });
        if (result.status === "ok") {
          setIsDone(true);
          setMessage("");
          router.refresh();
        } else {
          done.current = false;
          setMessage(result.message);
        }
      });
    },
    [planId, videoId, router],
  );

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    const stopTimer = () => clearInterval(timer);

    // One guarded player per video: every call below goes through it.
    const player = createSafePlayer();
    const savePosition = createPositionSaver(player, initialStart, (seconds) => {
      saveVideoPosition({ planId, videoId, seconds })
        .then((result) => {
          if (result.status === "error" && result.reload) setMessage(result.message);
        })
        // Offline, or the page is closing: the next save tries again.
        .catch(() => {});
    });

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !holder.current) return;
        player.attach(
          new YT.Player(holder.current, {
            videoId: youtubeId,
            playerVars: { start: initialStart, playsinline: 1, rel: 0 },
            events: {
              onReady: () => {
                if (cancelled) return;
                player.markReady();
                player.setTitle(`YouTube video player: ${title}`);
                // The notes read the time for "Add timestamp" and seek when a timestamp is clicked.
                setControls({ currentTime: player.currentTime, seek: player.seek });
              },
              onStateChange: ({ data }) => {
                if (cancelled) return;
                stopTimer();
                if (data === PlayerState.PLAYING) {
                  setEnded(false);
                  timer = setInterval(() => savePosition("playing"), CHECK_EVERY_MS);
                }
                if (data === PlayerState.PAUSED) savePosition("paused");
                if (data === PlayerState.ENDED) {
                  setEnded(true);
                  complete("ended");
                }
              },
            },
          }),
        );
      })
      .catch(() => {
        if (!cancelled) setPlayerError("The YouTube player could not be loaded. Use the YouTube link below instead.");
      });

    const onHide = () => {
      if (document.visibilityState === "hidden") savePosition("leaving");
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);

    return () => {
      cancelled = true;
      stopTimer();
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
      savePosition("leaving");
      setControls(null);
      player.clear();
    };
  }, [planId, videoId, youtubeId, initialStart, title, complete, setControls]);

  return (
    <div className="grid gap-3">
      {/* The divider below sets the video's width; its height follows the 16:9 frame. */}
      <div
        className="relative mx-auto aspect-video w-full max-w-full overflow-hidden rounded-xl bg-black"
        style={{ width: `${videoScale}%` }}
      >
        {/* The IFrame API replaces this element with YouTube's embed. */}
        <div ref={holder} className="absolute inset-0 size-full [&>iframe]:size-full" />
        {playerError && (
          <p role="alert" className="absolute inset-0 grid place-items-center bg-background p-4 text-center">
            {playerError}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {isDone ? (
          <p className="inline-flex items-center gap-2 font-medium">
            <CircleCheck aria-hidden="true" className="size-5" />
            Completed
          </p>
        ) : (
          <Button type="button" onClick={() => complete("button")} disabled={completing}>
            {completing ? "Saving…" : "Mark as complete"}
          </Button>
        )}
      </div>

      {message && (
        <p role="alert" className="rounded-xl border-2 border-destructive p-3">
          {message}
        </p>
      )}

      <div role="status" aria-live="polite">
        {ended && (
          <div className="grid gap-2 rounded-xl border-2 border-primary p-4">
            <p className="font-medium">You reached the end of this video.</p>
            {nextUnfinished ? (
              <Link href={nextUnfinished.href} className={`${buttonVariants()} ${wrappingButton} justify-self-start`}>
                <span className="min-w-0 break-words">Next video: {nextUnfinished.title}</span>
              </Link>
            ) : (
              <p>Every video in this plan is done.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
