import { buildToolMetadata } from "@/lib/toolSeo";
import JsonStudioClient from "@/components/developer/json-studio/JsonStudioClient";

export const metadata = buildToolMetadata("json-studio");

export default function JsonStudioPage() {
  return <JsonStudioClient />;
}
