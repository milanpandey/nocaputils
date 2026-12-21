import { buildToolMetadata } from "@/lib/toolSeo";
import ArchiveFilesClient from "@/components/workplace/archive-files/ArchiveFilesClient";

export const metadata = buildToolMetadata("archive-files", {
  title: "Create ZIP Archives Online — Free & Private",
  description:
    "Package up to 10 files into a standard ZIP archive in your browser memory with zero quality loss. Compression levels, size estimators, and OS email compatibility. 100% free with no downloads or ads.",
  keywords: ["create zip", "zip archive", "browser zip", "compress files", "offline zip"],
});

export default function ArchiveFilesPage() {
  return <ArchiveFilesClient />;
}
