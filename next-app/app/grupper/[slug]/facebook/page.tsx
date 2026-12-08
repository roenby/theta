"use client";

import { use } from "react";
import ImportPage from "@/experiments/facebook-import/ImportPage";

/** Moving one's own posts from the group on Facebook — experiments/facebook-import. */
export default function FacebookImportRoute({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return <ImportPage slug={slug} />;
}
