import { createHmac } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "../../../src/server.ts";
import { laterOf, plainToMarkdown } from "../../../src/experiments/facebook-import/routes.ts";
import {
  admin,
  closeFactories,
  createGroup,
  createMembership,
  createUser,
  setGroupFeature,
  uniq,
  type SeededGroup,
  type SeededUser,
} from "../../factories.ts";
import { api, signIn } from "../../groups-factories.ts";

/**
 * ============================================================================
 * MOVING A FACEBOOK GROUP, ONE MEMBER AT A TIME — the `facebook_import` experiment
 * ============================================================================
 *
 * Members move their own words, and nobody is asked anything afterwards.
 * Anna's comment on Bo's post waits, seen by nobody but Anna, and is placed
 * under the right one of Bo's posts as soon as Bo has moved — by time, company
 * and shared words. An unclear one waits unless Anna allows guesses. The later
 * of the admins' and the member's start dates wins. Two members with the same
 * name stop placement for that name; a member who will not have replies under
 * their posts gets none. The admins can mark the Facebook group permanently
 * moved (nothing written later moves), set a deadline, and cancel the move.
 */

let app: FastifyInstance;
let anna: SeededUser;
let bo: SeededUser;
let clara: SeededUser;
let dora: SeededUser;
let eve: SeededUser;
let stranger: SeededUser;
let group: SeededGroup;
let quiet: SeededGroup;
const cookie: Record<string, string> = {};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Body = { data: any; error?: { code: string } };
const call = async (who: string, method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", url: string, payload?: unknown) => {
  const res = await api(app, { method, url: `/api/v1${url}`, cookie: cookie[who], payload });
  return { statusCode: res.statusCode, body: res.json<Body>() };
};
const code = (key: string, name: string) =>
  createHmac("sha256", key).update(name.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim()).digest("hex");
const at = (y: number, mo: number, d: number, h = 12) => new Date(Date.UTC(y, mo - 1, d, h)).toISOString();
const move = (who: string, body: Record<string, unknown>) =>
  call(who, "POST", `/groups/${group.id}/facebook-import`, { consent: true, posts: [], comments: [], waiting: [], ...body });
const state = async (who: string) => (await call(who, "GET", `/groups/${group.id}/facebook-import`)).body.data;

/** What the unprivileged role sees, as one viewer — RLS, not the routes. */
async function asViewer<T>(userId: number, q: (tx: typeof admin) => Promise<T>): Promise<T> {
  return admin.begin(async (tx) => {
    await tx`SET LOCAL ROLE theta_app`;
    await tx`SELECT set_config('app.user_id', ${String(userId)}, true)`;
    return q(tx as unknown as typeof admin);
  }) as Promise<T>;
}

async function groupUpload(userId: number, groupId: number, ext: "jpg" | "pdf" = "jpg"): Promise<number> {
  const name = `${uniq("fil")}.${ext}`;
  const type = ext === "pdf" ? "application/pdf" : "image/jpeg";
  const [row] = await admin<{ id: string }[]>`
    INSERT INTO uploads (sha1, original_filename, url, extension, content_type, filesize, user_id, scope_type, scope_id, status)
    VALUES (${uniq("sha")}, ${name}, ${`/uploads/${name}`}, ${ext}, ${type}, 2048, ${userId}, 'group', ${groupId}, 'ready')
    RETURNING id`;
  return Number(row!.id);
}

/** Whose post each of Anna's moved comments sits under, and how sure. */
async function annasPlaced() {
  return admin<{ text: string; under: string; confidence: string | null }[]>`
    SELECT c.body_raw AS text, p.body_raw AS under, w.confidence
      FROM posts c JOIN posts p ON p.id = c.parent_id
      LEFT JOIN fb_import_waiting w ON w.placed_post_id = c.id
     WHERE c.author_id = ${anna.id} AND p.author_id <> ${anna.id} ORDER BY c.created_at`;
}

let key: string;

beforeAll(async () => {
  app = await buildServer();
  await app.ready();
  anna = await createUser({ name: "Anna Holm" });
  bo = await createUser({ name: "Bo Kjær" });
  clara = await createUser({ name: "Clara Lind" });
  dora = await createUser({ name: "Dora Due" });
  eve = await createUser({ name: "Eve Andersen" });
  stranger = await createUser({ name: "Frede Fremmed" });
  for (const [k, u] of Object.entries({ anna, bo, clara, dora, eve, stranger })) cookie[k] = await signIn(u.id);
  group = await createGroup({ privacyLevel: "private_group", slug: uniq("solsikken") });
  quiet = await createGroup({ privacyLevel: "private_group", slug: uniq("uden") });
  for (const u of [anna, bo, clara, dora, eve]) {
    await createMembership(u.id, group.id, u === anna ? { role: "admin" } : {});
    await createMembership(u.id, quiet.id);
  }
  await setGroupFeature(group.id, "facebook_import", true);
});

afterAll(async () => {
  await app.close();
  await closeFactories();
});

describe("who may use it", () => {
  it("is not there for a group without the experiment, nor for somebody outside a private group", async () => {
    expect((await call("anna", "GET", `/groups/${quiet.id}/facebook-import`)).statusCode).toBe(404);
    // `group_features` is read under the viewer's RLS: absent, not forbidden.
    expect((await call("stranger", "GET", `/groups/${group.id}/facebook-import`)).statusCode).toBe(404);
  });

  it("gives every member the same key, and only the admin the group's limit to set", async () => {
    const a = await state("anna");
    key = a.key;
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(a).toMatchObject({
      groupSince: null,
      closedAt: null,
      deadline: null,
      cancelledAt: null,
      isAdmin: true,
      progress: { moved: 0, waiting: 0, waitingPeople: 0 },
      mine: null,
      waiting: [],
    });
    const b = await state("bo");
    expect(b.key).toBe(key);
    expect(b.isAdmin).toBe(false);
    // Counts are for the admins only.
    expect(b.progress).toBeNull();
  });
});

describe("one member at a time, and nobody is asked", () => {
  it("writes Anna's posts with her own photo — not somebody else's — and keeps her comments on Bo waiting", async () => {
    const mine = await groupUpload(anna.id, group.id);
    const bos = await groupUpload(bo.id, group.id);
    const res = await move("anna", {
      authorCode: code(key, "Anna Holm"),
      posts: [{ ref: "p1", createdAt: at(2024, 3, 2, 9), text: "Velkommen til *de sorte* huse. Se https://example.org/a_b_c", uploadIds: [mine, bos] }],
      comments: [{ parentRef: "p1", createdAt: at(2024, 3, 2, 14), text: "Tak begge to!" }],
      waiting: [
        { personCode: code(key, "Bo Kjær"), on: "post", createdAt: at(2024, 3, 22, 16), text: "Den blå arbejdshandske er vist min." },
        { personCode: code(key, "Bo Kjær"), on: "post", createdAt: at(2024, 3, 23, 10), text: "Tak!" },
      ],
    });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.mine).toMatchObject({ postCount: 1, commentCount: 1, waitingCount: 2, mediaCount: 1, acceptReplies: true, placeUncertain: false });
    expect(res.body.data.waiting).toEqual([{ personCode: code(key, "Bo Kjær"), waiting: 2, status: "absent" }]);

    const rows = await admin<{ id: string; created_at: Date; published_at: Date; body_html: string; reply_count: number }[]>`
      SELECT id, created_at, published_at, body_html, reply_count FROM posts
       WHERE author_id = ${anna.id} AND group_id = ${group.id} AND parent_id IS NULL`;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.created_at.toISOString()).toBe(at(2024, 3, 2, 9));
    expect(rows[0]!.published_at.toISOString()).toBe(at(2024, 3, 2, 9));
    expect(rows[0]!.reply_count).toBe(1);
    expect(rows[0]!.body_html).toContain("*de sorte*");
    expect(rows[0]!.body_html).not.toContain("<em>");
    expect(rows[0]!.body_html).toContain('href="https://example.org/a_b_c"');
    const files = await admin<{ upload_id: string; kind: string }[]>`SELECT upload_id, kind FROM post_attachments WHERE post_id = ${rows[0]!.id}`;
    expect(files.map((f) => [Number(f.upload_id), f.kind])).toEqual([[mine, "image"]]);
  });

  it("shows her waiting comments to nobody else, not even through the database", async () => {
    const own = await asViewer(anna.id, (tx) => tx`SELECT count(*)::int AS n FROM fb_import_waiting`);
    const bos = await asViewer(bo.id, (tx) => tx`SELECT count(*)::int AS n FROM fb_import_waiting`);
    const imports = await asViewer(bo.id, (tx) => tx`SELECT count(*)::int AS n FROM fb_imports`);
    expect([own[0]!.n, bos[0]!.n, imports[0]!.n]).toEqual([2, 0, 0]);
  });

  it("places the clear one under the right one of Bo's two posts the moment he moves, and leaves the unclear one waiting", async () => {
    const res = await move("bo", {
      authorCode: code(key, "Bo Kjær"),
      posts: [
        { ref: "b0", createdAt: at(2024, 3, 20, 18), text: "Er der nogen, der har en grensaks?" },
        { ref: "b1", createdAt: at(2024, 3, 22, 12), text: "Fundet: en blå arbejdshandske ved komposten." },
      ],
    });
    expect(res.statusCode).toBe(201);
    expect(await annasPlaced()).toEqual([
      { text: "Den blå arbejdshandske er vist min.", under: "Fundet: en blå arbejdshandske ved komposten.", confidence: "matched" },
    ]);
    const a = await state("anna");
    expect(a.mine).toMatchObject({ placedCount: 1, guessedCount: 0 });
    expect(a.waiting).toEqual([{ personCode: code(key, "Bo Kjær"), waiting: 1, status: "uncertain" }]);
  });

  it("places the unclear one as a guess once Anna allows guesses", async () => {
    const res = await call("anna", "PATCH", `/groups/${group.id}/facebook-import`, { placeUncertain: true });
    expect(res.statusCode).toBe(200);
    const placed = await annasPlaced();
    expect(placed).toHaveLength(2);
    expect(placed[1]).toEqual({ text: "Tak\\!".replace("\\", ""), under: "Fundet: en blå arbejdshandske ved komposten.", confidence: "guess" });
    expect(res.body.data.mine).toMatchObject({ placedCount: 2, guessedCount: 1 });
    expect(res.body.data.waiting).toEqual([]);
  });

  it("takes the replies away from under Bo's posts while he does not want them, and back when he does", async () => {
    const off = await call("bo", "PATCH", `/groups/${group.id}/facebook-import`, { acceptReplies: false });
    expect(off.statusCode).toBe(200);
    expect(await annasPlaced()).toEqual([]);
    expect((await state("anna")).waiting).toEqual([{ personCode: code(key, "Bo Kjær"), waiting: 2, status: "optout" }]);
    const counts = await admin<{ reply_count: number }[]>`SELECT reply_count FROM posts WHERE author_id = ${bo.id} AND parent_id IS NULL`;
    expect(counts.every((r) => r.reply_count === 0)).toBe(true);
    await call("bo", "PATCH", `/groups/${group.id}/facebook-import`, { acceptReplies: true });
    expect(await annasPlaced()).toHaveLength(2);
  });
});

describe("the later of the two start dates wins", () => {
  it("lets only the admin set the group's limit", async () => {
    expect((await call("clara", "PUT", `/groups/${group.id}/facebook-import/settings`, { since: "2020-01-01" })).statusCode).toBe(403);
    const res = await call("anna", "PUT", `/groups/${group.id}/facebook-import/settings`, { since: "2024-03-21" });
    expect(res.statusCode).toBe(200);
    expect(res.body.data.groupSince).toBe("2024-03-21");
    expect((await state("clara")).groupSince).toBe("2024-03-21");
  });

  it("keeps the member's own limit when it is the later one", async () => {
    await move("clara", {
      authorCode: code(key, "Clara Lind"),
      since: "2024-05-01",
      posts: [
        { ref: "c1", createdAt: at(2024, 3, 10), text: "Før gruppens grænse" },
        { ref: "c2", createdAt: at(2024, 4, 1), text: "Før Claras egen grænse" },
        { ref: "c3", createdAt: at(2024, 6, 1), text: "Efter begge" },
      ],
    });
    const rows = await admin<{ body_raw: string }[]>`SELECT body_raw FROM posts WHERE author_id = ${clara.id} ORDER BY created_at`;
    expect(rows.map((r) => r.body_raw)).toEqual(["Efter begge"]);
  });

  it("keeps the group's limit when it is the later one, whatever the member asks for", async () => {
    await move("dora", {
      authorCode: code(key, "Dora Due"),
      since: null,
      posts: [
        { ref: "d1", createdAt: at(2024, 3, 10), text: "Før gruppens grænse" },
        { ref: "d2", createdAt: at(2024, 4, 1), text: "Efter gruppens grænse" },
      ],
    });
    const rows = await admin<{ body_raw: string }[]>`SELECT body_raw FROM posts WHERE author_id = ${dora.id} ORDER BY created_at`;
    expect(rows.map((r) => r.body_raw)).toEqual(["Efter gruppens grænse"]);
  });
});

describe("two members with the same name", () => {
  it("places nothing for that name, and says why", async () => {
    // A second "Bo Kjær" moves: two movers now carry Bo's code.
    await move("eve", { authorCode: code(key, "Bo Kjær"), posts: [{ ref: "e1", createdAt: at(2024, 6, 2, 9), text: "Hej fra den anden Bo" }] });
    // Dora has already moved, so she removes and moves again with a comment to "Bo Kjær"
    await call("dora", "DELETE", `/groups/${group.id}/facebook-import`);
    await move("dora", {
      authorCode: code(key, "Dora Due"),
      waiting: [{ personCode: code(key, "Bo Kjær"), on: "post", createdAt: at(2024, 6, 2, 11), text: "Velkommen, Bo!" }],
    });
    expect((await state("dora")).waiting).toEqual([{ personCode: code(key, "Bo Kjær"), waiting: 1, status: "collision" }]);
    const doras = await admin<{ n: number }[]>`SELECT count(*)::int AS n FROM posts WHERE author_id = ${dora.id}`;
    expect(doras[0]!.n).toBe(0);
  });
});

describe("removing what one moved", () => {
  it("takes Anna's placed comments with Bo's posts when he removes his, and they wait again", async () => {
    expect((await call("bo", "DELETE", `/groups/${group.id}/facebook-import`)).statusCode).toBe(200);
    expect(await annasPlaced()).toEqual([]);
    // Eve still carries Bo's code, alone now, but has no post in March: nothing fits
    expect((await state("anna")).waiting).toEqual([{ personCode: code(key, "Bo Kjær"), waiting: 2, status: "nofit" }]);
    const annas = await admin<{ n: number }[]>`SELECT count(*)::int AS n FROM posts WHERE author_id = ${anna.id} AND group_id = ${group.id}`;
    expect(annas[0]!.n).toBe(2);
  });

  it("removes everything Anna moved when she asks", async () => {
    expect((await call("anna", "DELETE", `/groups/${group.id}/facebook-import`)).statusCode).toBe(200);
    const left = await admin<{ n: number }[]>`SELECT count(*)::int AS n FROM posts WHERE author_id = ${anna.id} AND group_id = ${group.id}`;
    const waiting = await admin<{ n: number }[]>`SELECT count(*)::int AS n FROM fb_import_waiting WHERE author_id = ${anna.id}`;
    expect([left[0]!.n, waiting[0]!.n]).toEqual([0, 0]);
  });
});

describe("the clean cut: permanently moved, deadline, cancelling", () => {
  let cut: SeededGroup;
  let cutKey: string;
  const into = (who: string, body: Record<string, unknown>) =>
    call(who, "POST", `/groups/${cut.id}/facebook-import`, { consent: true, posts: [], comments: [], waiting: [], ...body });
  const cutState = async (who: string) => (await call(who, "GET", `/groups/${cut.id}/facebook-import`)).body.data;
  const settings = (who: string, body: Record<string, unknown>) => call(who, "PUT", `/groups/${cut.id}/facebook-import/settings`, body);

  beforeAll(async () => {
    cut = await createGroup({ privacyLevel: "private_group", slug: uniq("solgaarden") });
    for (const u of [anna, bo, clara, dora]) await createMembership(u.id, cut.id, u === anna ? { role: "admin" } : {});
    await setGroupFeature(cut.id, "facebook_import", true);
    cutKey = (await cutState("anna")).key;
  });

  it("lets only the admin set the deadline and mark the Facebook group as permanently moved", async () => {
    expect((await settings("bo", { closed: true })).statusCode).toBe(403);
    expect((await settings("anna", {})).statusCode).toBe(422);
    const res = await settings("anna", { deadline: "2027-03-01" });
    expect(res.body.data).toMatchObject({ deadline: "2027-03-01", closedAt: null });
    const closed = await settings("anna", { closed: true });
    expect(Date.now() - Date.parse(closed.body.data.closedAt)).toBeLessThan(60_000);
    // Leaving a field out leaves it as it was.
    expect(closed.body.data.deadline).toBe("2027-03-01");
    expect((await cutState("bo")).closedAt).toBe(closed.body.data.closedAt);
  });

  it("takes the day the Facebook group was paused, to the end of that day, and never a day after today", async () => {
    const g = await createGroup({ privacyLevel: "private_group", slug: uniq("pausedag") });
    await createMembership(anna.id, g.id, { role: "admin" });
    await setGroupFeature(g.id, "facebook_import", true);
    const put = (body: Record<string, unknown>) => call("anna", "PUT", `/groups/${g.id}/facebook-import/settings`, body);
    const winter = await put({ closed: true, closedOn: "2026-11-30" });
    expect(winter.statusCode).toBe(200);
    expect(winter.body.data.closedAt).toBe("2026-11-30T22:59:59.000Z"); // 23:59:59 in Copenhagen
    expect((await put({ closed: true, closedOn: "2026-07-01" })).body.data.closedAt).toBe("2026-07-01T21:59:59.000Z");
    expect((await put({ closed: true, closedOn: "2999-01-01" })).statusCode).toBe(422);
    expect((await put({ closedOn: "2026-11-30" })).statusCode).toBe(422);
  });

  it("moves nothing written on Facebook after that, and marks what moved as from Facebook", async () => {
    const soon = new Date(Date.now() + 3_600_000).toISOString();
    await into("bo", {
      authorCode: code(cutKey, "Bo Kjær"),
      posts: [
        { ref: "b1", createdAt: at(2024, 8, 1, 9), text: "Fjernvarmen er lukket torsdag" },
        { ref: "b2", createdAt: soon, text: "Skrevet efter lukningen" },
      ],
    });
    const rows = await admin<{ body_raw: string }[]>`SELECT body_raw FROM posts WHERE group_id = ${cut.id} ORDER BY created_at`;
    expect(rows.map((r) => r.body_raw)).toEqual(["Fjernvarmen er lukket torsdag"]);
    const feed = await call("clara", "GET", `/groups/${cut.id}/posts`);
    const items = feed.body.data as { excerpt: string; importedFrom?: string }[];
    expect(items.find((p) => p.excerpt.includes("Fjernvarmen"))?.importedFrom).toBe("facebook");
  });

  it("places comments to a name Bo went by before, once he adds it", async () => {
    await into("clara", {
      authorCode: code(cutKey, "Clara Lind"),
      waiting: [
        { personCode: code(cutKey, "Bo Hansen"), on: "post", createdAt: at(2024, 8, 1, 11), text: "Tak for besked, Bo" },
        { personCode: code(cutKey, "Dora Due"), on: "post", createdAt: at(2024, 8, 2, 11), text: "Til Dora, der ikke er flyttet" },
      ],
    });
    expect((await cutState("clara")).waiting).toContainEqual({ personCode: code(cutKey, "Bo Hansen"), waiting: 1, status: "absent" });
    const res = await call("bo", "PATCH", `/groups/${cut.id}/facebook-import`, { formerCodes: [code(cutKey, "Bo Hansen")] });
    expect(res.body.data.mine.formerNameCount).toBe(1);
    const placed = await admin<{ under: string }[]>`
      SELECT p.body_raw AS under FROM posts c JOIN posts p ON p.id = c.parent_id
       WHERE c.author_id = ${clara.id} AND c.group_id = ${cut.id}`;
    expect(placed.map((r) => r.under)).toEqual(["Fjernvarmen er lukket torsdag"]);
  });

  it("tells the admin how far the move has come, in counts only", async () => {
    expect((await cutState("anna")).progress).toEqual({ moved: 2, waiting: 1, waitingPeople: 1 });
  });

  it("says that a waiting comment was written after the group moved", async () => {
    await admin`UPDATE fb_import_settings SET closed_at = ${at(2024, 8, 2, 0)} WHERE group_id = ${cut.id}`;
    expect((await cutState("clara")).waiting).toEqual([{ personCode: code(cutKey, "Dora Due"), waiting: 1, status: "after" }]);
  });

  it("counts the replies written on Theta that undo would delete", async () => {
    const [root] = await admin<{ id: string }[]>`SELECT id FROM posts WHERE group_id = ${cut.id} AND parent_id IS NULL`;
    await admin`
      INSERT INTO posts (container_type, container_id, group_id, parent_id, author_id, body_raw, body_html, published_at)
      VALUES ('group', ${cut.id}, ${cut.id}, ${root!.id}, ${dora.id}, 'Skrevet her på Theta', '<p>Skrevet her på Theta</p>', now())`;
    // Clara's moved comment is not counted: it goes back to waiting, it is not lost.
    expect((await cutState("bo")).mine.repliesOnTheta).toBe(1);
  });

  it("lets nobody start moving while the move is cancelled, and everyone again when it is reopened", async () => {
    const cancelled = await settings("anna", { cancelled: true });
    expect(cancelled.body.data.cancelledAt).not.toBeNull();
    const refused = await into("dora", { authorCode: code(cutKey, "Dora Due"), posts: [{ ref: "d1", createdAt: at(2024, 7, 1), text: "Hej" }] });
    expect(refused.statusCode).toBe(409);
    // What has moved stays, and its owner can still change or remove it.
    expect((await call("bo", "PATCH", `/groups/${cut.id}/facebook-import`, { placeUncertain: true })).statusCode).toBe(200);
    await settings("anna", { cancelled: false });
    const again = await into("dora", { authorCode: code(cutKey, "Dora Due"), posts: [{ ref: "d1", createdAt: at(2024, 7, 1), text: "Hej" }] });
    expect(again.statusCode).toBe(201);
  });
});

describe("documents", () => {
  it("brings a PDF as a file attachment, on a post and on a comment that waited for its place", async () => {
    const g = await createGroup({ privacyLevel: "private_group", slug: uniq("dokumenter") });
    for (const u of [anna, bo]) await createMembership(u.id, g.id, u === anna ? { role: "admin" } : {});
    await setGroupFeature(g.id, "facebook_import", true);
    const k = (await call("anna", "GET", `/groups/${g.id}/facebook-import`)).body.data.key;
    const body = (extra: Record<string, unknown>) => ({ consent: true, posts: [], comments: [], waiting: [], ...extra });
    const referat = await groupUpload(anna.id, g.id, "pdf");
    const bilag = await groupUpload(bo.id, g.id, "pdf");
    await call("anna", "POST", `/groups/${g.id}/facebook-import`, body({
      authorCode: code(k, "Anna Holm"),
      posts: [{ ref: "a1", createdAt: at(2024, 9, 1, 9), text: "Referat fra generalforsamlingen", uploadIds: [referat] }],
    }));
    await call("bo", "POST", `/groups/${g.id}/facebook-import`, body({
      authorCode: code(k, "Bo Kjær"),
      waiting: [{ personCode: code(k, "Anna Holm"), on: "post", createdAt: at(2024, 9, 1, 11), text: "Her er bilaget", uploadIds: [bilag] }],
    }));
    const kinds = await admin<{ text: string; kind: string }[]>`
      SELECT p.body_raw AS text, a.kind::text AS kind FROM post_attachments a JOIN posts p ON p.id = a.post_id
       WHERE p.group_id = ${g.id} ORDER BY p.created_at`;
    expect(kinds).toEqual([
      { text: "Referat fra generalforsamlingen", kind: "file" },
      { text: "Her er bilaget", kind: "file" },
    ]);
  });
});

describe("helpers", () => {
  it("plainToMarkdown escapes formatting but not links, and keeps list markers literal", () => {
    expect(plainToMarkdown("*hej* [x] <b>")).toBe("\\*hej\\* \\[x\\] \\<b\\>");
    expect(plainToMarkdown("se https://a.dk/x_y_z")).toBe("se https://a.dk/x_y_z");
    expect(plainToMarkdown("# ikke en overskrift\n- ikke en liste\n1. heller ikke")).toBe(
      "\\# ikke en overskrift\n\\- ikke en liste\n\\1. heller ikke",
    );
  });

  it("laterOf picks the later limit, and no limit is no limit", () => {
    expect(laterOf("2024-01-01", "2025-01-01")).toBe("2025-01-01");
    expect(laterOf("2025-01-01", null)).toBe("2025-01-01");
    expect(laterOf(null, null)).toBeNull();
  });
});
