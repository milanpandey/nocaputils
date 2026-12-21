import { buildToolMetadata } from "@/lib/toolSeo";
import ImageRedactorClient from "@/components/images/image-redactor/ImageRedactorClient";

export const metadata = buildToolMetadata("image-redactor");

export default function ImageRedactorPage() {
  return <ImageRedactorClient />;
}
