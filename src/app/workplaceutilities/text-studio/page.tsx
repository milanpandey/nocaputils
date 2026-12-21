import { buildToolMetadata } from "@/lib/toolSeo";
import TextStudioClient from "@/components/workplace/text-studio/TextStudioClient";

export const metadata = buildToolMetadata("text-studio");

export default function TextStudioPage() {
  return <TextStudioClient />;
}
