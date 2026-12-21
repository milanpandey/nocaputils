import { buildToolMetadata } from "@/lib/toolSeo";
import FileHexInspectorClient from "@/components/developer/file-hex-inspector/FileHexInspectorClient";

export const metadata = buildToolMetadata("file-hex-inspector");

export default function FileHexInspectorPage() {
  return <FileHexInspectorClient />;
}
