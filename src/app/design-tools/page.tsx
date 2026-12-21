import type { Metadata } from "next";
import CategoryHubPage from "@/components/CategoryHubPage";
import { getToolsForCategoryHub } from "@/lib/toolRegistry";

export const metadata: Metadata = {
  title: "Free Design, Color & SVG Tools — OKLCH, WCAG, Gradients, clamp()",
  description:
    "Client-side design engineering studios: OKLCH color picker, WCAG 2.1 + APCA contrast checker, gradient & 4K wallpaper maker, fluid clamp() type scales, and DOMPurify-hardened SVG optimizer.",
  keywords: [
    "100% free",
    "no watermark",
    "no sign-in",
    "no upload",
    "free design tools",
    "oklch color picker",
    "wcag apca contrast checker",
    "css gradient generator",
    "fluid clamp calculator",
    "svg optimizer sanitizer",
    "color palette extractor",
    "nocaputils",
  ],
  alternates: { canonical: "/design-tools" },
};

const tools = getToolsForCategoryHub("design");

export default function DesignToolsHub() {
  return (
    <CategoryHubPage
      title="Design & SVG"
      highlightWord="Design"
      taglineLead="Color math, CSS visual generators, fluid typography, and safe SVG tooling."
      taglineSub="Export CSS tokens, Tailwind scales, PNG wallpapers, and clean minified SVGs locally."
      sectionTitle="Design, Color & SVG Tools"
      sectionDotColor="var(--cat-design)"
      tools={tools}
      actionLabel="Open studio"
      cardIdPrefix="design-card"
      categoryKey="design"
    />
  );
}
