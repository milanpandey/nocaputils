import { buildToolMetadata } from "@/lib/toolSeo";
import JwtDecoderClient from "@/components/developer/jwt-decoder/JwtDecoderClient";

export const metadata = buildToolMetadata("jwt-decoder");

export default function JwtDecoderPage() {
  return <JwtDecoderClient />;
}
