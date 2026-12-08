import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { facebookImportRepo, groupFeaturesRepo } from "../../data/index.ts";
import type { DataContext } from "../../data/index.ts";
import type { GroupAccessRow } from "../../data/groups.ts";
import { defineRoute, groupExists } from "../../http/define-route.ts";
import { ok } from "../../http/envelope.ts";
import { requireGroupScope } from "../../http/group-scope.ts";
import { Problem } from "../../http/problems.ts";
import { t } from "../../lib/i18n.ts";
import { composePost } from "../../modules/content/write.ts";
import { canAdminister } from "../../modules/groups/access.ts";
import { verificationPolicy } from "../../modules/verification/policy.ts";
import importMessages from "./messages.ts";
import {
  FacebookImportPreferencesBodySchema,
  FacebookImportSettingsBodySchema,
  FacebookImportStateSchema,
  ImportFacebookBodySchema,
} from "./schemas.ts";

/**
 * MOVING A FACEBOOK GROUP, ONE MEMBER AT A TIME — the `facebook_import` group experiment.
 *
 *   GET    /groups/{ref}/facebook-import           the viewer's state: key, limits, own import, waiting
 *   POST   /groups/{ref}/facebook-import           move the viewer's own posts and comments in
 *   PATCH  /groups/{ref}/facebook-import           the viewer's two choices, after the move
 *   DELETE /groups/{ref}/facebook-import           remove everything the viewer moved
 *   PUT    /groups/{ref}/facebook-import/settings  the admins' choices: limit, deadline, closed, cancelled
 *
 * EVERY MEMBER MOVES ONLY THEIR OWN WORDS, and NOBODY IS ASKED ANYTHING
 * afterwards. A comment on somebody else's post waits, readable by its author
 * alone, and is placed automatically once that person has moved and allows
 * replies under their posts (drizzle/0183, `app_fb_import_place`).
 *
 * THE LATER OF TWO LIMITS WINS. The admins may say "nothing before 2024"; a
 * member may say "nothing before 2025" for their own move. Whichever date is
 * later is the one that applies, here on the server, whatever the page sent.
 *
 * THE CLEAN CUT. The admins mark the Facebook group as permanently moved once
 * they have frozen it there; nothing written on Facebook after that moves
 * here, even if the group is reopened. They may also cancel the move: nobody
 * can start moving while it is cancelled, and what has moved stays until each
 * member removes it.
 */

const RefParams = z.object({ ref: z.string().min(1).meta({ description: "Group id or slug" }) });

function isMember(access: GroupAccessRow): boolean {
  return access.status === "active";
}

async function featureOn(ctx: DataContext, groupId: number): Promise<boolean> {
  return groupFeaturesRepo.hasFeature(ctx, groupId, "facebook_import");
}

/**
 * Facebook text is plain text, Theta's bodies are markdown: escape what
 * markdown would read as formatting, so "*de sorte huse" stays as written.
 * Links are left alone so they still become links.
 */
export function plainToMarkdown(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/(https?:\/\/[^\s]+)/g)
    .map((part, i) => (i % 2 ? part : part.replace(/([\\`*_[\]<>~|])/g, "\\$1")))
    .join("")
    .replace(/^(\s*)([#+-]|\d+[.)])(?=\s)/gm, "$1\\$2");
}

/** The platform's own time zone: a day the admin names is a day there. */
const ZONE = "Europe/Copenhagen";

/** Today, as `YYYY-MM-DD`, in the platform's zone. */
export function todayHere(at = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(at);
}

/**
 * The last second of a `YYYY-MM-DD` day in the platform's zone: the Facebook
 * group was paused that day, so everything written on it that day still counts.
 */
export function endOfDayHere(day: string): Date {
  const guess = Date.parse(`${day}T23:59:59Z`);
  const wall = (at: number) => {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: ZONE, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(at);
    const n = (type: string) => Number(parts.find((x) => x.type === type)?.value ?? 0);
    return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
  };
  const first = guess - (wall(guess) - guess);
  return new Date(guess - (wall(first) - first));
}

/** The later of two `YYYY-MM-DD` limits; `null` is no limit. */
export function laterOf(a: string | null, b: string | null): string | null {
  if (a == null) return b;
  if (b == null) return a;
  return a > b ? a : b;
}

/**
 * One item through the composer's own write path: the text rendered once, and
 * the files checked the way a post's are — the viewer's own uploads, minted for
 * THIS group, anything else dropped (`resolveStructured`).
 */
async function compose(ctx: DataContext, groupId: number, text: string, uploadIds: number[]) {
  const composed = await composePost(ctx, {
    raw: plainToMarkdown(text.trim()),
    attachments: uploadIds.map((id) => ({ upload_id: id })),
    allowAnonymous: false,
    groupId,
    attachmentScope: { scope: "group", target: groupId },
  });
  return {
    bodyRaw: composed.bodyRaw,
    bodyHtml: composed.bodyHtml,
    bodyBlocks: composed.bodyBlocks,
    attachments: composed.attachments,
  };
}

async function buildState(ctx: DataContext, access: GroupAccessRow) {
  const groupId = access.groupId;
  const key = await facebookImportRepo.groupKey(ctx, groupId);
  if (key == null) throw new Problem("forbidden", { message: t(importMessages).onlyMembers });
  const isAdmin = canAdminister(access);
  const [settings, mine, waiting, progress] = await Promise.all([
    facebookImportRepo.groupSettings(ctx, groupId),
    facebookImportRepo.ownImport(ctx, groupId),
    facebookImportRepo.waitingStatus(ctx, groupId),
    isAdmin ? facebookImportRepo.progress(ctx, groupId) : Promise.resolve(null),
  ]);
  const placed = mine ? await facebookImportRepo.placedCounts(ctx, mine.id) : null;
  const replies = mine ? await facebookImportRepo.repliesOnTheta(ctx, mine.id) : 0;
  return {
    key,
    groupSince: settings.since,
    closedAt: settings.closedAt?.toISOString() ?? null,
    deadline: settings.deadline,
    cancelledAt: settings.cancelledAt?.toISOString() ?? null,
    isAdmin,
    progress,
    verificationRequiredFrom: verificationPolicy().requiredFrom,
    mine:
      mine && placed
        ? {
            id: mine.id,
            postCount: mine.postCount,
            commentCount: mine.commentCount,
            waitingCount: mine.waitingCount,
            mediaCount: mine.mediaCount,
            placedCount: placed.placed,
            guessedCount: placed.guessed,
            acceptReplies: mine.acceptReplies,
            placeUncertain: mine.placeUncertain,
            since: mine.since,
            formerNameCount: mine.formerCodes.length,
            repliesOnTheta: replies,
            createdAt: mine.createdAt.toISOString(),
          }
        : null,
    waiting,
  };
}

/** A signed-in active member, in a group with the experiment on. */
async function requireMemberHere(ctx: DataContext, access: GroupAccessRow): Promise<void> {
  if (!(await featureOn(ctx, access.groupId))) throw new Problem("notFound");
  if (!isMember(access)) throw new Problem("forbidden", { message: t(importMessages).onlyMembers });
}

export async function facebookImportRoutes(app: FastifyInstance): Promise<void> {
  defineRoute(app, {
    method: "GET",
    url: "/groups/:ref/facebook-import",
    visibility: groupExists,
    summary: "Din flytning fra Facebook i denne gruppe.",
    description:
      "Active members, experiment on. The group's key for name codes, the admins' limit, the " +
      "viewer's own import, and where their waiting comments stand.",
    schema: { params: RefParams },
    response: { data: FacebookImportStateSchema },
    handler: async (request) => {
      if (!request.optionalUser()) throw new Problem("unauthenticated");
      const { access } = requireGroupScope(request);
      return ok(
        await request.data(async (ctx) => {
          await requireMemberHere(ctx, access);
          return buildState(ctx, access);
        }),
      );
    },
  });

  defineRoute(app, {
    method: "POST",
    url: "/groups/:ref/facebook-import",
    visibility: groupExists,
    status: 201,
    summary: "Flyt dine egne opslag og kommentarer fra Facebook hertil.",
    description:
      "Active members, experiment on, once per member (409 while an import exists). Posts and " +
      "comments on the member's own posts are written at once, with their files, dated as on " +
      "Facebook and without notifications. Comments on other people wait for them; any that can " +
      "be placed already are. Anything written before the later of the two limits, or after the " +
      "Facebook group was marked permanently moved, is left out. 409 while the move is cancelled.",
    schema: { params: RefParams, body: ImportFacebookBodySchema },
    response: { data: FacebookImportStateSchema },
    handler: async (request) => {
      const user = request.optionalUser();
      if (!user) throw new Problem("unauthenticated");
      const { access } = requireGroupScope(request);
      const body = request.body;
      return ok(
        await request.data(async (ctx) => {
          await requireMemberHere(ctx, access);
          const settings = await facebookImportRepo.groupSettings(ctx, access.groupId);
          if (settings.cancelledAt) throw new Problem("conflict", { message: t(importMessages).moveCancelled });
          const since = laterOf(settings.since, body.since);
          const from = since ? Date.parse(`${since}T00:00:00Z`) : -Infinity;
          const until = settings.closedAt ? settings.closedAt.getTime() : Infinity;
          const kept = <T extends { createdAt: string; text: string; uploadIds: number[] }>(items: T[]) =>
            items.filter((x) => {
              const at = Date.parse(x.createdAt);
              return at >= from && at <= until && (x.text.trim() || x.uploadIds.length);
            });
          const g = access.groupId;
          const posts = [];
          for (const p of kept(body.posts)) {
            posts.push({ ref: p.ref, createdAt: new Date(p.createdAt), ...(await compose(ctx, g, p.text, p.uploadIds)) });
          }
          const comments = [];
          for (const c of kept(body.comments)) {
            comments.push({ parentRef: c.parentRef, createdAt: new Date(c.createdAt), ...(await compose(ctx, g, c.text, c.uploadIds)) });
          }
          const waiting = [];
          for (const w of kept(body.waiting)) {
            waiting.push({
              personCode: w.personCode,
              onKind: w.on,
              createdAt: new Date(w.createdAt),
              ...(await compose(ctx, g, w.text, w.uploadIds)),
            });
          }
          const id = await facebookImportRepo.createImport(ctx, {
            groupId: g,
            userId: user.id,
            authorCode: body.authorCode,
            acceptReplies: body.acceptReplies,
            placeUncertain: body.placeUncertain,
            since: body.since,
            posts,
            comments,
            waiting,
          });
          if (id == null) throw new Problem("conflict", { message: t(importMessages).alreadyImported });
          await facebookImportRepo.place(ctx, g);
          return buildState(ctx, access);
        }),
      );
    },
  });

  defineRoute(app, {
    method: "PATCH",
    url: "/groups/:ref/facebook-import",
    visibility: groupExists,
    summary: "Skift dine valg for flytningen.",
    description:
      "The viewer's own import only. `acceptReplies: false` takes the replies already placed under " +
      "their posts back to waiting; `true`, `placeUncertain: true` and new `formerCodes` place what " +
      "now can be.",
    schema: { params: RefParams, body: FacebookImportPreferencesBodySchema },
    response: { data: FacebookImportStateSchema },
    handler: async (request) => {
      if (!request.optionalUser()) throw new Problem("unauthenticated");
      const { access } = requireGroupScope(request);
      const body = request.body;
      return ok(
        await request.data(async (ctx) => {
          await requireMemberHere(ctx, access);
          const mine = await facebookImportRepo.ownImport(ctx, access.groupId);
          if (!mine) throw new Problem("notFound", { message: t(importMessages).nothingToUndo });
          await facebookImportRepo.setPreferences(ctx, mine, body);
          await facebookImportRepo.place(ctx, access.groupId);
          return buildState(ctx, access);
        }),
      );
    },
  });

  defineRoute(app, {
    method: "DELETE",
    url: "/groups/:ref/facebook-import",
    visibility: groupExists,
    summary: "Fjern alt, du har flyttet hertil fra Facebook.",
    description:
      "The viewer's own import only. Their moved posts and comments are deleted; other members' " +
      "comments that had been placed under those posts go back to waiting.",
    schema: { params: RefParams },
    response: { data: FacebookImportStateSchema },
    handler: async (request) => {
      if (!request.optionalUser()) throw new Problem("unauthenticated");
      const { access } = requireGroupScope(request);
      return ok(
        await request.data(async (ctx) => {
          await requireMemberHere(ctx, access);
          const mine = await facebookImportRepo.ownImport(ctx, access.groupId);
          if (!mine) throw new Problem("notFound", { message: t(importMessages).nothingToUndo });
          await facebookImportRepo.deleteImport(ctx, mine);
          return buildState(ctx, access);
        }),
      );
    },
  });

  defineRoute(app, {
    method: "PUT",
    url: "/groups/:ref/facebook-import/settings",
    visibility: groupExists,
    summary: "Gruppens valg for flytningen fra Facebook.",
    description:
      "The group's admins; what the body leaves out stays as it is. `since`: nothing written on " +
      "Facebook before it moves here, whatever a member chooses. `deadline`: the announced moving " +
      "deadline (soft). `closed: true`: the Facebook group is permanently moved, as of the end of " +
      "`closedOn` (the day it was paused, in the platform's zone; not later than today) or as of now " +
      "without it, and nothing written there later moves here. `cancelled: true`: nobody can start moving. Limits " +
      "apply to what is moved and placed from now on, not to what has moved already.",
    schema: { params: RefParams, body: FacebookImportSettingsBodySchema },
    response: { data: FacebookImportStateSchema },
    handler: async (request) => {
      if (!request.optionalUser()) throw new Problem("unauthenticated");
      const { access } = requireGroupScope(request);
      const body = request.body;
      return ok(
        await request.data(async (ctx) => {
          await requireMemberHere(ctx, access);
          if (!canAdminister(access)) throw new Problem("forbidden", { message: t(importMessages).onlyAdmins });
          const now = new Date();
          if (body.closedOn && body.closedOn > todayHere(now))
            throw new Problem("validationFailed", { message: t(importMessages).pausedInFuture });
          const closedAt = body.closedOn ? endOfDayHere(body.closedOn) : now;
          await facebookImportRepo.updateGroupSettings(ctx, access.groupId, {
            ...(body.since !== undefined ? { since: body.since } : {}),
            ...(body.deadline !== undefined ? { deadline: body.deadline } : {}),
            ...(body.closed !== undefined ? { closedAt: body.closed ? closedAt : null } : {}),
            ...(body.cancelled !== undefined ? { cancelledAt: body.cancelled ? now : null } : {}),
          });
          await facebookImportRepo.place(ctx, access.groupId);
          return buildState(ctx, access);
        }),
      );
    },
  });
}
