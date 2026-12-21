import type { Metadata } from "next";
import { buildToolMetadata } from "@/lib/toolSeo";
import PdfToWordClient from "@/components/workplace/pdf-to-word/PdfToWordClient";

export const metadata: Metadata = buildToolMetadata("pdf-to-word");

export default function PdfToWordPage() {
  return <PdfToWordClient />;
}
