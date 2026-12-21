import type { Metadata } from "next";
import GifConverterPanel from "@/components/video-to-gif/GifConverterPanel";
import TripTeaBanner from "@/components/TripTeaBanner";
import ToolPageShell from "@/components/ToolPageShell";
import { buildToolMetadata } from "@/lib/toolSeo";

export const metadata: Metadata = buildToolMetadata("video-to-gif", {
  title: "Video to GIF Converter — Free, No Watermark, Custom FPS",
  description:
    "Convert video clips to high-quality looping GIFs directly in your browser with custom FPS, dimensions, and zero watermarks.",
  keywords: [
    "video to gif",
    "mp4 to gif no watermark",
    "free gif converter",
    "discord gif optimizer",
  ],
});

export default function VideoToGifPage() {
  return (
    <ToolPageShell
      toolId="video-to-gif"
      title="Video to GIF Converter"
      highlightWord="Converter"
      subtitle="Turn any video segment into a crisp, looping, optimized GIF directly on your device."
      howItWorks={[
        "Select a video clip directly from your device with zero server uploads.",
        "Trim the exact segment you want to loop.",
        "Tune frames per second (FPS), output dimensions, and quality to balance sharpness and file size.",
        "Export a clean, watermark-free looping GIF locally via FFmpeg WASM.",
      ]}
      faqs={[
        {
          question: "Is there a file size limit?",
          answer:
            "There are no artificial file size limits. Your only limit is your device's available memory and CPU, as everything processes in your browser.",
        },
        {
          question: "Can I optimize GIFs for Discord?",
          answer:
            "Yes. By adjusting FPS and resolution, you can easily create compact GIFs that fit inside Discord's upload limits for free users.",
        },
        {
          question: "Will there be watermarks?",
          answer:
            "Never. Every exported GIF is completely clean with zero branding or watermarks.",
        },
      ]}
    >
      <GifConverterPanel />
      <div className="mt-6">
        <TripTeaBanner source="video_to_gif" />
      </div>
    </ToolPageShell>
  );
}
