import { redirect } from "next/navigation";

// The Dip finder used to live at /charts; keep old links (emails, bookmarks) working.
export default async function ChartsRedirect({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t } = await searchParams;
  redirect(t ? `/dip-finder?t=${encodeURIComponent(t)}` : "/dip-finder");
}
