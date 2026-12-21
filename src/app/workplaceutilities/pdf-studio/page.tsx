import type { Metadata } from "next";
import { buildToolMetadata } from "@/lib/toolSeo";
import PdfStudioClient from "@/components/workplace/pdf-studio/PdfStudioClient";

export const metadata: Metadata = buildToolMetadata("pdf-studio");

export default function PdfStudioPage() {
  return <PdfStudioClient />;
}
