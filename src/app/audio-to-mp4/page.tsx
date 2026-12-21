import type { Metadata } from "next";
import AudioToMp4Panel from "@/components/audio-to-mp4/AudioToMp4Panel";
import TripTeaBanner from "@/components/TripTeaBanner";
import ToolPageShell from "@/components/ToolPageShell";
import { buildToolMetadata } from "@/lib/toolSeo";

export const metadata: Metadata = buildToolMetadata("audio-to-mp4", {
  title: "Audio to MP4 Converter — MP3/WAV to YouTube Video (Free, No Watermark)",
  description:
    "Quickly convert audio to MP4 video with a custom background image. 100% private, browser-based, and lightning fast with zero uploads.",
  keywords: [
    "audio to mp4",
    "mp3 to mp4 converter",
    "wav to mp4",
    "audio with image to video",
    "no watermark",
  ],
});

export default function AudioToMp4Page() {
  return (
    <ToolPageShell
      toolId="audio-to-mp4"
      title="Audio to MP4 Converter"
      highlightWord="Converter"
      subtitle="Turn MP3, WAV, or other audio files into upload-ready MP4 videos in seconds with an optional cover image. Zero uploads."
      howItWorks={[
        "Pick an audio file (MP3, WAV, M4A, OGG) directly from your device.",
        "Optionally add cover artwork or a background image — otherwise a clean black frame is generated automatically.",
        "For MP3 inputs, the audio stream is copied directly into an MP4 container for instant export; WAV files encode rapidly to AAC.",
        "Download the finished MP4 locally for YouTube, Instagram, or podcast uploads.",
      ]}
      faqs={[
        {
          question: "Why is it faster than other converters?",
          answer:
            "Supported MP3 audio streams are copied directly into the MP4 container alongside a 1fps frame instead of re-encoding, saving significant processing time.",
        },
        {
          question: "Is my data safe?",
          answer:
            "Yes. Nothing is uploaded or stored anywhere. Conversion happens entirely in your browser memory via FFmpeg WASM.",
        },
        {
          question: "What if I do not add an image?",
          answer:
            "A clean black background frame is generated automatically so you can still export your MP4 in one click.",
        },
      ]}
    >
      <AudioToMp4Panel />
      <div className="mt-6">
        <TripTeaBanner source="mp3_to_mp4" />
      </div>
    </ToolPageShell>
  );
}
