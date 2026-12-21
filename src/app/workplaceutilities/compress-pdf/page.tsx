import { buildToolMetadata } from "@/lib/toolSeo";
import CompressPdfClient from "@/components/workplace/compress-pdf/CompressPdfClient";

export const metadata = buildToolMetadata("compress-pdf", {
  title: "Compress PDF Files Online — Free & Private",
  description:
    "Reduce PDF file size in your browser memory. Interactive compression slider, real-time size estimator, and quality tradeoffs. 100% free with no downloads or ads.",
  keywords: ["pdf compressor", "reduce pdf size", "shrink pdf", "offline pdf compression"],
});

export default function CompressPdfPage() {
  return <CompressPdfClient />;
}
