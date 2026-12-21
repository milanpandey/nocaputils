import { CATEGORIES, LIVE_TOOLS, getCategoryMeta } from "@/lib/toolRegistry";
import { BLOG_POSTS } from "@/lib/blogPosts";

export const dynamic = "force-static";

const BASE_URL = "https://nocaputils.com";

export async function GET() {
  const lines: string[] = [
    "# nocaputils — Complete Local Toolkit Reference (llms-full.txt)",
    "",
    "Site: https://nocaputils.com",
    `Total Live Tools: ${LIVE_TOOLS.length}`,
    `Total Categories: ${CATEGORIES.length}`,
    "Architecture: Next.js static export deployed on Cloudflare Pages with site-wide COOP/COEP cross-origin isolation. Zero backend APIs, zero server file storage, zero user accounts.",
    "Agent Integration: New and upgraded studio tools register Chrome WebMCP tools via document.modelContext (including programmatic Base64/UTF-8 file loading to bypass native file pickers), expose deterministic <script id=\"nocap-tool-spec\" type=\"application/json\"> metadata, accept URL query parameter presets, and publish Schema.org @graph JSON-LD (WebApplication, BreadcrumbList, FAQPage, HowTo).",
    "",
    "---",
    "",
    "## Category Hubs",
    ...CATEGORIES.map((c) => `- **${c.label}** (${BASE_URL}${c.href}): ${c.tagline}`),
    "",
    "---",
    "",
    "## Tool Specifications",
    "",
  ];

  for (const tool of LIVE_TOOLS) {
    const primaryCat = getCategoryMeta(tool.category);
    lines.push(`### ${tool.name}`);
    lines.push(`- URL: ${BASE_URL}${tool.href}`);
    lines.push(`- Primary Category: ${primaryCat?.label ?? tool.category}`);
    if (tool.secondaryCategories?.length) {
      lines.push(
        `- Also Listed In: ${tool.secondaryCategories.map((c) => getCategoryMeta(c)?.label ?? c).join(", ")}`
      );
    }
    lines.push(`- Summary: ${tool.description}`);
    if (tool.localEngine) lines.push(`- Local Engine: ${tool.localEngine}`);
    if (tool.acceptsFormats?.length) lines.push(`- Accepted Formats: ${tool.acceptsFormats.join(", ")}`);
    lines.push(`- Keywords: ${tool.keywords.join(", ")}`);
    if (tool.queryPresets?.length) {
      lines.push("- URL Query Presets:");
      for (const preset of tool.queryPresets) {
        lines.push(`  - \`${BASE_URL}${tool.href}${preset.example}\` — ${preset.description}`);
      }
    }
    lines.push("");
  }

  lines.push("---", "", "## Blog & Technical Guides", "");
  for (const post of BLOG_POSTS) {
    lines.push(`- [${post.title}](${BASE_URL}/blog/${post.slug}) (${post.date}, ${post.category}): ${post.excerpt}`);
  }
  lines.push("");

  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
