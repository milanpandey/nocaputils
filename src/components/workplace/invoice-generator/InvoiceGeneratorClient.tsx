"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { jsPDF } from "jspdf";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import { useWebMCP } from "@/hooks/useWebMCP";

type DocType = "invoice" | "quote" | "receipt" | "po";
type CurrencyCode = "USD" | "EUR" | "GBP" | "INR" | "CAD" | "AUD" | "JPY" | "SGD" | "AED";

interface LineItem {
  id: string;
  description: string;
  qty: number;
  rate: number;
  taxPct: number;
}

interface InvoiceData {
  docType: DocType;
  currency: CurrencyCode;
  number: string;
  issueDate: string;
  dueDate: string;
  fromName: string;
  fromAddress: string;
  fromEmail: string;
  toName: string;
  toAddress: string;
  toEmail: string;
  discountPct: number;
  notes: string;
  paymentInfo: string;
  items: LineItem[];
  logoDataUrl: string | null;
  signatureDataUrl: string | null;
}

interface SavedDraft {
  id: string;
  savedAt: string;
  label: string;
  data: InvoiceData;
}

const STORAGE_KEY = "nocap_invoice_drafts_v1";
const DOC_LABELS: Record<DocType, string> = {
  invoice: "INVOICE",
  quote: "QUOTE",
  receipt: "RECEIPT",
  po: "PURCHASE ORDER",
};
const CURRENCIES: CurrencyCode[] = ["USD", "EUR", "GBP", "INR", "CAD", "AUD", "JPY", "SGD", "AED"];

function defaultInvoice(docType: DocType = "invoice"): InvoiceData {
  return {
    docType,
    currency: "USD",
    number: docType === "quote" ? "QT-2026-001" : docType === "receipt" ? "RC-2026-001" : docType === "po" ? "PO-2026-001" : "INV-2026-001",
    issueDate: "2026-12-19",
    dueDate: "2027-01-18",
    fromName: "Northside Studio LLC",
    fromAddress: "410 Market St, Suite 220\nSan Francisco, CA 94105",
    fromEmail: "billing@northside.example",
    toName: "Harborline Labs Inc.",
    toAddress: "88 Congress Ave\nAustin, TX 78701",
    toEmail: "ap@harborline.example",
    discountPct: 0,
    notes: "Thank you for your business. Please reference the document number on all payments.",
    paymentInfo: "Bank: Example National Bank · ACH Routing 021000021 · Account 1234-5678\nUPI / Instant: billing@examplebank",
    items: [
      { id: "i1", description: "Product design & design system audit", qty: 12, rate: 145, taxPct: 0 },
      { id: "i2", description: "Frontend static architecture & implementation", qty: 20, rate: 165, taxPct: 0 },
    ],
    logoDataUrl: null,
    signatureDataUrl: null,
  };
}

function formatMoney(value: number, currency: CurrencyCode): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: currency === "JPY" ? 0 : 2,
    }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

// LocalStorage external store for React 19 hydration-safe drafts
const draftListeners = new Set<() => void>();
let cachedRawDrafts: string | null = null;
let cachedParsedDrafts: SavedDraft[] = [];

function subscribeDrafts(listener: () => void) {
  draftListeners.add(listener);
  return () => {
    draftListeners.delete(listener);
  };
}

function getDraftsSnapshot(): SavedDraft[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY) ?? "[]";
    if (raw !== cachedRawDrafts) {
      cachedRawDrafts = raw;
      const parsed = JSON.parse(raw);
      cachedParsedDrafts = Array.isArray(parsed) ? parsed : [];
    }
    return cachedParsedDrafts;
  } catch {
    return [];
  }
}

const EMPTY_DRAFTS: SavedDraft[] = [];
function getServerDraftsSnapshot(): SavedDraft[] {
  return EMPTY_DRAFTS;
}

function writeDrafts(next: SavedDraft[]) {
  if (typeof window === "undefined") return;
  const serialized = JSON.stringify(next);
  window.localStorage.setItem(STORAGE_KEY, serialized);
  cachedRawDrafts = serialized;
  cachedParsedDrafts = next;
  draftListeners.forEach((l) => l());
}

function computeTotals(data: InvoiceData) {
  let subtotal = 0;
  let taxTotal = 0;
  for (const item of data.items) {
    const lineSub = (Number(item.qty) || 0) * (Number(item.rate) || 0);
    const lineTax = lineSub * ((Number(item.taxPct) || 0) / 100);
    subtotal += lineSub;
    taxTotal += lineTax;
  }
  const discountAmount = subtotal * (Math.min(100, Math.max(0, Number(data.discountPct) || 0)) / 100);
  const grandTotal = subtotal - discountAmount + taxTotal;
  return { subtotal, discountAmount, taxTotal, grandTotal };
}

function QueryParamSync({ onType }: { onType: (type: DocType) => void }) {
  const searchParams = useSearchParams();
  const doneRef = useRef(false);
  useEffect(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    const t = searchParams.get("type");
    if (t === "invoice" || t === "quote" || t === "receipt" || t === "po") onType(t);
  }, [searchParams, onType]);
  return null;
}

const HOW_IT_WORKS = [
  "Pick a document type (Invoice, Quote, Receipt, or Purchase Order) and currency from 9 supported ISO codes.",
  "Fill sender/client details, line items with quantities, unit rates, per-line tax percentages, and an optional overall discount.",
  "Optionally attach a company logo and signature image — they stay strictly inside browser memory and local drafts.",
  "Save drafts to browser localStorage, print directly, or export a crisp vector PDF generated by jsPDF.",
];

const FAQS = [
  {
    question: "Where are my saved invoice drafts stored?",
    answer:
      "Drafts are saved strictly inside your browser's localStorage under the key nocap_invoice_drafts_v1. Nothing is synced to any cloud account or server.",
  },
  {
    question: "Does the exported PDF use real selectable text?",
    answer:
      "Yes. jsPDF writes crisp vector text, lines, and tables directly into the PDF so recipients can search, copy, and print sharply at any resolution.",
  },
  {
    question: "Can I add GST, VAT, or sales tax?",
    answer:
      "Yes. Every line item includes its own tax percentage field so mixed tax rates calculate accurately in both the live preview and PDF export.",
  },
];

export default function InvoiceGeneratorClient() {
  const [data, setData] = useState<InvoiceData>(() => defaultInvoice("invoice"));
  const [statusText, setStatusText] = useState("Ready · Drafts saved locally in browser storage");
  const [error, setError] = useState<string | null>(null);
  const drafts = useSyncExternalStore(subscribeDrafts, getDraftsSnapshot, getServerDraftsSnapshot);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const sigInputRef = useRef<HTMLInputElement>(null);

  const handleSetType = useCallback((docType: DocType) => {
    setData((prev) => ({ ...prev, docType }));
  }, []);

  const totals = useMemo(() => computeTotals(data), [data]);

  const updateField = <K extends keyof InvoiceData>(key: K, value: InvoiceData[K]) => {
    setData((prev) => ({ ...prev, [key]: value }));
  };

  const updateItem = (id: string, patch: Partial<LineItem>) => {
    setData((prev) => ({
      ...prev,
      items: prev.items.map((it) => (it.id === id ? { ...it, ...patch } : it)),
    }));
  };

  const addItem = () => {
    setData((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, description: "New line item", qty: 1, rate: 100, taxPct: 0 },
      ],
    }));
  };

  const removeItem = (id: string) => {
    setData((prev) => ({
      ...prev,
      items: prev.items.length > 1 ? prev.items.filter((it) => it.id !== id) : prev.items,
    }));
  };

  const handleImageUpload = (file: File, field: "logoDataUrl" | "signatureDataUrl") => {
    if (!file.type.startsWith("image/")) {
      setError("Please select a PNG, JPG, or WebP image.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        updateField(field, reader.result);
        setStatusText(field === "logoDataUrl" ? `Attached logo (${file.name})` : `Attached signature (${file.name})`);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveDraft = useCallback(() => {
    const label = `${DOC_LABELS[data.docType]} ${data.number} — ${data.toName || "Client"}`;
    const next: SavedDraft[] = [
      { id: `${Date.now()}`, savedAt: new Date().toLocaleString(), label, data },
      ...drafts.slice(0, 19),
    ];
    writeDrafts(next);
    setStatusText(`Saved local draft: ${label}`);
  }, [data, drafts]);

  const handleLoadDraft = useCallback((draft: SavedDraft) => {
    setData(draft.data);
    setStatusText(`Loaded draft: ${draft.label}`);
  }, []);

  const handleDeleteDraft = useCallback(
    (id: string) => {
      writeDrafts(drafts.filter((d) => d.id !== id));
      setStatusText("Deleted saved draft");
    },
    [drafts]
  );

  const handleExportPdf = useCallback(() => {
    setError(null);
    try {
      const pdf = new jsPDF({ unit: "pt", format: "a4" });
      const pageW = pdf.internal.pageSize.getWidth();
      const margin = 48;
      let y = 52;

      if (data.logoDataUrl) {
        try {
          const fmt = data.logoDataUrl.includes("image/png") ? "PNG" : "JPEG";
          pdf.addImage(data.logoDataUrl, fmt, margin, y - 6, 96, 38, undefined, "FAST");
        } catch {
          // ignore invalid image format
        }
      }

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(22);
      pdf.setTextColor(17, 17, 17);
      pdf.text(DOC_LABELS[data.docType], pageW - margin, y + 10, { align: "right" });

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(10);
      pdf.setTextColor(80, 80, 80);
      pdf.text(`# ${data.number}`, pageW - margin, y + 26, { align: "right" });
      pdf.text(`Issued: ${data.issueDate}`, pageW - margin, y + 40, { align: "right" });
      if (data.dueDate) pdf.text(`Due: ${data.dueDate}`, pageW - margin, y + 54, { align: "right" });

      y += 74;
      pdf.setDrawColor(17, 17, 17);
      pdf.setLineWidth(1.5);
      pdf.line(margin, y, pageW - margin, y);
      y += 22;

      // From / To blocks
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(9);
      pdf.setTextColor(90, 90, 90);
      pdf.text("FROM", margin, y);
      pdf.text(data.docType === "po" ? "VENDOR" : "BILL TO", pageW / 2, y);
      y += 14;

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(11);
      pdf.setTextColor(17, 17, 17);
      pdf.text(data.fromName || "-", margin, y);
      pdf.text(data.toName || "-", pageW / 2, y);
      y += 14;

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(9.5);
      pdf.setTextColor(60, 60, 60);
      const fromLines = [...data.fromAddress.split("\n"), data.fromEmail].filter(Boolean);
      const toLines = [...data.toAddress.split("\n"), data.toEmail].filter(Boolean);
      const maxAddr = Math.max(fromLines.length, toLines.length);
      for (let i = 0; i < maxAddr; i++) {
        if (fromLines[i]) pdf.text(fromLines[i], margin, y);
        if (toLines[i]) pdf.text(toLines[i], pageW / 2, y);
        y += 13;
      }

      y += 20;

      // Table header
      pdf.setFillColor(240, 240, 236);
      pdf.rect(margin, y, pageW - margin * 2, 24, "F");
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(9);
      pdf.setTextColor(17, 17, 17);
      pdf.text("DESCRIPTION", margin + 8, y + 15);
      pdf.text("QTY", pageW - 220, y + 15, { align: "right" });
      pdf.text("RATE", pageW - 160, y + 15, { align: "right" });
      pdf.text("TAX", pageW - 115, y + 15, { align: "right" });
      pdf.text("AMOUNT", pageW - margin - 8, y + 15, { align: "right" });
      y += 32;

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(9.5);
      for (const item of data.items) {
        const lineSub = (Number(item.qty) || 0) * (Number(item.rate) || 0);
        const lineTotal = lineSub * (1 + (Number(item.taxPct) || 0) / 100);
        const descLines = pdf.splitTextToSize(item.description || "-", pageW - margin * 2 - 235) as string[];
        if (y + descLines.length * 14 > 740) {
          pdf.addPage();
          y = 52;
        }
        pdf.setTextColor(17, 17, 17);
        pdf.text(descLines, margin + 8, y);
        pdf.text(String(item.qty), pageW - 220, y, { align: "right" });
        pdf.text(formatMoney(item.rate, data.currency), pageW - 160, y, { align: "right" });
        pdf.text(`${item.taxPct}%`, pageW - 115, y, { align: "right" });
        pdf.text(formatMoney(lineTotal, data.currency), pageW - margin - 8, y, { align: "right" });
        y += Math.max(18, descLines.length * 13 + 6);
        pdf.setDrawColor(220, 220, 220);
        pdf.setLineWidth(0.5);
        pdf.line(margin, y - 4, pageW - margin, y - 4);
      }

      y += 14;
      const totX = pageW - 180;
      pdf.setFontSize(10);
      pdf.setTextColor(70, 70, 70);
      pdf.text("Subtotal", totX, y);
      pdf.text(formatMoney(totals.subtotal, data.currency), pageW - margin - 8, y, { align: "right" });
      y += 16;

      if (data.discountPct > 0) {
        pdf.text(`Discount (${data.discountPct}%)`, totX, y);
        pdf.text(`-${formatMoney(totals.discountAmount, data.currency)}`, pageW - margin - 8, y, { align: "right" });
        y += 16;
      }

      pdf.text("Tax", totX, y);
      pdf.text(formatMoney(totals.taxTotal, data.currency), pageW - margin - 8, y, { align: "right" });
      y += 18;

      pdf.setDrawColor(17, 17, 17);
      pdf.setLineWidth(1.5);
      pdf.line(totX, y - 10, pageW - margin, y - 10);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(12);
      pdf.setTextColor(17, 17, 17);
      pdf.text("TOTAL", totX, y + 4);
      pdf.text(formatMoney(totals.grandTotal, data.currency), pageW - margin - 8, y + 4, { align: "right" });

      y += 42;
      if (data.paymentInfo.trim()) {
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(9);
        pdf.text("PAYMENT DETAILS", margin, y);
        y += 13;
        pdf.setFont("helvetica", "normal");
        pdf.setTextColor(65, 65, 65);
        const payLines = pdf.splitTextToSize(data.paymentInfo, pageW - margin * 2 - 170) as string[];
        pdf.text(payLines, margin, y);
        y += payLines.length * 12 + 12;
      }

      if (data.notes.trim()) {
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(9);
        pdf.setTextColor(17, 17, 17);
        pdf.text("NOTES", margin, y);
        y += 13;
        pdf.setFont("helvetica", "normal");
        pdf.setTextColor(65, 65, 65);
        const noteLines = pdf.splitTextToSize(data.notes, pageW - margin * 2 - 170) as string[];
        pdf.text(noteLines, margin, y);
      }

      if (data.signatureDataUrl) {
        try {
          const fmt = data.signatureDataUrl.includes("image/png") ? "PNG" : "JPEG";
          pdf.addImage(data.signatureDataUrl, fmt, pageW - margin - 140, Math.min(y + 10, 720), 130, 48, undefined, "FAST");
          pdf.setFontSize(8);
          pdf.text("Authorized signature", pageW - margin - 75, Math.min(y + 68, 778), { align: "center" });
        } catch {
          // ignore
        }
      }

      const filename = `${data.docType}-${data.number.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`;
      pdf.save(filename);
      setStatusText(`Downloaded vector PDF: ${filename}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate PDF.");
      setStatusText("PDF export failed.");
    }
  }, [data, totals]);

  const webMcpTools = useMemo(
    () => [
      {
        name: "set_invoice_type",
        description: "Set document type (invoice, quote, receipt, po) and currency.",
        inputSchema: {
          type: "object",
          properties: {
            type: { type: "string", enum: ["invoice", "quote", "receipt", "po"] },
            currency: { type: "string", enum: CURRENCIES },
          },
        },
        execute: (args: Record<string, unknown>) => {
          setData((prev) => ({
            ...prev,
            docType:
              args.type === "invoice" || args.type === "quote" || args.type === "receipt" || args.type === "po"
                ? args.type
                : prev.docType,
            currency: CURRENCIES.includes(args.currency as CurrencyCode)
              ? (args.currency as CurrencyCode)
              : prev.currency,
          }));
          return `Updated invoice studio settings.`;
        },
      },
      {
        name: "export_invoice_pdf",
        description: "Export the current invoice/quote/receipt/PO as a vector PDF.",
        execute: () => {
          handleExportPdf();
          return `Exported ${data.docType} ${data.number} PDF.`;
        },
      },
    ],
    [data.docType, data.number, handleExportPdf]
  );

  useWebMCP(webMcpTools);

  return (
    <ToolPageShell
      toolId="invoice-generator"
      statusText={statusText}
      toolState={error ? "error" : "ready"}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleSaveDraft}
            className="inline-flex h-10 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold hover:bg-[var(--bg-panel-muted)]"
          >
            <ToolIcon name="Archive" size={14} />
            <span>Save draft</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-10 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold hover:bg-[var(--bg-panel-muted)]"
          >
            <ToolIcon name="Printer" size={14} />
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="neo-button inline-flex h-10 items-center gap-1.5 bg-[var(--color-accent)] px-4 text-xs font-black text-[var(--color-accent-ink)]"
          >
            <ToolIcon name="Download" size={14} />
            <span>Download PDF</span>
          </button>
        </div>
      }
    >
      <QueryParamSync onType={handleSetType} />

      {error && (
        <div role="alert" className="border-2 border-[var(--border-main)] bg-[var(--color-danger)]/15 p-3 text-sm font-semibold">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Editor Column */}
        <div className="flex flex-col gap-4 xl:col-span-6 print:hidden">
          <div className="neo-panel grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
            <div className="col-span-2 sm:col-span-1">
              <label htmlFor="inv-type" className="mb-1 block text-xs font-bold">Type</label>
              <select id="inv-type" value={data.docType} onChange={(e) => updateField("docType", e.target.value as DocType)} className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2 text-xs font-bold">
                <option value="invoice">Invoice</option>
                <option value="quote">Quote</option>
                <option value="receipt">Receipt</option>
                <option value="po">Purchase Order</option>
              </select>
            </div>
            <div>
              <label htmlFor="inv-currency" className="mb-1 block text-xs font-bold">Currency</label>
              <select id="inv-currency" value={data.currency} onChange={(e) => updateField("currency", e.target.value as CurrencyCode)} className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2 text-xs font-bold">
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="inv-num" className="mb-1 block text-xs font-bold">Number</label>
              <input id="inv-num" type="text" value={data.number} onChange={(e) => updateField("number", e.target.value)} className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2 font-mono text-xs" />
            </div>
            <div>
              <label htmlFor="inv-discount" className="mb-1 block text-xs font-bold">Discount %</label>
              <input id="inv-discount" type="number" min={0} max={100} value={data.discountPct} onChange={(e) => updateField("discountPct", Number(e.target.value) || 0)} className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2 text-xs tabular-nums" />
            </div>
            <div className="col-span-1 sm:col-span-2">
              <label htmlFor="inv-date" className="mb-1 block text-xs font-bold">Issue date</label>
              <input id="inv-date" type="date" value={data.issueDate} onChange={(e) => updateField("issueDate", e.target.value)} className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2 text-xs" />
            </div>
            <div className="col-span-1 sm:col-span-2">
              <label htmlFor="inv-due" className="mb-1 block text-xs font-bold">Due date</label>
              <input id="inv-due" type="date" value={data.dueDate} onChange={(e) => updateField("dueDate", e.target.value)} className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2 text-xs" />
            </div>
          </div>

          <div className="neo-panel grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
            <div className="space-y-2">
              <p className="text-xs font-bold">From (Sender)</p>
              <input aria-label="Sender name" type="text" value={data.fromName} onChange={(e) => updateField("fromName", e.target.value)} placeholder="Business / Your name" className="h-9 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2 text-xs" />
              <textarea aria-label="Sender address" rows={2} value={data.fromAddress} onChange={(e) => updateField("fromAddress", e.target.value)} placeholder="Address" className="w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] p-2 text-xs" />
              <input aria-label="Sender email" type="email" value={data.fromEmail} onChange={(e) => updateField("fromEmail", e.target.value)} placeholder="email@domain.com" className="h-9 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2 text-xs" />
            </div>
            <div className="space-y-2">
              <p className="text-xs font-bold">{data.docType === "po" ? "Vendor" : "Bill to (Client)"}</p>
              <input aria-label="Client name" type="text" value={data.toName} onChange={(e) => updateField("toName", e.target.value)} placeholder="Client / Vendor name" className="h-9 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2 text-xs" />
              <textarea aria-label="Client address" rows={2} value={data.toAddress} onChange={(e) => updateField("toAddress", e.target.value)} placeholder="Address" className="w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] p-2 text-xs" />
              <input aria-label="Client email" type="email" value={data.toEmail} onChange={(e) => updateField("toEmail", e.target.value)} placeholder="client@domain.com" className="h-9 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2 text-xs" />
            </div>
          </div>

          <div className="neo-panel p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-bold">Line items</h2>
              <button type="button" onClick={addItem} className="inline-flex h-8 items-center gap-1 border-2 border-[var(--border-main)] bg-[var(--color-accent)] px-2.5 text-xs font-bold text-[var(--color-accent-ink)]">
                + Add item
              </button>
            </div>
            <div className="space-y-2">
              {data.items.map((item) => (
                <div key={item.id} className="grid grid-cols-12 gap-1.5 items-center">
                  <input
                    aria-label="Item description"
                    type="text"
                    value={item.description}
                    onChange={(e) => updateItem(item.id, { description: e.target.value })}
                    className="col-span-5 h-9 border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2 text-xs"
                  />
                  <input
                    aria-label="Quantity"
                    type="number"
                    min={0}
                    step="any"
                    value={item.qty}
                    onChange={(e) => updateItem(item.id, { qty: Number(e.target.value) || 0 })}
                    className="col-span-2 h-9 border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-1.5 text-xs tabular-nums"
                  />
                  <input
                    aria-label="Unit rate"
                    type="number"
                    min={0}
                    step="any"
                    value={item.rate}
                    onChange={(e) => updateItem(item.id, { rate: Number(e.target.value) || 0 })}
                    className="col-span-2 h-9 border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-1.5 text-xs tabular-nums"
                  />
                  <input
                    aria-label="Tax percent"
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    value={item.taxPct}
                    onChange={(e) => updateItem(item.id, { taxPct: Number(e.target.value) || 0 })}
                    placeholder="%"
                    className="col-span-2 h-9 border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-1.5 text-xs tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    aria-label="Remove item"
                    className="col-span-1 inline-flex h-9 items-center justify-center border-2 border-[var(--border-main)] bg-[var(--bg-panel)] hover:bg-[var(--color-danger)]/20"
                  >
                    <ToolIcon name="Trash2" size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="neo-panel grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
            <div>
              <label htmlFor="inv-pay" className="mb-1 block text-xs font-bold">Bank / UPI / Payment details</label>
              <textarea id="inv-pay" rows={3} value={data.paymentInfo} onChange={(e) => updateField("paymentInfo", e.target.value)} className="w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] p-2 text-xs" />
            </div>
            <div>
              <label htmlFor="inv-notes" className="mb-1 block text-xs font-bold">Notes / Terms</label>
              <textarea id="inv-notes" rows={3} value={data.notes} onChange={(e) => updateField("notes", e.target.value)} className="w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] p-2 text-xs" />
            </div>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <input ref={logoInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && handleImageUpload(e.target.files[0], "logoDataUrl")} />
              <input ref={sigInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && handleImageUpload(e.target.files[0], "signatureDataUrl")} />
              <button type="button" onClick={() => logoInputRef.current?.click()} className="inline-flex h-9 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold hover:bg-[var(--bg-panel-muted)]">
                <ToolIcon name="ImageIcon" size={13} />
                <span>{data.logoDataUrl ? "Replace logo" : "Upload logo"}</span>
              </button>
              <button type="button" onClick={() => sigInputRef.current?.click()} className="inline-flex h-9 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold hover:bg-[var(--bg-panel-muted)]">
                <ToolIcon name="FileCheck" size={13} />
                <span>{data.signatureDataUrl ? "Replace signature" : "Upload signature"}</span>
              </button>
              {(data.logoDataUrl || data.signatureDataUrl) && (
                <button
                  type="button"
                  onClick={() => setData((prev) => ({ ...prev, logoDataUrl: null, signatureDataUrl: null }))}
                  className="text-xs font-bold underline px-2"
                >
                  Clear images
                </button>
              )}
            </div>
          </div>

          {drafts.length > 0 && (
            <div className="neo-panel p-4">
              <h2 className="mb-2 text-xs font-bold">Saved local drafts ({drafts.length})</h2>
              <div className="max-h-40 overflow-y-auto divide-y divide-black/15">
                {drafts.map((d) => (
                  <div key={d.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-bold">{d.label}</p>
                      <p className="text-[var(--text-soft)] tabular-nums">{d.savedAt}</p>
                    </div>
                    <div className="flex gap-1.5 shrink-0">
                      <button type="button" onClick={() => handleLoadDraft(d)} className="border border-[var(--border-main)] px-2 py-1 font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]">
                        Load
                      </button>
                      <button type="button" onClick={() => handleDeleteDraft(d.id)} aria-label="Delete draft" className="border border-[var(--border-main)] px-2 py-1 font-bold hover:bg-[var(--color-danger)]/20">
                        <ToolIcon name="Trash2" size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Live Print Preview Column */}
        <div className="xl:col-span-6">
          <div className="neo-panel bg-white p-6 text-[#111827] sm:p-8">
            <div className="flex items-start justify-between gap-4 border-b-2 border-[#111111] pb-5">
              <div>
                {data.logoDataUrl && (
                  <img src={data.logoDataUrl} alt="Company logo" className="mb-2 h-12 max-w-[160px] object-contain" />
                )}
                <p className="text-sm font-bold">{data.fromName}</p>
                <p className="whitespace-pre-line text-xs text-[#4B5563]">{data.fromAddress}</p>
                <p className="text-xs text-[#4B5563]">{data.fromEmail}</p>
              </div>
              <div className="text-right">
                <h2 className="text-2xl font-black tracking-tight">{DOC_LABELS[data.docType]}</h2>
                <p className="mt-1 font-mono text-xs font-bold"># {data.number}</p>
                <p className="mt-1 text-xs text-[#4B5563] tabular-nums">Issued: {data.issueDate}</p>
                {data.dueDate && <p className="text-xs text-[#4B5563] tabular-nums">Due: {data.dueDate}</p>}
              </div>
            </div>

            <div className="my-5">
              <p className="text-xs font-bold text-[#6B7280]">{data.docType === "po" ? "Vendor" : "Bill to"}</p>
              <p className="mt-1 text-sm font-bold">{data.toName}</p>
              <p className="whitespace-pre-line text-xs text-[#4B5563]">{data.toAddress}</p>
              <p className="text-xs text-[#4B5563]">{data.toEmail}</p>
            </div>

            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-y-2 border-[#111111] bg-[#F5F3ED] text-left font-bold">
                  <th className="py-2 pr-2">Description</th>
                  <th className="py-2 px-2 text-right">Qty</th>
                  <th className="py-2 px-2 text-right">Rate</th>
                  <th className="py-2 px-2 text-right">Tax</th>
                  <th className="py-2 pl-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/15 tabular-nums">
                {data.items.map((item) => {
                  const amt = (Number(item.qty) || 0) * (Number(item.rate) || 0) * (1 + (Number(item.taxPct) || 0) / 100);
                  return (
                    <tr key={item.id}>
                      <td className="py-2 pr-2">{item.description}</td>
                      <td className="py-2 px-2 text-right">{item.qty}</td>
                      <td className="py-2 px-2 text-right">{formatMoney(item.rate, data.currency)}</td>
                      <td className="py-2 px-2 text-right">{item.taxPct}%</td>
                      <td className="py-2 pl-2 text-right font-semibold">{formatMoney(amt, data.currency)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="mt-5 flex justify-end">
              <div className="w-60 space-y-1.5 text-xs tabular-nums">
                <div className="flex justify-between">
                  <span className="text-[#4B5563]">Subtotal</span>
                  <span>{formatMoney(totals.subtotal, data.currency)}</span>
                </div>
                {data.discountPct > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[#4B5563]">Discount ({data.discountPct}%)</span>
                    <span>-{formatMoney(totals.discountAmount, data.currency)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-[#4B5563]">Tax</span>
                  <span>{formatMoney(totals.taxTotal, data.currency)}</span>
                </div>
                <div className="flex justify-between border-t-2 border-[#111111] pt-2 text-base font-black">
                  <span>Total</span>
                  <span>{formatMoney(totals.grandTotal, data.currency)}</span>
                </div>
              </div>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-4 border-t border-black/15 pt-4 sm:grid-cols-3">
              <div className="sm:col-span-2 space-y-3 text-xs text-[#4B5563]">
                {data.paymentInfo && (
                  <div>
                    <p className="font-bold text-[#111827]">Payment details</p>
                    <p className="whitespace-pre-line">{data.paymentInfo}</p>
                  </div>
                )}
                {data.notes && (
                  <div>
                    <p className="font-bold text-[#111827]">Notes</p>
                    <p className="whitespace-pre-line">{data.notes}</p>
                  </div>
                )}
              </div>
              {data.signatureDataUrl && (
                <div className="flex flex-col items-center justify-end">
                  <img src={data.signatureDataUrl} alt="Authorized signature" className="max-h-14 object-contain" />
                  <span className="mt-1 border-t border-black/40 px-4 pt-1 text-[10px] font-semibold">Signature</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </ToolPageShell>
  );
}
