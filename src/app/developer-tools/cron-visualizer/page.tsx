import { buildToolMetadata } from "@/lib/toolSeo";
import CronVisualizerClient from "@/components/developer/cron-visualizer/CronVisualizerClient";

export const metadata = buildToolMetadata("cron-visualizer", {
  title: "Cron Expression Visualizer & Generator — Free Online Tool",
  description:
    "Build, visualize, and validate cron expressions interactively. Plain-English translations, next 10 execution times, and quick presets — 100% in-browser.",
  keywords: [
    "cron visualizer",
    "cron generator",
    "cron expression builder",
    "crontab",
    "next execution times",
    "cron parser",
  ],
});

export default function CronVisualizerPage() {
  return <CronVisualizerClient />;
}
