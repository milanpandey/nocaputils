import fs from "node:fs";
import path from "node:path";

const OUT_DIR = path.resolve(process.cwd(), "out");

if (!fs.existsSync(OUT_DIR)) {
  console.error("ERROR: ./out directory not found. Run `npm run build` first.");
  process.exit(1);
}

const cssDir = path.join(OUT_DIR, "_next", "static");
const cssFiles = [];
function collectCss(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectCss(full);
    else if (entry.name.endsWith(".css")) cssFiles.push(full);
  }
}
if (fs.existsSync(cssDir)) collectCss(cssDir);
const combinedCss = cssFiles.map((f) => fs.readFileSync(f, "utf8")).join("\n");

const failures = [];
const warnings = [];

// 1. Global CSS Floor checks
if (!combinedCss.includes(":focus-visible")) {
  failures.push("CSS Floor 26a: Missing global :focus-visible style in compiled CSS.");
}
if (!combinedCss.includes("prefers-reduced-motion")) {
  failures.push("CSS Floor 27: Missing prefers-reduced-motion media query in compiled CSS.");
}
if (!/overflow-x\s*:\s*clip/.test(combinedCss)) {
  failures.push("CSS Floor 34: Missing overflow-x: clip on html/body in compiled CSS.");
}

// 2. HTML routes to audit strictly
const strictRoutes = [
  "index.html",
  "tools.html",
  "image-tools.html",
  "security-tools.html",
  "design-tools.html",
  "developer-tools.html",
  "workplaceutilities.html",
  "creator-tools.html",
  "blog.html",
];

// Include all new Wave 1-4 studio pages if built
const studioDirs = [
  "image-tools",
  "security-tools",
  "design-tools",
  "developer-tools",
  "workplaceutilities",
  "blog",
];

for (const dirName of studioDirs) {
  const fullDir = path.join(OUT_DIR, dirName);
  if (!fs.existsSync(fullDir)) continue;
  for (const entry of fs.readdirSync(fullDir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith(".html")) {
      const rel = path.join(dirName, entry.name);
      if (!strictRoutes.includes(rel)) strictRoutes.push(rel);
    }
  }
}

const uiEmojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

// Strip inline <script> and <style> before text/markup audits
function extractVisibleMarkup(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "");
}

// Routes whose existing legacy UI still predates Wave 0 full rewrite (all utility tools migrated!)
const legacyExemptEmoji = new Set([]);

const audited = [];

for (const rel of strictRoutes) {
  const full = path.join(OUT_DIR, rel);
  if (!fs.existsSync(full)) continue;
  audited.push(rel);

  const rawHtml = fs.readFileSync(full, "utf8");
  const visible = extractVisibleMarkup(rawHtml);

  // Check transition-all on redesigned/new routes
  if (!legacyExemptEmoji.has(rel)) {
    const bodyMatch = visible.match(/<body[\s\S]*?<\/body>/i);
    const bodyHtml = bodyMatch ? bodyMatch[0] : visible;
    if (/\btransition-all\b/.test(bodyHtml)) {
      failures.push(`${rel}: Found "transition-all" class (use named transition properties).`);
    }

    // Check emoji in nav/card-emoji containers
    const chromeMatches = bodyHtml.match(/class="[^"]*(?:neo-search-icon|compact-card-emoji|category-card-emoji)[^"]*"[^>]*>([^<]*)</g) || [];
    for (const m of chromeMatches) {
      if (uiEmojiRegex.test(m)) {
        failures.push(`${rel}: UI emoji found inside icon slot: ${m.slice(0, 80)}`);
      }
    }

    // Check glued arrows in links/buttons on marketing pages
    if (rel === "index.html" || rel === "tools.html" || rel === "blog.html") {
      const linkMatches = bodyHtml.match(/<(?:a|button)\b[^>]*>([^<]*[→←][^<]*)<\/(?:a|button)>/g) || [];
      for (const m of linkMatches) {
        failures.push(`${rel}: Glued text arrow in link/button (use SVG icon): ${m.slice(0, 80)}`);
      }
    }
  }

  // Check JSON-LD presence on homepage, hubs, new tools, and blog posts
  const needsJsonLd =
    rel === "index.html" ||
    rel.endsWith("-tools.html") ||
    rel.startsWith("image-tools/") ||
    rel.startsWith("security-tools/") ||
    rel.startsWith("design-tools/") ||
    rel.startsWith("blog/");

  if (needsJsonLd && !rawHtml.includes('type="application/ld+json"')) {
    failures.push(`${rel}: Missing Schema.org JSON-LD (<script type="application/ld+json">).`);
  }

  // Validate JSON-LD parses cleanly
  const ldMatches = [...rawHtml.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
  for (const [, jsonText] of ldMatches) {
    try {
      JSON.parse(jsonText);
    } catch {
      failures.push(`${rel}: Invalid JSON-LD syntax.`);
    }
  }
}

// 3. AI discovery files check
for (const aiFile of ["llms.txt", "llms-full.txt", "tools.json", "robots.txt", "sitemap.xml"]) {
  if (!fs.existsSync(path.join(OUT_DIR, aiFile))) {
    failures.push(`AI/Crawler discovery file missing in out/: ${aiFile}`);
  }
}

console.log(`\nHallmark & SEO Design Gate audited ${audited.length} HTML routes + ${cssFiles.length} CSS bundles.`);
if (warnings.length > 0) {
  console.log(`\nWARNINGS (${warnings.length}):`);
  for (const w of warnings) console.log(`  WARN  ${w}`);
}
if (failures.length > 0) {
  console.error(`\nFAILURES (${failures.length}):`);
  for (const f of failures) console.error(`  FAIL  ${f}`);
  process.exit(1);
}
console.log("PASS: 0 FAIL across Hallmark Floor, Motion/A11y CSS, JSON-LD, and AI discovery checks.\n");
