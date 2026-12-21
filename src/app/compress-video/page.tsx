import type { Metadata } from "next";
import CompressorPanel from "@/components/video-compressor/CompressorPanel";
import TripTeaBanner from "@/components/TripTeaBanner";
import ToolPageShell from "@/components/ToolPageShell";
import { buildToolMetadata } from "@/lib/toolSeo";

export const metadata: Metadata = buildToolMetadata("compress-video", {
  title: "Free Video Compressor — Shrink Video for Discord & Email (No Watermark)",
  description:
    "Compress video file size for Discord, email, and social media directly in your browser using FFmpeg WASM with zero uploads.",
  keywords: [
    "video compressor",
    "compress video for discord",
    "reduce mp4 size free",
    "no watermark",
    "8mb 25mb video compressor",
  ],
});

export default function CompressVideoPage() {
  return (
    <ToolPageShell
      toolId="compress-video"
      title="Video Compressor"
      subtitle="Shrink videos down to a target file size locally in your browser to meet Discord, email, and social upload limits."
      howItWorks={[
        "Drop or pick your source video locally — no upload step required.",
        "Choose a target file size preset (such as 8MB or 25MB) or enter a custom target.",
        "The built-in bitrate calculator automatically optimizes H.264 encoding settings for your target size.",
        "Preview estimated quality and download the compressed file directly from browser memory.",
      ]}
      faqs={[
        {
          question: "Will compression ruin video quality?",
          answer:
            "We use efficient H.264 encoding and calculate the optimal bitrate for your target size to preserve as much visual clarity as possible.",
        },
        {
          question: "Is it faster than cloud compressors?",
          answer:
            "Because there is zero upload or download wait time, local compression is often much faster than traditional cloud tools, especially for large clips.",
        },
        {
          question: "What is the limit for Discord?",
          answer:
            "Free Discord uploads are commonly capped around 10MB–25MB depending on account tier. Pick the matching target preset to stay comfortably under the limit.",
        },
      ]}
    >
      <CompressorPanel />
      <div className="mt-6">
        <TripTeaBanner source="video_compressor" />
      </div>
    </ToolPageShell>
  );
}
