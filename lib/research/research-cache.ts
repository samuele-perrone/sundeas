import { unstable_cache } from "next/cache";
import { fetchCompanyResearch, type CompanyResearch } from "@/lib/finnhub";

/**
 * Finnhub company research (7 calls) cached for an hour, shared by the Dip finder's facts panel and
 * its dip check, so opening a company doesn't fetch the same data twice.
 */
export function getCompanyResearch(symbol: string): Promise<CompanyResearch> {
  return unstable_cache(() => fetchCompanyResearch(symbol), ["company-research-v1", symbol], { revalidate: 3600 })();
}
