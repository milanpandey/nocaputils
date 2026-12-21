"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import { useWebMCP } from "@/hooks/useWebMCP";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import {
  CopyButton,
  PanelHeader,
  StudioTabBar,
  useCopyFeedback,
  type TabOption,
} from "@/components/developer/_shared/DeveloperUI";

type UrlTab = "clean" | "parse" | "utm";

const TABS: TabOption<UrlTab>[] = [
  { id: "clean", label: "Tracker Scrubber", icon: "Eraser" },
  { id: "parse", label: "URL Parser & Editor", icon: "Link2" },
  { id: "utm", label: "UTM Campaign Builder", icon: "Sparkles" },
];

// 45+ tracking parameters & prefixes stripped offline
const TRACKING_EXACT = new Set([
  "fbclid", "gclid", "gclsrc", "dclid", "msclkid", "twclid", "ttclid", "li_fat_id",
  "yclid", "igshid", "igsh", "si", "ref_src", "ref_url", "ref", "referrer",
  "mc_cid", "mc_eid", "_hsenc", "_hsmi", "hsa_acc", "hsa_cam", "hsa_grp", "hsa_ad",
  "hsa_src", "hsa_tgt", "hsa_kw", "hsa_mt", "hsa_net", "hsa_ver", "mkt_tok",
  "vero_id", "vero_conv", "oly_enc_id", "oly_anon_id", "_openstat", "wickedid",
  "rb_clickid", "s_kwcid", "ef_id", "srsltid", "scid", "epik", "spm", "scm",
  "feature", "app", "ncid", "ocid", "icid", "campaign_id", "ad_id", "adset_id",
  "guccounter", "guce_referrer", "guce_referrer_sig", "ns_mchannel", "ns_source",
  "ns_campaign", "ns_linkname", "ns_fee",
]);

function isTrackingParam(key: string): boolean {
  const lower = key.toLowerCase();
  if (TRACKING_EXACT.has(lower)) return true;
  return (
    lower.startsWith("utm_") ||
    lower.startsWith("ga_") ||
    lower.startsWith("pk_") ||
    lower.startsWith("mtm_") ||
    lower.startsWith("hsa_") ||
    lower.startsWith("_bta_")
  );
}

interface CleanReport {
  cleanedText: string;
  urlsFound: number;
  urlsCleaned: number;
  strippedParams: Record<string, number>;
  totalStripped: number;
}

function cleanTrackingInText(input: string): CleanReport {
  const strippedParams: Record<string, number> = {};
  let urlsFound = 0;
  let urlsCleaned = 0;
  let totalStripped = 0;

  const urlRegex = /https?:\/\/[^\s<>"')]+/gi;
  const cleanedText = input.replace(urlRegex, (raw) => {
    urlsFound++;
    try {
      const trailingMatch = raw.match(/[.,;:!?]+$/);
      const trailing = trailingMatch ? trailingMatch[0] : "";
      const urlStr = trailing ? raw.slice(0, -trailing.length) : raw;
      const u = new URL(urlStr);
      const toDelete: string[] = [];
      u.searchParams.forEach((_, key) => {
        if (isTrackingParam(key)) {
          toDelete.push(key);
        }
      });
      if (toDelete.length === 0) return raw;
      urlsCleaned++;
      for (const k of toDelete) {
        strippedParams[k] = (strippedParams[k] ?? 0) + 1;
        totalStripped++;
      }
      const uniqueDelete = new Set(toDelete);
      for (const k of uniqueDelete) u.searchParams.delete(k);
      return u.toString() + trailing;
    } catch {
      return raw;
    }
  });

  return { cleanedText, urlsFound, urlsCleaned, strippedParams, totalStripped };
}

const SAMPLE_DIRTY_URLS = `Check out our docs:
https://nocaputils.com/developer-tools/json-studio?utm_source=twitter&utm_medium=social&utm_campaign=launch_2026&fbclid=IwAR3x9kLq8&tab=query
https://example.org/pricing?gclid=EAIaIQobChMI12345&msclkid=998877&_hsenc=p2ANqtz&plan=pro
https://youtu.be/dQw4w9WgXcQ?si=AbCdEfGhIjKlMnOp&feature=shared`;

const SAMPLE_PARSE_URL =
  "https://api.example.org:8443/v2/search?q=local+tools&page=1&sort=recent&tag=privacy#results";

const UTM_PRESETS = [
  { label: "Newsletter", source: "newsletter", medium: "email", campaign: "weekly_digest" },
  { label: "X / Twitter", source: "twitter", medium: "social", campaign: "product_launch" },
  { label: "LinkedIn", source: "linkedin", medium: "social", campaign: "b2b_post" },
  { label: "Paid Search", source: "google", medium: "cpc", campaign: "brand_keywords" },
  { label: "GitHub README", source: "github", medium: "referral", campaign: "docs_badge" },
];

const HOW_IT_WORKS = [
  "In Tracker Scrubber, paste one link or an entire block of multi-line text containing URLs to strip 45+ tracking parameters (utm_*, fbclid, gclid, msclkid, _hsenc, si, and more) locally.",
  "In URL Parser & Editor, break any URL into protocol, host, port, pathname, hash, and an editable query parameter table that rebuilds the URL live.",
  "In UTM Campaign Builder, assemble properly encoded marketing links using quick presets for newsletters, social, search, or GitHub.",
];

const FAQS = [
  {
    question: "Are pasted URLs fetched or resolved over the network?",
    answer:
      "Never. All parsing, cleaning, and query editing runs exclusively via the browser's native URL and URLSearchParams APIs — zero outbound requests.",
  },
  {
    question: "Which tracking parameters are stripped?",
    answer:
      "All utm_*, ga_*, pk_*, mtm_*, hsa_*, and _bta_* prefixes plus exact parameters including fbclid, gclid, gclsrc, dclid, msclkid, twclid, ttclid, yclid, igshid, si, mc_eid, mc_cid, _hsenc, mkt_tok, vero_id, srsltid, ref_src, and more.",
  },
  {
    question: "Does the scrubber preserve functional query parameters?",
    answer:
      "Yes. Parameters such as tab=query, plan=pro, page=2, or q=search remain completely untouched.",
  },
];

interface QueryRow {
  id: number;
  key: string;
  value: string;
}

function UrlStudioInner() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") as UrlTab | null;
  const validTab = initialTab && TABS.some((t) => t.id === initialTab) ? initialTab : "clean";

  const [activeTab, setActiveTab] = useState<UrlTab>(validTab);
  const { copiedKey, copy } = useCopyFeedback();

  // Clean tab state
  const [dirtyText, setDirtyText] = useState(SAMPLE_DIRTY_URLS);

  useHandoffFiles((files) => {
    const f = files[0];
    if (!f) return;
    void f.text().then((text) => {
      setActiveTab("clean");
      setDirtyText(text);
    });
  });

  // Parse tab state
  const [rawParseUrl, setRawParseUrl] = useState(SAMPLE_PARSE_URL);
  const [protocol, setProtocol] = useState("https:");
  const [hostname, setHostname] = useState("api.example.org");
  const [port, setPort] = useState("8443");
  const [pathname, setPathname] = useState("/v2/search");
  const [hash, setHash] = useState("#results");
  const [queryRows, setQueryRows] = useState<QueryRow[]>([
    { id: 1, key: "q", value: "local tools" },
    { id: 2, key: "page", value: "1" },
    { id: 3, key: "sort", value: "recent" },
    { id: 4, key: "tag", value: "privacy" },
  ]);
  const [nextRowId, setNextRowId] = useState(5);
  const [parseError, setParseError] = useState<string | null>(null);

  // UTM builder state
  const [utmBase, setUtmBase] = useState("https://nocaputils.com/developer-tools");
  const [utmSource, setUtmSource] = useState("newsletter");
  const [utmMedium, setUtmMedium] = useState("email");
  const [utmCampaign, setUtmCampaign] = useState("winter_release");
  const [utmTerm, setUtmTerm] = useState("");
  const [utmContent, setUtmContent] = useState("");

  useEffect(() => {
    const param = searchParams.get("tab") as UrlTab | null;
    if (param && TABS.some((t) => t.id === param)) setActiveTab(param);
  }, [searchParams]);

  const cleanReport = useMemo(() => cleanTrackingInText(dirtyText), [dirtyText]);

  const applyParseFromRaw = (urlStr: string) => {
    setRawParseUrl(urlStr);
    try {
      const u = new URL(urlStr.trim());
      setParseError(null);
      setProtocol(u.protocol);
      setHostname(u.hostname);
      setPort(u.port);
      setPathname(u.pathname);
      setHash(u.hash);
      const rows: QueryRow[] = [];
      let id = 1;
      u.searchParams.forEach((value, key) => {
        rows.push({ id: id++, key, value });
      });
      setQueryRows(rows);
      setNextRowId(id);
    } catch {
      setParseError("Enter a complete URL starting with http:// or https://");
    }
  };

  const rebuiltUrl = useMemo(() => {
    try {
      const u = new URL(`${protocol || "https:"}//${hostname || "example.com"}`);
      if (port.trim()) u.port = port.trim();
      u.pathname = pathname || "/";
      u.hash = hash.trim() ? (hash.startsWith("#") ? hash : `#${hash}`) : "";
      for (const row of queryRows) {
        if (row.key.trim()) u.searchParams.append(row.key.trim(), row.value);
      }
      return u.toString();
    } catch {
      return "";
    }
  }, [protocol, hostname, port, pathname, hash, queryRows]);

  const utmResult = useMemo(() => {
    if (!utmBase.trim()) return { url: "", error: "" };
    try {
      const u = new URL(utmBase.trim());
      if (utmSource.trim()) u.searchParams.set("utm_source", utmSource.trim());
      if (utmMedium.trim()) u.searchParams.set("utm_medium", utmMedium.trim());
      if (utmCampaign.trim()) u.searchParams.set("utm_campaign", utmCampaign.trim());
      if (utmTerm.trim()) u.searchParams.set("utm_term", utmTerm.trim());
      if (utmContent.trim()) u.searchParams.set("utm_content", utmContent.trim());
      return { url: u.toString(), error: "" };
    } catch {
      return { url: "", error: "Enter a valid base URL (including https://)." };
    }
  }, [utmBase, utmSource, utmMedium, utmCampaign, utmTerm, utmContent]);

  const mcpTools = useMemo(
    () => [
      {
        name: "clean_tracking_urls",
        description: "Strip 45+ tracking parameters (utm_*, fbclid, gclid, etc.) from URLs or text.",
        inputSchema: {
          type: "object",
          properties: { text: { type: "string" } },
          required: ["text"],
        },
        execute: (args: Record<string, unknown>) => {
          const text = String(args.text ?? "");
          setDirtyText(text);
          setActiveTab("clean");
          const rep = cleanTrackingInText(text);
          return JSON.stringify({
            cleanedText: rep.cleanedText,
            totalStripped: rep.totalStripped,
            strippedParams: rep.strippedParams,
          });
        },
      },
      {
        name: "build_utm_url",
        description: "Generate a campaign URL with UTM parameters.",
        inputSchema: {
          type: "object",
          properties: {
            baseUrl: { type: "string" },
            source: { type: "string" },
            medium: { type: "string" },
            campaign: { type: "string" },
            term: { type: "string" },
            content: { type: "string" },
          },
          required: ["baseUrl", "source", "medium", "campaign"],
        },
        execute: (args: Record<string, unknown>) => {
          const u = new URL(String(args.baseUrl));
          u.searchParams.set("utm_source", String(args.source));
          u.searchParams.set("utm_medium", String(args.medium));
          u.searchParams.set("utm_campaign", String(args.campaign));
          if (args.term) u.searchParams.set("utm_term", String(args.term));
          if (args.content) u.searchParams.set("utm_content", String(args.content));
          setUtmBase(String(args.baseUrl));
          setUtmSource(String(args.source));
          setUtmMedium(String(args.medium));
          setUtmCampaign(String(args.campaign));
          setUtmTerm(String(args.term ?? ""));
          setUtmContent(String(args.content ?? ""));
          setActiveTab("utm");
          return u.toString();
        },
      },
    ],
    []
  );
  useWebMCP(mcpTools);

  const statusText =
    activeTab === "clean"
      ? `${cleanReport.urlsFound} URL(s) detected · ${cleanReport.totalStripped} tracking param(s) stripped`
      : activeTab === "parse"
        ? parseError
          ? parseError
          : `${queryRows.length} query param(s) · live URL synced`
        : utmResult.error || "UTM campaign URL ready";

  return (
    <ToolPageShell
      toolId="url-studio"
      statusText={statusText}
      toolState={parseError && activeTab === "parse" ? "error" : "ready"}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
      actions={
        <button
          type="button"
          onClick={() => {
            if (activeTab === "clean") setDirtyText(SAMPLE_DIRTY_URLS);
            else if (activeTab === "parse") applyParseFromRaw(SAMPLE_PARSE_URL);
            else {
              setUtmBase("https://nocaputils.com/developer-tools");
              setUtmSource("newsletter");
              setUtmMedium("email");
              setUtmCampaign("winter_release");
            }
          }}
          className="neo-button inline-flex h-10 items-center gap-1.5 bg-[var(--color-accent)] px-3 text-xs font-bold text-[var(--color-accent-ink)]"
        >
          <ToolIcon name="Sparkles" size={14} />
          <span>Try sample</span>
        </button>
      }
    >
      <StudioTabBar
        tabs={TABS}
        active={activeTab}
        onChange={setActiveTab}
        ariaLabel="URL Studio modes"
      />

      {/* Clean Tab */}
      {activeTab === "clean" && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="neo-panel overflow-hidden">
              <PanelHeader
                title="Input URL(s) or multi-line text"
                actions={
                  <button
                    type="button"
                    onClick={() => setDirtyText("")}
                    className="neo-button bg-[var(--bg-panel)] px-2.5 py-1 text-xs font-bold text-[var(--text-main)]"
                  >
                    Clear
                  </button>
                }
              />
              <label htmlFor="dirty-url-input" className="sr-only">
                Dirty URL input
              </label>
              <textarea
                id="dirty-url-input"
                rows={10}
                spellCheck={false}
                value={dirtyText}
                onChange={(e) => setDirtyText(e.target.value)}
                placeholder="Paste one or more URLs with tracking parameters..."
                className="block w-full resize-y bg-[var(--bg-panel)] p-4 font-mono text-xs leading-6 text-[var(--text-main)] focus:outline-none"
              />
            </div>

            <div className="neo-panel overflow-hidden">
              <PanelHeader
                title="Cleaned output"
                subtitle={`${cleanReport.totalStripped} param(s) removed`}
                actions={
                  <CopyButton
                    text={cleanReport.cleanedText}
                    copiedKey={copiedKey}
                    onCopy={copy}
                    feedbackKey="cleaned"
                  />
                }
              />
              <pre className="min-h-[14rem] overflow-auto whitespace-pre-wrap break-all bg-[var(--bg-panel)] p-4 font-mono text-xs leading-6 text-[var(--text-main)]">
                {cleanReport.cleanedText || "Cleaned links appear here."}
              </pre>
            </div>
          </div>

          <div className="neo-panel p-4">
            <h2 className="text-xs font-bold text-[var(--text-main)]">
              Stripped parameters report
            </h2>
            {cleanReport.totalStripped === 0 ? (
              <p className="mt-2 text-xs text-[var(--text-soft)]">
                No known tracking parameters detected in the current text.
              </p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                {Object.entries(cleanReport.strippedParams)
                  .sort((a, b) => b[1] - a[1])
                  .map(([param, count]) => (
                    <span
                      key={param}
                      className="inline-flex items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--color-accent)] px-2.5 py-1 font-mono text-xs font-bold text-[var(--color-accent-ink)] tabular-nums"
                    >
                      <span>{param}</span>
                      <span className="opacity-70">×{count}</span>
                    </span>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Parse Tab */}
      {activeTab === "parse" && (
        <div className="flex flex-col gap-4">
          <div className="neo-panel p-4">
            <label htmlFor="parse-url-raw" className="mb-2 block text-xs font-bold">
              Paste URL to decompose
            </label>
            <input
              id="parse-url-raw"
              type="url"
              value={rawParseUrl}
              onChange={(e) => applyParseFromRaw(e.target.value)}
              placeholder="https://example.com/path?a=1#section"
              className="w-full border-[3px] border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 font-mono text-xs text-[var(--text-main)]"
            />
            {parseError && (
              <p className="mt-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                {parseError}
              </p>
            )}
          </div>

          <div className="neo-panel grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              { label: "Protocol", value: protocol, setter: setProtocol },
              { label: "Hostname", value: hostname, setter: setHostname },
              { label: "Port", value: port, setter: setPort },
              { label: "Pathname", value: pathname, setter: setPathname },
              { label: "Hash", value: hash, setter: setHash },
            ].map((field) => (
              <label key={field.label} className="flex flex-col gap-1 text-xs font-bold">
                <span>{field.label}</span>
                <input
                  type="text"
                  value={field.value}
                  onChange={(e) => field.setter(e.target.value)}
                  className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1.5 font-mono text-xs"
                />
              </label>
            ))}
          </div>

          <div className="neo-panel overflow-hidden">
            <PanelHeader
              title="Query parameters"
              subtitle={`${queryRows.length} entries`}
              actions={
                <button
                  type="button"
                  onClick={() => {
                    setQueryRows((prev) => [...prev, { id: nextRowId, key: "", value: "" }]);
                    setNextRowId((n) => n + 1);
                  }}
                  className="neo-button bg-[var(--color-accent)] px-3 py-1.5 text-xs font-bold text-[var(--color-accent-ink)]"
                >
                  + Add parameter
                </button>
              }
            />
            <div className="divide-y divide-black/10 p-4">
              {queryRows.length === 0 && (
                <p className="text-xs text-[var(--text-soft)]">No query parameters.</p>
              )}
              {queryRows.map((row) => (
                <div key={row.id} className="flex flex-wrap items-center gap-2 py-2">
                  <input
                    type="text"
                    aria-label="Parameter key"
                    placeholder="key"
                    value={row.key}
                    onChange={(e) =>
                      setQueryRows((prev) =>
                        prev.map((r) => (r.id === row.id ? { ...r, key: e.target.value } : r))
                      )
                    }
                    className="w-44 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1.5 font-mono text-xs"
                  />
                  <span className="font-mono text-xs font-bold">=</span>
                  <input
                    type="text"
                    aria-label="Parameter value"
                    placeholder="value"
                    value={row.value}
                    onChange={(e) =>
                      setQueryRows((prev) =>
                        prev.map((r) => (r.id === row.id ? { ...r, value: e.target.value } : r))
                      )
                    }
                    className="min-w-[12rem] flex-1 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1.5 font-mono text-xs"
                  />
                  <button
                    type="button"
                    aria-label={`Remove ${row.key || "parameter"}`}
                    onClick={() => setQueryRows((prev) => prev.filter((r) => r.id !== row.id))}
                    className="neo-button bg-[var(--bg-panel)] p-1.5 text-[var(--text-main)]"
                  >
                    <ToolIcon name="Trash2" size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="neo-panel overflow-hidden">
            <PanelHeader
              title="Rebuilt URL"
              actions={
                <CopyButton text={rebuiltUrl} copiedKey={copiedKey} onCopy={copy} feedbackKey="rebuilt" />
              }
            />
            <code className="block break-all p-4 font-mono text-xs leading-6 text-[var(--text-main)]">
              {rebuiltUrl || "Enter a valid hostname to rebuild."}
            </code>
          </div>
        </div>
      )}

      {/* UTM Builder Tab */}
      {activeTab === "utm" && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            {UTM_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setUtmSource(p.source);
                  setUtmMedium(p.medium);
                  setUtmCampaign(p.campaign);
                }}
                className="neo-button bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-bold text-[var(--text-main)]"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="neo-panel grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-bold sm:col-span-2">
              <span>Destination URL</span>
              <input
                type="url"
                value={utmBase}
                onChange={(e) => setUtmBase(e.target.value)}
                placeholder="https://example.com/landing-page"
                className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 font-mono text-xs"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold">
              <span>utm_source (required)</span>
              <input
                type="text"
                value={utmSource}
                onChange={(e) => setUtmSource(e.target.value)}
                placeholder="newsletter"
                className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 font-mono text-xs"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold">
              <span>utm_medium (required)</span>
              <input
                type="text"
                value={utmMedium}
                onChange={(e) => setUtmMedium(e.target.value)}
                placeholder="email"
                className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 font-mono text-xs"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold">
              <span>utm_campaign (required)</span>
              <input
                type="text"
                value={utmCampaign}
                onChange={(e) => setUtmCampaign(e.target.value)}
                placeholder="winter_launch"
                className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 font-mono text-xs"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold">
              <span>utm_term (optional)</span>
              <input
                type="text"
                value={utmTerm}
                onChange={(e) => setUtmTerm(e.target.value)}
                placeholder="json+formatter"
                className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 font-mono text-xs"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold sm:col-span-2">
              <span>utm_content (optional)</span>
              <input
                type="text"
                value={utmContent}
                onChange={(e) => setUtmContent(e.target.value)}
                placeholder="hero_cta_button"
                className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 font-mono text-xs"
              />
            </label>
          </div>

          <div className="neo-panel overflow-hidden">
            <PanelHeader
              title="Generated campaign URL"
              actions={
                <CopyButton text={utmResult.url} copiedKey={copiedKey} onCopy={copy} feedbackKey="utm" />
              }
            />
            <code className="block break-all p-4 font-mono text-xs leading-6 text-[var(--text-main)]">
              {utmResult.error || utmResult.url}
            </code>
          </div>
        </div>
      )}
    </ToolPageShell>
  );
}

export default function UrlStudioClient() {
  return (
    <Suspense fallback={<div className="p-8 text-sm font-semibold">Loading URL Studio...</div>}>
      <UrlStudioInner />
    </Suspense>
  );
}
