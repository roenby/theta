import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, jsonb, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";
import type { Block } from "../../lib/body-blocks.ts";
import { createdAtOnly, fk, publicPk, ts } from "./_shared.ts";
import { groups } from "./groups.ts";
import { posts } from "./posts.ts";
import { users } from "./users.ts";

/**
 * MOVING A FACEBOOK GROUP, ONE MEMBER AT A TIME — the `facebook_import` group
 * experiment. See `drizzle/0183_facebook_import.sql` for the RLS and the
 * SECURITY DEFINER functions, and `src/experiments/facebook-import/README.md`.
 *
 * Nobody imports anybody else's words. Each member reads THEIR OWN Facebook
 * export in their browser and sends only their own posts and comments. A
 * comment on another person's post cannot be placed until that person has
 * moved too and said the replies were to them, so until then it waits here,
 * readable by its author alone, carrying a CODE for the other person instead
 * of a name: HMAC-SHA-256 under the group's key (`fb_import_keys`) of the name
 * as the export spells it, computed in the browser.
 */

/** One member's import into one group. Undo is deleting the row: everything it brought cascades. */
export const fbImports = pgTable(
  "fb_imports",
  {
    id: publicPk("fb_imports"),
    groupId: fk()
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    userId: fk()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The code of the member's OWN name as their export spells it — what other members' waiting comments match. */
    authorCode: text().notNull(),
    /** Codes of names the member went by on Facebook before; matched like `authorCode`. */
    formerCodes: text().array().notNull().default(sql`'{}'::text[]`),
    /** Others' replies to this member may be placed under their moved posts. */
    acceptReplies: boolean().notNull().default(true),
    /** This member's own comments on others may be placed where the place is uncertain. */
    placeUncertain: boolean().notNull().default(false),
    /** The earliest date the member chose to move from (the group's may be later). */
    since: date({ mode: "string" }),
    postCount: integer().notNull().default(0),
    commentCount: integer().notNull().default(0),
    waitingCount: integer().notNull().default(0),
    mediaCount: integer().notNull().default(0),
    ...createdAtOnly,
  },
  (t) => [
    uniqueIndex("fb_imports_group_id_user_id_key").on(t.groupId, t.userId),
    index("fb_imports_group_id_author_code_idx").on(t.groupId, t.authorCode),
  ],
);

/** The group's admins' choices. Members read them; admins write them. */
export const fbImportSettings = pgTable("fb_import_settings", {
  groupId: fk()
    .primaryKey()
    .references(() => groups.id, { onDelete: "cascade" }),
  /** Nothing written on Facebook before this date moves here; NULL means no limit. */
  since: date({ mode: "string" }),
  /**
   * When the admins marked the Facebook group as permanently moved. Nothing
   * written on Facebook after this moves here, even if the group is reopened.
   */
  closedAt: ts(),
  /** The moving deadline the admins announced. Soft: moving after it still works. */
  deadline: date({ mode: "string" }),
  /** When the admins cancelled the move. Nobody can start moving while it is set. */
  cancelledAt: ts(),
  updatedAt: ts().notNull().default(sql`now()`),
});

/** The group's secret for name codes. Read only through `app_fb_import_key` (members). */
export const fbImportKeys = pgTable("fb_import_keys", {
  groupId: fk()
    .primaryKey()
    .references(() => groups.id, { onDelete: "cascade" }),
  key: text().notNull(),
  ...createdAtOnly,
});

/**
 * A comment on somebody who has not (yet) moved, or has not confirmed.
 * KEPT after it is placed, pointing at the comment it became: if the other
 * person later removes what they moved, that comment goes with their post
 * (`ON DELETE SET NULL`) and this row is waiting again.
 */
export const fbImportWaiting = pgTable(
  "fb_import_waiting",
  {
    id: publicPk("fb_import_waiting"),
    importId: fk()
      .notNull()
      .references(() => fbImports.id, { onDelete: "cascade" }),
    groupId: fk()
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    authorId: fk()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    personCode: text().notNull(),
    /** Whether the export said it answered the person's post or one of their comments. */
    onKind: text().notNull(),
    bodyRaw: text().notNull(),
    bodyHtml: text().notNull(),
    bodyBlocks: jsonb().$type<Block[]>(),
    /** Its photos and videos, already uploaded (scope: the group), attached when it is placed. */
    media: jsonb().$type<{ uploadId: number; kind: string }[]>().notNull().default(sql`'[]'::jsonb`),
    /** When it was written on Facebook. */
    originalAt: ts().notNull(),
    placedPostId: fk().references(() => posts.id, { onDelete: "set null" }),
    /** `matched`: the place is clear; `guess`: the best of several, placed because the author allowed it. */
    confidence: text(),
    /** Why it is still waiting after the last try: no post of the person fits, or none fits clearly enough. */
    outcome: text(),
    ...createdAtOnly,
  },
  (t) => [
    check("fb_import_waiting_on_kind_check", sql`${t.onKind} IN ('post', 'comment')`),
    check("fb_import_waiting_confidence_check", sql`${t.confidence} IS NULL OR ${t.confidence} IN ('matched', 'guess')`),
    check("fb_import_waiting_outcome_check", sql`${t.outcome} IS NULL OR ${t.outcome} IN ('nofit', 'uncertain')`),
    index("fb_import_waiting_open_idx").on(t.groupId, t.personCode).where(sql`${t.placedPostId} IS NULL`),
    index("fb_import_waiting_import_id_idx").on(t.importId),
    index("fb_import_waiting_placed_post_id_idx").on(t.placedPostId).where(sql`${t.placedPostId} IS NOT NULL`),
  ],
);
