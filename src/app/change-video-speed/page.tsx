import type { Metadata } from "next";
import SpeedControllerPanel from "@/components/change-video-speed/SpeedControllerPanel";
import TripTeaBanner from "@/components/TripTeaBanner";
import ToolPageShell from "@/components/ToolPageShell";
import { buildToolMetadata } from "@/lib/toolSeo";

export const metadata: Metadata = buildToolMetadata("change-video-speed", {
  title: "Change Video Speed & Reverse Video — Free, No Watermark",
  description:
    "Speed up, slow down, or reverse video playback online from 0.25x to 4x with custom FPS directly in your browser without watermarks.",
  keywords: [
    "change video speed",
    "reverse video online",
    "slow motion video",
    "speed up video",
    "no watermark",
    "free video speed changer",
  ],
});

export default function ChangeVideoSpeedPage() {
  return (
    <ToolPageShell
      toolId="change-video-speed"
      title="Video Speed & Reverse"
      subtitle="Speed up, slow down, or play your videos in reverse directly in your browser. Complete privacy, zero uploads."
      howItWorks={[
        "Drop a video file locally in your browser without uploading to any server.",
        "Pick your playback multiplier from 0.25x slow-motion up to 4x fast-forward, and optionally toggle Reverse Video.",
        "Choose whether to include and synchronize the audio track and set a custom output FPS (24, 30, or 60).",
        "Export the processed clip locally via FFmpeg WASM with zero watermarks.",
      ]}
      faqs={[
        {
          question: "How does reversing a video work?",
          answer:
            "When Reverse Video is enabled, frames are decoded and reconstructed backwards from end to start. You can pair reverse mode with any speed setting.",
        },
        {
          question: "Can I reverse the audio as well?",
          answer:
            "Yes. When Include Audio Track is enabled on a reversed video, the audio track is reversed and tempo-synchronized to match the reversed frames.",
        },
        {
          question: "Can I set a custom FPS?",
          answer:
            "Yes. You can manually set output framerate to 24, 30, or 60 FPS to match social media or editing timelines.",
        },
        {
          question: "Is there a limit on video length?",
          answer:
            "Clips under 60 seconds process fastest in browser memory. Very long or 4K videos require more RAM.",
        },
      ]}
    >
      <SpeedControllerPanel />
      <div className="mt-6">
        <TripTeaBanner source="video_speed_controller" />
      </div>
    </ToolPageShell>
  );
}
