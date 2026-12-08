"use client";

import { useT } from "@/lib/i18n/client";
import m from "./messages";

/**
 * Under a post its author moved from a Facebook group (`post.importedFrom`).
 * It says the one thing a reader cannot see: comments from members who have
 * not moved are missing, and Theta cannot tell where. On every moved post, so
 * old threads are read as incomplete — not as a guess about this one.
 */
export function FromFacebookMark({ className }: { className?: string }) {
  const t = useT(m);
  return <p className={`text-xs text-muted-foreground ${className ?? ""}`}>{t.fromFacebook}</p>;
}
