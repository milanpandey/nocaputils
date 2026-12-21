import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "All 63 Free Local Tools — No Watermark, No Sign-In, Zero Uploads",
  description:
    "Browse all 63 free, 100% private in-browser tools with no watermark, no sign-in, and zero uploads across images, video, audio, PDF & OCR, developer data, security, design, games, and personality tests.",
  keywords: [
    "all free online tools",
    "100% free",
    "no watermark",
    "no sign-in",
    "zero uploads",
    "zero servers",
    "local browser utilities",
    "privacy-first toolkit",
    "free screen recorder",
    "video editor",
    "image converter",
    "pdf tools",
    "offline ocr",
    "developer tools",
    "aes-256 encryption",
    "nocaputils",
  ],
  alternates: { canonical: "/tools" },
  openGraph: {
    title: "All 63 Free Local Tools — No Watermark, No Sign-In, Zero Uploads | nocaputils",
    description:
      "Search and filter 63 free browser-only utilities across 8 categories. No watermark, no sign-in, zero server uploads.",
    url: "https://nocaputils.com/tools",
    siteName: "nocaputils",
    type: "website",
    images: [
      {
        url: "/og-image.jpg",
        width: 1024,
        height: 689,
        alt: "nocaputils complete catalog of 63 free local browser tools",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "All 63 Free Local Tools — No Watermark, No Sign-In, Zero Uploads | nocaputils",
    description:
      "Browse 63 free browser-only utilities across 8 categories with zero uploads.",
    images: ["/og-image.jpg"],
  },
};

export default function ToolsLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
