import { buildToolMetadata } from "@/lib/toolSeo";
import CodeFormatterClient from "@/components/developer/code-formatter/CodeFormatterClient";

export const metadata = buildToolMetadata("code-formatter");

export default function CodeFormatterPage() {
  return <CodeFormatterClient />;
}
