import type { Metadata } from "next";
import ScreenRecorderClient from "@/components/screen-recorder/ScreenRecorderClient";
import { buildToolMetadata } from "@/lib/toolSeo";

export const metadata: Metadata = buildToolMetadata("screen-recorder", {
  title: "Free Screen Recorder — No Watermark, No Time Limit",
  description:
    "Record your screen, window, or browser tab with optional microphone audio. 100% private, zero uploads, no watermarks, no time limits. Download as WebM.",
  keywords: [
    "screen recorder",
    "free screen recorder",
    "no watermark",
    "browser screen recorder",
    "private screen recording",
    "online screen recorder with audio",
    "record screen and system audio",
    "no sign-in",
    "zero uploads",
    "webm screen capture",
  ],
});

export default function ScreenRecorderPage() {
  return <ScreenRecorderClient />;
}
