import { z } from "zod";
import { entityId, timestamp } from "../../schemas/common.ts";

/**
 * FACEBOOK GROUP IMPORT, ON THE WIRE. The browser reads the member's own
 * export (next-app/experiments/facebook-import/lib), uploads its photos and
 * videos through the ordinary `POST /uploads` (scope: the group), and sends
 * only what the member chose, in this one shape. Names of other people never
 * arrive: a comment on somebody else's post carries `personCode`, the HMAC of
 * that person's name under the group's key, computed in the browser.
 */

const MAX_TEXT = 20_000;
const MAX_POSTS = 5_000;
const MAX_COMMENTS = 20_000;
const MAX_FILES = 20;
/** Facebook groups opened in 2004. Nothing older is real. */
const EARLIEST = Date.UTC(2004, 0, 1);

const facebookTime = timestamp().refine((s) => {
  const ms = Date.parse(s);
  return ms >= EARLIEST && ms <= Date.now() + 86_400_000;
}, "Not a plausible Facebook date");
const code = z.string().regex(/^[0-9a-f]{64}$/, "A hex HMAC-SHA-256");
const text = z.string().max(MAX_TEXT);
const uploadIds = z.array(entityId("upload")).max(MAX_FILES).default([]);
/** A calendar day, `YYYY-MM-DD`. */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "A date as YYYY-MM-DD");

export const ImportFacebookBodySchema = z
  .object({
    /** The code of the member's own name, as their export spells it. */
    authorCode: code,
    /** The member's own limit. The group's admins may have set a later one, which wins. */
    since: day.nullable().default(null),
    /** Others' replies to the member may be placed under the member's posts. */
    acceptReplies: z.boolean().default(true),
    /** The member's comments on others may be placed where the place is unclear. */
    placeUncertain: z.boolean().default(false),
    posts: z
      .array(z.object({ ref: z.string().min(1).max(40), createdAt: facebookTime, text, uploadIds }))
      .max(MAX_POSTS),
    /** The member's comments on their own posts: placed at once, under `parentRef`. */
    comments: z
      .array(z.object({ parentRef: z.string().min(1).max(40), createdAt: facebookTime, text, uploadIds }))
      .max(MAX_COMMENTS),
    /** Comments on other people's posts or comments: placed once that person has moved. */
    waiting: z
      .array(
        z.object({ personCode: code, on: z.enum(["post", "comment"]), createdAt: facebookTime, text, uploadIds }),
      )
      .max(MAX_COMMENTS),
    /** The member's explicit yes on the page: only their own words, chosen by them. */
    consent: z.literal(true),
  })
  .meta({ id: "ImportFacebookBody" });

export const FacebookImportStateSchema = z
  .object({
    /** The group's key for name codes. Members only. */
    key: z.string(),
    /** The admins' limit: nothing written before it moves here. `null`: no limit. */
    groupSince: day.nullable(),
    /** When the Facebook group was marked permanently moved: nothing written after it moves here. */
    closedAt: timestamp().nullable(),
    /** The announced moving deadline. Soft: moving after it still works. */
    deadline: day.nullable(),
    /** When the admins cancelled the move. Nobody can start moving while it is set. */
    cancelledAt: timestamp().nullable(),
    /** The viewer is one of the group's admins: may change the four above. */
    isAdmin: z.boolean(),
    /** For admins: how far the move has come, in counts. `null` for everyone else. */
    progress: z
      .object({
        /** Members who have moved. */
        moved: z.number().int().nonnegative(),
        /** Comments by those who moved that wait for someone who has not. */
        waiting: z.number().int().nonnegative(),
        /** How many different people those comments wait for. */
        waitingPeople: z.number().int().nonnegative(),
      })
      .nullable(),
    /**
     * Theta's rule on verified profiles (MitID or "Verificeret af Theta"): from
     * `requiredFrom` on, an unverified profile can read but not write, so it
     * cannot move either. `null` when there is no such rule.
     */
    verificationRequiredFrom: day.nullable(),
    /** The viewer's own import, or `null`. */
    mine: z
      .object({
        id: entityId("fbImport"),
        postCount: z.number().int().nonnegative(),
        commentCount: z.number().int().nonnegative(),
        waitingCount: z.number().int().nonnegative(),
        mediaCount: z.number().int().nonnegative(),
        /** Of `waitingCount`, how many have found their place, and how many of those by a guess. */
        placedCount: z.number().int().nonnegative(),
        guessedCount: z.number().int().nonnegative(),
        acceptReplies: z.boolean(),
        placeUncertain: z.boolean(),
        since: day.nullable(),
        /** How many former names the member has added. */
        formerNameCount: z.number().int().nonnegative(),
        /** Comments written on Theta under the member's moved posts: what undo would delete for good. */
        repliesOnTheta: z.number().int().nonnegative(),
        createdAt: timestamp(),
      })
      .nullable(),
    /** The viewer's comments still waiting, per code, and why. */
    waiting: z.array(
      z.object({
        personCode: z.string(),
        waiting: z.number().int().positive(),
        status: z.enum(["absent", "collision", "optout", "uncertain", "nofit", "before", "after"]),
      }),
    ),
  })
  .meta({ id: "FacebookImportState" });

export const FacebookImportPreferencesBodySchema = z
  .object({
    acceptReplies: z.boolean().optional(),
    placeUncertain: z.boolean().optional(),
    /**
     * Codes of names the member went by on Facebook before, computed in the
     * browser like `authorCode`. Replaces the list; others' comments to those
     * names are then placed like comments to the member's own name.
     */
    formerCodes: z.array(code).max(10).optional(),
  })
  .meta({ id: "FacebookImportPreferencesBody" });

/** Any of the admins' choices; what is left out stays as it is. */
export const FacebookImportSettingsBodySchema = z
  .object({
    since: day.nullable().optional(),
    deadline: day.nullable().optional(),
    /** `true`: the Facebook group is permanently moved. `false`: it was not (a mistake). */
    closed: z.boolean().optional(),
    /** With `closed: true`: the day the Facebook group was paused. Without it: today, as of now. */
    closedOn: day.optional(),
    /** `true`: the move is cancelled, as of now. `false`: it is open again. */
    cancelled: z.boolean().optional(),
  })
  .refine((b) => Object.keys(b).length > 0, "Nothing to change")
  .refine((b) => b.closedOn === undefined || b.closed === true, "closedOn goes with closed: true")
  .meta({ id: "FacebookImportSettingsBody" });
