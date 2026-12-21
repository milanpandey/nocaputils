import { buildToolMetadata } from "@/lib/toolSeo";
import FileBillsClient from "@/components/workplace/file-bills/FileBillsClient";

export const metadata = buildToolMetadata("file-bills", {
  title: "File Bills — Receipt Organizer & Expense Ledger",
  description:
    "Organize up to 10 receipts into a compiled printable PDF and Excel summary ledger with local OCR and policy QA checks. 100% private in-browser processing.",
  keywords: ["file bills", "receipt organizer", "expense ledger", "receipt to pdf", "receipt to excel"],
});

export default function FileBillsPage() {
  return <FileBillsClient />;
}
