"use client";

import Link from "next/link";
import { useT } from "@/lib/i18n/client";
import { useFacebookImport } from "./api";
import m from "./messages";

/**
 * On the group's feed: "Importér min gruppedata fra Facebook", for a
 * member who has not yet, in a group with the `facebook_import` experiment.
 * Renders nothing otherwise — the state read answers 404 with the experiment
 * off and 403 for a non-member, and both mean "no banner".
 */
export function FacebookImportBanner({ slug }: { slug: string }) {
  const t = useT(m);
  const { data } = useFacebookImport(slug);
  if (!data || data.mine) return null;
  return (
    // One clear action, the whole bar: nothing to read before knowing what it does.
    <Link
      className="mb-3 flex items-center justify-between gap-3 rounded-lg bg-surface-2 p-3 text-sm font-semibold text-primary hover:underline"
      href={`/grupper/${slug}/facebook`}
    >
      <span>{t.bannerAction}</span>
      <span aria-hidden="true">→</span>
    </Link>
  );
}
