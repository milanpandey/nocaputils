import { buildToolMetadata } from "@/lib/toolSeo";
import PdfPageManagerClient from "@/components/workplace/pdf-page-manager/PdfPageManagerClient";

export const metadata = buildToolMetadata("pdf-page-manager", {
  title: "PDF Page Manager — Split, Rotate, Reorder & Delete",
  description:
    "Visually reorder, rotate, delete, or split individual pages from any PDF document. Generate a modified PDF or export pages as individual files in a ZIP. 100% private, zero server uploads.",
  keywords: ["pdf page manager", "split pdf", "rotate pdf", "reorder pdf pages", "delete pdf pages"],
});

export default function PdfPageManagerPage() {
  return <PdfPageManagerClient />;
}
