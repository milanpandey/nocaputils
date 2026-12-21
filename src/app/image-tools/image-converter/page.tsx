import { buildToolMetadata } from "@/lib/toolSeo";
import ImageConverterClient from "@/components/images/image-converter/ImageConverterClient";

export const metadata = buildToolMetadata("image-converter");

export default function ImageConverterPage() {
  return <ImageConverterClient />;
}
