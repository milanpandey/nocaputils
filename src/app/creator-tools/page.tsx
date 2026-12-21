import type { Metadata } from "next";
import CategoryHubPage from "@/components/CategoryHubPage";
import { getToolsForCategoryHub } from "@/lib/toolRegistry";

export const metadata: Metadata = {
  title: "Free Creator Video & Audio Tools — Browser FFmpeg Studio",
  description:
    "Edit videos, compress MP4/WebM, convert Video to GIF/MP3, reverse footage, visualize music, apply audio FX, and record your screen locally with zero uploads.",
  keywords: [
    "100% free",
    "no watermark",
    "no sign-in",
    "no upload",
    "free video editor",
    "free screen recorder no watermark",
    "video compressor",
    "video to gif converter",
    "video to mp3",
    "change video speed reverse",
    "song music visualizer",
    "audio effects slowed reverb",
    "video frame extractor",
    "nocaputils",
  ],
  alternates: { canonical: "/creator-tools" },
};

const tools = getToolsForCategoryHub("creator");

export default function CreatorToolsHub() {
  return (
    <CategoryHubPage
      title="Creator Tools"
      highlightWord="Creator"
      taglineLead="Browser-based audio and video production powered by FFmpeg WASM and Web Audio."
      taglineSub="No downloads, no watermarks, and zero server uploads."
      sectionTitle="Video & Audio Tools"
      sectionDotColor="var(--cat-creator)"
      tools={tools}
      actionLabel="Open tool"
      cardIdPrefix="creator-card"
      categoryKey="creator"
    />
  );
}
