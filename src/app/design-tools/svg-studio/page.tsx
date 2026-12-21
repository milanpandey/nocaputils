import { buildToolMetadata } from "@/lib/toolSeo";
import SvgStudioClient from "@/components/design/svg-studio/SvgStudioClient";

export const metadata = buildToolMetadata("svg-studio");

export default function SvgStudioPage() {
  return <SvgStudioClient />;
}
