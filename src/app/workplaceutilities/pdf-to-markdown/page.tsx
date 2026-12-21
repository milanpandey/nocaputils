import { buildToolMetadata } from "@/lib/toolSeo";
import PdfToMarkdownClient from "@/components/workplace/pdf-to-markdown/PdfToMarkdownClient";

export const metadata = buildToolMetadata("pdf-to-markdown", {
  title: "PDF to Markdown Converter — Free & Private",
  description:
    "Convert text-based and scanned PDFs to clean Markdown with headings, tables, and formatting preserved via PDF.js and local Tesseract OCR. 100% browser-based with zero uploads.",
  keywords: ["pdf to markdown", "pdf to md", "pdf ocr markdown", "extract markdown from pdf"],
});

export default function PdfToMarkdownPage() {
  return <PdfToMarkdownClient />;
}
