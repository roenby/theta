import { redirect } from "next/navigation";

/**
 * "Flyt fra Facebook" in the group's admin menu (experiments/facebook-import):
 * the moving page is one page for admins and members alike, so the menu's
 * address leads there.
 */
export default async function FacebookImportAdminRoute({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  redirect(`/grupper/${encodeURIComponent(slug)}/facebook`);
}
