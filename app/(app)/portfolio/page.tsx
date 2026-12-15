import { redirect } from "next/navigation";

// The dashboard used to live here; keep old links and bookmarks working.
export default function PortfolioPage() {
  redirect("/dashboard");
}
