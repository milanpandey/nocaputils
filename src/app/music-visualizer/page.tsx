import type { Metadata } from "next";
import MusicVisualizerPanel from "@/components/music-visualizer/MusicVisualizerPanel";
import TripTeaBanner from "@/components/TripTeaBanner";
import ToolPageShell from "@/components/ToolPageShell";
import { buildToolMetadata } from "@/lib/toolSeo";

export const metadata: Metadata = buildToolMetadata("music-visualizer", {
  title: "Music & Song Visualizer — Free Online Video Exporter (No Watermark)",
  description:
    "Create audio-reactive music visualizers for YouTube and TikTok directly in your browser with optional audio FX and zero uploads.",
  keywords: [
    "song visualizer",
    "music visualizer online free",
    "audio visualizer youtube tiktok",
    "no watermark",
  ],
});

export default function MusicVisualizerPage() {
  return (
    <ToolPageShell
      toolId="music-visualizer"
      title="Music Visualizer"
      subtitle="Convert your audio tracks into audio-reactive spectrum videos for YouTube covers, TikTok, and social feeds."
      howItWorks={[
        "Drop an audio track directly from your device — unreleased tracks never leave your browser.",
        "Upload cover art or a background image and choose your visualizer layout style.",
        "Optionally apply presets such as Slowed + Reverb, Bass Boosted, or Nightcore synced to the visualizer.",
        "Render and export an upload-ready MP4 video locally using Web Audio API and Canvas.",
      ]}
      faqs={[
        {
          question: "Do I need to upload my music?",
          answer:
            "No. All audio analysis and video rendering happen completely locally on your device, keeping unreleased tracks 100% private.",
        },
        {
          question: "What video format does it export?",
          answer:
            "Exports target universal MP4 with H.264 video and AAC audio for direct upload to YouTube, TikTok, and Instagram.",
        },
        {
          question: "What audio effects are included?",
          answer:
            "You can apply popular edits such as Bass Boosted, Slowed + Reverb, or Nightcore, and the visualizer reacts to the processed audio in sync.",
        },
      ]}
    >
      <MusicVisualizerPanel />
      <div className="mt-6">
        <TripTeaBanner source="music_visualizer" />
      </div>
    </ToolPageShell>
  );
}
