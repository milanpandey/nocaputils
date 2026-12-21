import { buildToolMetadata } from "@/lib/toolSeo";
import CsvStudioClient from "@/components/developer/csv-studio/CsvStudioClient";

export const metadata = buildToolMetadata("csv-studio");

export default function CsvStudioPage() {
  return <CsvStudioClient />;
}
