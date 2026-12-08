# Experiment: moving a Facebook group, one member at a time (`facebook_import`)

A member of a group with the experiment reads their OWN Facebook export here in
the browser and moves their own posts, comments, photos, videos and documents from the
group on Facebook. Only what they choose for this one group is sent; the rest of
the export stays on their computer. The names of other people in it are turned
into codes before anything is sent. Nobody is asked anything afterwards:
comments on others are placed automatically once those people have moved. The backend half, and the rules for waiting comments and
undo, are in `backend/src/experiments/facebook-import/README.md`.

- **Grant:** per GROUP, `facebook_import` (`/admin` → a group's experiments).
  No per-person opt-in: moving is itself the member's choice, with a consent
  box on the page.
- **Where:** `/grupper/{slug}/facebook`, a one-line banner on the group's feed
  for a member who has not moved yet, and a mark under every moved post in the
  feed ("Fra Facebook · Kommentarer fra medlemmer, der ikke er flyttet, vises
  ikke").
- **For the admins, in order:** what moving means before they decide (who cannot
  come along, what never moves, the gaps); how it works and why each moves
  their own; a checklist in two parts — part 1 moves the group (set it up here,
  pause the Facebook group with a short ready-made "permanent flyttet" message
  that links to the group, keep it paused, then mark it here with the day of
  the pause), part 2 is optional and brings the old posts (move your own, a
  moving deadline, and a longer message to put in via Edit on the paused
  group); the optional start
  date; counts of how far it has come; and what to do if it goes wrong,
  including cancelling. Every action says what it does before it happens.
- **Getting the file:** step 1 says where Facebook keeps it today (Kontocenter → Dine oplysninger og tilladelser → Eksportér dine oplysninger) and links straight to Facebook's export page (`accountscenter.facebook.com/info_and_permissions/dyi`, the address in Meta's data portability docs), so nobody has to hunt for it.
- **For members:** why only their own words move and when; the closing date and
  deadline; a warning when their download (dated by the zip's name) is older
  than the closing date; afterwards, when deleting on Facebook is harmless,
  former names, and an undo dialog that counts the replies it would delete.
- **Choices:** a start date (the group's admins may have set a later one, which
  wins), whether to bring comments on others, whether those may be placed by
  best guess (off), and whether others' replies may be placed under one's own
  posts (on). The last two can be changed after the move.
- **Documents** (PDF, Office and OpenDocument files, CSV, text, zip, sound —
  Theta's upload allowlist) come along as file attachments. Facebook keeps a
  document only by number (`files/1454545394862916.pdf`), so it is named after
  the first line of its post (`documentName`).
- **Files:** the plan's photos, videos and documents go up three at a time through
  `uploadFile` (or `uploadVideo` where the server says videos go over TUS),
  scoped to the group; the page then waits up to 90 s for videos to convert, so
  they play when the posts appear.
- **Names stay on the device:** the page keeps the names behind its codes in
  `localStorage` (`theta.facebook-import.names.<groupId>`, and former names in
  `…former.<groupId>`) to say who a waiting comment is waiting for. Without it
  the page shows the code.
- **Phone:** checked at iPhone 13 size; nothing runs off the screen.

## What is in here

| file | what |
|---|---|
| `lib/export.ts` | reads the export and its files (`readExport`), plans one group's move between the start and closing dates (`planMove`), dates a download by its file name (`downloadDay`), and makes name codes (`nameCode`, Web Crypto HMAC) |
| `api.ts` | the routes, as a hook and plain calls; uploading the files (`uploadMedia`); the names kept on the device |
| `ImportPage.tsx` | the page: the admins' part (before you decide, checklist, start date, progress, trouble), what the member moved, their choices, former names and what waits, and the three steps |
| `FromFacebookMark.tsx` | the line under a moved post in the feed |
| `Banner.tsx` | the line on the group's feed |
| `messages.ts` | its UI text (kl is Danish until reviewed) |

## Touch points

- `next-app/app/grupper/[slug]/facebook/page.tsx` — the page's route — delete
- `next-app/app/grupper/[slug]/GroupFeedClient.tsx` — `<FacebookImportBanner>` under the invite card (an invitation before moving, the way back after) — remove the import and the element
- `next-app/app/grupper/[slug]/admin/facebook/page.tsx` — the admin menu's address, a redirect to the moving page — delete
- `next-app/components/GroupAdminSidebar.tsx` — the "Flyt fra Facebook" admin menu item, shown when `useFacebookImportNavAvailable` (`nav.ts`) says so — remove the item, the import and the `facebookAvailable` argument of `adminSectionsFor` / `useAdminSections`
- `next-app/lib/i18n/messages/cGroupAdmin.ts` — `navFacebookImport`, `descFacebookImport` and their `klPending` entries — remove the keys
- `next-app/components/PostCard.tsx` — `<FromFacebookMark>` under a moved post's body (`post.importedFrom === "facebook"`) — remove the import and the element
- `next-app/app/admin/experiments/page.tsx` + `next-app/lib/i18n/messages/admin.ts` — the group experiment toggle and its `facebookImport*` text — remove the entry and the keys
- `next-app/experiments/messenger-import/lib/zip.ts`, `lib/facebook.ts` — the zip reader and `fixMojibake`, imported rather than copied — nothing to undo here; if the Messenger import is removed first, move these two files to `next-app/lib/` and point both imports there

## Removing it

1. Undo every touch point above, and the backend's (its README).
2. Delete this folder.
3. `node scripts/check-experiments.mjs`, then typecheck, lint, `test:coverage`.
