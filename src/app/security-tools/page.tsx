import type { Metadata } from "next";
import CategoryHubPage from "@/components/CategoryHubPage";
import { getToolsForCategoryHub } from "@/lib/toolRegistry";

export const metadata: Metadata = {
  title: "Free Privacy & Security Tools — AES-256, SSH Keygen, TOTP, EXIF",
  description:
    "Zero-knowledge browser security tools: AES-256-GCM file and text encryption, password/passphrase/Ed25519/RSA keygen, offline TOTP 2FA, JWT verification, EXIF scrubbing, and redaction.",
  keywords: [
    "100% free",
    "no watermark",
    "no sign-in",
    "no upload",
    "zero-knowledge security tools",
    "aes-256-gcm file encryption",
    "password generator",
    "ssh key generator ed25519",
    "offline totp 2fa",
    "exif metadata scrubber",
    "image redactor",
    "nocaputils",
  ],
  alternates: { canonical: "/security-tools" },
};

const tools = getToolsForCategoryHub("security");

export default function SecurityToolsHub() {
  return (
    <CategoryHubPage
      title="Privacy & Security"
      highlightWord="Security"
      taglineLead="Cryptographic utilities built on your browser's native Web Crypto API."
      taglineSub="Keys, passwords, secrets, and sensitive files never leave your device."
      sectionTitle="Privacy & Security Tools"
      sectionDotColor="var(--cat-security)"
      tools={tools}
      actionLabel="Open studio"
      cardIdPrefix="security-card"
      categoryKey="security"
    />
  );
}
