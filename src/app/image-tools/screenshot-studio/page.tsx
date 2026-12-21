import { buildToolMetadata } from "@/lib/toolSeo";
import ScreenshotStudioClient from "@/components/images/screenshot-studio/ScreenshotStudioClient";

export const metadata = buildToolMetadata("screenshot-studio");

export default function ScreenshotStudioPage() {
  return <ScreenshotStudioClient />;
}
