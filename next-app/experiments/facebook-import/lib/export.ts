import { fixMojibake } from "@/experiments/messenger-import/lib/facebook";
import { openZip, type ZipArchive, type ZipEntry } from "@/experiments/messenger-import/lib/zip";

/**
 * A MEMBER'S OWN FACEBOOK EXPORT ("Download your information", JSON, the
 * Groups category), read here in the browser. Only what the member then
 * chooses for ONE group is ever sent.
 *
 * The shape below was checked against a real Danish export from December
 * 2026. Three facts shape everything:
 *
 *  - A POST NAMES ITS GROUP ONLY IN ITS TITLE LINE ("X slog noget op i <group>."),
 *    in the account's language, and some posts have no title at all. The title
 *    is matched against every group name the export knows instead of against
 *    one language's sentence.
 *  - A COMMENT HAS ITS GROUP AS A FIELD, and its title says whose post or
 *    comment it answered — by name — but there is NO POST ID anywhere, so a
 *    comment is placed by date (`planMove`).
 *  - Other people appear only as names in those titles. Those names never
 *    leave the browser: the page turns each into a code first.
 */

/** A photo, a video or a document from the export, by its path inside it. */
export interface FbMedia {
  uri: string;
  kind: "image" | "video" | "file";
  /**
   * For a document: the name to give it on Theta. Facebook keeps only a number
   * (`files/1454545394862916.pdf`), so it is named after the first line of the
   * post or comment it came with.
   */
  name?: string;
}

export interface FbPost {
  id: string;
  ts: number;
  text: string;
  title: string;
  media: FbMedia[];
}

export interface FbComment {
  id: string;
  ts: number;
  text: string;
  reply: boolean;
  target: "self" | "other" | "unknown";
  /** The other person, as the export spells them. */
  name?: string;
  media: FbMedia[];
}

export interface FbGroup {
  name: string;
  /** The member runs this group on Facebook (`your_groups.json`). */
  admin: boolean;
  description: string;
  posts: FbPost[];
  comments: FbComment[];
  first: number | null;
  last: number | null;
}

export interface FbExport {
  me: string | null;
  groups: Map<string, FbGroup>;
  /** Posts whose title line is missing, so their group is unknown. */
  unassigned: FbPost[];
  /** Read one file of the export (a photo or a video), by its path; `null` if it is not in these parts. */
  /** A file from the export; `as` names it (documents), otherwise it keeps its own name. */
  readFile(uri: string, as?: string): Promise<File | null>;
}

export class ExportProblem extends Error {
  constructor(public readonly kind: "notZip" | "html" | "noGroups") {
    super(kind);
  }
}

type Json = Record<string, unknown>;
const asArray = (v: unknown): Json[] => (Array.isArray(v) ? (v as Json[]) : v && typeof v === "object" ? [v as Json] : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => (typeof v === "number" ? v : 0);

function deepFix<T>(v: T): T {
  if (typeof v === "string") return fixMojibake(v) as T;
  if (Array.isArray(v)) return v.map(deepFix) as T;
  if (v && typeof v === "object") {
    const o: Json = {};
    for (const [k, x] of Object.entries(v as Json)) o[k] = deepFix(x);
    return o as T;
  }
  return v;
}

const ADMIN_EVENT =
  /(oprettet gruppen|opdateret gruppebeskrivelsen|ændret navnet på gruppen|opdateret coverbilledet|created the group|updated the (group )?description|changed the (group )?name|changed the name of the group|updated the cover photo|changed the cover photo)/i;

/** "<me> har kommenteret Mette Hansens opslag." → whose, and whether it was a reply. */
export function classifyTitle(title: string): Pick<FbComment, "reply" | "target" | "name"> {
  const reply = /(svaret på|replied to)/i.test(title);
  if (/(sit eget|sin egen|sine egne|his own|her own|their own|your own)/i.test(title)) return { reply, target: "self" };
  let m = title.match(/(?:kommenteret|svaret på)\s+(.+?)\s+(?:opslag|kommentar|billede|video|foto)\b/i);
  if (m?.[1]) {
    let n = m[1].trim();
    if (/^(et|en)$/i.test(n) || /medlems$/i.test(n)) return { reply, target: "unknown" };
    n = n.endsWith("'") ? n.slice(0, -1) : n.replace(/s$/, "");
    return { reply, target: "other", name: n.trim() };
  }
  m = title.match(/(?:commented on|replied to)\s+(.+?)['’]s?\s+(?:post|comment|photo|video)\b/i);
  if (m?.[1] && !/^(a|an)$/i.test(m[1])) return { reply, target: "other", name: m[1].trim() };
  return { reply, target: "unknown" };
}

const IMAGE = new Set(["jpg", "jpeg", "png", "gif", "webp", "avif", "heic", "heif"]);
const VIDEO = new Set(["mp4", "mov", "m4v", "webm"]);
/** Documents Theta takes as attachments (its upload allowlist), sound included. */
const FILE = new Set([
  "pdf", "doc", "docx", "odt", "ods", "odp", "xls", "xlsx", "ppt", "pptx", "csv", "txt", "zip",
  "mp3", "m4a", "wav", "ogg", "flac",
]);
const MIME: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp",
  avif: "image/avif", heic: "image/heic", heif: "image/heif", mp4: "video/mp4", mov: "video/quicktime",
  m4v: "video/mp4", webm: "video/webm",
  pdf: "application/pdf", doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  odt: "application/vnd.oasis.opendocument.text", ods: "application/vnd.oasis.opendocument.spreadsheet",
  odp: "application/vnd.oasis.opendocument.presentation", xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv", txt: "text/plain", zip: "application/zip",
  mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg", flac: "audio/flac",
};

/**
 * A name for a document Facebook kept only by number: the first sentence of
 * the text it came with, cut at a word, without characters a file name should
 * not have. `Fil fra Facebook` when there is no text.
 */
export function documentName(text: string, ext: string, n: number): string {
  let line = (text.split("\n").find((l) => l.trim()) ?? "").replace(/https?:\/\/\S+/g, "");
  // The first sentence: up to "!" or "?", or a "." before a capital ("lørdag d. 16." goes on).
  const end = /[!?](?=\s|$)|\.(?=\s+[A-ZÆØÅ]|\s*$)/u.exec(line);
  if (end) line = line.slice(0, end.index);
  line = line.replace(/[\\/:*?"<>|#%&{}$!'@`=+]/g, "").replace(/\s+/g, " ").trim();
  if (line.length > 60) line = line.slice(0, 60).replace(/\s+\S*$/, "");
  line = line.replace(/[.,;\s-]+$/, "");
  const base = line || "Fil fra Facebook";
  return `${base}${n > 1 ? ` (${n})` : ""}.${ext}`;
}
const extension = (path: string) => (path.split(".").pop() ?? "").toLowerCase();

/** The text — with any shared link, event or poll it does not already contain — and its photos, videos and documents. */
function textOf(record: Json, base: string): { text: string; media: FbMedia[] } {
  let text = base;
  const media: FbMedia[] = [];
  let documents = 0;
  for (const a of asArray(record.attachments)) {
    for (const d of asArray(a.data)) {
      const uri = str((d.media as Json | undefined)?.uri);
      const ext = extension(uri);
      if (uri && (IMAGE.has(ext) || VIDEO.has(ext))) media.push({ uri, kind: VIDEO.has(ext) ? "video" : "image" });
      else if (uri && FILE.has(ext)) media.push({ uri, kind: "file", name: documentName(base, ext, ++documents) });
      const url = str((d.external_context as Json | undefined)?.url);
      if (url && !text.includes(url)) text = text ? `${text}\n\n${url}` : url;
      const event = d.event as Json | undefined;
      if (event && str(event.name) && !text.includes(str(event.name))) text = text ? `${text}\n\n${str(event.name)}` : str(event.name);
      const poll = d.poll as Json | undefined;
      if (poll) {
        const options = asArray(poll.options).map((o) => `• ${str(o.option)}`).join("\n");
        text = [text, str(poll.question), options].filter(Boolean).join("\n\n");
      }
    }
  }
  return { text: text.trim(), media };
}

export async function readExport(files: File[]): Promise<FbExport> {
  const archives: ZipArchive[] = [];
  for (const f of files) {
    try {
      archives.push(await openZip(f, f.name));
    } catch {
      throw new ExportProblem("notZip");
    }
  }
  const find = (suffix: string) => {
    for (const a of archives) for (const e of a.entries) if (e.path.endsWith(suffix)) return { a, e };
    return null;
  };
  const json = async (suffix: string): Promise<Json | Json[] | null> => {
    const hit = find(suffix);
    return hit ? deepFix(JSON.parse(await hit.a.readText(hit.e)) as Json) : null;
  };
  const postsFile = (await json("groups/group_posts_and_comments.json")) as Json | null;
  const commentsFile = (await json("groups/your_comments_in_groups.json")) as Json | null;
  if (!postsFile && !commentsFile) {
    const html = archives.some((a) => a.entries.some((e) => /groups\/.*\.html$/.test(e.path)));
    throw new ExportProblem(html ? "html" : "noGroups");
  }
  const yourGroups = await json("groups/your_groups.json");
  const membership = (await json("groups/your_group_membership_activity.json")) as Json | null;

  const P = asArray(postsFile?.group_posts_v2);
  const C = asArray(commentsFile?.group_comments_v2);
  const groups = new Map<string, FbGroup>();
  const g = (name: string): FbGroup => {
    const key = name.trim();
    let G = groups.get(key);
    if (!G) {
      G = { name: key, admin: false, description: "", posts: [], comments: [], first: null, last: null };
      groups.set(key, G);
    }
    return G;
  };

  const authors = new Map<string, number>();
  for (const c of C) for (const d of asArray(c.data)) {
    const cm = d.comment as Json | undefined;
    if (cm && str(cm.author)) authors.set(str(cm.author), (authors.get(str(cm.author)) ?? 0) + 1);
    if (cm && str(cm.group)) g(str(cm.group));
  }
  const me = [...authors.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  for (const it of asArray(yourGroups)) {
    const labels = new Map(asArray(it.label_values).map((lv) => [str(lv.label), str(lv.value)]));
    const name = labels.get("Navn") || labels.get("Name");
    if (name) {
      const G = g(name);
      G.admin = true;
      G.description = labels.get("Beskrivelse") || labels.get("Description") || "";
    }
  }
  for (const m of asArray(membership?.groups_joined_v2)) for (const d of asArray(m.data)) if (str(d.name)) g(str(d.name));

  const names = [...groups.keys()].sort((a, b) => b.length - a.length);
  const unassigned: FbPost[] = [];
  P.forEach((rec, i) => {
    const title = str(rec.title);
    const base = asArray(rec.data).map((d) => str(d.post)).filter(Boolean).join("\n\n");
    const { text, media } = textOf(rec, base);
    const name = title ? names.find((n) => title.includes(n)) : undefined;
    if (name && ADMIN_EVENT.test(title)) return;
    if (!text && !media.length) return;
    const post: FbPost = { id: `p${i}`, ts: num(rec.timestamp), text, title, media };
    if (name) g(name).posts.push(post);
    else unassigned.push(post);
  });
  C.forEach((rec, i) => {
    const cm = asArray(rec.data).map((d) => d.comment as Json | undefined).find(Boolean);
    if (!cm) return;
    const { text, media } = textOf(rec, str(cm.comment));
    g(str(cm.group)).comments.push({
      id: `c${i}`,
      ts: num(cm.timestamp) || num(rec.timestamp),
      text,
      media,
      ...classifyTitle(str(rec.title)),
    });
  });
  for (const G of groups.values()) {
    G.posts.sort((a, b) => a.ts - b.ts);
    G.comments.sort((a, b) => a.ts - b.ts);
    const all = [...G.posts, ...G.comments].map((x) => x.ts);
    G.first = all.length ? Math.min(...all) : null;
    G.last = all.length ? Math.max(...all) : null;
  }
  unassigned.sort((a, b) => a.ts - b.ts);
  const byPath = new Map<string, { a: ZipArchive; e: ZipEntry }>();
  for (const a of archives) for (const e of a.entries) byPath.set(e.path, { a, e });
  const readFile = async (uri: string, as?: string) => {
    const hit = byPath.get(uri) ?? [...byPath.entries()].find(([path]) => path.endsWith(`/${uri}`))?.[1];
    if (!hit) return null;
    const blob = await hit.a.readEntry(hit.e);
    const name = as ?? uri.split("/").pop() ?? "file";
    return new File([blob], name, { type: MIME[extension(uri)] ?? "" });
  };
  return { me, groups, unassigned, readFile };
}

/* ----------------------------------------------------------- the plan */

const DAY = 86_400;
const WEEK = 7 * DAY;

function upper(sorted: number[], x: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid]! <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Posts without a group that one of the member's own-post comments in this group follows within a week. */
export function suggestedUnassigned(G: FbGroup, unassigned: FbPost[]): Set<string> {
  const own = G.posts.map((p) => p.ts);
  const un = unassigned.map((p) => p.ts);
  const out = new Set<string>();
  for (const c of G.comments) {
    if (c.target !== "self" || c.reply) continue;
    const i = upper(own, c.ts);
    if (i > 0 && c.ts - own[i - 1]! <= WEEK) continue;
    const j = upper(un, c.ts);
    if (j > 0 && c.ts - un[j - 1]! <= WEEK) out.add(unassigned[j - 1]!.id);
  }
  return out;
}

export interface MovePlan {
  posts: FbPost[];
  /** A comment on the member's own post, and the post it goes under. */
  comments: { post: FbPost; comment: FbComment }[];
  /** A comment on somebody else, waiting for them. */
  waiting: { name: string; comment: FbComment }[];
  /** Comments the export gives no owner for: not sent. */
  unplaceable: number;
  /** The photos and videos of everything above, once each. */
  media: FbMedia[];
  people: number;
}

/**
 * What one member would move from one Facebook group. `since` (Unix seconds)
 * is the later of the member's and the admins' start dates; the server applies
 * the same rule again, whatever is sent.
 */
export function planMove(
  exp: FbExport,
  groupName: string,
  opts: { since: number | null; until?: number | null; waiting: boolean; unassigned: boolean },
): MovePlan {
  const G = exp.groups.get(groupName);
  const empty: MovePlan = { posts: [], comments: [], waiting: [], unplaceable: 0, media: [], people: 0 };
  if (!G) return empty;
  const inRange = (ts: number) => (opts.since == null || ts >= opts.since) && (opts.until == null || ts <= opts.until);
  const extra = opts.unassigned ? exp.unassigned.filter((p) => suggestedUnassigned(G, exp.unassigned).has(p.id)) : [];
  const all = [...G.posts, ...extra].sort((a, b) => a.ts - b.ts);
  const ts = all.map((p) => p.ts);
  const plan: MovePlan = { ...empty, posts: all.filter((p) => inRange(p.ts)) };
  const chosen = new Set(plan.posts.map((p) => p.id));
  let last: { ts: number; post: FbPost | null; name: string | null } | null = null;

  for (const c of G.comments) {
    let post: FbPost | null = null;
    let name: string | null = null;
    if (c.target === "self" && !c.reply) {
      const i = upper(ts, c.ts);
      if (i > 0 && c.ts - ts[i - 1]! <= 30 * DAY) post = all[i - 1]!;
    } else if (c.target === "self" && c.reply) {
      // a reply to one of the member's own comments: where that comment went
      if (last && c.ts - last.ts <= WEEK) {
        post = last.post;
        name = last.name;
      }
    } else if (c.target === "other" && c.name) {
      name = c.name;
    }
    last = { ts: c.ts, post, name };
    if (!inRange(c.ts) || (!c.text && !c.media.length)) continue;
    if (post && chosen.has(post.id)) plan.comments.push({ post, comment: c });
    else if (name && opts.waiting) plan.waiting.push({ name, comment: c });
    else plan.unplaceable++;
  }
  const seen = new Set<string>();
  for (const x of [...plan.posts, ...plan.comments.map((c) => c.comment), ...plan.waiting.map((w) => w.comment)]) {
    for (const m of x.media) if (!seen.has(m.uri)) {
      seen.add(m.uri);
      plan.media.push(m);
    }
  }
  plan.people = new Set(plan.waiting.map((w) => w.name)).size;
  return plan;
}

/* ------------------------------------------------------------- codes */

export const normName = (s: string) => s.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

/** HMAC-SHA-256 of a name under the group's key: what the server gets instead of the name. */
export async function nameCode(key: string, name: string): Promise<string> {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, enc.encode(normName(name)));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * The day a Facebook download was made, from the name Facebook gives the zip
 * file: `facebook-<name>-07-12-2026-AbCd1234.zip` → `2026-12-07`. `null` when
 * the name does not say (it may have been renamed).
 */
export function downloadDay(fileName: string): string | null {
  const m = /^facebook-.*?-(\d{2})-(\d{2})-(\d{4})(?:-[^.]*)?\.zip$/i.exec(fileName);
  if (!m) return null;
  const [, d, mo, y] = m;
  const day = `${y}-${mo}-${d}`;
  return Number.isNaN(Date.parse(`${day}T00:00:00Z`)) ? null : day;
}
