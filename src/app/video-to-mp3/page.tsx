import type { Metadata } from "next";
import Mp3ConverterPanel from "@/components/video-to-mp3/Mp3ConverterPanel";
import TripTeaBanner from "@/components/TripTeaBanner";
import ToolPageShell from "@/components/ToolPageShell";
import { buildToolMetadata } from "@/lib/toolSeo";

export const metadata: Metadata = buildToolMetadata("video-to-mp3", {
  title: "Video to MP3 Converter — Free 320kbps Audio Extractor (No Uploads)",
  description:
    "Extract high-quality MP3 audio from any video file. 100% private, browser-based, and lightning fast with zero uploads.",
  keywords: [
    "video to mp3",
    "mp4 to mp3 converter free",
    "extract audio from video",
    "320kbps mp3",
  ],
});

export default function VideoToMp3Page() {
  return (
    <ToolPageShell
      toolId="video-to-mp3"
      title="Video to MP3 Converter"
      highlightWord="Converter"
      subtitle="Extract clean, high-quality MP3 audio tracks from any video file directly in your browser. Zero uploads."
      howItWorks={[
        "Select a video file (MP4, MOV, WebM, AVI) from your device.",
        "Pick your preferred MP3 audio bitrate up to 320kbps.",
        "Run local FFmpeg WASM extraction directly in browser memory with no server transfer.",
        "Download your finished MP3 immediately for podcasts, ringtones, or background music.",
      ]}
      faqs={[
        {
          question: "What is the best bitrate to use?",
          answer:
            "For most use cases, 192kbps balances quality and file size well. Choose 320kbps for music or high-fidelity voiceovers.",
        },
        {
          question: "Is my data safe?",
          answer:
            "Yes. Your video is never uploaded or stored anywhere. Conversion runs entirely within your browser using WebAssembly.",
        },
        {
          question: "What video formats can I convert?",
          answer:
            "Major containers including MP4, MOV, WebM, and AVI are supported whenever your browser can decode them.",
        },
      ]}
    >
      <Mp3ConverterPanel />
      <div className="mt-6">
        <TripTeaBanner source="video_to_mp3" />
      </div>
    </ToolPageShell>
  );
}
