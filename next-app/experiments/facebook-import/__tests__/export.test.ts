import { describe, expect, it } from "vitest";
import { makeZip } from "@/experiments/messenger-import/__tests__/makeZip";
import { classifyTitle, documentName, downloadDay, nameCode, planMove, readExport } from "../lib/export";

/**
 * A MEMBER'S EXPORT, in Meta's shape: the group named only in a post's title
 * line, comments with their group as a field and the person they answered in
 * their title, no post ids, and Danish written as Latin-1-read UTF-8.
 */

const G = "Haveklubben Østerbro";
const fb = (s: string) => String.fromCharCode(...new TextEncoder().encode(s)); // how Meta writes text
const t = (d: number, h: number) => Date.UTC(2024, 2, d, h) / 1000;
const DIR = "your_facebook_activity/groups";

const posts = {
  group_posts_v2: [
    {
      timestamp: t(2, 9),
      data: [{ post: fb("Velkommen til sæsonen!") }],
      title: fb(`Mette Jensen slog noget op i ${G}.`),
      attachments: [{ data: [{ media: { uri: "your_facebook_activity/posts/media/your_posts/1.jpg" } }, { media: { uri: "files/9.pdf" } }] }],
    },
    { timestamp: t(20, 18), data: [{ post: fb("Hvem har en grensaks?") }], title: fb(`Mette Jensen slog noget op i ${G}.`) },
    { timestamp: t(22, 12), data: [{ post: fb("Fundet: en handske.") }], title: fb(`Mette Jensen slog noget op i ${G}.`) },
    // no title line: Facebook did not say which group
    { timestamp: t(30, 7), data: [{ post: fb("Skuret er låst op igen.") }] },
    { timestamp: t(1, 8), title: fb(`Mette Jensen har oprettet gruppen ${G}.`) },
  ],
};
const comment = (ts: number, text: string, title: string) => ({
  timestamp: ts,
  data: [{ comment: { timestamp: ts, comment: fb(text), author: fb("Mette Jensen"), group: fb(G) } }],
  title: fb(title),
});
const comments = {
  group_comments_v2: [
    comment(t(2, 14), "Tak begge to!", "Mette Jensen har kommenteret sit eget opslag."),
    comment(t(22, 15), "Den ligger på bænken.", "Mette Jensen har kommenteret sit eget opslag."),
    comment(t(30, 9), "Husk at låse.", "Mette Jensen har kommenteret sit eget opslag."),
    comment(t(10, 10), "Jeg tager gerne tre!", "Mette Jensen har kommenteret Anne Larsens opslag."),
    comment(t(10, 12), "Bo, de står ved lågen.", "Mette Jensen har svaret på Jens' kommentar."),
    comment(t(11, 9), "Godt spørgsmål.", "Mette Jensen har kommenteret et opslag."),
  ],
};
const yourGroups = [{ label_values: [{ label: "Navn", value: fb(G) }, { label: "Beskrivelse", value: fb("Vi dyrker grønt.") }] }];

function exportZip() {
  const blob = makeZip([
    { path: `${DIR}/group_posts_and_comments.json`, data: JSON.stringify(posts) },
    { path: `${DIR}/your_comments_in_groups.json`, data: JSON.stringify(comments), deflate: true },
    { path: `${DIR}/your_groups.json`, data: JSON.stringify(yourGroups) },
    { path: "your_facebook_activity/posts/media/your_posts/1.jpg", data: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]) },
    // Facebook keeps documents at the top of the zip, by number only
    { path: "files/9.pdf", data: new TextEncoder().encode("%PDF-1.4") },
  ]);
  return new File([blob], "facebook-mette.zip");
}

describe("classifyTitle", () => {
  it("tells own posts, other people (Danish possessives) and unknown owners apart", () => {
    expect(classifyTitle("X har kommenteret sit eget opslag.")).toEqual({ reply: false, target: "self" });
    expect(classifyTitle("X har svaret på sin egen kommentar.")).toEqual({ reply: true, target: "self" });
    expect(classifyTitle("X har kommenteret Anne Larsens opslag.")).toEqual({ reply: false, target: "other", name: "Anne Larsen" });
    expect(classifyTitle("X har svaret på Jens' kommentar.")).toEqual({ reply: true, target: "other", name: "Jens" });
    expect(classifyTitle("X commented on Anne Larsen's post.")).toEqual({ reply: false, target: "other", name: "Anne Larsen" });
    expect(classifyTitle("X har kommenteret et opslag.")).toEqual({ reply: false, target: "unknown" });
  });
});

describe("readExport and planMove", () => {
  it("finds the group by its title line, repairs the Danish, and skips the admin's 'created the group' line", async () => {
    const exp = await readExport([exportZip()]);
    expect(exp.me).toBe("Mette Jensen");
    const g = exp.groups.get(G)!;
    expect(g.admin).toBe(true);
    expect(g.description).toBe("Vi dyrker grønt.");
    expect(g.posts.map((p) => p.text)).toEqual(["Velkommen til sæsonen!", "Hvem har en grensaks?", "Fundet: en handske."]);
    expect(exp.unassigned.map((p) => p.text)).toEqual(["Skuret er låst op igen."]);
  });

  it("places own comments by date, keeps comments on others waiting by name, and suggests the untitled post", async () => {
    const exp = await readExport([exportZip()]);
    const plan = planMove(exp, G, { since: null, waiting: true, unassigned: true });
    expect(plan.posts).toHaveLength(4); // three titled + the suggested untitled one
    const placed = Object.fromEntries(plan.comments.map((c) => [c.comment.text, c.post.text]));
    expect(placed["Tak begge to!"]).toBe("Velkommen til sæsonen!");
    expect(placed["Den ligger på bænken."]).toBe("Fundet: en handske.");
    expect(placed["Husk at låse."]).toBe("Skuret er låst op igen.");
    expect(plan.waiting.map((w) => [w.name, w.comment.reply])).toEqual([["Anne Larsen", false], ["Jens", true]]);
    expect(plan.people).toBe(2);
    expect(plan.unplaceable).toBe(1);

    const without = planMove(exp, G, { since: null, waiting: false, unassigned: false });
    expect(without.posts).toHaveLength(3);
    expect(without.waiting).toEqual([]);
  });

  it("leaves out everything before the start date", async () => {
    const exp = await readExport([exportZip()]);
    const plan = planMove(exp, G, { since: t(15, 0), waiting: true, unassigned: true });
    expect(plan.posts.map((p) => p.text)).toEqual(["Hvem har en grensaks?", "Fundet: en handske.", "Skuret er låst op igen."]);
    expect(plan.comments.map((c) => c.comment.text)).toEqual(["Den ligger på bænken.", "Husk at låse."]);
    expect(plan.waiting).toEqual([]); // both comments on others were written on the 10th
  });

  it("leaves out everything written after the Facebook group was closed", async () => {
    const exp = await readExport([exportZip()]);
    const all = planMove(exp, G, { since: null, waiting: true, unassigned: true });
    const cut = planMove(exp, G, { since: null, until: t(15, 0), waiting: true, unassigned: true });
    expect(cut.posts.length).toBeLessThan(all.posts.length);
    expect(cut.posts.every((p) => p.ts <= t(15, 0))).toBe(true);
    expect(cut.waiting).toHaveLength(all.waiting.length); // both written on the 10th
  });

  it("collects photos, videos and documents once each, and reads them from the zip", async () => {
    const exp = await readExport([exportZip()]);
    const plan = planMove(exp, G, { since: null, waiting: true, unassigned: true });
    expect(plan.media).toEqual([
      { uri: "your_facebook_activity/posts/media/your_posts/1.jpg", kind: "image" },
      { uri: "files/9.pdf", kind: "file", name: "Velkommen til sæsonen.pdf" },
    ]);
    const file = await exp.readFile(plan.media[0]!.uri);
    expect(file?.name).toBe("1.jpg");
    expect(file?.type).toBe("image/jpeg");
    expect(file?.size).toBe(4);
    // A document gets the name the page chose, and its type from its own extension.
    const doc = await exp.readFile(plan.media[1]!.uri, plan.media[1]!.name);
    expect(doc?.name).toBe("Velkommen til sæsonen.pdf");
    expect(doc?.type).toBe("application/pdf");
    expect(await exp.readFile("missing.jpg")).toBeNull();
    expect(planMove(exp, G, { since: t(15, 0), waiting: true, unassigned: true }).media).toEqual([]);
  });
});

describe("nameCode", () => {
  it("is the HMAC-SHA-256 of the normalised name, the same for every spelling of case and space", async () => {
    const a = await nameCode("k", "Anne  Larsen ");
    expect(a).toBe(await nameCode("k", "anne larsen"));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toBe(await nameCode("other-key", "anne larsen"));
  });
});

describe("downloadDay", () => {
  it("reads the day from the name Facebook gives the file", () => {
    expect(downloadDay("facebook-annelarsen-07-12-2026-Ab12Cd34.zip")).toBe("2026-12-07");
    expect(downloadDay("facebook-anne-01-12-2026.zip")).toBe("2026-12-01");
  });
  it("says nothing when the name does not say", () => {
    expect(downloadDay("export.zip")).toBeNull();
    expect(downloadDay("facebook-anne-eksempel.zip")).toBeNull();
  });
});

describe("documentName", () => {
  it("names a document after the first line of its text, without what a file name cannot hold", () => {
    expect(documentName("Referat: generalforsamling 2024\nSe vedhæftet", "pdf", 1)).toBe("Referat generalforsamling 2024.pdf");
    expect(documentName("Se https://example.org/x og vedtægterne", "docx", 2)).toBe("Se og vedtægterne (2).docx");
    expect(documentName("", "pdf", 1)).toBe("Fil fra Facebook.pdf");
    expect(documentName("Velkommen til en ny sæson! Første arbejdsdag er lørdag d. 16. marts.", "pdf", 1)).toBe("Velkommen til en ny sæson.pdf");
    expect(documentName("Vi mødes lørdag d. 16. marts kl. 10. Tag handsker med.", "pdf", 1)).toBe("Vi mødes lørdag d. 16. marts kl. 10.pdf");
    expect(documentName("a ".repeat(50) + "slut", "pdf", 1).length).toBeLessThanOrEqual(64);
  });
});
