import { buildToolMetadata } from "@/lib/toolSeo";
import ExifScrubberClient from "@/components/images/exif-scrubber/ExifScrubberClient";

export const metadata = buildToolMetadata("exif-scrubber");

export default function ExifScrubberPage() {
  return <ExifScrubberClient />;
}
