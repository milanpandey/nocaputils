import type { Metadata } from "next";
import { Space_Grotesk } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import FeedbackButtons from "@/components/FeedbackButtons";

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
});

const gaId = process.env.NEXT_PUBLIC_GA_ID;

export const metadata: Metadata = {
  metadataBase: new URL("https://nocaputils.com"),
  title: {
    default: "nocaputils | Free Privacy-First Utility Tools",
    template: "%s | nocaputils",
  },
  description:
    "100% free, privacy-first utility tools with no watermark, no sign-in required, and zero uploads. 100% in-browser • zero servers • no tracking.",
  keywords: [
    "100% free",
    "no watermark",
    "no sign-in required",
    "zero uploads",
    "zero servers",
    "100% private in-browser",
    "privacy-first tools",
    "free online tools",
    "browser-based utilities",
    "free screen recorder no watermark",
    "online video editor",
    "client-side video editor",
    "image converter",
    "offline ocr",
    "pdf tools",
    "json formatter",
    "aes-256 encryption",
    "screen recorder",
    "developer tools",
    "no tracking",
    "nocaputils",
  ],
  openGraph: {
    title: "nocaputils | Free Privacy-First Utility Tools",
    description:
      "Privacy-first tools for everyone. 100% in-browser • no servers • no tracking.",
    url: "https://nocaputils.com",
    siteName: "nocaputils",
    images: [
      {
        url: "/og-image.jpg",
        width: 1024,
        height: 689,
        alt: "nocaputils - Privacy-first tools for everyone. 100% in-browser • no servers • no tracking",
      },
    ],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "nocaputils | Free Privacy-First Utility Tools",
    description:
      "Privacy-first tools for everyone. 100% in-browser • no servers • no tracking.",
    images: ["/og-image.jpg"],
  },
  other: {
    "cuelinks-verification": "VERIFY-CL-ULRJTTVX",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('theme');var d=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark');}catch(e){}})();`,
          }}
        />
      </head>
      <body
        className={`${spaceGrotesk.variable} min-h-screen bg-[var(--bg-page)] font-[family-name:var(--font-space-grotesk)] text-[var(--text-main)] antialiased selection:bg-[var(--accent)] selection:text-black`}
      >
        {gaId && (
          <>
            <Script
              strategy="afterInteractive"
              src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`}
            />
            <Script
              id="google-analytics-init"
              strategy="afterInteractive"
              dangerouslySetInnerHTML={{
                __html: `
                  window.dataLayer = window.dataLayer || [];
                  function gtag(){dataLayer.push(arguments);}
                  gtag('js', new Date());
                  gtag('config', '${gaId}', {
                    page_path: window.location.pathname,
                  });
                `,
              }}
            />
          </>
        )}
        {children}
        <FeedbackButtons />
      </body>
    </html>
  );
}
