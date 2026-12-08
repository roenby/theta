import { and, eq, sql } from "drizzle-orm";
import { fbImports, fbImportSettings, fbImportWaiting, posts } from "../db/schema/index.ts";
import type { Block } from "../lib/body-blocks.ts";
import { replaceAttachments, type NewAttachment } from "./content.ts";
import type { DataContext } from "./context.ts";

/**
 * The `facebook_import` group experiment's repository. RLS (drizzle/0183)
 * makes an import and its waiting comments the viewer's own and the group's
 * limit its admins'; what crosses between members goes through the narrow
 * functions of that migration and nothing else.
 */

export interface ImportRow {
  id: number;
  groupId: number;
  userId: number;
  authorCode: string;
  formerCodes: string[];
  acceptReplies: boolean;
  placeUncertain: boolean;
  since: string | null;
  postCount: number;
  commentCount: number;
  waitingCount: number;
  mediaCount: number;
  createdAt: Date;
}

export interface RenderedText {
  bodyRaw: string;
  bodyHtml: string;
  bodyBlocks: Block[];
}

export interface NewImportedPost extends RenderedText {
  ref: string;
  createdAt: Date;
  attachments: NewAttachment[];
}
export interface NewImportedComment extends RenderedText {
  parentRef: string;
  createdAt: Date;
  attachments: NewAttachment[];
}
export interface NewWaitingComment extends RenderedText {
  personCode: string;
  onKind: "post" | "comment";
  createdAt: Date;
  attachments: NewAttachment[];
}

const importColumns = {
  id: fbImports.id,
  groupId: fbImports.groupId,
  userId: fbImports.userId,
  authorCode: fbImports.authorCode,
  formerCodes: fbImports.formerCodes,
  acceptReplies: fbImports.acceptReplies,
  placeUncertain: fbImports.placeUncertain,
  since: fbImports.since,
  postCount: fbImports.postCount,
  commentCount: fbImports.commentCount,
  waitingCount: fbImports.waitingCount,
  mediaCount: fbImports.mediaCount,
  createdAt: fbImports.createdAt,
};

/** The group's key for name codes; `null` for anyone who is not an active member. */
export async function groupKey(ctx: DataContext, groupId: number): Promise<string | null> {
  const rows = await ctx.tx.execute<{ key: string | null }>(sql`SELECT app_fb_import_key(${groupId}) AS key`);
  return rows[0]?.key ?? null;
}

/** The group's admins' choices for the move. */
export interface GroupSettings {
  /** `YYYY-MM-DD`: nothing written before it moves here. `null`: no limit. */
  since: string | null;
  /** When the Facebook group was marked permanently moved: nothing written after it moves here. */
  closedAt: Date | null;
  /** The announced moving deadline, `YYYY-MM-DD`. Soft. */
  deadline: string | null;
  /** When the move was cancelled: nobody can start moving while it is set. */
  cancelledAt: Date | null;
}

const NO_SETTINGS: GroupSettings = { since: null, closedAt: null, deadline: null, cancelledAt: null };

export async function groupSettings(ctx: DataContext, groupId: number): Promise<GroupSettings> {
  const [row] = await ctx.tx
    .select({
      since: fbImportSettings.since,
      closedAt: fbImportSettings.closedAt,
      deadline: fbImportSettings.deadline,
      cancelledAt: fbImportSettings.cancelledAt,
    })
    .from(fbImportSettings)
    .where(eq(fbImportSettings.groupId, groupId))
    .limit(1);
  return row ?? NO_SETTINGS;
}

/** Change some of the admins' choices. RLS lets only the group's admins write them. */
export async function updateGroupSettings(
  ctx: DataContext,
  groupId: number,
  change: Partial<GroupSettings>,
): Promise<void> {
  const set = { ...change, updatedAt: new Date() };
  await ctx.tx
    .insert(fbImportSettings)
    .values({ groupId, ...change })
    .onConflictDoUpdate({ target: fbImportSettings.groupId, set });
}

/** For the group's admins: how far the move has come, in counts only — `app_fb_import_progress`. */
export async function progress(
  ctx: DataContext,
  groupId: number,
): Promise<{ moved: number; waiting: number; waitingPeople: number } | null> {
  const rows = await ctx.tx.execute<{ moved: number; waiting: number; waiting_people: number }>(
    sql`SELECT moved, waiting, waiting_people FROM app_fb_import_progress(${groupId})`,
  );
  const r = rows[0];
  return r ? { moved: Number(r.moved), waiting: Number(r.waiting), waitingPeople: Number(r.waiting_people) } : null;
}

/**
 * Comments written ON THETA under the member's moved posts: what undo would
 * delete for good. (Others' moved comments under them go back to waiting.)
 */
export async function repliesOnTheta(ctx: DataContext, importId: number): Promise<number> {
  const rows = await ctx.tx.execute<{ n: number }>(sql`
    SELECT count(*)::int AS n FROM posts c
      JOIN posts r ON r.id = c.parent_id
     WHERE r.fb_import_id = ${importId} AND c.fb_import_id IS NULL AND c.deleted_at IS NULL
  `);
  return Number(rows[0]?.n ?? 0);
}

/** The viewer's own import into this group, if they have made one. */
export async function ownImport(ctx: DataContext, groupId: number): Promise<ImportRow | null> {
  if (ctx.viewer.id == null) return null;
  const [row] = await ctx.tx
    .select(importColumns)
    .from(fbImports)
    .where(and(eq(fbImports.groupId, groupId), eq(fbImports.userId, ctx.viewer.id)))
    .limit(1);
  return row ?? null;
}

async function insertImportedPost(
  ctx: DataContext,
  groupId: number,
  authorId: number,
  importId: number,
  item: RenderedText & { createdAt: Date; attachments: NewAttachment[] },
  parentId: number | null,
): Promise<number> {
  const [row] = await ctx.tx
    .insert(posts)
    .values({
      containerType: "group",
      containerId: groupId,
      groupId,
      parentId,
      authorId,
      bodyRaw: item.bodyRaw,
      bodyHtml: item.bodyHtml,
      bodyBlocks: item.bodyBlocks,
      fbImportId: importId,
      createdAt: item.createdAt,
      updatedAt: item.createdAt,
      publishedAt: item.createdAt,
      bumpedAt: item.createdAt,
    })
    .returning({ id: posts.id });
  if (!row) throw new Error("imported post insert returned no row");
  await replaceAttachments(ctx, row.id, item.attachments);
  return row.id;
}

/**
 * Write one member's import: their posts and their comments on their own posts
 * as ordinary posts with their photos and videos, already published, dated as
 * on Facebook and carrying `fb_import_id`; their comments on other people as
 * waiting rows. Nothing is enqueued, so nobody is notified. `null` when the
 * viewer has an import here already (the unique index is the arbiter, so two
 * tabs cannot both win).
 */
export async function createImport(
  ctx: DataContext,
  input: {
    groupId: number;
    userId: number;
    authorCode: string;
    acceptReplies: boolean;
    placeUncertain: boolean;
    since: string | null;
    posts: NewImportedPost[];
    comments: NewImportedComment[];
    waiting: NewWaitingComment[];
  },
): Promise<number | null> {
  // Distinct files: the export repeats a photo where it was shared more than once.
  const mediaCount = new Set([...input.posts, ...input.comments, ...input.waiting].flatMap((x) => x.attachments.map((a) => a.uploadId))).size;
  const [imp] = await ctx.tx
    .insert(fbImports)
    .values({
      groupId: input.groupId,
      userId: input.userId,
      authorCode: input.authorCode,
      acceptReplies: input.acceptReplies,
      placeUncertain: input.placeUncertain,
      since: input.since,
      postCount: input.posts.length,
      commentCount: 0,
      waitingCount: input.waiting.length,
      mediaCount,
    })
    .onConflictDoNothing()
    .returning({ id: fbImports.id });
  if (!imp) return null;

  const idOf = new Map<string, number>();
  for (const p of input.posts) idOf.set(p.ref, await insertImportedPost(ctx, input.groupId, input.userId, imp.id, p, null));

  const roots = new Set<number>();
  for (const c of input.comments) {
    const parentId = idOf.get(c.parentRef);
    if (parentId == null) continue;
    await insertImportedPost(ctx, input.groupId, input.userId, imp.id, c, parentId);
    roots.add(parentId);
  }
  await refreshReplyCounts(ctx, [...roots]);
  await ctx.tx
    .update(fbImports)
    .set({ commentCount: input.comments.filter((c) => idOf.has(c.parentRef)).length })
    .where(eq(fbImports.id, imp.id));

  if (input.waiting.length > 0) {
    await ctx.tx.insert(fbImportWaiting).values(
      input.waiting.map((w) => ({
        importId: imp.id,
        groupId: input.groupId,
        authorId: input.userId,
        personCode: w.personCode,
        onKind: w.onKind,
        bodyRaw: w.bodyRaw,
        bodyHtml: w.bodyHtml,
        bodyBlocks: w.bodyBlocks,
        media: w.attachments.map((a) => ({ uploadId: a.uploadId, kind: a.kind })),
        originalAt: w.createdAt,
      })),
    );
  }
  return imp.id;
}

/** Imported comments always hang directly under a top-level post. */
async function refreshReplyCounts(ctx: DataContext, rootIds: number[]): Promise<void> {
  if (rootIds.length === 0) return;
  await ctx.tx.execute(sql`
    UPDATE posts r
       SET reply_count = (SELECT count(*)::int FROM posts c
                           WHERE c.parent_id = r.id AND c.deleted_at IS NULL AND c.published_at IS NOT NULL)
     WHERE r.id IN (${sql.join(
       rootIds.map((n) => sql`${n}`),
       sql`, `,
     )})
  `);
}

/**
 * The member's choices, changed after the move: replies, guesses, former names. Stopping replies takes the
 * replies already placed under their posts back to waiting.
 */
export async function setPreferences(
  ctx: DataContext,
  row: ImportRow,
  prefs: {
    acceptReplies?: boolean | undefined;
    placeUncertain?: boolean | undefined;
    formerCodes?: string[] | undefined;
  },
): Promise<void> {
  const set: { acceptReplies?: boolean; placeUncertain?: boolean; formerCodes?: string[] } = {};
  if (prefs.acceptReplies !== undefined) set.acceptReplies = prefs.acceptReplies;
  if (prefs.placeUncertain !== undefined) set.placeUncertain = prefs.placeUncertain;
  if (prefs.formerCodes !== undefined) set.formerCodes = [...new Set(prefs.formerCodes)].filter((c) => c !== row.authorCode);
  if (Object.keys(set).length === 0) return;
  await ctx.tx.update(fbImports).set(set).where(eq(fbImports.id, row.id));
  if (prefs.acceptReplies === false && row.acceptReplies) {
    await ctx.tx.execute(sql`SELECT app_fb_import_unplace_replies(${row.groupId})`);
  }
}

/**
 * Undo: delete the import, and with it (cascades) every post and comment it
 * brought and every comment it left waiting. Other members' comments that had
 * been placed under these posts go with them, and their waiting rows are open
 * again (`placed_post_id` ON DELETE SET NULL).
 */
export async function deleteImport(ctx: DataContext, row: ImportRow): Promise<void> {
  // Posts of OTHER members whose counters this undo changes: those the viewer's
  // placed comments were under.
  const touched = await ctx.tx.execute<{ id: number }>(sql`
    SELECT DISTINCT c.parent_id AS id FROM posts c
      JOIN posts r ON r.id = c.parent_id
     WHERE c.fb_import_id = ${row.id} AND (r.fb_import_id IS DISTINCT FROM ${row.id})
  `);
  await ctx.tx.delete(fbImports).where(eq(fbImports.id, row.id));
  await refreshReplyCounts(ctx, [...touched].map((r) => Number(r.id)));
}

export type WaitingStatus = "absent" | "collision" | "optout" | "uncertain" | "nofit" | "before" | "after";

/** The viewer's own waiting comments, per code, and where each stands — `app_fb_import_waiting_status`. */
export async function waitingStatus(
  ctx: DataContext,
  groupId: number,
): Promise<{ personCode: string; waiting: number; status: WaitingStatus }[]> {
  const rows = await ctx.tx.execute<{ person_code: string; waiting: number; status: WaitingStatus }>(
    sql`SELECT person_code, waiting, status FROM app_fb_import_waiting_status(${groupId})`,
  );
  return [...rows].map((r) => ({ personCode: r.person_code, waiting: Number(r.waiting), status: r.status }));
}

/** How many of the viewer's comments on others have been placed, and of those how many were guesses. */
export async function placedCounts(ctx: DataContext, importId: number): Promise<{ placed: number; guessed: number }> {
  const [row] = await ctx.tx
    .select({
      placed: sql<number>`count(*) FILTER (WHERE ${fbImportWaiting.placedPostId} IS NOT NULL)::int`,
      guessed: sql<number>`count(*) FILTER (WHERE ${fbImportWaiting.confidence} = 'guess')::int`,
    })
    .from(fbImportWaiting)
    .where(eq(fbImportWaiting.importId, importId));
  return { placed: Number(row?.placed ?? 0), guessed: Number(row?.guessed ?? 0) };
}

/** Place every waiting comment that can be placed; the number placed. */
export async function place(ctx: DataContext, groupId: number): Promise<number> {
  const rows = await ctx.tx.execute<{ placed: number }>(sql`SELECT app_fb_import_place(${groupId}) AS placed`);
  return Number(rows[0]?.placed ?? 0);
}
