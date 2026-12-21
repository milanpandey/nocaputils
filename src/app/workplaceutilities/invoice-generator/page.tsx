import type { Metadata } from "next";
import { buildToolMetadata } from "@/lib/toolSeo";
import InvoiceGeneratorClient from "@/components/workplace/invoice-generator/InvoiceGeneratorClient";

export const metadata: Metadata = buildToolMetadata("invoice-generator");

export default function InvoiceGeneratorPage() {
  return <InvoiceGeneratorClient />;
}
