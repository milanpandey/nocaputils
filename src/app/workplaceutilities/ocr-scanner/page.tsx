import type { Metadata } from "next";
import { buildToolMetadata } from "@/lib/toolSeo";
import OcrScannerClient from "@/components/workplace/ocr-scanner/OcrScannerClient";

export const metadata: Metadata = buildToolMetadata("ocr-scanner");

export default function OcrScannerPage() {
  return <OcrScannerClient />;
}
