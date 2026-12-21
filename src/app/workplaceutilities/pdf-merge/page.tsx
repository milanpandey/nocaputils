import { buildToolMetadata } from "@/lib/toolSeo";
import PdfMergeClient from "@/components/workplace/pdf-merge/PdfMergeClient";

export const metadata = buildToolMetadata("pdf-merge", {
  title: "Merge PDF Files Online — Free & Private",
  description:
    "Combine up to 5 PDF files into a single document in your browser memory. Interactive reordering, page preview, and size compression tradeoffs. 100% free with no downloads or ads.",
  keywords: ["merge pdf", "combine pdf", "join pdf", "pdf merger offline"],
});

export default function PdfMergePage() {
  return <PdfMergeClient />;
}
