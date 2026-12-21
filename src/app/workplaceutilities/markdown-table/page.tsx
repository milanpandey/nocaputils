import { buildToolMetadata } from "@/lib/toolSeo";
import MarkdownTableClient from "@/components/workplace/markdown-table/MarkdownTableClient";

export const metadata = buildToolMetadata("markdown-table", {
  title: "Markdown Table Generator — Free & Visual",
  description:
    "Build GitHub-Flavored Markdown tables visually. Add rows and columns, set alignment, import CSV, and copy the raw Markdown output instantly.",
  keywords: ["markdown table", "gfm table", "csv to markdown", "table generator"],
});

export default function MarkdownTablePage() {
  return <MarkdownTableClient />;
}
