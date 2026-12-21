import { buildToolMetadata } from "@/lib/toolSeo";
import HashBase64Client from "@/components/developer/hash-base64/HashBase64Client";

export const metadata = buildToolMetadata("hash-base64");

export default function HashBase64Page() {
  return <HashBase64Client />;
}
