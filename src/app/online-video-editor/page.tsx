import type { Metadata } from "next";
import VideoEditor from "@/components/video-editor/VideoEditor";
import TripTeaBanner from "@/components/TripTeaBanner";
import ToolPageShell from "@/components/ToolPageShell";
import { buildToolMetadata } from "@/lib/toolSeo";

export const metadata: Metadata = buildToolMetadata("online-video-editor", {
  title: "Free Online Video Editor — No Watermark, No Uploads, In-Browser",
  description:
    "Edit videos directly in your browser for free. Trim, split, crop, filter, overlay text, scrub the timeline, and export locally with no uploads.",
  keywords: [
    "online video editor",
    "free video editor no watermark",
    "browser video editor",
    "trim split crop video online",
    "no sign-in",
  ],
});

export default function OnlineVideoEditor() {
  return (
    <ToolPageShell
      toolId="online-video-editor"
      title="Online Video Editor"
      subtitle="Professional browser-based trimming, splitting, cropping, text overlays, and export. Your files never leave your device."
      howItWorks={[
        "Load a clip locally (MP4, WebM, MOV) to preview it instantly on the timeline without uploading to a server.",
        "Use Space to play/pause, arrow keys (±1s) or Shift + arrows (±1 frame) to scrub, and Home/End to jump to start/end.",
        "Press S to split at the playhead, [ / ] (or I / O) to trim start/end, Delete to remove clips, and Ctrl/Cmd + Z / Shift + Z to undo or redo.",
        "Use Ctrl/Cmd + Scroll to zoom the timeline, press F for fullscreen preview, and export locally using FFmpeg WASM.",
      ]}
      faqs={[
        {
          question: "Does my video upload anywhere?",
          answer:
            "No. All timeline preview, editing, and export run locally in your browser session with zero server uploads.",
        },
        {
          question: "Can I use portrait videos?",
          answer:
            "Yes. Portrait and landscape clips stay inside a fixed preview frame with letterboxing instead of stretching the layout.",
        },
        {
          question: "What formats are supported?",
          answer:
            "MP4, WebM, MOV, and most browser-playable video files are supported.",
        },
      ]}
    >
      <VideoEditor />
      <div className="mt-6">
        <TripTeaBanner source="online_video_editor" />
      </div>
    </ToolPageShell>
  );
}
