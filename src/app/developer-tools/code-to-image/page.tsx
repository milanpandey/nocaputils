import { buildToolMetadata } from "@/lib/toolSeo";
import CodeToImageClient from "@/components/developer/code-to-image/CodeToImageClient";

export const metadata = buildToolMetadata("code-to-image");

export default function CodeToImagePage() {
  return <CodeToImageClient />;
}
