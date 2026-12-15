import React, { useEffect, useRef, useState } from "react";
import { Camera, Circle, Loader2, Mic, MicOff, Monitor, MousePointerClick, Square, Video, X } from "lucide-react";
import {
  saveRecordedMedia,
  startCursorTracking,
  stopCursorTracking,
} from "../lib/tauriBridge";
import type { CursorRecordingResult } from "../types";

interface ScreenRecorderModalProps {
  onClose: () => void;
  onRecordingSaved: (
    filePath: string,
    applyAutoZoom: boolean,
    cursorResult: CursorRecordingResult
  ) => Promise<void>;
}

type RecMode = "screen-pip" | "screen" | "webcam";

export const ScreenRecorderModal: React.FC<ScreenRecorderModalProps> = ({
  onClose,
  onRecordingSaved,
}) => {
  const [mode, setMode] = useState<RecMode>("screen-pip");
  const [micEnabled, setMicEnabled] = useState(true);
  const [autoZoomAfter, setAutoZoomAfter] = useState(true);
  const [isRecording, setIsRecording] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamsRef = useRef<MediaStream[]>([]);
  const rafRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);

  const cleanupStreams = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (timerRef.current) window.clearInterval(timerRef.current);
    streamsRef.current.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    streamsRef.current = [];
  };

  useEffect(() => {
    return () => cleanupStreams();
  }, []);

  const startRecording = async () => {
    setError(null);
    chunksRef.current = [];
    setElapsed(0);

    try {
      let screenStream: MediaStream | null = null;
      let camStream: MediaStream | null = null;
      let micStream: MediaStream | null = null;

      if (mode === "screen" || mode === "screen-pip") {
        screenStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: 30, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: true,
        });
        streamsRef.current.push(screenStream);
      }

      if (mode === "webcam" || mode === "screen-pip") {
        camStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 360 } },
          audio: mode === "webcam" && micEnabled,
        });
        streamsRef.current.push(camStream);
      }

      if (micEnabled && mode !== "webcam") {
        try {
          micStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          streamsRef.current.push(micStream);
        } catch {
          // Proceed without mic if denied
        }
      }

      const canvas = previewCanvasRef.current;
      if (!canvas) throw new Error("Canvas preview unavailable");
      canvas.width = 1280;
      canvas.height = 720;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("2D context unavailable");

      const screenVid = document.createElement("video");
      screenVid.muted = true;
      screenVid.playsInline = true;
      if (screenStream) {
        screenVid.srcObject = screenStream;
        await screenVid.play();
      }

      const camVid = document.createElement("video");
      camVid.muted = true;
      camVid.playsInline = true;
      if (camStream) {
        camVid.srcObject = camStream;
        await camVid.play();
      }

      // Live composite loop (Screen + Rounded Webcam PiP)
      const renderFrame = () => {
        ctx.fillStyle = "#0b0d12";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        if (screenStream && screenVid.readyState >= 2) {
          ctx.drawImage(screenVid, 0, 0, canvas.width, canvas.height);
        } else if (camStream && camVid.readyState >= 2) {
          ctx.drawImage(camVid, 0, 0, canvas.width, canvas.height);
        }

        // Draw Webcam PiP in bottom-right corner if screen-pip mode
        if (mode === "screen-pip" && camStream && camVid.readyState >= 2) {
          const pw = 256;
          const ph = 144;
          const px = canvas.width - pw - 24;
          const py = canvas.height - ph - 24;
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(px, py, pw, ph, 16);
          ctx.clip();
          ctx.drawImage(camVid, px, py, pw, ph);
          ctx.restore();

          ctx.strokeStyle = "#38bdf8";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.roundRect(px, py, pw, ph, 16);
          ctx.stroke();
        }

        rafRef.current = requestAnimationFrame(renderFrame);
      };
      renderFrame();

      const canvasStream = canvas.captureStream(30);
      const audioTracks: MediaStreamTrack[] = [
        ...(screenStream?.getAudioTracks() ?? []),
        ...(micStream?.getAudioTracks() ?? []),
        ...(mode === "webcam" ? camStream?.getAudioTracks() ?? [] : []),
      ];
      const combined = new MediaStream([...canvasStream.getVideoTracks(), ...audioTracks]);

      const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
        ? "video/webm;codecs=vp9,opus"
        : "video/webm";

      const recorder = new MediaRecorder(combined, { mimeType, videoBitsPerSecond: 4_500_000 });
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        setIsRecording(false);
        cleanupStreams();
        setIsSaving(true);
        try {
          const cursorResult = await stopCursorTracking();
          const blob = new Blob(chunksRef.current, { type: "video/webm" });
          const buf = await blob.arrayBuffer();
          const savedPath = await saveRecordedMedia(new Uint8Array(buf), `rec_${mode}`);
          await onRecordingSaved(savedPath, autoZoomAfter, cursorResult);
          onClose();
        } catch (err) {
          setError(`Gagal menyimpan rekaman: ${String(err)}`);
        } finally {
          setIsSaving(false);
        }
      };

      // If user clicks browser "Stop sharing" button, cleanly stop recording
      screenStream?.getVideoTracks()[0]?.addEventListener("ended", () => {
        if (recorderRef.current && recorderRef.current.state === "recording") {
          recorderRef.current.stop();
        }
      });

      await startCursorTracking();
      recorder.start(500);
      setIsRecording(true);
      timerRef.current = window.setInterval(() => setElapsed((e) => e + 1), 1000);
    } catch (err) {
      await stopCursorTracking().catch(() => {});
      cleanupStreams();
      setError(`Tidak bisa memulai rekaman: ${String(err)}`);
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state === "recording") {
      recorderRef.current.stop();
    }
  };

  const mm = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const ss = String(elapsed % 60).padStart(2, "0");

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[#111521] border border-[#252e45] rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#1f273b] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Video className="w-4 h-4 text-rose-400" />
            <h2 className="text-sm font-bold text-white">
              Built-in Screen + Webcam Recorder (OpenScreen Mode)
            </h2>
          </div>
          <button
            onClick={() => {
              if (isRecording) stopRecording();
              else onClose();
            }}
            className="p-1.5 rounded-lg hover:bg-[#1c2336] text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Mode selector */}
          <div className="grid grid-cols-3 gap-2 text-xs">
            {[
              { id: "screen-pip", label: "Screen + Webcam PiP", icon: Monitor },
              { id: "screen", label: "Screen Only", icon: Monitor },
              { id: "webcam", label: "Webcam Only", icon: Camera },
            ].map((m) => {
              const Icon = m.icon;
              const active = mode === m.id;
              return (
                <button
                  key={m.id}
                  disabled={isRecording}
                  onClick={() => setMode(m.id as RecMode)}
                  className={`p-2.5 rounded-xl border flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50 ${
                    active
                      ? "bg-sky-500/15 border-sky-400 text-sky-200 font-semibold"
                      : "bg-[#151a28] border-[#232b40] text-slate-400 hover:text-white"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          {/* Live Canvas Preview */}
          <div className="relative aspect-video bg-black rounded-xl overflow-hidden border border-[#232b40] flex items-center justify-center">
            <canvas ref={previewCanvasRef} className="w-full h-full object-contain" />
            {!isRecording && !isSaving && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-400 text-xs gap-2 pointer-events-none">
                <Monitor className="w-9 h-9 opacity-40" />
                <span>Klik "Start Recording" untuk memilih layar / jendela aplikasi</span>
              </div>
            )}
            {isRecording && (
              <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-rose-600/90 text-white text-xs font-mono font-bold flex items-center gap-1.5 shadow">
                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                REC {mm}:{ss}
              </div>
            )}
          </div>

          {/* Options */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <button
              disabled={isRecording}
              onClick={() => setMicEnabled(!micEnabled)}
              className={`px-3 py-1.5 rounded-lg border flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                micEnabled
                  ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                  : "bg-[#151a28] border-[#252e45] text-slate-400"
              }`}
            >
              {micEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
              <span>{micEnabled ? "Microphone ON" : "Microphone OFF"}</span>
            </button>

            <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoZoomAfter}
                onChange={(e) => setAutoZoomAfter(e.target.checked)}
                className="accent-sky-500"
              />
              <MousePointerClick className="w-3.5 h-3.5 text-sky-400" />
              <span>60Hz Cursor Animation + Smart Auto-Zoom di setiap klik mouse</span>
            </label>
          </div>

          {error && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
              {error}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-[#1f273b] bg-[#0d1018] flex justify-end gap-2">
          {!isRecording ? (
            <button
              onClick={startRecording}
              disabled={isSaving}
              className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-2 cursor-pointer"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Menyimpan & Remux MP4...</span>
                </>
              ) : (
                <>
                  <Circle className="w-3.5 h-3.5 fill-current" />
                  <span>Start Recording</span>
                </>
              )}
            </button>
          ) : (
            <button
              onClick={stopRecording}
              className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-white text-slate-950 font-bold text-xs flex items-center gap-2 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Stop & Import to Timeline</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
