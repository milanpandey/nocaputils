import { buildToolMetadata } from "@/lib/toolSeo";
import ImageStitcherClient from "@/components/images/image-stitcher/ImageStitcherClient";

export const metadata = buildToolMetadata("image-stitcher");

export default function ImageStitcherPage() {
  return <ImageStitcherClient />;
}
