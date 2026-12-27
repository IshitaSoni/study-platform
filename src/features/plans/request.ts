import { z } from "zod";
import { extractPlaylistId } from "@/server/youtube/parse";
import { LEVELS, planInputSchema } from "./input";

/**
 * What the browser sends to preview or save a plan. The browser never sends a schedule:
 * only the student's choices and the section layout, which the server checks against the
 * playlist and then turns into a schedule itself.
 */
export const planRequestSchema = planInputSchema
  .extend({
    /** Needed for search plans (it ranks the results). A link plan has none: see the transform below. */
    level: z.enum(LEVELS, "Choose a level.").nullable().default(null),
    playlistId: z.string().refine((id) => extractPlaylistId(id) === id, "Choose a playlist."),
    /** Absent on the first preview; the server then proposes sections. */
    sections: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(80),
          videoIds: z.array(z.string().max(32)).min(1).max(5000),
        }),
      )
      .min(1)
      .max(12)
      .optional(),
    /** Only a note on the screen: whether the AI named the sections. */
    namedByAi: z.boolean().default(true),
    /** Indexes of sections the student left out. */
    skipped: z.array(z.number().int().min(0).max(11)).max(12).default([]),
    /** Where the playlist came from: a search result or a pasted link. Only a label on the plan. */
    source: z.enum(["search", "link"]).default("search"),
  })
  // A link plan never has a level, whatever the browser sent; nothing invents one.
  .transform((request) => (request.source === "link" ? { ...request, level: null } : request))
  .refine((request) => request.source === "link" || request.level !== null, {
    message: "Choose a level.",
    path: ["level"],
  });

export type PlanRequest = z.infer<typeof planRequestSchema>;
