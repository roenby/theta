# Experiment: moving a Facebook group, one member at a time (`facebook_import`)

Members of a group move their OWN posts and comments here from the group on
Facebook. Nobody imports anybody else's words: Facebook offers no export of a
whole group (its Groups API was removed in April 2024), but every member's own
"Download your information" export holds their posts and comments in the groups
they belong to. The browser reads it (`next-app/experiments/facebook-import/`)
and sends only what the member chose for this group; this folder takes it.

- **Grant:** per GROUP, `facebook_import` in `GROUP_FEATURES` (`/admin` → a
  group's experiments). Any active member of such a group may use it.
- **Silent:** a member's posts and their comments on their own posts are written
  at once as ordinary posts, already published, dated as on Facebook, carrying
  `posts.fb_import_id`, with their photos, videos and documents. Nothing is enqueued, so
  nobody is notified.
- **Photos and videos** go up first, through the ordinary `POST /uploads` with
  scope `group` (videos are converted by the usual worker), and arrive here as
  upload ids. Each item goes through `composePost`, the composer's own write
  path, so a file that is not the member's own or was minted for another group
  is dropped exactly as it would be from a post.
- **Comments on other people wait, and nobody is asked anything.** The export
  names the person a comment answered, never the post (there are no post ids in
  it). Such a comment is stored in `fb_import_waiting`, readable by its author
  alone, with a CODE for the other person: HMAC-SHA-256 of the name as the
  export spells it, under the group's key (`fb_import_keys`, handed to members
  by `app_fb_import_key`), computed in the browser. Its files stay unattached
  (so visible to its author alone) until it is placed.
- **Placing is automatic** (`app_fb_import_place`) once exactly one member who
  moved carries the code, as their name or as a FORMER name they added
  (`fb_imports.former_codes`, codes made in the browser like the rest) — two
  would be two people with the same name, and then
  nothing is placed — and that member allows replies under their posts (one
  switch when they move, on by default). Among that member's moved posts of the
  30 days before, each is scored on time (replies come within hours), company
  (other comments under it within six hours) and shared words; the comment goes
  under the best. It is clear when that post is the only one within a week, or
  wins by 0.5 or more. An unclear one is placed only if its author allowed
  guesses (off by default); otherwise it waits, marked `uncertain`.
- **Two start dates, the later wins.** The group's admins may set one
  (`fb_import_settings`); a member may choose their own. Nothing written before
  the later of the two is moved or placed, enforced here whatever the page sent.
- **Undo is one row.** Deleting the member's `fb_imports` row cascades to every
  post and comment it brought and every comment it left waiting. Others'
  comments placed under the member's posts go with those posts, and their
  waiting rows open again (`placed_post_id` ON DELETE SET NULL). Switching
  replies off does the same for those comments alone (`app_fb_import_unplace_replies`).
- **The clean cut.** The admins freeze the Facebook group there (Facebook's
  "pause" with no resume time) and mark it permanently moved here, naming the
  day it was paused (`closedOn`; `fb_import_settings.closed_at` is the end of
  that day in Europe/Copenhagen, never after today). Nothing written on
  Facebook after that is moved or placed, even if the group is reopened. The
  pause comes first, so every file downloaded afterwards is complete, whenever
  it is downloaded. They may announce a soft moving deadline (`deadline`),
  shown to members; moving after it still works.
- **Cancelling.** `cancelled_at` refuses new moves (409); what has moved stays,
  and its members can still change or remove it. Setting it back reopens.
- **Counts for admins, never names** (`app_fb_import_progress`): how many have
  moved, and how many comments wait for how many people who have not.
- **The undo warning** counts the comments written on Theta under a member's
  moved posts, which undo deletes for good (`mine.repliesOnTheta`).
- **A moved post says so.** Its card carries `importedFrom: "facebook"`, and the
  web marks it: comments from members who have not moved are missing from it,
  and Theta cannot tell where.
- **Verification.** The state carries Theta's mandatory-verification date
  (`verificationPolicy`), so the page can tell admins and members that an
  unverified profile cannot write, and so cannot move, from that day.
- **Not yet:** Meta's direct transfer instead of a zip file (Theta would have
  to be approved by Meta as a destination for "Export your information").

## What is in here

| file | what |
|---|---|
| `routes.ts` | `GET`/`POST`/`PATCH`/`DELETE /groups/{ref}/facebook-import`, `PUT …/settings` (start date, deadline, closed with the day of the pause, cancelled), `plainToMarkdown`, `laterOf`, `todayHere` and `endOfDayHere` |
| `schemas.ts` | their wire shapes |
| `messages.ts` | the refusals' text (kl is Danish until reviewed) |

## Touch points

- `backend/src/routes/v1/index.ts` — registers `facebookImportRoutes` — remove the import and the line
- `backend/src/data/group-features.ts` — `facebook_import` in `GROUP_FEATURES` — remove the name
- `backend/src/data/facebook-import.ts` — the repository (tables are only reachable from `src/data/`) — delete
- `backend/src/data/index.ts` — exports `facebookImportRepo` — remove the line
- `backend/src/db/schema/facebook-import.ts` — the four tables — delete
- `backend/src/db/schema/index.ts` — re-exports them — remove the line
- `backend/src/db/schema/posts.ts` — `posts.fb_import_id` — see "Removing it"
- `backend/src/data/content.ts`, `backend/src/modules/content/serialize.ts`, `backend/src/schemas/posts.ts` — `importedFrom: "facebook"` on a moved post's card, read from `posts.fb_import_id` — remove the field, its select and its line
- `backend/drizzle/0186_facebook_import.sql` (+ `meta/0186_snapshot.json`, `_journal.json`) — the tables, the column, the RLS and the six `app_fb_import_*` functions — a new migration drops them
- `backend/test/api-v1.test.ts` — the route inventory lists the two paths — remove them
- `backend/openapi.json`, `packages/api-client/src/schema.d.ts` — generated — regenerate
- `backend/test/experiments/facebook-import/` — the tests — delete

## Removing it

1. Undo every touch point above, and the web's (its README).
2. A NEW migration: decide what happens to moved posts (`DELETE FROM posts
   WHERE fb_import_id IS NOT NULL` is the honest answer, since their authors
   chose to bring them only while the feature existed — or keep them and only
   drop the column), drop `posts.fb_import_id`, the six `app_fb_import_*`
   functions and the four `fb_import*` tables, and
   `DELETE FROM group_features WHERE feature = 'facebook_import'`.
3. Regenerate `openapi.json` and the client; the Contract check fails on the
   removed routes, which is the intended break.
