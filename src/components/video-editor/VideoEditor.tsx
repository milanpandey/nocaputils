"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Dropzone from "./Dropzone";
import EditorToolbar, { type ToolId } from "./EditorToolbar";
import VideoPreview, { type VideoPreviewHandle } from "./VideoPreview";
import ToolPanel from "./ToolPanel";
import TimelinePanel, {
  clearPendingSeek,
  enrichClips,
  getPlaybackClipAtTime,
  seekMediaToTimelineTime,
  type Clip,
  type EnrichedClip,
  type Selection,
  type TimelinePanelHandle,
} from "./TimelinePanel";
import ExportPanel from "./ExportPanel";
import {
  useUndoHistory,
  type CropMode,
  type CropPreset,
  type FilterPreset,
  type UndoableState,
} from "./useUndoHistory";
import { useTrackedObjectUrls } from "@/hooks/useTrackedObjectUrls";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { formatTimeHundredths, formatTimeTenths } from "@/lib/formatters";
import { triggerBlobDownload } from "@/lib/download";

const MIN_CLIP_DURATION = 0.1;
const MAX_WAVEFORM_FILE_BYTES = 150 * 1024 * 1024;

function clamp(v: number, min: number, max: number) {
  return Math.min(Math.max(v, min), max);
}

function releaseThumbnails(thumbs: HTMLCanvasElement[]) {
  for (const c of thumbs) {
    c.width = 0;
    c.height = 0;
  }
}

function safePlay(
  el: HTMLMediaElement,
  pendingRef: { current: boolean },
) {
  if (!el.paused || pendingRef.current || el.seeking) return;
  pendingRef.current = true;
  void el
    .play()
    .catch(() => {})
    .finally(() => {
      pendingRef.current = false;
    });
}

function applyAudioProps(
  el: HTMLMediaElement,
  targetMuted: boolean,
  targetVolume: number,
) {
  if (el.muted !== targetMuted) {
    el.muted = targetMuted;
  }
  if (Math.abs(el.volume - targetVolume) > 0.001) {
    el.volume = targetVolume;
  }
}

function setRateIfChanged(el: HTMLMediaElement, targetRate: number) {
  if (Math.abs(el.playbackRate - targetRate) > 0.002) {
    el.playbackRate = targetRate;
  }
}

function seekDirect(
  el: HTMLMediaElement,
  srcTime: number,
  tolerance = 0.02,
): boolean {
  clearPendingSeek(el);
  if (Math.abs(el.currentTime - srcTime) > tolerance) {
    el.currentTime = srcTime;
    return true;
  }
  return false;
}

function extractPeaks(ab: AudioBuffer): number[] {
  const raw = ab.getChannelData(0);
  const samples = 240;
  const block = Math.max(1, Math.floor(raw.length / samples));
  return Array.from({ length: samples }, (_, i) => {
    let peak = 0;
    const start = i * block;
    const end = Math.min(start + block, raw.length);
    for (let j = start; j < end; j++) {
      const sample = Math.abs(raw[j] ?? 0);
      if (sample > peak) peak = sample;
    }
    return peak;
  });
}

async function buildAudioPeaks(file: File): Promise<number[]> {
  if (file.size > MAX_WAVEFORM_FILE_BYTES) {
    return [];
  }

  let buf: ArrayBuffer;
  try {
    buf = await file.arrayBuffer();
  } catch {
    return [];
  }

  // Prefer OfflineAudioContext so we never open a live OS audio hardware stream
  // and decode at 8kHz mono (~12x less RAM than 48kHz stereo).
  if (typeof OfflineAudioContext !== "undefined") {
    try {
      const offlineCtx = new OfflineAudioContext(1, 1, 8000);
      const ab = await offlineCtx.decodeAudioData(buf.slice(0));
      return extractPeaks(ab);
    } catch {
      // Fallback to live AudioContext below
    }
  }

  let liveCtx: AudioContext | null = null;
  try {
    liveCtx = new AudioContext();
    const ab = await liveCtx.decodeAudioData(buf);
    return extractPeaks(ab);
  } catch {
    return [];
  } finally {
    if (liveCtx) {
      await liveCtx.close().catch(() => {});
    }
  }
}

async function extractVideoThumbnails(
  src: string,
  duration: number,
  signal: AbortSignal,
  count = 8,
  onProgress?: (done: number, total: number) => void,
): Promise<HTMLCanvasElement[]> {
  if (!src || duration <= 0) return [];
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = src;

  const waitEvent = (event: "loadeddata" | "seeked") =>
    new Promise<boolean>((resolve) => {
      if (signal.aborted) {
        resolve(false);
        return;
      }
      const onDone = () => {
        cleanup();
        resolve(true);
      };
      const onErr = () => {
        cleanup();
        resolve(false);
      };
      const onAbort = () => {
        cleanup();
        resolve(false);
      };
      const cleanup = () => {
        video.removeEventListener(event, onDone);
        video.removeEventListener("error", onErr);
        signal.removeEventListener("abort", onAbort);
      };
      video.addEventListener(event, onDone, { once: true });
      video.addEventListener("error", onErr, { once: true });
      signal.addEventListener("abort", onAbort, { once: true });
    });

  try {
    const loaded = await waitEvent("loadeddata");
    if (!loaded || signal.aborted || !video.videoWidth || !video.videoHeight) {
      return [];
    }

    const thumbs: HTMLCanvasElement[] = [];
    for (let i = 0; i < count; i++) {
      if (signal.aborted) break;
      const t = clamp(((i + 0.5) / count) * duration, 0, Math.max(duration - 0.05, 0));
      video.currentTime = t;
      const ok = await waitEvent("seeked");
      if (!ok || signal.aborted) break;

      const c = document.createElement("canvas");
      c.width = 96;
      c.height = 54;
      const ctx = c.getContext("2d");
      if (ctx) {
        ctx.drawImage(video, 0, 0, 96, 54);
        thumbs.push(c);
      }
      onProgress?.(i + 1, count);
    }
    return thumbs;
  } catch {
    return [];
  } finally {
    video.src = "";
    video.load();
  }
}

function getAudioEnvelopeGain(
  t: number,
  totalDur: number,
  baseVolume: number,
  muted: boolean,
  fadeIn: number,
  fadeOut: number,
): number {
  if (muted) return 0;
  let gain = baseVolume;
  if (fadeIn > 0 && t < fadeIn) {
    gain *= t / fadeIn;
  }
  if (fadeOut > 0 && totalDur > fadeOut && totalDur - t < fadeOut) {
    gain *= Math.max(0, (totalDur - t) / fadeOut);
  }
  return clamp(gain, 0, 1);
}

export default function VideoEditor() {
  /* ---- media state ---- */
  const [videoSrc, setVideoSrc] = useState("");
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [audioSrc, setAudioSrc] = useState("");
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioPeaks, setAudioPeaks] = useState<number[]>([]);
  const [thumbnails, setThumbnails] = useState<HTMLCanvasElement[]>([]);
  const [videoDuration, setVideoDuration] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [videoDimensions, setVideoDimensions] = useState({ width: 0, height: 0 });
  const [isPreparingVideo, setIsPreparingVideo] = useState(false);
  const [prepProgress, setPrepProgress] = useState(0);
  const [prepStatus, setPrepStatus] = useState("Preparing video workspace...");

  /* ---- timeline & workspace state ---- */
  const [currentTime, setCurrentTime] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLooping, setIsLooping] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [videoClips, setVideoClips] = useState<Clip[]>([]);
  const [audioClips, setAudioClips] = useState<Clip[]>([]);
  const [selection, setSelection] = useState<Selection>(null);
  const [containerWidth, setContainerWidth] = useState(800);

  /* ---- tool state ---- */
  const [activeTab, setActiveTab] = useState<ToolId>("Trim");
  const [cropPreset, setCropPreset] = useState<CropPreset>("free");
  const [cropMode, setCropMode] = useState<CropMode>("letterbox");
  const [rotation, setRotation] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [audioFadeIn, setAudioFadeIn] = useState(0);
  const [audioFadeOut, setAudioFadeOut] = useState(0);
  const [keepOriginalAudio, setKeepOriginalAudio] = useState(true);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [filterPreset, setFilterPreset] = useState<FilterPreset>("none");
  const [textOverlay, setTextOverlay] = useState("");
  const [textSize, setTextSize] = useState(28);
  const [textX, setTextX] = useState(50);
  const [textY, setTextY] = useState(18);
  const [textColor, setTextColor] = useState("#ffffff");
  const [textBg, setTextBg] = useState(false);

  /* ---- refs ---- */
  const editorShellRef = useRef<HTMLDivElement | null>(null);
  const previewRef = useRef<VideoPreviewHandle | null>(null);
  const timelineRef = useRef<TimelinePanelHandle | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const timecodeRef = useRef<HTMLSpanElement | null>(null);
  const clipIdRef = useRef(1);
  const rafRef = useRef<number | null>(null);
  const playTimelineStart = useRef(0);
  const currentTimeRef = useRef(0);
  const sliderCommitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const thumbAbortRef = useRef<AbortController | null>(null);
  const thumbnailsRef = useRef<HTMLCanvasElement[]>([]);
  const prepTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audioPeaksReqIdRef = useRef(0);
  const videoPlayPendingRef = useRef(false);
  const audioPlayPendingRef = useRef(false);
  const manualSeekSignalRef = useRef(0);
  const isMountedRef = useRef(true);
  const { replaceUrl, revokeUrl } = useTrackedObjectUrls();

  /* ---- undo / redo ---- */
  const { pushState, undo, redo, canUndo, canRedo, clearHistory } = useUndoHistory();

  const snapshotState = useCallback(
    (): UndoableState => ({
      videoClips,
      audioClips,
      selection,
      cropPreset,
      cropMode,
      rotation,
      flipH,
      flipV,
      brightness,
      contrast,
      saturation,
      filterPreset,
      textOverlay,
      textSize,
      textX,
      textY,
      textColor,
      textBg,
      playbackRate,
      volume,
      muted,
      audioFadeIn,
      audioFadeOut,
      keepOriginalAudio,
    }),
    [
      videoClips,
      audioClips,
      selection,
      cropPreset,
      cropMode,
      rotation,
      flipH,
      flipV,
      brightness,
      contrast,
      saturation,
      filterPreset,
      textOverlay,
      textSize,
      textX,
      textY,
      textColor,
      textBg,
      playbackRate,
      volume,
      muted,
      audioFadeIn,
      audioFadeOut,
      keepOriginalAudio,
    ],
  );

  const applyState = useCallback((s: UndoableState) => {
    setVideoClips(s.videoClips);
    setAudioClips(s.audioClips);
    setSelection(s.selection);
    setCropPreset(s.cropPreset);
    setCropMode(s.cropMode);
    setRotation(s.rotation);
    setFlipH(s.flipH);
    setFlipV(s.flipV);
    setBrightness(s.brightness);
    setContrast(s.contrast);
    setSaturation(s.saturation);
    setFilterPreset(s.filterPreset);
    setTextOverlay(s.textOverlay);
    setTextSize(s.textSize);
    setTextX(s.textX);
    setTextY(s.textY);
    setTextColor(s.textColor);
    setTextBg(s.textBg);
    setPlaybackRate(s.playbackRate);
    setVolume(s.volume);
    setMuted(s.muted);
    setAudioFadeIn(s.audioFadeIn);
    setAudioFadeOut(s.audioFadeOut);
    setKeepOriginalAudio(s.keepOriginalAudio);
  }, []);

  const commit = useCallback(
    (action: () => void) => {
      pushState(snapshotState());
      action();
    },
    [pushState, snapshotState],
  );

  const sliderSnapshotRef = useRef<UndoableState | null>(null);
  const commitSlider = useCallback(
    (action: () => void) => {
      if (!sliderSnapshotRef.current) {
        sliderSnapshotRef.current = snapshotState();
      }
      action();
      if (sliderCommitTimer.current) clearTimeout(sliderCommitTimer.current);
      sliderCommitTimer.current = setTimeout(() => {
        if (sliderSnapshotRef.current) {
          pushState(sliderSnapshotRef.current);
          sliderSnapshotRef.current = null;
        }
      }, 600);
    },
    [pushState, snapshotState],
  );

  const handleUndo = useCallback(() => {
    const prev = undo(snapshotState());
    if (prev) applyState(prev);
  }, [applyState, snapshotState, undo]);

  const handleRedo = useCallback(() => {
    const next = redo(snapshotState());
    if (next) applyState(next);
  }, [applyState, snapshotState, redo]);

  /* ---- derived ---- */
  const videoSegments = useMemo(() => enrichClips(videoClips), [videoClips]);
  const audioSegments = useMemo(() => enrichClips(audioClips), [audioClips]);

  const selectedClip = useMemo(() => {
    if (!selection) return null;
    const clips = selection.track === "video" ? videoSegments : audioSegments;
    return clips.find((c) => c.id === selection.id) ?? null;
  }, [audioSegments, selection, videoSegments]);

  const totalDuration = useMemo(() => {
    const ve = videoSegments[videoSegments.length - 1]?.timelineEnd ?? 0;
    const ae = audioSegments[audioSegments.length - 1]?.timelineEnd ?? 0;
    const clipMax = Math.max(ve, ae);
    if (clipMax > 0) return Math.max(clipMax, 0.1);
    return Math.max(videoDuration, audioDuration, 1);
  }, [audioDuration, audioSegments, videoDuration, videoSegments]);

  const previewFilter = useMemo(() => {
    if (
      brightness === 100 &&
      contrast === 100 &&
      saturation === 100 &&
      filterPreset === "none"
    ) {
      return "none";
    }
    const p: string[] = [];
    if (brightness !== 100) p.push(`brightness(${brightness}%)`);
    if (contrast !== 100) p.push(`contrast(${contrast}%)`);
    if (saturation !== 100) p.push(`saturate(${saturation}%)`);
    if (filterPreset === "grayscale") p.push("grayscale(100%)");
    if (filterPreset === "sepia") p.push("sepia(100%)");
    if (filterPreset === "vintage") {
      p.push("sepia(35%)", "contrast(110%)", "saturate(85%)", "hue-rotate(-8deg)");
    }
    if (filterPreset === "warm") {
      p.push("sepia(22%)", "saturate(115%)", "brightness(103%)");
    }
    if (filterPreset === "cool") {
      p.push("hue-rotate(14deg)", "saturate(95%)", "contrast(105%)");
    }
    if (filterPreset === "dramatic") {
      p.push("contrast(135%)", "saturate(85%)", "brightness(96%)");
    }
    return p.length > 0 ? p.join(" ") : "none";
  }, [brightness, contrast, saturation, filterPreset]);

  const [canTrimDuringPlay, setCanTrimDuringPlay] = useState(false);
  const selectedClipRef = useRef<EnrichedClip | null>(null);
  const canTrimDuringPlayRef = useRef(false);

  const canTrimStart = isPlaying
    ? canTrimDuringPlay
    : Boolean(
        selectedClip &&
          currentTime > selectedClip.timelineStart + MIN_CLIP_DURATION &&
          currentTime < selectedClip.timelineEnd - MIN_CLIP_DURATION,
      );
  const canTrimEnd = canTrimStart;

  const clearPrepTimeout = useCallback(() => {
    if (prepTimeoutRef.current) {
      clearTimeout(prepTimeoutRef.current);
      prepTimeoutRef.current = null;
    }
  }, []);

  const skipPreparation = useCallback(() => {
    clearPrepTimeout();
    const ac = thumbAbortRef.current;
    thumbAbortRef.current = null;
    ac?.abort();
    setPrepProgress(100);
    setIsPreparingVideo(false);
  }, [clearPrepTimeout]);

  /* ---- media sync ---- */
  const syncMedia = useCallback(
    (t: number, tolerance = 0.005) => {
      seekMediaToTimelineTime(
        previewRef.current?.getElement() ?? null,
        videoSegments,
        t,
        tolerance,
      );
      seekMediaToTimelineTime(audioRef.current, audioSegments, t, tolerance);
    },
    [audioSegments, videoSegments],
  );

  const stopPlayback = useCallback(() => {
    setIsPlaying(false);
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const v = previewRef.current?.getElement();
    const a = audioRef.current;
    clearPendingSeek(v ?? null);
    clearPendingSeek(a);
    if (v) {
      v.pause();
      setRateIfChanged(v, playbackRateRef.current);
    }
    if (a) {
      a.pause();
      setRateIfChanged(a, playbackRateRef.current);
    }
  }, []);

  const seekTo = useCallback(
    (t: number) => {
      const clamped = clamp(t, 0, totalDuration);
      currentTimeRef.current = clamped;
      timelineRef.current?.setPlayheadTime(clamped);
      if (isPlaying) {
        if (timecodeRef.current) {
          timecodeRef.current.textContent = formatTimeHundredths(clamped);
        }
        manualSeekSignalRef.current += 1;
        const baseRate = playbackRateRef.current;
        const v = previewRef.current?.getElement();
        if (v) {
          setRateIfChanged(v, baseRate);
          const vClip = getPlaybackClipAtTime(videoSegRef.current, clamped);
          if (vClip) {
            const targetSrc = vClip.sourceStart + (clamped - vClip.timelineStart);
            seekDirect(v, targetSrc, 0.02);
          } else {
            v.pause();
          }
        }
        const a = audioRef.current;
        if (a) {
          setRateIfChanged(a, baseRate);
          const aClip = getPlaybackClipAtTime(audioSegRef.current, clamped);
          if (aClip && !mutedRef.current) {
            const targetSrc = aClip.sourceStart + (clamped - aClip.timelineStart);
            seekDirect(a, targetSrc, 0.02);
          } else {
            a.pause();
          }
        }
        return;
      }
      setCurrentTime(clamped);
      syncMedia(clamped, 0.005);
    },
    [isPlaying, syncMedia, totalDuration],
  );

  /* ---- handlers ---- */
  const handleVideoFile = useCallback(
    (file: File) => {
      clearPrepTimeout();
      const prevAc = thumbAbortRef.current;
      thumbAbortRef.current = null;
      prevAc?.abort();

      releaseThumbnails(thumbnailsRef.current);
      thumbnailsRef.current = [];
      setThumbnails([]);
      setZoom(1);
      setIsPreparingVideo(true);
      setPrepProgress(15);
      setPrepStatus("Loading video metadata...");
      setVideoFile(file);
      setVideoSrc(replaceUrl("video", URL.createObjectURL(file)));
      currentTimeRef.current = 0;
      setCurrentTime(0);
      setSelection(null);
      setIsPlaying(false);
      clearHistory();

      // Ensure the overlay never blocks the editor if metadata stalls or fails
      prepTimeoutRef.current = setTimeout(() => {
        setIsPreparingVideo(false);
      }, 5000);
    },
    [clearHistory, clearPrepTimeout, replaceUrl],
  );

  const handleAudioFile = useCallback(
    async (file: File) => {
      const reqId = ++audioPeaksReqIdRef.current;
      setAudioPeaks([]);
      setAudioFile(file);
      setAudioSrc(replaceUrl("audio", URL.createObjectURL(file)));
      setSelection(null);
      const peaks = await buildAudioPeaks(file);
      if (audioPeaksReqIdRef.current === reqId && isMountedRef.current) {
        setAudioPeaks(peaks);
      }
    },
    [replaceUrl],
  );

  const handleFiles = useCallback(
    (files: FileList | File[] | null) => {
      if (!files?.length) return;
      const f = files[0];
      const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
      if (f.type.startsWith("video/") || ["mp4", "webm", "mov", "mkv", "avi", "m4v"].includes(ext)) {
        handleVideoFile(f);
      } else if (f.type.startsWith("audio/") || ["mp3", "wav", "ogg", "m4a", "flac", "aac"].includes(ext)) {
        void handleAudioFile(f);
      }
    },
    [handleAudioFile, handleVideoFile],
  );

  useHandoffFiles((files) => {
    handleFiles(files);
  });

  const togglePlayback = useCallback(() => {
    if (!videoSrc && !audioSrc) return;
    if (isPlaying) {
      setCurrentTime(currentTimeRef.current);
      stopPlayback();
      return;
    }
    // Restart from 0 if already at the end
    const startAt = currentTimeRef.current >= totalDuration - 0.05 ? 0 : currentTimeRef.current;
    currentTimeRef.current = startAt;
    setCurrentTime(startAt);
    playTimelineStart.current = startAt;
    setIsPlaying(true);
  }, [audioSrc, isPlaying, stopPlayback, totalDuration, videoSrc]);

  const toggleFullscreen = useCallback(async () => {
    const shell = editorShellRef.current;
    if (!shell) return;
    try {
      if (document.fullscreenElement === shell) {
        await document.exitFullscreen();
      } else {
        await shell.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial
    }
  }, []);

  const splitSelected = useCallback(() => {
    if (!selection) return;
    const t = currentTimeRef.current;
    const segs = selection.track === "video" ? videoSegments : audioSegments;
    const clip = segs.find((c) => c.id === selection.id);
    if (!clip) return;
    if (
      t <= clip.timelineStart + MIN_CLIP_DURATION ||
      t >= clip.timelineEnd - MIN_CLIP_DURATION
    ) {
      return;
    }

    commit(() => {
      const splitSrc = clip.sourceStart + (t - clip.timelineStart);
      const newClip: Clip = {
        id: clipIdRef.current++,
        sourceStart: splitSrc,
        sourceEnd: clip.sourceEnd,
        timelineStart: t,
      };
      const updater = (items: Clip[]) =>
        items.flatMap((i) => (i.id !== clip.id ? [i] : [{ ...i, sourceEnd: splitSrc }, newClip]));

      if (selection.track === "video") setVideoClips(updater);
      else setAudioClips(updater);
      setSelection({ track: selection.track, id: newClip.id });
    });
  }, [audioSegments, commit, selection, videoSegments]);

  const trimStartToPlayhead = useCallback(() => {
    if (!selection || !selectedClip) return;
    const t = currentTimeRef.current;
    if (
      t <= selectedClip.timelineStart + MIN_CLIP_DURATION ||
      t >= selectedClip.timelineEnd - MIN_CLIP_DURATION
    ) {
      return;
    }

    commit(() => {
      const trimDelta = t - selectedClip.timelineStart;
      if (selection.track === "video") {
        const repackedStart = selectedClip.timelineStart;
        setVideoClips((items) => {
          const sorted = [...items].sort((a, b) => a.timelineStart - b.timelineStart);
          let repackedCursor = 0;
          return sorted.map((clip) => {
            const updated =
              clip.id === selectedClip.id
                ? { ...clip, sourceStart: clip.sourceStart + trimDelta }
                : clip;
            const dur = updated.sourceEnd - updated.sourceStart;
            const repacked = { ...updated, timelineStart: repackedCursor };
            repackedCursor += dur;
            return repacked;
          });
        });
        currentTimeRef.current = repackedStart;
        setCurrentTime(repackedStart);
      } else {
        setAudioClips((items) =>
          items.map((clip) =>
            clip.id === selectedClip.id
              ? { ...clip, timelineStart: t, sourceStart: clip.sourceStart + trimDelta }
              : clip,
          ),
        );
      }
    });
  }, [commit, selectedClip, selection]);

  const trimEndToPlayhead = useCallback(() => {
    if (!selection || !selectedClip) return;
    const t = currentTimeRef.current;
    if (
      t <= selectedClip.timelineStart + MIN_CLIP_DURATION ||
      t >= selectedClip.timelineEnd - MIN_CLIP_DURATION
    ) {
      return;
    }

    commit(() => {
      const nextSourceEnd = selectedClip.sourceStart + (t - selectedClip.timelineStart);
      if (selection.track === "video") {
        setVideoClips((items) => {
          const sorted = [...items].sort((a, b) => a.timelineStart - b.timelineStart);
          let cursor = 0;
          return sorted.map((clip) => {
            const updated =
              clip.id === selectedClip.id ? { ...clip, sourceEnd: nextSourceEnd } : clip;
            const dur = updated.sourceEnd - updated.sourceStart;
            const repacked = { ...updated, timelineStart: cursor };
            cursor += dur;
            return repacked;
          });
        });
      } else {
        setAudioClips((items) =>
          items.map((clip) =>
            clip.id === selectedClip.id ? { ...clip, sourceEnd: nextSourceEnd } : clip,
          ),
        );
      }
    });
  }, [commit, selectedClip, selection]);

  const deleteSelected = useCallback(() => {
    if (!selection) return;

    commit(() => {
      const repack = (items: Clip[]): Clip[] => {
        const remaining = items
          .filter((i) => i.id !== selection.id)
          .sort((a, b) => a.timelineStart - b.timelineStart);
        let cursor = 0;
        return remaining.map((clip) => {
          const duration = clip.sourceEnd - clip.sourceStart;
          const repacked = { ...clip, timelineStart: cursor };
          cursor += duration;
          return repacked;
        });
      };

      if (selection.track === "video") setVideoClips(repack);
      else setAudioClips(repack);
      setSelection(null);
    });
  }, [commit, selection]);

  const clearAudio = useCallback(() => {
    stopPlayback();
    audioPeaksReqIdRef.current += 1;
    const el = audioRef.current;
    clearPendingSeek(el);
    if (el) {
      el.pause();
      el.removeAttribute("src");
      el.load();
    }
    setAudioDuration(0);
    setAudioClips([]);
    setAudioPeaks([]);
    setSelection((s) => (s?.track === "audio" ? null : s));
    revokeUrl("audio");
    setAudioFile(null);
    setAudioSrc("");
  }, [revokeUrl, stopPlayback]);

  const resetTransform = useCallback(() => {
    commit(() => {
      setCropPreset("free");
      setCropMode("letterbox");
      setRotation(0);
      setFlipH(false);
      setFlipV(false);
    });
  }, [commit]);

  const resetAudio = useCallback(() => {
    commit(() => {
      setPlaybackRate(1);
      setVolume(1);
      setMuted(false);
      setAudioFadeIn(0);
      setAudioFadeOut(0);
      setKeepOriginalAudio(true);
    });
  }, [commit]);

  const resetFilters = useCallback(() => {
    commit(() => {
      setFilterPreset("none");
      setBrightness(100);
      setContrast(100);
      setSaturation(100);
    });
  }, [commit]);

  const captureSnapshot = useCallback(() => {
    const vid = previewRef.current?.getElement();
    if (!vid || !vid.videoWidth || !vid.videoHeight) return;

    const r = ((rotation % 360) + 360) % 360;
    const isRotated90 = r === 90 || r === 270;
    const rotW = isRotated90 ? vid.videoHeight : vid.videoWidth;
    const rotH = isRotated90 ? vid.videoWidth : vid.videoHeight;

    let outW = rotW;
    let outH = rotH;
    if (cropPreset !== "free") {
      const ratios: Record<string, number> = { "16:9": 16 / 9, "1:1": 1, "9:16": 9 / 16 };
      const targetRatio = ratios[cropPreset] ?? rotW / rotH;
      if (rotW / rotH > targetRatio) {
        outH = rotH;
        outW = Math.round(outH * targetRatio);
      } else {
        outW = rotW;
        outH = Math.round(outW / targetRatio);
      }
    }

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, outW, outH);

    const scale =
      cropPreset !== "free" && cropMode === "crop"
        ? Math.max(outW / rotW, outH / rotH)
        : Math.min(outW / rotW, outH / rotH);

    ctx.save();
    ctx.filter = previewFilter;
    ctx.translate(outW / 2, outH / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(flipH ? -scale : scale, flipV ? -scale : scale);
    ctx.drawImage(vid, -vid.videoWidth / 2, -vid.videoHeight / 2, vid.videoWidth, vid.videoHeight);
    ctx.restore();

    if (textOverlay) {
      const fontPx = Math.max(12, Math.round(outH * (textSize / 500)));
      ctx.font = `900 ${fontPx}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const tx = (outW * textX) / 100;
      const ty = (outH * textY) / 100;
      const upper = textOverlay.toUpperCase();
      if (textBg) {
        const metrics = ctx.measureText(upper);
        const bw = metrics.width + 24;
        const bh = fontPx * 1.35;
        ctx.fillStyle = "rgba(0,0,0,0.68)";
        ctx.fillRect(tx - bw / 2, ty - bh / 2, bw, bh);
      } else {
        ctx.shadowColor = "rgba(0,0,0,0.8)";
        ctx.shadowBlur = 6;
        ctx.shadowOffsetY = 2;
      }
      ctx.fillStyle = textColor;
      ctx.fillText(upper, tx, ty);
    }

    canvas.toBlob((blob) => {
      canvas.width = 0;
      canvas.height = 0;
      if (blob) {
        const stamp = formatTimeTenths(currentTimeRef.current).replace(/[:.]/g, "-");
        triggerBlobDownload(blob, `snapshot-${stamp}.png`);
      }
    }, "image/png");
  }, [
    cropMode,
    cropPreset,
    flipH,
    flipV,
    previewFilter,
    rotation,
    textBg,
    textColor,
    textOverlay,
    textSize,
    textX,
    textY,
  ]);

  /* ---- playback loop (60fps imperative canvas + 15fps React state sync) ---- */
  const videoSegRef = useRef(videoSegments);
  const audioSegRef = useRef(audioSegments);
  const mutedRef = useRef(muted);
  const volumeRef = useRef(volume);
  const playbackRateRef = useRef(playbackRate);
  const totalDurationRef = useRef(totalDuration);
  const isLoopingRef = useRef(isLooping);
  const audioSrcRef = useRef(audioSrc);
  const keepOriginalAudioRef = useRef(keepOriginalAudio);
  const fadeInRef = useRef(audioFadeIn);
  const fadeOutRef = useRef(audioFadeOut);

  videoSegRef.current = videoSegments;
  audioSegRef.current = audioSegments;
  mutedRef.current = muted;
  volumeRef.current = volume;
  playbackRateRef.current = playbackRate;
  totalDurationRef.current = totalDuration;
  isLoopingRef.current = isLooping;
  audioSrcRef.current = audioSrc;
  keepOriginalAudioRef.current = keepOriginalAudio;
  fadeInRef.current = audioFadeIn;
  fadeOutRef.current = audioFadeOut;
  thumbnailsRef.current = thumbnails;
  selectedClipRef.current = selectedClip;
  canTrimDuringPlayRef.current = canTrimDuringPlay;

  useEffect(() => {
    if (!isPlaying) return;

    let cancelled = false;
    let initTimer: ReturnType<typeof setTimeout> | null = null;
    const cleanups: Array<() => void> = [];

    const startAt = playTimelineStart.current;
    const baseRateInit = playbackRateRef.current;
    const startDur = totalDurationRef.current;
    const startEnvGain = getAudioEnvelopeGain(
      startAt,
      startDur,
      volumeRef.current,
      mutedRef.current,
      fadeInRef.current,
      fadeOutRef.current,
    );

    const initVideo = previewRef.current?.getElement() ?? null;
    const initAudio = audioRef.current;

    clearPendingSeek(initVideo);
    clearPendingSeek(initAudio);

    const startVideoClip = getPlaybackClipAtTime(videoSegRef.current, startAt);
    const startAudioClip = getPlaybackClipAtTime(audioSegRef.current, startAt);

    if (initVideo) {
      setRateIfChanged(initVideo, baseRateInit);
      const hasCustom = Boolean(audioSrcRef.current && audioSegRef.current.length > 0);
      const muteVideoAudio = mutedRef.current || (hasCustom && !keepOriginalAudioRef.current);
      applyAudioProps(initVideo, muteVideoAudio, startEnvGain);
      if (startVideoClip) {
        seekDirect(
          initVideo,
          startVideoClip.sourceStart + (startAt - startVideoClip.timelineStart),
          0.02,
        );
      } else {
        initVideo.pause();
      }
    }

    if (initAudio) {
      setRateIfChanged(initAudio, baseRateInit);
      applyAudioProps(initAudio, mutedRef.current, startEnvGain);
      if (startAudioClip && !mutedRef.current) {
        seekDirect(
          initAudio,
          startAudioClip.sourceStart + (startAt - startAudioClip.timelineStart),
          0.02,
        );
      } else {
        initAudio.pause();
      }
    }

    const startSelClip = selectedClipRef.current;
    const initialCanTrim = Boolean(
      startSelClip &&
        startAt > startSelClip.timelineStart + MIN_CLIP_DURATION &&
        startAt < startSelClip.timelineEnd - MIN_CLIP_DURATION,
    );
    if (initialCanTrim !== canTrimDuringPlayRef.current) {
      canTrimDuringPlayRef.current = initialCanTrim;
      setCanTrimDuringPlay(initialCanTrim);
    }

    let lastTickNow = performance.now();
    let lastTimecodeUpdate = 0;
    let lastVideoClipId: number | null = startVideoClip?.id ?? null;
    let lastAudioClipId: number | null = startAudioClip?.id ?? null;
    let lastVideoHardSeekAt = 0;
    let lastAudioHardSeekAt = 0;
    let seenSeekSignal = manualSeekSignalRef.current;

    const syncSlaveTrack = (
      el: HTMLMediaElement,
      clip: EnrichedClip | null,
      isMaster: boolean,
      allowed: boolean,
      skipSlaveSyncWhileHidden: boolean,
      next: number,
      baseRate: number,
      now: number,
      pendingRef: { current: boolean },
      lastClipId: number | null,
      lastHardSeekAt: number,
    ): { lastClipId: number | null; lastHardSeekAt: number } => {
      if (!clip || !allowed) {
        if (!el.paused) el.pause();
        return { lastClipId: null, lastHardSeekAt };
      }

      if (isMaster) {
        setRateIfChanged(el, baseRate);
        if (el.paused && !el.ended) {
          safePlay(el, pendingRef);
        }
        return { lastClipId: clip.id, lastHardSeekAt };
      }

      if (skipSlaveSyncWhileHidden) {
        return { lastClipId: clip.id, lastHardSeekAt };
      }

      if (el.seeking) {
        return { lastClipId, lastHardSeekAt };
      }

      const expectedSrc = clip.sourceStart + (next - clip.timelineStart);

      if (lastClipId !== clip.id) {
        if (Math.abs(el.currentTime - expectedSrc) > 0.06) {
          setRateIfChanged(el, baseRate);
          seekDirect(el, expectedSrc, 0.06);
          return { lastClipId: clip.id, lastHardSeekAt: now };
        }
        setRateIfChanged(el, baseRate);
        if (el.paused) safePlay(el, pendingRef);
        return { lastClipId: clip.id, lastHardSeekAt };
      }

      if (el.paused) {
        if (Math.abs(el.currentTime - expectedSrc) > 0.08 && now - lastHardSeekAt > 250) {
          setRateIfChanged(el, baseRate);
          seekDirect(el, expectedSrc, 0.08);
          return { lastClipId: clip.id, lastHardSeekAt: now };
        }
        setRateIfChanged(el, baseRate);
        safePlay(el, pendingRef);
        return { lastClipId: clip.id, lastHardSeekAt };
      }

      const drift = expectedSrc - el.currentTime;
      const absDrift = Math.abs(drift);

      if (absDrift <= 0.05) {
        // Tier 1: Deadband — keep nominal speed
        setRateIfChanged(el, baseRate);
      } else if (absDrift <= 0.4) {
        // Tier 2: Soft playbackRate nudge for smooth catch-up without decoder seek stalls
        const nudge = clamp(drift * 0.6, -0.08, 0.08);
        setRateIfChanged(el, clamp(baseRate + nudge, 0.25, 2));
      } else if (now - lastHardSeekAt >= 750) {
        // Tier 3: Cooldown-gated hard seek for large drift (>400ms)
        setRateIfChanged(el, baseRate);
        seekDirect(el, expectedSrc, 0.05);
        return { lastClipId: clip.id, lastHardSeekAt: now };
      }

      return { lastClipId: clip.id, lastHardSeekAt };
    };

    const tick = (now: number) => {
      if (cancelled) return;

      if (manualSeekSignalRef.current !== seenSeekSignal) {
        seenSeekSignal = manualSeekSignalRef.current;
        lastVideoClipId = null;
        lastAudioClipId = null;
        lastVideoHardSeekAt = 0;
        lastAudioHardSeekAt = 0;
        lastTickNow = now;
      }

      const dt = Math.min(Math.max((now - lastTickNow) / 1000, 0), 0.1);
      lastTickNow = now;

      const baseRate = playbackRateRef.current;
      const dur = totalDurationRef.current;
      const cur = currentTimeRef.current;
      const v = previewRef.current?.getElement() ?? null;
      const a = audioRef.current;
      const vClipCur = getPlaybackClipAtTime(videoSegRef.current, cur);
      const aClipCur = getPlaybackClipAtTime(audioSegRef.current, cur);

      const audioCanBeMaster = Boolean(
        a &&
          aClipCur &&
          !mutedRef.current &&
          !a.paused &&
          !a.seeking &&
          !a.ended &&
          a.readyState >= 2,
      );
      const videoCanBeMaster = Boolean(
        v &&
          vClipCur &&
          !v.paused &&
          !v.seeking &&
          !v.ended &&
          v.readyState >= 2,
      );

      let master: "audio" | "video" | "wall" = "wall";
      let next = cur;

      if (audioCanBeMaster && a && aClipCur) {
        master = "audio";
        if (a.currentTime >= aClipCur.sourceEnd - 0.015) {
          next = aClipCur.timelineEnd;
        } else {
          next = aClipCur.timelineStart + (a.currentTime - aClipCur.sourceStart);
        }
      } else if (videoCanBeMaster && v && vClipCur) {
        master = "video";
        if (v.currentTime >= vClipCur.sourceEnd - 0.015) {
          next = vClipCur.timelineEnd;
        } else {
          next = vClipCur.timelineStart + (v.currentTime - vClipCur.sourceStart);
        }
      } else if (a && aClipCur && !mutedRef.current && a.ended) {
        next = aClipCur.timelineEnd;
      } else if (v && vClipCur && v.ended) {
        next = vClipCur.timelineEnd;
      } else {
        const isWaitingForMedia = Boolean(
          (a &&
            aClipCur &&
            !mutedRef.current &&
            (a.seeking || a.readyState < 3 || audioPlayPendingRef.current)) ||
            (v &&
              vClipCur &&
              (v.seeking || v.readyState < 3 || videoPlayPendingRef.current)),
        );
        if (!isWaitingForMedia) {
          next = cur + dt * baseRate;
        }
      }

      next = clamp(next, 0, dur);

      if (next >= dur - 0.01) {
        if (isLoopingRef.current) {
          next = 0;
          currentTimeRef.current = 0;
          lastVideoClipId = null;
          lastAudioClipId = null;
          lastVideoHardSeekAt = 0;
          lastAudioHardSeekAt = 0;
          if (v) {
            setRateIfChanged(v, baseRate);
            const vLoopClip = getPlaybackClipAtTime(videoSegRef.current, 0);
            if (vLoopClip) {
              seekDirect(v, vLoopClip.sourceStart, 0.02);
              safePlay(v, videoPlayPendingRef);
            }
          }
          if (a) {
            setRateIfChanged(a, baseRate);
            const aLoopClip = getPlaybackClipAtTime(audioSegRef.current, 0);
            if (aLoopClip && !mutedRef.current) {
              seekDirect(a, aLoopClip.sourceStart, 0.02);
              safePlay(a, audioPlayPendingRef);
            }
          }
        } else {
          currentTimeRef.current = dur;
          timelineRef.current?.setPlayheadTime(dur);
          if (timecodeRef.current) {
            timecodeRef.current.textContent = formatTimeHundredths(dur);
          }
          setCurrentTime(dur);
          stopPlayback();
          return;
        }
      }

      currentTimeRef.current = next;
      timelineRef.current?.setPlayheadTime(next);
      if (now - lastTimecodeUpdate >= 66) {
        lastTimecodeUpdate = now;
        if (timecodeRef.current) {
          timecodeRef.current.textContent = formatTimeHundredths(next);
        }
      }

      const selClip = selectedClipRef.current;
      const nextCanTrim = Boolean(
        selClip &&
          next > selClip.timelineStart + MIN_CLIP_DURATION &&
          next < selClip.timelineEnd - MIN_CLIP_DURATION,
      );
      if (nextCanTrim !== canTrimDuringPlayRef.current) {
        canTrimDuringPlayRef.current = nextCanTrim;
        setCanTrimDuringPlay(nextCanTrim);
      }

      const envGain = getAudioEnvelopeGain(
        next,
        dur,
        volumeRef.current,
        mutedRef.current,
        fadeInRef.current,
        fadeOutRef.current,
      );

      const vClipNext = getPlaybackClipAtTime(videoSegRef.current, next);
      const aClipNext = getPlaybackClipAtTime(audioSegRef.current, next);

      if (v) {
        const hasCustom = Boolean(audioSrcRef.current && audioSegRef.current.length > 0);
        const muteVideoAudio = mutedRef.current || (hasCustom && !keepOriginalAudioRef.current);
        applyAudioProps(v, muteVideoAudio, envGain);
        const res = syncSlaveTrack(
          v,
          vClipNext,
          master === "video",
          true,
          document.hidden,
          next,
          baseRate,
          now,
          videoPlayPendingRef,
          lastVideoClipId,
          lastVideoHardSeekAt,
        );
        lastVideoClipId = res.lastClipId;
        lastVideoHardSeekAt = res.lastHardSeekAt;
      }

      if (a) {
        applyAudioProps(a, mutedRef.current, envGain);
        const res = syncSlaveTrack(
          a,
          aClipNext,
          master === "audio",
          !mutedRef.current,
          false,
          next,
          baseRate,
          now,
          audioPlayPendingRef,
          lastAudioClipId,
          lastAudioHardSeekAt,
        );
        lastAudioClipId = res.lastClipId;
        lastAudioHardSeekAt = res.lastHardSeekAt;
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    const onVisibilityChange = () => {
      if (!document.hidden) {
        lastTickNow = performance.now();
        lastVideoHardSeekAt = 0;
        lastAudioHardSeekAt = 0;
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    let started = false;
    const beginPlayback = () => {
      if (cancelled || started) return;
      started = true;
      if (initTimer) {
        clearTimeout(initTimer);
        initTimer = null;
      }
      const vNow = previewRef.current?.getElement() ?? null;
      const aNow = audioRef.current;
      if (vNow && getPlaybackClipAtTime(videoSegRef.current, currentTimeRef.current)) {
        safePlay(vNow, videoPlayPendingRef);
      }
      if (
        aNow &&
        getPlaybackClipAtTime(audioSegRef.current, currentTimeRef.current) &&
        !mutedRef.current
      ) {
        safePlay(aNow, audioPlayPendingRef);
      }
      lastTickNow = performance.now();
      rafRef.current = requestAnimationFrame(tick);
    };

    const waitingEls: HTMLMediaElement[] = [];
    if (initVideo && startVideoClip && initVideo.seeking) waitingEls.push(initVideo);
    if (initAudio && startAudioClip && !mutedRef.current && initAudio.seeking) {
      waitingEls.push(initAudio);
    }

    if (waitingEls.length === 0) {
      beginPlayback();
    } else {
      let remaining = waitingEls.length;
      for (const el of waitingEls) {
        const onSeeked = () => {
          remaining -= 1;
          if (remaining <= 0) beginPlayback();
        };
        el.addEventListener("seeked", onSeeked, { once: true });
        cleanups.push(() => el.removeEventListener("seeked", onSeeked));
      }
      initTimer = setTimeout(beginPlayback, 350);
    }

    return () => {
      cancelled = true;
      if (initTimer) {
        clearTimeout(initTimer);
        initTimer = null;
      }
      for (const fn of cleanups) fn();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      clearPendingSeek(initVideo);
      clearPendingSeek(initAudio);
      if (initVideo) {
        setRateIfChanged(initVideo, playbackRateRef.current);
        initVideo.pause();
      }
      if (initAudio) {
        setRateIfChanged(initAudio, playbackRateRef.current);
        initAudio.pause();
      }
      if (isMountedRef.current) {
        setCurrentTime(currentTimeRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying]);

  // When not playing, sync media position and audio state
  useEffect(() => {
    if (isPlaying) return;
    currentTimeRef.current = currentTime;
    syncMedia(currentTime, 0.005);
  }, [currentTime, isPlaying, syncMedia]);

  /* ---- side effects ---- */
  useEffect(() => {
    const vid = previewRef.current?.getElement();
    if (vid) {
      vid.playbackRate = playbackRate;
      const hasCustom = Boolean(audioSrc && audioSegments.length > 0);
      vid.muted = muted || (hasCustom && !keepOriginalAudio);
      vid.volume = volume;
    }
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
      audioRef.current.volume = volume;
      audioRef.current.muted = muted;
    }
  }, [audioSegments.length, audioSrc, keepOriginalAudio, muted, playbackRate, volume]);

  // Listen to fullscreenchange so state stays synced if user exits via Esc
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === editorShellRef.current);
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Clean up thumbnail abort controller, canvases, pending seeks & preparation timer on unmount
  useEffect(() => {
    isMountedRef.current = true;
    const preview = previewRef.current;
    const audio = audioRef.current;
    return () => {
      isMountedRef.current = false;
      clearPrepTimeout();
      thumbAbortRef.current?.abort();
      releaseThumbnails(thumbnailsRef.current);
      thumbnailsRef.current = [];
      clearPendingSeek(preview?.getElement() ?? null);
      clearPendingSeek(audio);
    };
  }, [clearPrepTimeout]);

  /* ---- keyboard shortcuts ---- */
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (document.querySelector("dialog[open]")) return;

      // Undo: Ctrl+Z / Cmd+Z
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      // Redo: Ctrl+Shift+Z / Cmd+Shift+Z / Ctrl+Y / Cmd+Y
      if (
        (e.ctrlKey || e.metaKey) &&
        ((e.key.toLowerCase() === "z" && e.shiftKey) || e.key.toLowerCase() === "y")
      ) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      switch (e.key) {
        case "Delete":
        case "Backspace":
          if (selection) {
            e.preventDefault();
            deleteSelected();
          }
          break;
        case "ArrowLeft":
          e.preventDefault();
          seekTo(currentTimeRef.current - (e.shiftKey ? 1 / 30 : 1));
          break;
        case "ArrowRight":
          e.preventDefault();
          seekTo(currentTimeRef.current + (e.shiftKey ? 1 / 30 : 1));
          break;
        case "Home":
          e.preventDefault();
          seekTo(0);
          break;
        case "End":
          e.preventDefault();
          seekTo(totalDuration);
          break;
        case " ":
          e.preventDefault();
          togglePlayback();
          break;
        case "s":
        case "S":
          if (selection) {
            e.preventDefault();
            splitSelected();
          }
          break;
        case "[":
        case "i":
        case "I":
          if (canTrimStart) {
            e.preventDefault();
            trimStartToPlayhead();
          }
          break;
        case "]":
        case "o":
        case "O":
          if (canTrimEnd) {
            e.preventDefault();
            trimEndToPlayhead();
          }
          break;
        case "f":
        case "F":
          e.preventDefault();
          void toggleFullscreen();
          break;
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [
    canTrimEnd,
    canTrimStart,
    deleteSelected,
    handleRedo,
    handleUndo,
    seekTo,
    selection,
    splitSelected,
    toggleFullscreen,
    togglePlayback,
    totalDuration,
    trimEndToPlayhead,
    trimStartToPlayhead,
  ]);

  /* ---- drag undo helpers ---- */
  const dragSnapshotRef = useRef<UndoableState | null>(null);
  const handleDragSnapshotStart = useCallback(() => {
    dragSnapshotRef.current = snapshotState();
  }, [snapshotState]);
  const handleDragSnapshotEnd = useCallback(() => {
    if (dragSnapshotRef.current) {
      pushState(dragSnapshotRef.current);
      dragSnapshotRef.current = null;
    }
  }, [pushState]);

  const onVideoLoaded = useCallback(
    ({ duration, width, height }: { duration: number; width: number; height: number }) => {
      clearPrepTimeout();
      setVideoDuration(duration);
      setVideoDimensions({ width, height });
      const id = clipIdRef.current++;
      setVideoClips([{ id, sourceStart: 0, sourceEnd: duration, timelineStart: 0 }]);
      setSelection({ track: "video", id });

      const prevAc = thumbAbortRef.current;
      thumbAbortRef.current = null;
      prevAc?.abort();

      const ac = new AbortController();
      thumbAbortRef.current = ac;
      setIsPreparingVideo(true);
      setPrepProgress(35);
      setPrepStatus("Preparing timeline previews...");

      // Cap thumbnail pre-generation so long videos never stall editing
      prepTimeoutRef.current = setTimeout(() => {
        ac.abort();
      }, 1800);

      void extractVideoThumbnails(videoSrc, duration, ac.signal, 8, (done, total) => {
        if (thumbAbortRef.current !== ac) return;
        setPrepProgress(35 + Math.round((done / total) * 60));
      })
        .then((frames) => {
          if (thumbAbortRef.current === ac && frames.length > 0) {
            releaseThumbnails(thumbnailsRef.current);
            thumbnailsRef.current = frames;
            setThumbnails(frames);
          } else if (frames.length > 0) {
            releaseThumbnails(frames);
          }
        })
        .finally(() => {
          if (thumbAbortRef.current === ac) {
            clearPrepTimeout();
            thumbAbortRef.current = null;
            setPrepProgress(100);
            setIsPreparingVideo(false);
          }
        });
    },
    [clearPrepTimeout, videoSrc],
  );

  const onAudioLoaded = useCallback(() => {
    const el = audioRef.current;
    if (!el || !Number.isFinite(el.duration)) return;
    const dur = el.duration;
    setAudioDuration(dur);
    const id = clipIdRef.current++;
    setAudioClips([{ id, sourceStart: 0, sourceEnd: dur, timelineStart: 0 }]);
    setSelection({ track: "audio", id });
  }, []);

  const handleTextPositionChange = useCallback((x: number, y: number) => {
    setTextX(x);
    setTextY(y);
  }, []);

  const handleTimelineTimeChange = useCallback((t: number) => {
    currentTimeRef.current = t;
    setCurrentTime(t);
  }, []);

  const handleUploadAudioClick = useCallback(() => {
    audioInputRef.current?.click();
  }, []);

  /* ---- selected clip info for ToolPanel ---- */
  const selectedClipInfo = useMemo(
    () =>
      selectedClip && selection
        ? {
            track: selection.track,
            timelineStart: formatTimeHundredths(selectedClip.timelineStart),
            timelineEnd: formatTimeHundredths(selectedClip.timelineEnd),
            sourceStart: formatTimeHundredths(selectedClip.sourceStart),
            sourceEnd: formatTimeHundredths(selectedClip.sourceEnd),
          }
        : null,
    [selectedClip, selection],
  );

  /* ---- render ---- */
  if (!videoSrc) {
    return (
      <div>
        <Dropzone onFiles={handleFiles} />
      </div>
    );
  }

  return (
    <div
      ref={editorShellRef}
      className={
        isFullscreen
          ? "relative flex h-screen w-screen flex-col gap-3 overflow-hidden bg-[var(--bg-page)] p-3 sm:p-4"
          : "relative space-y-4"
      }
    >
      {isPreparingVideo && (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-0 z-40 flex items-center justify-center bg-[var(--bg-page)]/85 p-4 backdrop-blur-[2px]"
        >
          <div className="neo-panel w-full max-w-md space-y-4 bg-[var(--bg-panel)] p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-black uppercase tracking-wider text-[var(--text-main)]">
                  Preparing Video Workspace
                </h3>
                <p className="mt-1 text-xs font-bold text-[var(--text-main)]/70">{prepStatus}</p>
              </div>
              <span className="border-2 border-[var(--border-main)] bg-[var(--accent)] px-2 py-0.5 font-mono text-xs font-black text-black">
                {prepProgress}%
              </span>
            </div>

            <div className="h-3 w-full overflow-hidden border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)]">
              <div
                className="h-full bg-[var(--accent)] transition-[width] duration-150"
                style={{ width: `${Math.min(100, Math.max(10, prepProgress))}%` }}
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-[11px] font-bold text-[var(--text-main)]/65">
                Auto-completes in under 2s for long videos
              </span>
              <button
                type="button"
                onClick={skipPreparation}
                className="neo-button bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-black uppercase tracking-wider"
              >
                Skip
              </button>
            </div>
          </div>
        </div>
      )}
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onClick={(e) => {
          (e.target as HTMLInputElement).value = "";
        }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleAudioFile(f);
        }}
      />

      {/* Top Studio Header Bar */}
      <div className="neo-panel flex shrink-0 flex-wrap items-center justify-between gap-3 bg-[var(--bg-panel)] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => videoInputRef.current?.click()}
            className="neo-button bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-black uppercase tracking-wider"
          >
            Replace Video
          </button>
          {videoDimensions.width > 0 && (
            <span className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-2.5 py-1 font-mono text-[11px] font-black text-[var(--text-main)]">
              {videoDimensions.width}×{videoDimensions.height} • {formatTimeTenths(totalDuration)}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleUndo}
            disabled={!canUndo}
            className="neo-button bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-black uppercase tracking-wider disabled:cursor-not-allowed disabled:opacity-40"
            title="Undo (Ctrl+Z)"
          >
            ↩ Undo
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!canRedo}
            className="neo-button bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-black uppercase tracking-wider disabled:cursor-not-allowed disabled:opacity-40"
            title="Redo (Ctrl+Shift+Z)"
          >
            ↪ Redo
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="neo-button bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-black uppercase tracking-wider"
            title="Toggle Editor Fullscreen (F)"
          >
            {isFullscreen ? "✕ Exit Fullscreen" : "⛶ Fullscreen"}
          </button>
          <ExportPanel
            videoSrc={videoSrc}
            videoFile={videoFile}
            audioSrc={audioSrc}
            audioFile={audioFile}
            videoSegments={videoSegments}
            audioSegments={audioSegments}
            brightness={brightness}
            contrast={contrast}
            saturation={saturation}
            filterPreset={filterPreset}
            cropPreset={cropPreset}
            cropMode={cropMode}
            rotation={rotation}
            flipH={flipH}
            flipV={flipV}
            textOverlay={textOverlay}
            textSize={textSize}
            textX={textX}
            textY={textY}
            textColor={textColor}
            textBg={textBg}
            playbackRate={playbackRate}
            volume={volume}
            muted={muted}
            keepOriginalAudio={keepOriginalAudio}
            audioFadeIn={audioFadeIn}
            audioFadeOut={audioFadeOut}
            videoDimensions={videoDimensions}
          />
        </div>
      </div>

      {/* Main Studio Workspace: Left Rail + Center Stage + Single Responsive Inspector */}
      <div
        className={`flex flex-col gap-4 lg:flex-row ${
          isFullscreen ? "min-h-0 flex-1 overflow-hidden" : ""
        }`}
      >
        {/* Tool Rail + Center Stage */}
        <div
          className={`flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:gap-4 ${
            isFullscreen ? "min-h-0" : ""
          }`}
        >
          <div className="shrink-0">
            <EditorToolbar activeTab={activeTab} onTabChange={setActiveTab} />
          </div>

          <div
            className={`flex min-w-0 flex-1 flex-col gap-3 ${
              isFullscreen ? "min-h-0" : ""
            }`}
          >
            <VideoPreview
              ref={previewRef}
              src={videoSrc}
              filter={previewFilter}
              rotation={rotation}
              flipH={flipH}
              flipV={flipV}
              cropPreset={cropPreset}
              cropMode={cropMode}
              textOverlay={textOverlay}
              textSize={textSize}
              textX={textX}
              textY={textY}
              textColor={textColor}
              textBg={textBg}
              isPlaying={isPlaying}
              isWorkspaceFullscreen={isFullscreen}
              onTogglePlay={togglePlayback}
              onTextPositionChange={handleTextPositionChange}
              onTextDragStart={handleDragSnapshotStart}
              onTextDragEnd={handleDragSnapshotEnd}
              onLoadedMetadata={onVideoLoaded}
            />

            {/* Dedicated Transport Bar */}
            <div className="neo-panel flex shrink-0 flex-wrap items-center justify-between gap-2 bg-[var(--bg-panel)] px-3 py-2">
              {/* Left: Volume & Speed */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => commit(() => setMuted((v) => !v))}
                  title={muted ? "Unmute" : "Mute"}
                  className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-1 text-xs font-black shadow-[2px_2px_0_0_var(--border-main)] hover:bg-[var(--accent)] hover:text-black"
                >
                  {muted ? "🔇" : "🔊"}
                </button>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.02"
                  value={muted ? 0 : volume}
                  aria-label="Preview volume"
                  onChange={(e) => {
                    const nextVol = Number(e.target.value);
                    commitSlider(() => {
                      if (muted && nextVol > 0) setMuted(false);
                      setVolume(nextVol);
                    });
                  }}
                  className="hidden w-16 accent-[var(--accent)] sm:block"
                />
                <span className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-2 py-0.5 font-mono text-[11px] font-black">
                  {playbackRate.toFixed(2)}x
                </span>
              </div>

              {/* Center: Transport Playback */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => seekTo(0)}
                  title="Jump to start (Home)"
                  aria-label="Jump to start"
                  className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-1 text-xs font-black shadow-[2px_2px_0_0_var(--border-main)] hover:bg-[var(--accent)] hover:text-black"
                >
                  ⏮
                </button>
                <button
                  type="button"
                  onClick={() => seekTo(currentTimeRef.current - 1 / 30)}
                  title="Previous frame (Shift+←)"
                  aria-label="Previous frame"
                  className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-1 text-xs font-black shadow-[2px_2px_0_0_var(--border-main)] hover:bg-[var(--accent)] hover:text-black"
                >
                  -1f
                </button>
                <button
                  type="button"
                  onClick={togglePlayback}
                  title="Play / Pause (Space)"
                  className="neo-button bg-[var(--accent)] px-4 py-1.5 text-xs font-black uppercase tracking-wider text-black"
                >
                  {isPlaying ? "⏸ Pause" : "▶ Play"}
                </button>
                <button
                  type="button"
                  onClick={() => seekTo(currentTimeRef.current + 1 / 30)}
                  title="Next frame (Shift+→)"
                  aria-label="Next frame"
                  className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-1 text-xs font-black shadow-[2px_2px_0_0_var(--border-main)] hover:bg-[var(--accent)] hover:text-black"
                >
                  +1f
                </button>
                <button
                  type="button"
                  onClick={() => seekTo(totalDuration)}
                  title="Jump to end (End)"
                  aria-label="Jump to end"
                  className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-1 text-xs font-black shadow-[2px_2px_0_0_var(--border-main)] hover:bg-[var(--accent)] hover:text-black"
                >
                  ⏭
                </button>
                <button
                  type="button"
                  onClick={() => setIsLooping((l) => !l)}
                  title="Toggle loop playback"
                  aria-pressed={isLooping}
                  className={`border-2 border-[var(--border-main)] px-2 py-1 text-xs font-black shadow-[2px_2px_0_0_var(--border-main)] ${
                    isLooping
                      ? "bg-[var(--accent)] text-black"
                      : "bg-[var(--bg-panel)]"
                  }`}
                >
                  🔁
                </button>
              </div>

              {/* Right: Timecode & Snapshot */}
              <div className="flex items-center gap-2">
                <span className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-2.5 py-1 font-mono text-xs font-black text-[var(--text-main)]">
                  <span ref={timecodeRef}>{formatTimeHundredths(currentTime)}</span> / {formatTimeHundredths(totalDuration)}
                </span>
                <button
                  type="button"
                  onClick={captureSnapshot}
                  title="Save current frame as PNG"
                  className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1 text-xs font-black uppercase tracking-wider shadow-[2px_2px_0_0_var(--border-main)] hover:bg-[var(--accent)] hover:text-black"
                >
                  📸 Snapshot
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Single Mounted Tool Panel (responsive desktop sidebar / mobile stacked card) */}
        <div className="w-full shrink-0 lg:w-64">
          <div
            className={`neo-panel bg-[var(--bg-panel)] p-4 ${
              isFullscreen ? "h-full overflow-y-auto" : "h-full"
            }`}
          >
            <ToolPanel
              activeTab={activeTab}
              selectedClipInfo={selectedClipInfo}
              onSplit={splitSelected}
              onTrimStartToPlayhead={trimStartToPlayhead}
              onTrimEndToPlayhead={trimEndToPlayhead}
              onDeleteSelected={deleteSelected}
              canTrimStart={canTrimStart}
              canTrimEnd={canTrimEnd}
              cropPreset={cropPreset}
              onCropPreset={(v) => commit(() => setCropPreset(v))}
              cropMode={cropMode}
              onCropMode={(v) => commit(() => setCropMode(v))}
              onRotate={(d) => commit(() => setRotation((v) => v + d))}
              onFlipH={() => commit(() => setFlipH((v) => !v))}
              onFlipV={() => commit(() => setFlipV((v) => !v))}
              onResetTransform={resetTransform}
              audioSrc={audioSrc}
              onUploadAudio={() => audioInputRef.current?.click()}
              onClearAudio={clearAudio}
              playbackRate={playbackRate}
              onPlaybackRate={(v) => commitSlider(() => setPlaybackRate(v))}
              volume={volume}
              onVolume={(v) => commitSlider(() => setVolume(v))}
              muted={muted}
              onToggleMute={() => commit(() => setMuted((v) => !v))}
              keepOriginalAudio={keepOriginalAudio}
              onToggleKeepOriginalAudio={() =>
                commit(() => setKeepOriginalAudio((v) => !v))
              }
              audioFadeIn={audioFadeIn}
              onAudioFadeIn={(v) => commitSlider(() => setAudioFadeIn(v))}
              audioFadeOut={audioFadeOut}
              onAudioFadeOut={(v) => commitSlider(() => setAudioFadeOut(v))}
              onResetAudio={resetAudio}
              filterPreset={filterPreset}
              onFilterPreset={(v) => commit(() => setFilterPreset(v))}
              brightness={brightness}
              onBrightness={(v) => commitSlider(() => setBrightness(v))}
              contrast={contrast}
              onContrast={(v) => commitSlider(() => setContrast(v))}
              saturation={saturation}
              onSaturation={(v) => commitSlider(() => setSaturation(v))}
              onResetFilters={resetFilters}
              textOverlay={textOverlay}
              onTextOverlay={(v) => commitSlider(() => setTextOverlay(v))}
              textSize={textSize}
              onTextSize={(v) => commitSlider(() => setTextSize(v))}
              textX={textX}
              onTextX={(v) => commitSlider(() => setTextX(v))}
              textY={textY}
              onTextY={(v) => commitSlider(() => setTextY(v))}
              textColor={textColor}
              onTextColor={(c) => commit(() => setTextColor(c))}
              textBg={textBg}
              onToggleTextBg={() => commit(() => setTextBg((b) => !b))}
              onClearText={() => commit(() => setTextOverlay(""))}
            />
          </div>
        </div>
      </div>

      {/* Bottom Timeline Dock (with attached Clip Actions & Zoom Controls) */}
      <TimelinePanel
        ref={timelineRef}
        videoSegments={videoSegments}
        audioSegments={audioSegments}
        audioPeaks={audioPeaks}
        videoDuration={videoDuration}
        audioDuration={audioDuration}
        totalDuration={totalDuration}
        videoTrackEnd={videoSegments[videoSegments.length - 1]?.timelineEnd ?? 0}
        currentTime={currentTime}
        zoom={zoom}
        selection={selection}
        audioSrc={audioSrc}
        canTrimStart={canTrimStart}
        canTrimEnd={canTrimEnd}
        thumbnails={thumbnails}
        onZoomChange={setZoom}
        onTimeChange={handleTimelineTimeChange}
        onSelectionChange={setSelection}
        onVideoClipsUpdate={setVideoClips}
        onAudioClipsUpdate={setAudioClips}
        onSplit={splitSelected}
        onTrimStartToPlayhead={trimStartToPlayhead}
        onTrimEndToPlayhead={trimEndToPlayhead}
        onDelete={deleteSelected}
        onUploadAudio={handleUploadAudioClick}
        onClearAudio={clearAudio}
        onStopPlayback={stopPlayback}
        onDragStart={handleDragSnapshotStart}
        onDragEnd={handleDragSnapshotEnd}
        containerWidth={containerWidth}
        onContainerResize={setContainerWidth}
      />

      {/* Hidden audio element — only render when we have a source */}
      {audioSrc ? (
        <audio
          ref={audioRef}
          src={audioSrc}
          preload="auto"
          className="hidden"
          onLoadedMetadata={onAudioLoaded}
        />
      ) : null}
    </div>
  );
}
