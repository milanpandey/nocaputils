import type { Metadata } from "next";
import CategoryHubPage from "@/components/CategoryHubPage";
import { getToolsForCategoryHub } from "@/lib/toolRegistry";

export const metadata: Metadata = {
  title: "Free Image & Screenshot Tools — Local, Zero Upload",
  description:
    "Batch compress and convert PNG/JPG/WebP/AVIF/ICO, frame screenshots, strip EXIF/GPS losslessly, redact PII, remove backgrounds, generate favicons, and stitch images in-browser.",
  keywords: [
    "100% free",
    "no watermark",
    "no sign-in",
    "no upload",
    "free image tools",
    "image converter online",
    "image compressor",
    "screenshot mockup studio",
    "exif metadata scrubber",
    "image redactor blur watermark",
    "background remover transparent png",
    "favicon generator",
    "image stitcher gif maker",
    "nocaputils",
  ],
  alternates: { canonical: "/image-tools" },
};

const tools = getToolsForCategoryHub("images");

export default function ImageToolsHub() {
  return (
    <CategoryHubPage
      title="Image Tools"
      highlightWord="Image"
      taglineLead="Private image editing, conversion, framing, and metadata scrubbing."
      taglineSub="Runs 100% locally via Canvas 2D and binary ArrayBuffer parsers with zero server uploads."
      sectionTitle="Image & Screenshot Tools"
      sectionDotColor="var(--cat-images)"
      tools={tools}
      actionLabel="Open studio"
      cardIdPrefix="image-card"
      categoryKey="images"
    />
  );
}
