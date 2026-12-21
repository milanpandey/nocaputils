import type { Metadata } from "next";
import CategoryHubPage from "@/components/CategoryHubPage";
import { getToolsForCategoryHub } from "@/lib/toolRegistry";

export const metadata: Metadata = {
  title: "Free Developer & Data Tools — JSON, CSV, SQL, JWT, cURL, Hex",
  description:
    "Private, in-browser developer utilities: JSON/YAML/XML Studio, CSV/Excel/SQL profiler, JWT decode/verify/sign, cURL converter, CIDR subnet, hex inspector, cron, regex, diff, and Web Crypto hashes.",
  keywords: [
    "100% free",
    "no watermark",
    "no sign-in",
    "no upload",
    "free developer tools",
    "json formatter validator",
    "csv excel sql converter",
    "jwt decoder verifier",
    "hash generator base64 encoder",
    "curl converter",
    "cidr subnet calculator",
    "online hex viewer",
    "regex tester",
    "cron visualizer",
    "text diff comparator",
    "nocaputils",
  ],
  alternates: { canonical: "/developer-tools" },
};

const tools = getToolsForCategoryHub("developer");

export default function DeveloperToolsHub() {
  return (
    <CategoryHubPage
      title="Developer & Data"
      highlightWord="Developer"
      taglineLead="Zero-upload utilities for tokens, schemas, datasets, networking, and code."
      taglineSub="Inspect confidential JSON, CSV, JWTs, binaries, and cURL commands entirely offline."
      sectionTitle="Developer & Data Utilities"
      sectionDotColor="var(--cat-developer)"
      tools={tools}
      actionLabel="Open tool"
      cardIdPrefix="dev-card"
      categoryKey="developer"
    />
  );
}
