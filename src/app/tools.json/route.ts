import { CATEGORIES, LIVE_TOOLS } from "@/lib/toolRegistry";

export const dynamic = "force-static";

const BASE_URL = "https://nocaputils.com";

export async function GET() {
  const payload = {
    name: "nocaputils",
    url: BASE_URL,
    privacy: "100% local in-browser processing; zero uploads; no backend database",
    webMcpSupported: true,
    generatedAt: new Date().toISOString(),
    categories: CATEGORIES.map((cat) => ({
      key: cat.key,
      label: cat.label,
      url: `${BASE_URL}${cat.href}`,
      group: cat.group,
      tagline: cat.tagline,
    })),
    tools: LIVE_TOOLS.map((tool) => ({
      id: tool.id,
      name: tool.name,
      url: `${BASE_URL}${tool.href}`,
      category: tool.category,
      secondaryCategories: tool.secondaryCategories ?? [],
      description: tool.description,
      acceptsFormats: tool.acceptsFormats ?? [],
      localEngine: tool.localEngine ?? "Browser Web APIs",
      keywords: tool.keywords,
      queryPresets: (tool.queryPresets ?? []).map((p) => ({
        param: p.param,
        url: `${BASE_URL}${tool.href}${p.example}`,
        description: p.description,
      })),
    })),
  };

  return new Response(JSON.stringify(payload, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
