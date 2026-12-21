import { buildToolMetadata } from "@/lib/toolSeo";
import FaviconGeneratorClient from "@/components/images/favicon-generator/FaviconGeneratorClient";

export const metadata = buildToolMetadata("favicon-generator");

export default function FaviconGeneratorPage() {
  return <FaviconGeneratorClient />;
}
