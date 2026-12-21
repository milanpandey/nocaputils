import type { Metadata } from "next";
import { buildToolMetadata } from "@/lib/toolSeo";
import QrBarcodeStudioClient from "@/components/workplace/qr-barcode-studio/QrBarcodeStudioClient";

export const metadata: Metadata = buildToolMetadata("qr-barcode-studio");

export default function QrBarcodeStudioPage() {
  return <QrBarcodeStudioClient />;
}
