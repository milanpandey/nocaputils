import { buildToolMetadata } from "@/lib/toolSeo";
import ColorContrastStudioClient from "@/components/design/color-contrast-studio/ColorContrastStudioClient";

export const metadata = buildToolMetadata("color-contrast-studio");

export default function ColorContrastStudioPage() {
  return <ColorContrastStudioClient />;
}
