import type { Metadata } from "next";
import ExtractorPanel from "@/components/video-extractor/ExtractorPanel";
import TripTeaBanner from "@/components/TripTeaBanner";
import ToolPageShell from "@/components/ToolPageShell";
import { buildToolMetadata } from "@/lib/toolSeo";

export const metadata: Metadata = buildToolMetadata("video-frame-extractor", {
  title: "Video Frame Extractor — Free High-Res Frame Grabber (No Watermark)",
  description:
    "Extract specific frames from a video or batch extract multiple frames at once at full source resolution. 100% private and runs in your browser.",
  keywords: [
    "video frame extractor",
    "extract frames from video",
    "video to image sequence",
    "high res frame grabber",
    "no watermark",
  ],
});

export default function VideoFrameExtractorPage() {
  return (
    <ToolPageShell
      toolId="video-frame-extractor"
      title="Video Frame Extractor"
      highlightWord="Extractor"
      subtitle="Extract individual full-resolution frames or batch process automatically. Your files never leave your device."
      howItWorks={[
        "Drop or select any browser-playable video file (MP4, MOV, or WebM) directly in your browser.",
        "Scrub the timeline to the exact moment you need and capture pixel-perfect stills at the video's native resolution.",
        "Switch to Batch Mode to extract multiple frames automatically at chosen intervals across the whole clip.",
        "Download individual PNG/JPEG stills or export your extracted batch locally with zero uploads or watermarks.",
      ]}
      faqs={[
        {
          question: "Is the quality maintained?",
          answer:
            "Yes. Frames are captured at the original resolution of your source video, ensuring maximum clarity without additional compression.",
        },
        {
          question: "Does it work on mobile?",
          answer:
            "Yes. The frame extractor is fully responsive and works on modern mobile browsers including Chrome on Android and Safari on iOS.",
        },
        {
          question: "What formats are supported?",
          answer:
            "All major video containers including MP4, MOV, and WebM are supported. If your browser can play it, you can extract frames from it locally.",
        },
      ]}
    >
      <ExtractorPanel />
      <div className="mt-6">
        <TripTeaBanner source="frame_extractor" />
      </div>
    </ToolPageShell>
  );
}
