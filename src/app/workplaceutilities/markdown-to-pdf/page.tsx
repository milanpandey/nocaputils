import { buildToolMetadata } from "@/lib/toolSeo";
import MarkdownToPdfClient from "@/components/workplace/markdown-to-pdf/MarkdownToPdfClient";

export const metadata = buildToolMetadata("markdown-to-pdf", {
  title: "Markdown to PDF Converter — Free & Private",
  description:
    "Convert any Markdown file or text to a styled, print-ready vector PDF directly in your browser. Choose A4 or Letter size and 5 built-in themes. Zero server uploads.",
  keywords: ["markdown to pdf", "md to pdf", "print markdown", "vector pdf"],
});

export default function MarkdownToPdfPage() {
  return <MarkdownToPdfClient />;
}
