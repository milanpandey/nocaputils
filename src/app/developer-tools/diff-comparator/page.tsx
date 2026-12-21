import { buildToolMetadata } from "@/lib/toolSeo";
import DiffComparatorClient from "@/components/developer/diff-comparator/DiffComparatorClient";

export const metadata = buildToolMetadata("diff-comparator", {
  title: "Text Diff & Compare Tool — Side-by-Side Online Diff",
  description:
    "Compare two texts side-by-side with line-level and character-level diff highlighting. Unified and split views, whitespace trimming — 100% in-browser, private.",
  keywords: [
    "text diff",
    "diff checker",
    "compare text",
    "side by side diff",
    "unified diff",
    "character diff",
    "online diff",
  ],
});

export default function DiffComparatorPage() {
  return <DiffComparatorClient />;
}
