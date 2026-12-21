import type { Metadata } from "next";
import { getCategoryMeta, getToolById } from "@/lib/toolRegistry";

const BASE_URL = "https://nocaputils.com";

export interface FaqEntry {
  question: string;
  answer: string;
}

export function buildToolMetadata(
  toolId: string,
  extra?: {
    title?: string;
    description?: string;
    keywords?: string[];
  }
): Metadata {
  const tool = getToolById(toolId);
  if (!tool) {
    return {
      title: extra?.title ?? "Free In-Browser Tool | nocaputils",
      description:
        extra?.description ??
        "100% local in-browser utility with zero uploads, no sign-in, and complete privacy.",
    };
  }

  const title =
    extra?.title ?? tool.seoTitle ?? `${tool.name} — Free, No Watermark & Private`;
  const description =
    extra?.description ??
    tool.seoDescription ??
    `${tool.description} 100% free in your browser via ${tool.localEngine ?? "client-side Web APIs"} — no watermark, no sign-in, and zero uploads.`;
  const keywords = Array.from(
    new Set([
      tool.name.toLowerCase(),
      `free ${tool.name.toLowerCase()}`,
      ...tool.keywords,
      ...(extra?.keywords ?? []),
      "100% free",
      "free online tool",
      "no watermark",
      "no sign-in",
      "no upload",
      "zero server uploads",
      "100% private",
      "client-side",
      "privacy-first",
      "in-browser tool",
      "nocaputils",
    ])
  );

  return {
    title,
    description,
    keywords,
    alternates: {
      canonical: tool.href,
    },
    openGraph: {
      title: `${title} | nocaputils`,
      description,
      url: `${BASE_URL}${tool.href}`,
      siteName: "nocaputils",
      type: "website",
      images: [
        {
          url: "/og-image.jpg",
          width: 1024,
          height: 689,
          alt: `${tool.name} on nocaputils — 100% private in-browser tool`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | nocaputils`,
      description,
      images: ["/og-image.jpg"],
    },
  };
}

export function buildToolJsonLd(
  toolId: string,
  faqs: FaqEntry[],
  howToSteps: string[] = []
): Record<string, unknown> {
  const tool = getToolById(toolId);
  const category = tool ? getCategoryMeta(tool.category) : undefined;
  const pageUrl = tool ? `${BASE_URL}${tool.href}` : BASE_URL;

  const appCategory =
    tool?.category === "security"
      ? "SecurityApplication"
      : tool?.category === "developer"
        ? "DeveloperApplication"
        : tool?.category === "design" || tool?.category === "images"
          ? "DesignApplication"
          : tool?.category === "creator"
            ? "MultimediaApplication"
            : "UtilitiesApplication";

  const graph: Record<string, unknown>[] = [
    {
      "@type": "WebApplication",
      "@id": `${pageUrl}#app`,
      name: tool?.name ?? "nocaputils Tool",
      url: pageUrl,
      applicationCategory: appCategory,
      operatingSystem: "Any (Modern Web Browser)",
      browserRequirements: "Requires JavaScript enabled in a modern browser",
      isAccessibleForFree: true,
      description: tool
        ? `${tool.description} Processed 100% locally in your browser with zero server uploads.`
        : "Privacy-first in-browser tool.",
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD",
      },
      provider: {
        "@type": "Organization",
        name: "nocaputils",
        url: BASE_URL,
      },
      featureList: [
        "100% client-side local browser processing",
        "Zero server uploads and no database storage",
        "No sign-in or watermark required",
        ...(tool?.localEngine ? [`Powered by ${tool.localEngine}`] : []),
        ...(tool?.acceptsFormats?.length
          ? [`Accepts: ${tool.acceptsFormats.join(", ")}`]
          : []),
        "WebMCP-compatible for AI browser agents",
      ],
    },
    {
      "@type": "BreadcrumbList",
      "@id": `${pageUrl}#breadcrumb`,
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Home",
          item: BASE_URL,
        },
        ...(category
          ? [
              {
                "@type": "ListItem",
                position: 2,
                name: category.label,
                item: `${BASE_URL}${category.href}`,
              },
            ]
          : []),
        {
          "@type": "ListItem",
          position: category ? 3 : 2,
          name: tool?.name ?? "Tool",
          item: pageUrl,
        },
      ],
    },
  ];

  if (faqs.length > 0) {
    graph.push({
      "@type": "FAQPage",
      "@id": `${pageUrl}#faq`,
      mainEntity: faqs.map((faq) => ({
        "@type": "Question",
        name: faq.question,
        acceptedAnswer: {
          "@type": "Answer",
          text: faq.answer,
        },
      })),
    });
  }

  if (howToSteps.length > 0) {
    graph.push({
      "@type": "HowTo",
      "@id": `${pageUrl}#howto`,
      name: `How to use ${tool?.name ?? "this tool"} locally in your browser`,
      step: howToSteps.map((text, idx) => ({
        "@type": "HowToStep",
        position: idx + 1,
        text,
      })),
    });
  }

  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}
