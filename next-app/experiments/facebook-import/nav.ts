"use client";

import { useQuery } from "@tanstack/react-query";
import type { Group } from "@theta/api-client";
import { thetaApi } from "@/lib/api/theta";

/**
 * "Flyt fra Facebook" in the group's admin menu: an admin, in a group with the
 * experiment, so they can always reach the moving page to cancel or reopen it,
 * also after moving their own posts (when the feed banner no longer invites
 * them). The state read answers 404 with the experiment off. Its OWN key,
 * cached and never retried, as the Messenger import's: the admin menus mount
 * on every page of the group.
 */
export function useFacebookImportNavAvailable(slug: string | null, group?: Group | null): boolean {
  const canAdminister = group?.can.administer ?? false;
  const { data } = useQuery({
    queryKey: ["v1", "group", slug ?? "", "facebook-import", "available"],
    queryFn: async () => {
      const res = await thetaApi.http.GET("/groups/{ref}/facebook-import", { params: { path: { ref: slug ?? "" } } });
      return res.response.ok;
    },
    enabled: canAdminister && !!slug,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
  return canAdminister && data === true;
}
