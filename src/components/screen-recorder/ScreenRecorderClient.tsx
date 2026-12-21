"use client";

import { useState, useCallback, useRef, useEffect, useSyncExternalStore } from "react";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import { useTrackedObjectUrls } from "@/hooks/useTrackedObjectUrls";
import { formatClockTime } from "@/lib/formatters";
import { triggerBlobDownload } from "@/lib/download";

type RecordingState = "idle" | "recording" | "paused" | "stopped";

interface BrowserCaptureController {
  setFocusBehavior(behavior: "focus-captured-surface" | "no-focus-change"): void;
}

interface ExtendedDisplayMediaOptions extends DisplayMediaStreamOptions {
  systemAudio?: "include" | "exclude";
  controller?: BrowserCaptureController;
}

interface DocumentPiPWindow extends Window {
  documentPictureInPicture?: {
    requestWindow(opts: { width: number; height: number }): Promise<Window>;
  };
}

const emptySubscribe = () => () => {};

export default function ScreenRecorderClient() {
  const [recordingState, setRecordingState] = useState<RecordingState>("idle");
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [systemAudioWarning, setSystemAudioWarning] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);

  // Options
  const [includeSystemAudio, setIncludeSystemAudio] = useState(true);
  const [includeMic, setIncludeMic] = useState(true);

  // Refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const livePreviewRef = useRef<HTMLVideoElement>(null);
  const pipWindowRef = useRef<Window | null>(null);
  const pipTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const elapsedRef = useRef(0);
  const recordingStateRef = useRef<RecordingState>("idle");
  const syncPipDomRef = useRef<(() => void) | null>(null);
  const [pipOpen, setPipOpen] = useState(false);

  const pipSupported = useSyncExternalStore(
    emptySubscribe,
    () => typeof window !== "undefined" && "documentPictureInPicture" in window,
    () => false
  );
  const { replaceUrl, revokeUrl } = useTrackedObjectUrls();

  useEffect(() => {
    elapsedRef.current = elapsed;
  }, [elapsed]);

  useEffect(() => {
    recordingStateRef.current = recordingState;
  }, [recordingState]);

  const pauseRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.pause();
      setRecordingState("paused");
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
  }, []);

  const resumeRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "paused") {
      mediaRecorderRef.current.resume();
      setRecordingState("recording");
      timerRef.current = setInterval(() => {
        setElapsed(prev => prev + 1);
      }, 1000);
    }
  }, []);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  }, []);

  // Keyboard shortcuts: Space = pause/resume, Escape = stop
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (recordingState === "recording" && e.code === "Space") {
        e.preventDefault();
        pauseRecording();
      } else if (recordingState === "paused" && e.code === "Space") {
        e.preventDefault();
        resumeRecording();
      } else if ((recordingState === "recording" || recordingState === "paused") && e.code === "Escape") {
        e.preventDefault();
        stopRecording();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [recordingState, pauseRecording, resumeRecording, stopRecording]);

  const closePipWindow = useCallback(() => {
    syncPipDomRef.current = null;
    if (pipTimerRef.current) {
      clearInterval(pipTimerRef.current);
      pipTimerRef.current = null;
    }
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.close();
    }
    pipWindowRef.current = null;
    setPipOpen(false);
  }, []);

  const stopAllStreams = useCallback(() => {
    screenStreamRef.current?.getTracks().forEach(t => t.stop());
    micStreamRef.current?.getTracks().forEach(t => t.stop());
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    screenStreamRef.current = null;
    micStreamRef.current = null;
    closePipWindow();
  }, [closePipWindow]);

  // Cleanup streams on unmount
  useEffect(() => {
    const pipWin = pipWindowRef.current;
    const timer = timerRef.current;
    return () => {
      stopAllStreams();
      if (timer) clearInterval(timer);
      if (pipWin) pipWin.close();
    };
  }, [stopAllStreams]);

  // Open Document Picture-in-Picture floating controls (requires transient user activation)
  const openPipControls = useCallback(async () => {
    const pipApi = (window as DocumentPiPWindow).documentPictureInPicture;
    if (!pipApi) return;
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      return;
    }

    try {
      const pipWin = await pipApi.requestWindow({
        width: 340,
        height: 100,
      });

      pipWindowRef.current = pipWin;
      setPipOpen(true);

      // Build the floating controls UI
      const doc = pipWin.document;
      doc.title = "nocaputils — Recording";

      // Inject styles
      const style = doc.createElement("style");
      style.textContent = `
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
          background: #111;
          color: #fff;
          display: flex;
          align-items: center;
          justify-content: center;
          height: 100vh;
          padding: 8px 12px;
          user-select: none;
          -webkit-app-region: drag;
        }
        .controls {
          display: flex;
          align-items: center;
          gap: 10px;
          -webkit-app-region: no-drag;
        }
        .rec-dot {
          width: 10px;
          height: 10px;
          border-radius: 50%;
          background: #E63946;
          animation: pulse 1.2s ease-in-out infinite;
        }
        .rec-dot.paused { background: #F77F00; animation: none; }
        @keyframes pulse {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.4; transform: scale(0.8); }
        }
        .timer {
          font-size: 20px;
          font-weight: 900;
          font-family: 'SF Mono', 'Cascadia Code', 'Fira Code', monospace;
          letter-spacing: 0.08em;
          min-width: 60px;
        }
        .status {
          font-size: 9px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.2em;
          opacity: 0.5;
          margin-right: 4px;
        }
        button {
          border: none;
          cursor: pointer;
          font-weight: 900;
          text-transform: uppercase;
          font-size: 11px;
          letter-spacing: 0.05em;
          padding: 6px 14px;
          color: #fff;
          border-radius: 3px;
          transition: background 0.15s;
        }
        .btn-pause { background: #F77F00; }
        .btn-pause:hover { background: #E76F51; }
        .btn-resume { background: #2A9D8F; }
        .btn-resume:hover { background: #238577; }
        .btn-stop { background: #E63946; }
        .btn-stop:hover { background: #c62f3b; }
      `;
      doc.head.appendChild(style);

      // Build HTML
      const container = doc.createElement("div");
      container.className = "controls";
      container.innerHTML = `
        <span class="rec-dot" id="pip-dot"></span>
        <span class="timer" id="pip-timer">00:00</span>
        <span class="status" id="pip-status">REC</span>
        <button class="btn-pause" id="pip-pause">⏸ Pause</button>
        <button class="btn-stop" id="pip-stop">⏹ Stop</button>
      `;
      doc.body.appendChild(container);

      const pauseBtn = doc.getElementById("pip-pause");
      const stopBtn = doc.getElementById("pip-stop");
      const dotEl = doc.getElementById("pip-dot");
      const statusEl = doc.getElementById("pip-status");
      const timerEl = doc.getElementById("pip-timer");

      const syncPipDom = () => {
        const state = recordingStateRef.current;
        const waiting = state !== "recording" && state !== "paused";
        const paused = state === "paused";

        if (timerEl) {
          timerEl.textContent = waiting ? "--:--" : formatClockTime(elapsedRef.current);
        }
        if (dotEl) {
          dotEl.className = waiting || paused ? "rec-dot paused" : "rec-dot";
        }
        if (statusEl) {
          statusEl.textContent = waiting ? "PICK SCREEN…" : paused ? "PAUSED" : "REC";
        }
        if (pauseBtn) {
          pauseBtn.style.display = waiting ? "none" : "";
          pauseBtn.textContent = paused ? "▶ Resume" : "⏸ Pause";
          pauseBtn.className = paused ? "btn-resume" : "btn-pause";
        }
        if (stopBtn) {
          stopBtn.style.display = waiting ? "none" : "";
        }
      };

      syncPipDomRef.current = syncPipDom;

      pauseBtn?.addEventListener("click", () => {
        const recState = mediaRecorderRef.current?.state;
        if (recState === "recording") {
          pauseRecording();
          recordingStateRef.current = "paused";
        } else if (recState === "paused") {
          resumeRecording();
          recordingStateRef.current = "recording";
        }
        syncPipDom();
      });

      stopBtn?.addEventListener("click", () => {
        stopRecording();
        closePipWindow();
      });

      // Sync immediately and poll live state/timer so main-page controls & Space key stay in sync
      syncPipDom();
      pipTimerRef.current = setInterval(syncPipDom, 250);

      // Handle PiP window being closed by the user
      pipWin.addEventListener("pagehide", () => {
        syncPipDomRef.current = null;
        setPipOpen(false);
        pipWindowRef.current = null;
        if (pipTimerRef.current) {
          clearInterval(pipTimerRef.current);
          pipTimerRef.current = null;
        }
      });
    } catch (err) {
      console.warn("Document PiP not available:", err);
    }
  }, [closePipWindow, pauseRecording, resumeRecording, stopRecording]);

  // Register Automatic Picture-in-Picture (Chrome 124+) when actively recording/paused
  useEffect(() => {
    if (!pipSupported || typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }
    const active = recordingState === "recording" || recordingState === "paused";
    if (!active) {
      try {
        navigator.mediaSession.setActionHandler(
          "enterpictureinpicture" as MediaSessionAction,
          null
        );
      } catch {
        // Unsupported MediaSessionAction in older browsers
      }
      return;
    }

    try {
      navigator.mediaSession.setActionHandler(
        "enterpictureinpicture" as MediaSessionAction,
        () => {
          void openPipControls();
        }
      );
    } catch {
      // Unsupported MediaSessionAction in older browsers
    }

    return () => {
      try {
        navigator.mediaSession.setActionHandler(
          "enterpictureinpicture" as MediaSessionAction,
          null
        );
      } catch {
        // Ignore
      }
    };
  }, [recordingState, pipSupported, openPipControls]);

  const startRecording = useCallback(async () => {
    setError(null);
    setSystemAudioWarning(null);
    setRecordedBlob(null);
    revokeUrl("recording");
    setRecordedUrl(null);

    try {
      const CaptureControllerCtor = (
        window as unknown as {
          CaptureController?: new () => BrowserCaptureController;
        }
      ).CaptureController;

      const captureController = CaptureControllerCtor
        ? new CaptureControllerCtor()
        : undefined;

      const displayMediaOptions: ExtendedDisplayMediaOptions = {
        video: { frameRate: 30 },
        audio: includeSystemAudio
          ? {
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false,
            }
          : false,
        systemAudio: includeSystemAudio ? "include" : "exclude",
        ...(captureController ? { controller: captureController } : {}),
      };

      // Start getDisplayMedia FIRST synchronously (checks userActivation without consuming it),
      // then immediately pop out floating Document PiP controls from the same click gesture.
      const screenStreamPromise =
        navigator.mediaDevices.getDisplayMedia(displayMediaOptions);

      if (pipSupported) {
        void openPipControls();
      }

      const screenStream = await screenStreamPromise;
      screenStreamRef.current = screenStream;

      // Directly switch focus to the recorded tab or window (matching Google Meet tab-share UX)
      if (captureController) {
        const surface = screenStream.getVideoTracks()[0]?.getSettings?.().displaySurface;
        if (surface === "browser" || surface === "window") {
          try {
            captureController.setFocusBehavior("focus-captured-surface");
          } catch {
            // Ignore if browser already finalized focus or surface does not support focus control
          }
        }
      }

      // Combined tracks (start with screen video track)
      const combinedTracks: MediaStreamTrack[] = [...screenStream.getVideoTracks()];

      // Optional microphone
      if (includeMic) {
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
            },
          });
          micStreamRef.current = micStream;
        } catch {
          console.warn("Microphone not available, continuing without it.");
        }
      }

      const sysAudioTracks = includeSystemAudio ? screenStream.getAudioTracks() : [];
      const micAudioTracks = includeMic && micStreamRef.current ? micStreamRef.current.getAudioTracks() : [];

      if (includeSystemAudio && sysAudioTracks.length === 0) {
        setSystemAudioWarning(
          "System audio was not shared by the browser. To record video/system audio (e.g. YouTube), select a Browser Tab or Entire Screen and keep 'Also share audio' enabled in the browser prompt."
        );
      }

      // Mix audio tracks: MediaRecorder only records a single audio track reliably,
      // so when both system audio and microphone audio are present we mix them via Web Audio API.
      if (sysAudioTracks.length > 0 && micAudioTracks.length > 0) {
        const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const audioCtx = new AudioContextClass();
        audioCtxRef.current = audioCtx;
        if (audioCtx.state === "suspended") {
          await audioCtx.resume();
        }

        const destination = audioCtx.createMediaStreamDestination();

        const sysSource = audioCtx.createMediaStreamSource(new MediaStream(sysAudioTracks));
        sysSource.connect(destination);

        const micSource = audioCtx.createMediaStreamSource(new MediaStream(micAudioTracks));
        micSource.connect(destination);

        destination.stream.getAudioTracks().forEach(t => combinedTracks.push(t));
      } else if (sysAudioTracks.length > 0) {
        sysAudioTracks.forEach(t => combinedTracks.push(t));
      } else if (micAudioTracks.length > 0) {
        micAudioTracks.forEach(t => combinedTracks.push(t));
      }

      const combinedStream = new MediaStream(combinedTracks);
      const hasAudio = combinedTracks.some(t => t.kind === "audio");

      // Determine best codec
      const mimeType = hasAudio
        ? MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
          ? "video/webm;codecs=vp9,opus"
          : MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
            ? "video/webm;codecs=vp8,opus"
            : "video/webm"
        : MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
          ? "video/webm;codecs=vp9"
          : MediaRecorder.isTypeSupported("video/webm;codecs=vp8")
            ? "video/webm;codecs=vp8"
            : "video/webm";

      const recorder = new MediaRecorder(combinedStream, { mimeType });
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeType });
        setRecordedBlob(blob);
        const url = replaceUrl("recording", URL.createObjectURL(blob));
        setRecordedUrl(url);
        setRecordingState("stopped");

        stopAllStreams();
        closePipWindow();
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
      };

      // Handle user stopping screen share via browser UI
      screenStream.getVideoTracks()[0].addEventListener("ended", () => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
          mediaRecorderRef.current.stop();
        }
      });

      recorder.start(1000); // collect data every second
      recordingStateRef.current = "recording";
      setRecordingState("recording");
      setElapsed(0);
      elapsedRef.current = 0;
      syncPipDomRef.current?.();

      timerRef.current = setInterval(() => {
        setElapsed(prev => prev + 1);
      }, 1000);

    } catch (err: unknown) {
      console.error("Recording error:", err);
      if ((err as DOMException)?.name === "NotAllowedError") {
        setError("Screen recording permission was denied. Please allow screen sharing to record.");
      } else {
        setError("Failed to start recording. Your browser may not support screen capture.");
      }
      stopAllStreams();
    }
  }, [includeSystemAudio, includeMic, pipSupported, openPipControls, replaceUrl, revokeUrl, stopAllStreams, closePipWindow]);

  // Attach screen stream to live preview video element once mounted
  useEffect(() => {
    if ((recordingState === "recording" || recordingState === "paused") && livePreviewRef.current && screenStreamRef.current) {
      if (livePreviewRef.current.srcObject !== screenStreamRef.current) {
        livePreviewRef.current.srcObject = screenStreamRef.current;
        livePreviewRef.current.play().catch(() => {});
      }
    }
  }, [recordingState]);

  const downloadRecording = () => {
    if (!recordedBlob) return;
    triggerBlobDownload(recordedBlob, `screen_recording_${Date.now()}.webm`);
  };

  const resetAll = () => {
    stopAllStreams();
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    revokeUrl("recording");

    setRecordingState("idle");
    setRecordedBlob(null);
    setRecordedUrl(null);
    setError(null);
    setSystemAudioWarning(null);
    setElapsed(0);
  };

  const fileSizeMB = recordedBlob ? (recordedBlob.size / (1024 * 1024)).toFixed(2) : null;

  const toolStatus =
    recordingState === "recording"
      ? `Recording · ${formatClockTime(elapsed)}`
      : recordingState === "paused"
        ? `Paused · ${formatClockTime(elapsed)}`
        : recordingState === "stopped" && fileSizeMB
          ? `Recording ready · ${formatClockTime(elapsed)} (${fileSizeMB} MB)`
          : "Ready to record";

  return (
    <ToolPageShell
      toolId="screen-recorder"
      title="Screen Recorder"
      subtitle="Record your screen, application window, or browser tab with optional microphone and system audio. No watermarks, no time limits, zero uploads."
      statusText={toolStatus}
      toolState={
        recordingState === "recording" || recordingState === "paused"
          ? "processing"
          : recordingState === "stopped"
            ? "ready"
            : error
              ? "error"
              : "idle"
      }
      howItWorks={[
        "Choose whether to capture system audio and/or microphone audio before starting.",
        "Click Start Recording — Chrome/Edge automatically pops out the floating Pause/Stop window and switches focus straight to your chosen tab or window.",
        "Control recording from the floating window (or use Space to pause/resume and Escape to stop on this tab).",
        "Preview and download your finished .webm recording directly from browser memory with zero uploads.",
      ]}
      faqs={[
        {
          question: "What format is the recording?",
          answer:
            "Recordings are saved as .webm (VP9/VP8 codec), which plays in modern browsers and media players like VLC.",
        },
        {
          question: "Is there a time limit?",
          answer:
            "No. Record as long as you need. The only limit is your device's available memory.",
        },
        {
          question: "Will it add a watermark?",
          answer:
            "Never. Your recording is clean and completely yours — no branding, no ads.",
        },
      ]}
    >
      {/* Controls Panel */}
      <div className="w-full neo-panel bg-[var(--bg-panel)] p-6 sm:p-8">
        {/* Options (only visible when idle) */}
        {recordingState === "idle" && (
          <div className="mb-6 border-2 border-[var(--border-main)] bg-[var(--bg-page)] p-5">
            <h2 className="mb-4 text-sm font-black uppercase tracking-wider text-[var(--text-main)]">
              Recording options
            </h2>
            <div className="flex flex-col gap-5 sm:flex-row sm:gap-8">
              <label htmlFor="include-system-audio" className="flex cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  id="include-system-audio"
                  checked={includeSystemAudio}
                  onChange={(e) => setIncludeSystemAudio(e.target.checked)}
                  className="h-5 w-5 border-2 border-black accent-[#6A4C93]"
                />
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--text-main)]">
                  <ToolIcon name="Radio" size={15} />
                  <span>Capture system audio</span>
                </span>
              </label>

              <label htmlFor="include-mic" className="flex cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  id="include-mic"
                  checked={includeMic}
                  onChange={(e) => setIncludeMic(e.target.checked)}
                  className="h-5 w-5 border-2 border-black accent-[#6A4C93]"
                />
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--text-main)]">
                  <ToolIcon name="Music" size={15} />
                  <span>Capture microphone audio</span>
                </span>
              </label>
            </div>
            {includeSystemAudio && (
              <p className="mt-3 text-xs font-medium text-[var(--text-soft)]">
                Tip: To capture audio from videos (like YouTube), choose a <strong>Browser Tab</strong> or <strong>Entire Screen</strong> and keep <strong>&quot;Also share audio&quot;</strong> enabled in the browser prompt.
              </p>
            )}
          </div>
        )}

        {/* Start / Control Buttons */}
        <div className="flex flex-col items-center gap-4">
          {recordingState === "idle" && (
            <button
              onClick={startRecording}
              className="neo-button flex w-full items-center justify-center gap-3 bg-[#E63946] px-12 py-4 text-lg font-black uppercase text-white sm:w-auto"
            >
              <span className="relative flex h-3.5 w-3.5" aria-hidden="true">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
                <span className="relative inline-flex h-3.5 w-3.5 rounded-full bg-white"></span>
              </span>
              Start recording
            </button>
          )}

          {(recordingState === "recording" || recordingState === "paused") && (
            <div className="flex w-full flex-col items-center gap-4">
              {/* Timer Display */}
              <div className="border-4 border-black bg-black px-8 py-4 text-center text-white">
                <div className="flex items-center justify-center gap-3">
                  {recordingState === "recording" && (
                    <span className="relative flex h-3 w-3" aria-hidden="true">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#E63946] opacity-75"></span>
                      <span className="relative inline-flex h-3 w-3 rounded-full bg-[#E63946]"></span>
                    </span>
                  )}
                  <span className="font-mono text-4xl font-black tracking-[0.1em]">
                    {formatClockTime(elapsed)}
                  </span>
                </div>
                <span className="mt-1 block text-[10px] font-black uppercase tracking-[0.2em] opacity-70">
                  {recordingState === "recording" ? "Recording" : "Paused"}
                </span>
              </div>

              {systemAudioWarning && (
                <div className="w-full max-w-2xl border-2 border-[var(--border-main)] bg-[#F77F00] p-3 text-xs font-bold text-white" role="status">
                  {systemAudioWarning}
                </div>
              )}

              <div className="relative w-full max-w-2xl overflow-hidden border-4 border-black bg-black">
                <video
                  ref={livePreviewRef}
                  muted
                  playsInline
                  className="w-full"
                  style={{ maxHeight: "360px", objectFit: "contain" }}
                />
              </div>

              <div className="flex flex-wrap justify-center gap-3">
                {recordingState === "recording" ? (
                  <button
                    onClick={pauseRecording}
                    className="neo-button bg-[#F77F00] px-8 py-3 text-sm font-black uppercase text-white"
                  >
                    Pause
                  </button>
                ) : (
                  <button
                    onClick={resumeRecording}
                    className="neo-button bg-[#2A9D8F] px-8 py-3 text-sm font-black uppercase text-white"
                  >
                    Resume
                  </button>
                )}
                <button
                  onClick={stopRecording}
                  className="neo-button bg-[#E63946] px-8 py-3 text-sm font-black uppercase text-white"
                >
                  Stop recording
                </button>
                {pipSupported && !pipOpen && (
                  <button
                    type="button"
                    onClick={openPipControls}
                    className="neo-button inline-flex items-center gap-1.5 bg-[var(--color-accent)] px-5 py-3 text-sm font-black uppercase text-[var(--color-accent-ink)]"
                  >
                    <ToolIcon name="AppWindow" size={15} />
                    <span>Re-open floating controls</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {recordingState === "stopped" && recordedUrl && (
            <div className="flex w-full flex-col items-center gap-6">
              <div className="w-full border-2 border-[var(--border-main)] bg-[#2A9D8F] p-4 text-center text-white">
                <h2 className="text-xl font-black uppercase tracking-tight">
                  Recording complete
                </h2>
                <p className="mt-1 text-sm font-bold uppercase tracking-wider">
                  Duration: {formatClockTime(elapsed)} · Size: {fileSizeMB} MB
                </p>
              </div>

              <div className="w-full max-w-2xl overflow-hidden border-4 border-black bg-black">
                <video
                  src={recordedUrl}
                  controls
                  playsInline
                  className="w-full"
                  style={{ maxHeight: "400px" }}
                />
              </div>

              <div className="flex flex-wrap justify-center gap-3">
                <button
                  onClick={downloadRecording}
                  className="neo-button inline-flex items-center gap-2 bg-[#2A9D8F] px-8 py-3.5 text-base font-black uppercase text-white"
                >
                  <ToolIcon name="Download" size={18} />
                  <span>Download recording (.webm)</span>
                </button>
                <button
                  onClick={resetAll}
                  className="neo-button inline-flex items-center gap-2 bg-[#457B9D] px-7 py-3.5 text-sm font-black uppercase text-white"
                >
                  <ToolIcon name="RefreshCw" size={16} />
                  <span>Record another</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {error && (
          <div className="mt-6 border-2 border-[var(--border-main)] bg-[#E63946] p-4 text-sm font-bold text-white" role="alert">
            {error}
          </div>
        )}
      </div>

      {/* Browser Support Note */}
      <div className="neo-panel bg-[var(--bg-panel)] p-6">
        <h2 className="mb-3 inline-flex items-center gap-2 text-sm font-black uppercase tracking-wider text-[var(--text-main)]">
          <ToolIcon name="Monitor" size={15} />
          <span>Browser compatibility</span>
        </h2>
        <div className="grid grid-cols-1 gap-3 text-xs font-bold text-[var(--text-soft)] sm:grid-cols-2">
          <div className="border-2 border-[var(--border-main)] bg-[var(--bg-page)] p-3">
            <span className="mb-1 block font-black uppercase text-[var(--text-main)]">Screen recording</span>
            <span className="font-black text-[#2A9D8F]">Yes</span> Chrome 72+ &nbsp;·&nbsp;
            <span className="font-black text-[#2A9D8F]">Yes</span> Edge 79+ &nbsp;·&nbsp;
            <span className="font-black text-[#2A9D8F]">Yes</span> Firefox 66+ &nbsp;·&nbsp;
            <span className="font-black text-[#F77F00]">No</span> Safari
          </div>
          <div className="border-2 border-[var(--border-main)] bg-[var(--bg-page)] p-3">
            <span className="mb-1 block font-black uppercase text-[var(--text-main)]">Floating PiP controls</span>
            <span className="font-black text-[#2A9D8F]">Yes</span> Chrome 116+ &nbsp;·&nbsp;
            <span className="font-black text-[#2A9D8F]">Yes</span> Edge 116+ &nbsp;·&nbsp;
            <span className="font-black text-[#F77F00]">No</span> Firefox &nbsp;·&nbsp;
            <span className="font-black text-[#F77F00]">No</span> Safari
          </div>
        </div>
        <p className="mt-3 text-xs text-[var(--text-soft)]">
          On Chrome and Edge, floating Pause/Stop controls pop out automatically via the Document Picture-in-Picture API while focus switches straight to your recorded tab.
        </p>
      </div>
    </ToolPageShell>
  );
}
