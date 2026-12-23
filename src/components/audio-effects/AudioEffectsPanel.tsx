"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import {
  useAudioEffectsEngine,
  renderAudioOffline,
  audioBufferToWav,
  audioBufferToMp3,
  type OfflineAudioEffects,
} from "./useAudioEffectsEngine";
import { useTrackedObjectUrls } from "@/hooks/useTrackedObjectUrls";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { formatClockTime } from "@/lib/formatters";
import UploadIconButton from "@/components/ui/UploadIconButton";

/* ── Constants & presets ── */

const PRESETS = [
  { id: "none",          label: "Original",       icon: "🎵" },
  { id: "bass_boost",    label: "Bass Boost",     icon: "🔊" },
  { id: "slowed_reverb", label: "Slowed + Reverb", icon: "🌊" },
  { id: "nightcore",     label: "Nightcore",      icon: "⚡" },
  { id: "lofi",          label: "Lo-Fi",          icon: "📻" },
  { id: "telephone",     label: "Telephone",      icon: "📞" },
  { id: "chipmunk",      label: "Chipmunk",       icon: "🐿️" },
  { id: "deep_voice",    label: "Deep Voice",     icon: "🎸" },
  { id: "vaporwave",     label: "Vaporwave",      icon: "🌴" },
  { id: "underwater",    label: "Underwater",     icon: "💧" },
  { id: "echo_space",    label: "Echo Space",     icon: "🌌" },
  { id: "eight_bit",     label: "8-Bit",          icon: "👾" },
  { id: "radio",         label: "Radio",          icon: "📻" },
  { id: "concert_hall",  label: "Concert Hall",   icon: "🎶" },
  { id: "megaphone",     label: "Megaphone",      icon: "📢" },
  { id: "custom",        label: "Custom",         icon: "🎛️" },
] as const;

type PresetId = (typeof PRESETS)[number]["id"];

type ExportFormat = "wav" | "mp3";

interface CustomParams {
  speed: number; pitch: number; bass: number; treble: number;
  lowpass: number; reverb: number; delayTime: number;
  delayFeedback: number; delayMix: number; gain: number;
}

const DEFAULTS: CustomParams = {
  speed: 1, pitch: 0, bass: 0, treble: 0, lowpass: 20000,
  reverb: 0, delayTime: 0, delayFeedback: 0, delayMix: 0, gain: 0,
};

function presetToCustom(id: PresetId): CustomParams {
  switch (id) {
    case "bass_boost":    return { ...DEFAULTS, bass: 14 };
    case "slowed_reverb": return { ...DEFAULTS, speed: 0.85, pitch: -2.8, bass: 3, reverb: 0.4 };
    case "nightcore":     return { ...DEFAULTS, speed: 1.25, pitch: 3.9 };
    case "lofi":          return { ...DEFAULTS, speed: 0.92, bass: -4, treble: -6, lowpass: 4000, reverb: 0.3, gain: -2 };
    case "telephone":     return { ...DEFAULTS, bass: -24, treble: -12, lowpass: 3500, gain: 6 };
    case "chipmunk":      return { ...DEFAULTS, speed: 1.6, pitch: 8.1 };
    case "deep_voice":    return { ...DEFAULTS, speed: 0.7, pitch: -6.2, bass: 8, reverb: 0.15 };
    case "vaporwave":     return { ...DEFAULTS, speed: 0.78, pitch: -4.3, bass: 2, reverb: 0.55, gain: -1 };
    case "underwater":    return { ...DEFAULTS, lowpass: 800, reverb: 0.6, bass: 6 };
    case "echo_space":    return { ...DEFAULTS, delayTime: 0.5, delayFeedback: 0.4, delayMix: 0.6, reverb: 0.3 };
    case "eight_bit":     return { ...DEFAULTS, lowpass: 5500, bass: -8, treble: -10, gain: 4 };
    case "radio":         return { ...DEFAULTS, bass: -18, treble: -4, lowpass: 5000, gain: 5 };
    case "concert_hall":  return { ...DEFAULTS, reverb: 0.7, delayTime: 0.3, delayFeedback: 0.2, delayMix: 0.25, bass: 2 };
    case "megaphone":     return { ...DEFAULTS, bass: -20, treble: 8, lowpass: 6000, gain: 8 };
    default:              return { ...DEFAULTS };
  }
}

function customToFx(c: CustomParams): OfflineAudioEffects {
  const pitchFactor = Math.pow(2, c.pitch / 12);
  return {
    speed: c.speed * (c.pitch !== 0 ? pitchFactor : 1),
    bassGain: c.bass,
    trebleGain: c.treble,
    lowpassFreq: c.lowpass,
    reverbMix: c.reverb,
    delayTime: c.delayTime,
    delayFeedback: c.delayFeedback,
    delayMix: c.delayMix,
    preservePitch: c.pitch === 0,
    gain: c.gain,
  };
}

const SLIDER_DEFS: { key: keyof CustomParams; label: string; min: number; max: number; step: number; unit: string; format?: (v: number) => string }[] = [
  { key: "speed", label: "Speed", min: 0.25, max: 2.0, step: 0.05, unit: "x", format: v => v.toFixed(2) + "x" },
  { key: "pitch", label: "Pitch Shift", min: -12, max: 12, step: 0.5, unit: "st", format: v => (v > 0 ? "+" : "") + v + " st" },
  { key: "bass", label: "Bass", min: -24, max: 24, step: 1, unit: "dB", format: v => (v > 0 ? "+" : "") + v + " dB" },
  { key: "treble", label: "Treble", min: -24, max: 24, step: 1, unit: "dB", format: v => (v > 0 ? "+" : "") + v + " dB" },
  { key: "lowpass", label: "Lowpass", min: 200, max: 20000, step: 100, unit: "Hz", format: v => v >= 20000 ? "Off" : v + " Hz" },
  { key: "reverb", label: "Reverb", min: 0, max: 0.8, step: 0.05, unit: "%", format: v => Math.round(v * 100) + "%" },
  { key: "delayTime", label: "Delay Time", min: 0, max: 2, step: 0.1, unit: "s", format: v => v.toFixed(1) + "s" },
  { key: "delayFeedback", label: "Delay Feedback", min: 0, max: 0.9, step: 0.05, unit: "", format: v => Math.round(v * 100) + "%" },
  { key: "delayMix", label: "Delay Mix", min: 0, max: 1, step: 0.05, unit: "", format: v => Math.round(v * 100) + "%" },
  { key: "gain", label: "Volume", min: -12, max: 12, step: 1, unit: "dB", format: v => (v > 0 ? "+" : "") + v + " dB" },
];

const presetInfo: Record<string, string> = {
  bass_boost: "Heavy sub-bass boost at 110Hz (+14 dB). Perfect for car speakers and bass drops.",
  slowed_reverb: "Speed 0.85x · Pitch -2.8st · Reverb 40%. The viral TikTok sound.",
  nightcore: "Speed 1.25x · Pitch +3.9st. High-energy anime remix style.",
  lofi: "Slightly slowed · Cut highs · Warm reverb. Chill study beats aesthetic.",
  telephone: "Deep bass cut (-24 dB) · Boosted mids (+6 dB). Old phone line simulation.",
  chipmunk: "Speed 1.6x · Pitch +8.1st. Fun squeaky voice effect.",
  deep_voice: "Speed 0.7x · Bass +8 dB · Light reverb. Deep narrator / villain voice.",
  vaporwave: "Speed 0.78x · Reverb 55% · Pitched down. A E S T H E T I C.",
  underwater: "Muffled highs (800Hz lowpass) · Reverb 60% · Bass +6 dB.",
  echo_space: "0.5s Delay with feedback · Reverb 30%. Cavernous echoing effect.",
  eight_bit: "Crushed highs · Reduced bass · Retro chiptune filter aesthetic.",
  radio: "Heavy bass cut · Mid boost. AM/FM radio broadcast simulation.",
  concert_hall: "Rich reverb 70% · Subtle delay. Large venue ambience.",
  megaphone: "Bass cut · Treble boost · Loud gain. Bullhorn announcement style.",
};

/* ── Component ── */

export default function AudioEffectsPanel() {
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState("");
  const [preset, setPreset] = useState<PresetId>("none");
  const [params, setParams] = useState<CustomParams>({ ...DEFAULTS });
  const [presetBase, setPresetBase] = useState<CustomParams>({ ...DEFAULTS });
  const [exportFormat, setExportFormat] = useState<ExportFormat>("wav");
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [downloadUrl, setDownloadUrl] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const waveformRef = useRef<HTMLCanvasElement>(null);
  const animRef = useRef(0);
  const themeColorsRef = useRef({ bgMuted: "#1f2937", accent: "#f2ef13" });
  const engine = useAudioEffectsEngine();
  const { replaceUrl, revokeUrl } = useTrackedObjectUrls();

  useEffect(() => {
    const syncColors = () => {
      const style = getComputedStyle(document.documentElement);
      themeColorsRef.current = {
        bgMuted: style.getPropertyValue("--bg-panel-muted").trim() || "#1f2937",
        accent: style.getPropertyValue("--accent").trim() || "#f2ef13",
      };
    };
    syncColors();
    const observer = new MutationObserver(syncColors);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme", "style"],
    });
    return () => observer.disconnect();
  }, []);

  // When preset changes, set params to that preset's defaults
  const selectPreset = useCallback((id: PresetId) => {
    setPreset(id);
    const base = presetToCustom(id);
    setParams({ ...base });
    setPresetBase({ ...base });
  }, []);

  const updateParam = useCallback((key: keyof CustomParams, value: number) => {
    setParams(p => ({ ...p, [key]: value }));
  }, []);

  const resetParams = useCallback(() => {
    setParams({ ...presetBase });
  }, [presetBase]);

  const isTweaked = Object.keys(DEFAULTS).some(
    k => params[k as keyof CustomParams] !== presetBase[k as keyof CustomParams]
  );

  // Init engine on file change
  useEffect(() => {
    if (audioFile) {
      engine.init(audioFile).catch((e) => setErrorMsg(e instanceof Error ? e.message : "Failed to load audio"));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioFile]);

  // Apply params to live engine
  useEffect(() => {
    if (!engine.isReady) return;
    const fx = customToFx(params);
    engine.setSpeed(fx.speed);
    engine.setBassGain(fx.bassGain);
    engine.setTrebleGain(fx.trebleGain ?? 0);
    engine.setLowpassFreq(fx.lowpassFreq ?? 20000);
    engine.setReverbMix(fx.reverbMix);
    engine.setDelay(fx.delayTime ?? 0, fx.delayFeedback ?? 0, fx.delayMix ?? 0);
    engine.setPreservePitch(fx.preservePitch);
    engine.setMasterGain(fx.gain);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, engine.isReady]);

  // Waveform visualiser — only animate rAF while playing
  useEffect(() => {
    const canvas = waveformRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const drawFrame = () => {
      const W = canvas.width;
      const H = canvas.height;
      const { bgMuted, accent } = themeColorsRef.current;
      ctx.fillStyle = bgMuted;
      ctx.fillRect(0, 0, W, H);
      if (!engine.isPlaying) return;

      const freq = engine.getFrequencyData();
      const barCount = Math.min(freq.length, 128);
      const barW = W / barCount;
      ctx.fillStyle = accent;
      for (let i = 0; i < barCount; i++) {
        const v = freq[i] / 255;
        ctx.fillRect(i * barW, H - v * H * 0.85, barW - 1, v * H * 0.85);
      }
      animRef.current = requestAnimationFrame(drawFrame);
    };

    drawFrame();
    return () => cancelAnimationFrame(animRef.current);
  }, [engine.isPlaying, engine]);

  const handleFile = useCallback((file: File) => {
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!file.type.startsWith("audio/") && !["mp3", "wav", "ogg", "m4a", "flac", "aac"].includes(ext)) {
      setErrorMsg("Please upload an audio file (MP3, WAV, OGG, FLAC, etc.)");
      return;
    }
    revokeUrl("export");
    setFileName(file.name);
    setDownloadUrl("");
    setErrorMsg("");
    setAudioFile(file);
    selectPreset("none");
  }, [revokeUrl, selectPreset]);

  useHandoffFiles((files) => {
    if (files[0]) handleFile(files[0]);
  });

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [handleFile]);

  // Export
  const handleExport = useCallback(async () => {
    if (!audioFile) return;
    setIsProcessing(true);
    setProgress(0);
    setErrorMsg("");
    revokeUrl("export");
    setDownloadUrl("");
    let ctx: AudioContext | null = null;
    try {
      setProgress(10);
      const arrayBuf = await audioFile.arrayBuffer();
      ctx = new AudioContext();
      const rawBuffer = await ctx.decodeAudioData(arrayBuf);
      setProgress(30);

      const fx = customToFx(params);
      const processed = await renderAudioOffline(rawBuffer, fx);
      setProgress(60);

      if (exportFormat === "mp3") {
        const mp3Data = await audioBufferToMp3(processed, (p) => {
          setProgress(60 + Math.round(p * 35));
        });
        const blob = new Blob([new Uint8Array(mp3Data)], { type: "audio/mpeg" });
        setDownloadUrl(replaceUrl("export", URL.createObjectURL(blob)));
      } else {
        const wavData = audioBufferToWav(processed);
        const blob = new Blob([new Uint8Array(wavData)], { type: "audio/wav" });
        setDownloadUrl(replaceUrl("export", URL.createObjectURL(blob)));
      }
      setProgress(100);
    } catch (err: unknown) {
      console.error("Export failed:", err);
      setErrorMsg(err instanceof Error ? err.message : "Export failed.");
    } finally {
      ctx?.close().catch(() => {});
      setIsProcessing(false);
    }
  }, [audioFile, params, exportFormat, replaceUrl, revokeUrl]);

  const fx = customToFx(params);
  const processedDuration = engine.duration / (fx.speed || 1);

  /* ── RENDER ── */
  return (
    <div className="w-full space-y-8">
      {/* File Upload */}
      <div className="neo-panel bg-[var(--bg-panel)] p-8" onDrop={handleDrop} onDragOver={(e) => e.preventDefault()}>
        {!audioFile ? (
          <label className="flex flex-col items-center gap-4 cursor-pointer py-12">
            <UploadIconButton as="span" />
            <p className="text-xl font-black uppercase tracking-widest text-[var(--text-main)]">Drop your audio file here</p>
            <p className="text-sm text-[var(--text-soft)] uppercase tracking-wider font-bold">MP3 · WAV · OGG · FLAC · M4A</p>
            <input type="file" accept="audio/*" className="hidden" onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])} />
            <span className="neo-button bg-[var(--accent)] px-6 py-3 text-sm font-black uppercase tracking-widest text-black mt-2">Browse Files</span>
          </label>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-lg font-black uppercase tracking-wide text-[var(--text-main)] truncate max-w-md">{fileName}</p>
                <p className="text-xs text-[var(--text-soft)] uppercase tracking-widest font-bold mt-1">
                  {formatClockTime(engine.duration)} · {(audioFile.size / (1024 * 1024)).toFixed(1)} MB
                  {fx.speed !== 1 && <span className="ml-3">→ {formatClockTime(processedDuration)} after effects</span>}
                </p>
              </div>
              <button className="neo-button bg-[var(--bg-panel-muted)] px-4 py-2 text-xs font-black uppercase tracking-widest text-[var(--text-main)]" onClick={() => { engine.pause(); revokeUrl("export"); setAudioFile(null); setFileName(""); setDownloadUrl(""); }}>Change</button>
            </div>
            <div className="border-4 border-black overflow-hidden">
              <canvas ref={waveformRef} width={800} height={120} className="w-full h-[120px]" />
            </div>
            <div className="flex items-center gap-4">
              <button className="neo-button bg-[var(--accent)] px-6 py-3 text-sm font-black uppercase tracking-widest text-black" onClick={() => (engine.isPlaying ? engine.pause() : engine.play())} disabled={!engine.isReady}>
                {engine.isPlaying ? "⏸ Pause" : "▶ Preview"}
              </button>
              <div className="flex-1 flex items-center gap-3">
                <span className="text-xs font-black text-[var(--text-soft)] tabular-nums w-12 text-right">{formatClockTime(engine.currentTime)}</span>
                <input type="range" min={0} max={engine.duration || 1} step={0.1} value={engine.currentTime} onChange={(e) => engine.seek(Number(e.target.value))} className="flex-1 vis-range" />
                <span className="text-xs font-black text-[var(--text-soft)] tabular-nums w-12">{formatClockTime(engine.duration)}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Effects Panel */}
      {audioFile && (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_1fr] gap-8">
          {/* Left: Presets */}
          <div className="neo-panel bg-[var(--bg-panel)] p-6 space-y-5">
            <h3 className="text-2xl font-black uppercase italic text-[var(--text-main)]">Effect Presets</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {PRESETS.map((p) => (
                <button key={p.id} onClick={() => selectPreset(p.id)}
                  className={`neo-button p-3 text-left transition-colors ${preset === p.id ? "bg-[var(--accent)] text-black" : "bg-[var(--bg-panel-muted)] text-[var(--text-main)]"}`}>
                  <span className="text-xl block mb-1">{p.icon}</span>
                  <span className="text-xs font-black uppercase tracking-wider block">{p.label}</span>
                </button>
              ))}
            </div>
            {preset !== "none" && preset !== "custom" && presetInfo[preset] && (
              <div className="p-3 border-4 border-black bg-[var(--bg-panel-muted)] text-xs font-bold tracking-wider text-[var(--text-soft)] uppercase">
                {presetInfo[preset]}
              </div>
            )}
          </div>

          {/* Right: Parameter controls + Export */}
          <div className="space-y-8">
            {/* Parameter Sliders — always visible */}
            <div className="neo-panel bg-[var(--bg-panel)] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-2xl font-black uppercase italic text-[var(--text-main)]">
                  {preset === "custom" ? "Custom Controls" : "Effect Parameters"}
                </h3>
                {isTweaked && (
                  <button onClick={resetParams}
                    className="neo-button bg-[var(--bg-panel-muted)] px-4 py-2 text-[10px] font-black uppercase tracking-widest text-[var(--text-main)] flex items-center gap-1.5">
                    ↺ Reset
                  </button>
                )}
              </div>

              {preset !== "none" && preset !== "custom" && isTweaked && (
                <div className="px-3 py-2 border-2 border-[var(--accent)] bg-[var(--accent)]/10 text-[10px] font-black uppercase tracking-widest text-[var(--accent)]">
                  ✏️ Tweaked from preset defaults
                </div>
              )}

              <div className="space-y-3 p-4 border-4 border-black bg-[var(--bg-panel-muted)]">
                {SLIDER_DEFS.map(({ key, label, min, max, step, format }) => (
                  <div key={key}>
                    <div className="flex justify-between text-xs font-black uppercase tracking-widest mb-1 text-[var(--text-soft)]">
                      <span>{label}</span>
                      <span className="text-[var(--text-main)]">
                        {format ? format(params[key]) : params[key]}
                      </span>
                    </div>
                    <input type="range" min={min} max={max} step={step}
                      value={params[key]}
                      onChange={(e) => updateParam(key, Number(e.target.value))}
                      className="w-full vis-range" />
                  </div>
                ))}
              </div>
            </div>

            {/* Export */}
            <div className="neo-panel bg-[var(--bg-panel)] p-6 space-y-4">
              <h3 className="text-2xl font-black uppercase italic text-[var(--text-main)]">Export Audio</h3>

              {/* Format selector */}
              <div className="flex gap-3">
                {(["wav", "mp3"] as ExportFormat[]).map((fmt) => (
                  <button key={fmt} onClick={() => setExportFormat(fmt)}
                    className={`neo-button px-5 py-2.5 text-xs font-black uppercase tracking-widest flex-1 transition-colors ${exportFormat === fmt ? "bg-[var(--accent)] text-black" : "bg-[var(--bg-panel-muted)] text-[var(--text-main)]"}`}>
                    {fmt === "wav" ? "WAV (Lossless)" : "MP3 (192kbps)"}
                  </button>
                ))}
              </div>

              {errorMsg && (
                <div className="bg-red-100 border-l-8 border-red-500 p-4 text-xs font-black text-red-600 uppercase dark:bg-red-900/20 dark:text-red-400">{errorMsg}</div>
              )}

              {isProcessing && (
                <div className="space-y-2">
                  <div className="flex justify-between text-xs font-black uppercase tracking-widest text-[var(--text-soft)]">
                    <span>{exportFormat === "mp3" && progress >= 60 ? "Encoding MP3…" : "Processing…"}</span>
                    <span>{progress}%</span>
                  </div>
                  <div className="w-full h-4 border-4 border-black bg-[var(--bg-panel-muted)]">
                    <div className="h-full bg-[var(--accent)] transition-all duration-200" style={{ width: `${progress}%` }} />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-3">
                <button
                  className="neo-button bg-[var(--accent)] px-6 py-3 text-sm font-black uppercase tracking-widest text-black flex-1 min-w-[200px]"
                  onClick={handleExport} disabled={isProcessing || !engine.isReady}>
                  {isProcessing ? "Processing…" : `🎧 Export as ${exportFormat.toUpperCase()}`}
                </button>
                {downloadUrl && (
                  <a href={downloadUrl}
                    download={`${fileName.replace(/\.[^.]+$/, "")}_${preset}_fx.${exportFormat}`}
                    className="neo-button bg-[var(--success)] px-6 py-3 text-sm font-black uppercase tracking-widest text-black flex-1 min-w-[200px] text-center">
                    ⬇ Download .{exportFormat.toUpperCase()}
                  </a>
                )}
              </div>

              {downloadUrl && (
                <div className="space-y-2">
                  <p className="text-xs font-black uppercase tracking-widest text-[var(--text-soft)]">Preview exported audio</p>
                  <audio controls src={downloadUrl} className="w-full" />
                </div>
              )}

              <p className="text-[10px] text-[var(--text-soft)] uppercase tracking-wider font-bold">
                All processing happens locally in your browser. Your audio never leaves your device.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
