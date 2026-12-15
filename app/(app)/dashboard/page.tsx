import { redirect } from "next/navigation";

// The portfolio page is the home screen now; keep /dashboard working for old links and bookmarks.
export default function DashboardPage() {
  redirect("/portfolio");
}
