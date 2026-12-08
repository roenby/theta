"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isThetaError, type components, type EntityId } from "@theta/api-client";
import { dataOf, thetaApi } from "@/lib/api/theta";
import { uploadFile } from "@/lib/api/uploads";
import { uploadVideo, videoGoesOverTus } from "@/lib/api/videoUpload";
import { retryUnlessRefused } from "@/lib/hooks/queryRetry";
import type { FbExport, FbMedia } from "./lib/export";

type S = components["schemas"];
export type FacebookImportState = S["FacebookImportState"];
export type ImportFacebookBody = S["ImportFacebookBodyInput"];
type Upload = S["Upload"];

export const stateKey = (ref: string) => ["v1", "group", ref, "facebook-import"] as const;

/** The viewer's state here. 404 with the experiment off (or for a stranger), 403 for a non-member. */
export function useFacebookImport(ref: string, enabled = true) {
  return useQuery({
    queryKey: stateKey(ref),
    queryFn: () =>
      thetaApi.http
        .GET("/groups/{ref}/facebook-import", { params: { path: { ref } } })
        .then(dataOf<FacebookImportState>),
    enabled: enabled && ref.length > 0,
    retry: retryUnlessRefused,
    // The feed's banner asks on every visit; a group without the experiment answers 404, kept a while.
    staleTime: 10 * 60 * 1000,
  });
}

/**
 * After a write: the new state at once, and every read of this group again —
 * moved posts and placed comments change its feed.
 */
export function useAfterWrite(ref: string) {
  const queryClient = useQueryClient();
  return (value: FacebookImportState) => {
    queryClient.setQueryData(stateKey(ref), value);
    void queryClient.invalidateQueries({ queryKey: ["v1", "group", ref] });
    void queryClient.invalidateQueries({ queryKey: ["v1", "feed"] });
  };
}

export function moveIn(ref: string, body: ImportFacebookBody) {
  return thetaApi.http
    .POST("/groups/{ref}/facebook-import", { params: { path: { ref } }, body })
    .then(dataOf<FacebookImportState>);
}

export function setPreferences(ref: string, body: S["FacebookImportPreferencesBodyInput"]) {
  return thetaApi.http
    .PATCH("/groups/{ref}/facebook-import", { params: { path: { ref } }, body })
    .then(dataOf<FacebookImportState>);
}

export function setGroupSettings(ref: string, body: S["FacebookImportSettingsBodyInput"]) {
  return thetaApi.http
    .PUT("/groups/{ref}/facebook-import/settings", { params: { path: { ref } }, body })
    .then(dataOf<FacebookImportState>);
}

export function removeAll(ref: string) {
  return thetaApi.http
    .DELETE("/groups/{ref}/facebook-import", { params: { path: { ref } } })
    .then(dataOf<FacebookImportState>);
}

/* ------------------------------------------------------- photos, videos and documents */

const PARALLEL = 3;
/** How long the page waits for videos to finish converting before it moves anyway. */
const VIDEO_WAIT_MS = 90_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Upload the plan's photos, videos and documents through the ordinary routes, scoped to
 * this group, three at a time — read out of the zip only when their turn
 * comes. A file that fails is skipped: it costs its post that one picture, not
 * the move. A 429 waits for the server's Retry-After and tries again.
 *
 * Then wait a while for videos to finish converting, so they play the moment
 * the posts appear. Not forever: a post written with a video still converting
 * shows it once it is ready.
 */
export async function uploadMedia(
  exp: FbExport,
  media: FbMedia[],
  groupId: number,
  limits: { videoTus?: boolean | null; videoHost?: string | null } | undefined,
  onProgress: (done: number, total: number) => void,
  fallbackMessage: string,
): Promise<{ ids: Map<string, number>; failed: number }> {
  const scope = { type: "group" as const, id: groupId as EntityId<"group"> };
  const ids = new Map<string, number>();
  const processing: number[] = [];
  let failed = 0;
  let done = 0;
  const queue = [...media];
  const tus = videoGoesOverTus(limits as Parameters<typeof videoGoesOverTus>[0]);

  async function one(m: FbMedia): Promise<void> {
    const file = await exp.readFile(m.uri, m.name);
    if (!file) {
      failed++;
      return;
    }
    for (let attempt = 0; attempt < 20; attempt++) {
      try {
        const upload: Upload =
          m.kind === "video" && tus
            ? await uploadVideo(file, { scope, fallbackMessage }).done
            : await uploadFile(file, { scope, fallbackMessage });
        if (upload.status === "failed") {
          failed++;
          return;
        }
        ids.set(m.uri, upload.id);
        if (upload.status === "processing") processing.push(upload.id);
        return;
      } catch (err) {
        if (isThetaError(err) && err.status === 429) {
          await sleep(((err as { retryAfter?: number | null }).retryAfter ?? 2) * 1000);
          continue;
        }
        failed++;
        return;
      }
    }
    failed++;
  }

  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      for (let m = queue.shift(); m; m = queue.shift()) {
        await one(m);
        onProgress(++done, media.length);
      }
    }),
  );

  const until = Date.now() + VIDEO_WAIT_MS;
  let pending = processing;
  while (pending.length && Date.now() < until) {
    await sleep(2000);
    const states = await Promise.all(
      pending.map((id) =>
        thetaApi.http
          .GET("/uploads/{id}", { params: { path: { id: id as EntityId<"upload"> } } })
          .then(dataOf<Upload>)
          .catch(() => null),
      ),
    );
    pending = pending.filter((_, i) => states[i]?.status === "processing");
  }
  return { ids, failed };
}

/**
 * THE NAMES BEHIND THE CODES STAY ON THIS DEVICE. The server holds only codes
 * for the people a member's waiting comments answered; the page keeps the
 * names it computed them from here, so it can say "waiting for Mette" later.
 */
const namesKey = (groupId: number) => `theta.facebook-import.names.${groupId}`;
export function rememberNames(groupId: number, names: Record<string, string>) {
  try {
    localStorage.setItem(namesKey(groupId), JSON.stringify(names));
  } catch {
    /* private mode: the page shows codes instead */
  }
}
export function rememberedNames(groupId: number): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(namesKey(groupId)) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}
