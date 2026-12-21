import { buildToolMetadata } from "@/lib/toolSeo";
import MarkdownEditorClient from "@/components/workplace/markdown-editor/MarkdownEditorClient";

export const metadata = buildToolMetadata("markdown-editor", {
  title: "Markdown Editor & Live Preview — Free & Private",
  description:
    "Write and preview Markdown in a split-pane editor. Import .md files, format with toolbar shortcuts, export as Markdown or HTML. Fully offline, nothing leaves your browser.",
  keywords: ["markdown editor", "live preview", "md to html", "offline markdown"],
});

export default function MarkdownEditorPage() {
  return <MarkdownEditorClient />;
}
