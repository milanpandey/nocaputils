import { buildToolMetadata } from "@/lib/toolSeo";
import BackgroundExtractorClient from "@/components/images/background-extractor/BackgroundExtractorClient";

export const metadata = buildToolMetadata("background-extractor");

export default function BackgroundExtractorPage() {
  return <BackgroundExtractorClient />;
}
