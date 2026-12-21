import type { Metadata } from "next";
import AudioEffectsPanel from "@/components/audio-effects/AudioEffectsPanel";
import TripTeaBanner from "@/components/TripTeaBanner";
import ToolPageShell from "@/components/ToolPageShell";
import { buildToolMetadata } from "@/lib/toolSeo";

export const metadata: Metadata = buildToolMetadata("audio-effects", {
  title: "Audio Effects & Slowed + Reverb Generator — Free WAV/MP3 Export",
  description:
    "Apply bass boost, slowed + reverb, nightcore, lo-fi, vaporwave, pitch shift and more directly in your browser. Export as WAV or MP3 with zero uploads.",
  keywords: [
    "audio effects online",
    "slowed and reverb generator",
    "bass booster online",
    "nightcore maker",
    "pitch shifter free",
  ],
});

export default function AudioEffectsPage() {
  return (
    <ToolPageShell
      toolId="audio-effects"
      title="Audio Effects"
      subtitle="Apply 14 presets including slowed + reverb, bass boost, and nightcore, fine-tune sliders live, and export WAV or MP3 locally."
      howItWorks={[
        "Load MP3, WAV, OGG, FLAC, or M4A audio directly inside your browser using the Web Audio API.",
        "Pick one of 14 tuned presets or tweak speed, pitch, bass, treble, lowpass, delay, reverb, and volume manually.",
        "Preview changes in real time before exporting.",
        "Download studio-quality 16-bit WAV or compressed 192kbps MP3 with zero uploads.",
      ]}
      faqs={[
        {
          question: "What audio formats are supported?",
          answer:
            "You can load MP3, WAV, OGG, FLAC, M4A, and any other browser-supported format, and export lossless WAV or 192kbps MP3.",
        },
        {
          question: "Is my audio uploaded anywhere?",
          answer:
            "No. All processing happens 100% locally via the Web Audio API so unreleased tracks never leave your device.",
        },
        {
          question: "What is the Slowed + Reverb preset?",
          answer:
            "It slows playback to 0.85x, lowers pitch by roughly 2.8 semitones, and adds 40% wet reverb for a dreamy, spacious sound.",
        },
        {
          question: "Can I combine presets?",
          answer:
            "Use the Custom preset to freely combine any speed, pitch shift, bass, reverb, delay, and volume adjustments.",
        },
      ]}
    >
      <AudioEffectsPanel />
      <div className="mt-6">
        <TripTeaBanner source="audio_effects" />
      </div>
    </ToolPageShell>
  );
}
