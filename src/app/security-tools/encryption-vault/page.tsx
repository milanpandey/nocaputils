import type { Metadata } from "next";
import { buildToolMetadata } from "@/lib/toolSeo";
import EncryptionVaultClient from "@/components/security/encryption-vault/EncryptionVaultClient";

export const metadata: Metadata = buildToolMetadata("encryption-vault");

export default function EncryptionVaultPage() {
  return <EncryptionVaultClient />;
}
