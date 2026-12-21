import type { Metadata } from "next";
import CategoryHubPage from "@/components/CategoryHubPage";
import { getToolsForCategoryHub } from "@/lib/toolRegistry";

export const metadata: Metadata = {
  title: "Free Workplace, PDF, OCR & Document Tools — Private & Local",
  description:
    "Merge, split, compress, stamp, OCR, and convert PDFs to Word/Markdown/images, generate invoices and QR codes, merge Excel files, transform text, and calculate units offline.",
  keywords: [
    "100% free",
    "no watermark",
    "no sign-in",
    "no upload",
    "free pdf tools",
    "pdf merger",
    "compress pdf",
    "pdf to word docx",
    "pdf to markdown",
    "offline ocr scanner",
    "free invoice generator",
    "qr code generator barcode maker",
    "merge excel files",
    "markdown editor to pdf",
    "text case converter unicode",
    "nocaputils",
  ],
  alternates: { canonical: "/workplaceutilities" },
};

const tools = getToolsForCategoryHub("workplace");

export default function WorkplaceUtilitiesHub() {
  return (
    <CategoryHubPage
      title="PDF & Workplace"
      highlightWord="PDF"
      taglineLead="Private document, OCR, invoice, spreadsheet, QR, and text studios."
      taglineSub="Every document stays on your machine with zero server processing."
      sectionTitle="Workplace & Document Utilities"
      sectionDotColor="var(--cat-workplace)"
      tools={tools}
      actionLabel="Open tool"
      cardIdPrefix="workplace-card"
      categoryKey="workplace"
    />
  );
}
