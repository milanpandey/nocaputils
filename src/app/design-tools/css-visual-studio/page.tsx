import { buildToolMetadata } from "@/lib/toolSeo";
import CssVisualStudioClient from "@/components/design/css-visual-studio/CssVisualStudioClient";

export const metadata = buildToolMetadata("css-visual-studio");

export default function CssVisualStudioPage() {
  return <CssVisualStudioClient />;
}
