import type { Metadata } from "next";
import { buildToolMetadata } from "@/lib/toolSeo";
import CryptoKeygenClient from "@/components/security/crypto-keygen/CryptoKeygenClient";

export const metadata: Metadata = buildToolMetadata("crypto-keygen");

export default function CryptoKeygenPage() {
  return <CryptoKeygenClient />;
}
