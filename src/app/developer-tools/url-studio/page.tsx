import { buildToolMetadata } from "@/lib/toolSeo";
import UrlStudioClient from "@/components/developer/url-studio/UrlStudioClient";

export const metadata = buildToolMetadata("url-studio");

export default function UrlStudioPage() {
  return <UrlStudioClient />;
}
