import React, { useEffect, useRef, useState } from "react";
import {
  Clapperboard,
  GripVertical,
  Loader2,
  Mic,
  MicOff,
  Minus,
  Monitor,
  MousePointer2,
  Settings,
  Square,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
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

export const ScreenRecorderModal: React.FC<ScreenRecorderModalProps> = ({
  onClose,
  onRecordingSaved,
}) => {
  const [systemAudio, setSystemAudio] = useState(true);
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(false);
  const [cursorTrackEnabled, setCursorTrackEnabled] = useState(true);
  const [autoZoomAfter, setAutoZoomAfter] = useState(true);
  const [showOptions, setShowOptions] = useState(false);
  const [minimized, setMinimized] = useState(false);

  const [isRecording, setIsRecording] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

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

  const startDragBar = (e: React.MouseEvent) => {
    e.preventDefault();
    const x0 = e.clientX - offset.x;
    const y0 = e.clientY - offset.y;
    const onMove = (ev: MouseEvent) => setOffset({ x: ev.clientX - x0, y: ev.clientY - y0 });
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startRecording = async () => {
    setError(null);
    chunksRef.current = [];
    setElapsed(0);

    try {
      const screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: systemAudio,
      });
      streamsRef.current.push(screenStream);

      let camStream: MediaStream | null = null;
      if (camEnabled) {
        try {
          camStream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 640 }, height: { ideal: 360 } },
            audio: false,
          });
          streamsRef.current.push(camStream);
        } catch {
          // Proceed without webcam if denied
        }
      }

      let micStream: MediaStream | null = null;
      if (micEnabled) {
        try {
          micStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          streamsRef.current.push(micStream);
        } catch {
          // Proceed without mic if denied
        }
      }

      const canvas = previewCanvasRef.current;
      if (!canvas) throw new Error("Canvas preview tidak tersedia.");
      canvas.width = 1280;
      canvas.height = 720;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("2D context tidak tersedia.");

      const screenVid = document.createElement("video");
      screenVid.muted = true;
      screenVid.playsInline = true;
      screenVid.srcObject = screenStream;
      await screenVid.play();

      const camVid = document.createElement("video");
      camVid.muted = true;
      camVid.playsInline = true;
      if (camStream) {
        camVid.srcObject = camStream;
        await camVid.play();
      }

      const renderFrame = () => {
        ctx.fillStyle = "#0b0d12";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        if (screenVid.readyState >= 2) {
          ctx.drawImage(screenVid, 0, 0, canvas.width, canvas.height);
        }

        if (camEnabled && camStream && camVid.readyState >= 2) {
          const pw = 240;
          const ph = 135;
          const px = canvas.width - pw - 22;
          const py = canvas.height - ph - 22;
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(px, py, pw, ph, 16);
          ctx.clip();
          ctx.drawImage(camVid, px, py, pw, ph);
          ctx.restore();

          ctx.strokeStyle = "#10b981";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.roundRect(px, py, pw, ph, 16);
          ctx.stroke();
        }

        rafRef.current = requestAnimationFrame(renderFrame);
      };
      renderFrame();

      const canvasStream = canvas.captureStream(30);
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
      const audioTracks: MediaStreamTrack[] = [];
      if (systemAudio) audioTracks.push(...screenStream.getAudioTracks());
      if (micStream) audioTracks.push(...micStream.getAudioTracks());
      if (audioTracks.length > 0) {
        tracks.push(audioTracks[0]);
      }

      const combined = new MediaStream(tracks);
      const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
        ? "video/webm;codecs=vp9,opus"
        : "video/webm";

      const recorder = new MediaRecorder(combined, { mimeType, videoBitsPerSecond: 6_000_000 });
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        cleanupStreams();
        setIsRecording(false);
        setIsSaving(true);
        try {
          const cursorResult: CursorRecordingResult = cursorTrackEnabled
            ? await stopCursorTracking().catch(() => ({
                samples: [],
                suggestedZooms: [],
                totalClicks: 0,
              }))
            : { samples: [], suggestedZooms: [], totalClicks: 0 };

          const blob = new Blob(chunksRef.current, { type: "video/webm" });
          const buf = await blob.arrayBuffer();
          const savedPath = await saveRecordedMedia(new Uint8Array(buf), camEnabled ? "screen_pip" : "screen");
          await onRecordingSaved(savedPath, autoZoomAfter && cursorTrackEnabled, cursorResult);
          onClose();
        } catch (err) {
          setError(`Gagal menyimpan rekaman: ${String(err)}`);
        } finally {
          setIsSaving(false);
        }
      };

      screenStream.getVideoTracks()[0]?.addEventListener("ended", () => {
        if (recorderRef.current && recorderRef.current.state === "recording") {
          recorderRef.current.stop();
        }
      });

      if (cursorTrackEnabled) {
        await startCursorTracking().catch(() => {});
      }
      recorder.start(300);
      setIsRecording(true);
      timerRef.current = window.setInterval(() => setElapsed((e) => e + 1), 1000);
    } catch (err) {
      cleanupStreams();
      setError(`Gagal memulai rekaman: ${String(err)}`);
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state === "recording") {
      recorderRef.current.stop();
    }
  };

  const mins = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const secs = String(elapsed % 60).padStart(2, "0");

  return (
    <div className="fixed inset-0 z-50 pointer-events-none flex flex-col items-center justify-end pb-10 px-4">
      <div
        style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }}
        className="keep-dark pointer-events-auto flex flex-col items-center gap-2.5"
      >
        {/* Optional Live Preview / Settings Popover above the floating pill */}
        <canvas ref={previewCanvasRef} className={showOptions && !minimized ? "w-[440px] max-w-[90vw] aspect-video rounded-2xl bg-[#0d1016] border border-white/15 shadow-2xl" : "hidden"} />

        {showOptions && !minimized && (
          <div className="w-[440px] max-w-[90vw] px-4 py-3 rounded-2xl bg-[#16191f]/95 backdrop-blur-md border border-white/10 shadow-2xl text-xs text-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white">Pengaturan Rekaman</span>
              <span className="text-[10px] text-slate-400">30 FPS • 60Hz Cursor</span>
            </div>
            <label className="flex items-center justify-between text-[11px] cursor-pointer">
              <span className="text-slate-300">Auto-Zoom otomatis dari posisi klik mouse</span>
              <input
                type="checkbox"
                checked={autoZoomAfter}
                onChange={(e) => setAutoZoomAfter(e.target.checked)}
                disabled={isRecording}
                className="accent-emerald-500"
              />
            </label>
          </div>
        )}

        {error && (
          <div className="max-w-lg px-3.5 py-2 rounded-xl bg-rose-950/90 border border-rose-500/40 text-rose-200 text-xs shadow-xl">
            {error}
          </div>
        )}

        {/* Compact Floating Dark Pill Recorder HUD */}
        <div className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-[#15181e]/95 backdrop-blur-xl border border-white/12 shadow-[0_14px_45px_rgba(0,0,0,0.65)] text-slate-200 select-none">
          {/* Drag Grip */}
          <button
            onMouseDown={startDragBar}
            className="p-1.5 text-slate-500 hover:text-slate-200 cursor-grab active:cursor-grabbing"
            title="Geser toolbar rekaman"
          >
            <GripVertical className="w-4 h-4" />
          </button>

          <div className="h-5 w-px bg-white/10" />

          {/* Screen Source Indicator */}
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold text-white">
            <Monitor className="w-4 h-4 text-slate-200" />
            <span>Screen</span>
          </div>

          <div className="h-5 w-px bg-white/10" />

          {/* System Audio Toggle */}
          <button
            onClick={() => setSystemAudio((v) => !v)}
            disabled={isRecording}
            className={`p-2 rounded-full transition cursor-pointer disabled:opacity-40 ${
              systemAudio ? "text-white hover:bg-white/10" : "text-slate-500 hover:bg-white/5"
            }`}
            title={systemAudio ? "Audio Sistem: Aktif" : "Audio Sistem: Mati"}
          >
            {systemAudio ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          {/* Mic + Webcam + Settings Pill Group */}
          <div className="flex items-center gap-0.5 px-1.5 py-1 rounded-full bg-white/[0.04] border border-white/10">
            <button
              onClick={() => setMicEnabled((v) => !v)}
              disabled={isRecording}
              className={`p-1.5 rounded-full transition cursor-pointer disabled:opacity-40 ${
                micEnabled ? "text-white hover:bg-white/10" : "text-slate-500 hover:bg-white/5"
              }`}
              title={micEnabled ? "Mikrofon: Aktif" : "Mikrofon: Mati"}
            >
              {micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            </button>

            <button
              onClick={() => setCamEnabled((v) => !v)}
              disabled={isRecording}
              className={`p-1.5 rounded-full transition cursor-pointer disabled:opacity-40 ${
                camEnabled ? "text-emerald-400 hover:bg-white/10" : "text-slate-500 hover:bg-white/5"
              }`}
              title={camEnabled ? "Webcam PiP: Aktif" : "Webcam PiP: Mati"}
            >
              {camEnabled ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
            </button>

            <button
              onClick={() => {
                setMinimized(false);
                setShowOptions((v) => !v);
              }}
              className={`p-1.5 rounded-full transition cursor-pointer ${
                showOptions ? "text-emerald-400 bg-white/10" : "text-slate-400 hover:text-white hover:bg-white/10"
              }`}
              title="Pengaturan & Preview Rekaman"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>

          {/* 60Hz Cursor Tracking Highlight Toggle (Vibrant Emerald Pill) */}
          <button
            onClick={() => setCursorTrackEnabled((v) => !v)}
            disabled={isRecording}
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition cursor-pointer disabled:opacity-60 ${
              cursorTrackEnabled
                ? "bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/30 hover:bg-emerald-400"
                : "bg-white/5 text-slate-400 hover:bg-white/10"
            }`}
            title={
              cursorTrackEnabled
                ? "Rekam Animasi Kursor 60Hz + Auto-Zoom: AKTIF"
                : "Rekam Animasi Kursor 60Hz: MATI"
            }
          >
            <MousePointer2 className="w-4 h-4 fill-current" />
          </button>

          <div className="h-5 w-px bg-white/10 mx-0.5" />

          {/* Record / Stop Button */}
          {isSaving ? (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 text-xs text-emerald-300 font-medium">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Menyimpan...</span>
            </div>
          ) : !isRecording ? (
            <button
              onClick={startRecording}
              className="w-10 h-10 rounded-full bg-[#2a1d21] hover:bg-[#3a2328] border border-rose-500/30 flex items-center justify-center transition cursor-pointer group"
              title="Mulai Rekam Layar"
            >
              <span className="w-4 h-4 rounded-full bg-[#f87171] group-hover:scale-110 transition-transform shadow-[0_0_12px_rgba(248,113,113,0.6)]" />
            </button>
          ) : (
            <button
              onClick={stopRecording}
              className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-mono font-bold shadow-lg shadow-rose-600/30 cursor-pointer animate-pulse"
              title="Hentikan & Simpan ke Timeline"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>
                {mins}:{secs}
              </span>
            </button>
          )}

          {/* Return to Editor */}
          <button
            onClick={onClose}
            disabled={isRecording || isSaving}
            className="p-2 rounded-full text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-30 transition cursor-pointer"
            title="Kembali ke Studio Editor"
          >
            <Clapperboard className="w-4 h-4" />
          </button>

          <div className="h-5 w-px bg-white/10" />

          {/* Minimize / Collapse Preview */}
          <button
            onClick={() => setMinimized((v) => !v)}
            className="p-2 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
            title="Sembunyikan panel preview"
          >
            <Minus className="w-4 h-4" />
          </button>

          {/* Close Recorder HUD */}
          <button
            onClick={onClose}
            disabled={isRecording || isSaving}
            className="p-2 rounded-full text-slate-400 hover:text-rose-400 hover:bg-white/10 disabled:opacity-30 transition cursor-pointer"
            title="Tutup Recorder"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
