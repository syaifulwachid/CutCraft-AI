import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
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
  X,
} from "lucide-react";
import {
  type CaptureSource,
  closeRecorderHud,
  finishRecorderHud,
  listCaptureSources,
  startNativeRecording,
  stopNativeRecording,
  windowMinimize,
  windowStartDragging,
} from "../lib/tauriBridge";

export const RecorderHudWindow: React.FC = () => {
  const [sources, setSources] = useState<CaptureSource[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [showSources, setShowSources] = useState(false);
  const [showOptions, setShowOptions] = useState(false);

  const [micEnabled, setMicEnabled] = useState(true);
  const [cursorTrack, setCursorTrack] = useState(true);
  const [autoZoomAfter, setAutoZoomAfter] = useState(true);
  const [useCountdown, setUseCountdown] = useState(true);

  const [countdown, setCountdown] = useState<number | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const countdownRef = useRef<number | null>(null);

  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    listCaptureSources()
      .then((list) => {
        setSources(list);
        if (list.length > 0) setSelectedId(list[0].id);
      })
      .catch(() => {});
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (countdownRef.current) window.clearInterval(countdownRef.current);
    };
  }, []);

  const currentSource = sources.find((s) => s.id === selectedId) ?? sources[0];

  const beginCaptureNow = async () => {
    if (!currentSource) return;
    setError(null);
    setElapsed(0);
    try {
      await startNativeRecording({
        x: currentSource.x,
        y: currentSource.y,
        width: currentSource.width,
        height: currentSource.height,
        // Hide OS mouse cursor when animated cursor tracking is enabled -> ZERO double cursor!
        hideOsCursor: cursorTrack,
        micEnabled,
        cursorTrack,
      });
      setIsRecording(true);
      timerRef.current = window.setInterval(() => setElapsed((e) => e + 1), 1000);
    } catch (err) {
      setError(String(err));
    }
  };

  const cancelCountdown = () => {
    if (countdownRef.current) {
      window.clearInterval(countdownRef.current);
      countdownRef.current = null;
    }
    setCountdown(null);
  };

  const handleStart = async () => {
    if (!currentSource || countdown !== null) return;
    setError(null);
    setShowSources(false);
    setShowOptions(false);
    if (!useCountdown) {
      await beginCaptureNow();
      return;
    }
    let rem = 3;
    setCountdown(rem);
    countdownRef.current = window.setInterval(() => {
      rem -= 1;
      if (rem <= 0) {
        if (countdownRef.current) {
          window.clearInterval(countdownRef.current);
          countdownRef.current = null;
        }
        setCountdown(null);
        beginCaptureNow();
      } else {
        setCountdown(rem);
      }
    }, 1000);
  };

  const handleStop = async () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
    setIsSaving(true);
    try {
      const res = await stopNativeRecording();
      await finishRecorderHud(res.filePath, autoZoomAfter && cursorTrack, res.cursorResult);
    } catch (err) {
      setError(String(err));
      setIsSaving(false);
    }
  };

  const mins = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const secs = String(elapsed % 60).padStart(2, "0");

  return (
    <div className="w-screen h-screen bg-transparent flex flex-col items-center justify-end pb-3 px-2 select-none overflow-hidden">
      {/* Screen Source Dropdown Popover (above pill) */}
      {showSources && !isRecording && (
        <div className="mb-2 w-[320px] rounded-2xl bg-[#16191f]/95 backdrop-blur-xl border border-white/15 shadow-2xl p-2 text-xs text-slate-200 space-y-1">
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Pilih Layar Rekaman
          </div>
          {sources.map((src) => {
            const active = src.id === currentSource?.id;
            return (
              <button
                key={src.id}
                onClick={() => {
                  setSelectedId(src.id);
                  setShowSources(false);
                }}
                className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between text-left transition cursor-pointer ${
                  active
                    ? "bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 font-medium"
                    : "hover:bg-white/10 text-slate-200"
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Monitor className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{src.label}</span>
                </span>
                {active && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}

      {/* Options Popover (above pill) */}
      {showOptions && !isRecording && (
        <div className="mb-2 w-[360px] rounded-2xl bg-[#16191f]/95 backdrop-blur-xl border border-white/15 shadow-2xl px-4 py-3 text-xs text-slate-200 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-white">Pengaturan Rekaman Native</span>
            <span className="text-[10px] text-emerald-400">Tanpa Double Cursor</span>
          </div>
          <label className="flex items-center justify-between text-[11px] cursor-pointer">
            <span className="text-slate-300">Countdown 3 detik sebelum mulai rekam</span>
            <input
              type="checkbox"
              checked={useCountdown}
              onChange={(e) => setUseCountdown(e.target.checked)}
              className="accent-emerald-500"
            />
          </label>
          <label className="flex items-center justify-between text-[11px] cursor-pointer">
            <span className="text-slate-300">Auto-Zoom otomatis di titik klik mouse</span>
            <input
              type="checkbox"
              checked={autoZoomAfter}
              onChange={(e) => setAutoZoomAfter(e.target.checked)}
              className="accent-emerald-500"
            />
          </label>
          <p className="text-[10px] text-slate-400 leading-snug">
            Saat ikon kursor hijau aktif, kursor asli Windows otomatis disembunyikan dari video sehingga hanya tampil kursor animasi 60Hz CutCraft AI.
          </p>
        </div>
      )}

      {countdown !== null && (
        <div className="mb-3 flex items-center gap-3 px-5 py-2.5 rounded-2xl bg-[#15181e]/95 backdrop-blur-xl border border-emerald-400/50 shadow-2xl">
          <div className="w-10 h-10 rounded-full bg-emerald-500 text-slate-950 font-black text-xl flex items-center justify-center shadow-lg shadow-emerald-500/40 animate-pulse">
            {countdown}
          </div>
          <div className="text-left">
            <div className="text-xs font-bold text-white">Bersiap merekam...</div>
            <div className="text-[10px] text-slate-400">Mulai dalam {countdown} detik</div>
          </div>
          <button
            onClick={cancelCountdown}
            className="ml-2 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-rose-500/30 text-[11px] text-slate-200 hover:text-rose-200 transition cursor-pointer"
          >
            Batal
          </button>
        </div>
      )}

      {error && (
        <div className="mb-2 max-w-[540px] px-3 py-1.5 rounded-xl bg-rose-950/95 border border-rose-500/50 text-rose-200 text-[11px] shadow-xl truncate">
          {error}
        </div>
      )}

      {/* Independent Always-On-Top Floating Pill Toolbar */}
      <div className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-[#15181e]/95 backdrop-blur-xl border border-white/15 shadow-[0_12px_36px_rgba(0,0,0,0.65)] text-slate-200">
        {/* Native OS Window Drag Grip */}
        <button
          onMouseDown={(e) => {
            if (e.button === 0) windowStartDragging();
          }}
          className="p-1.5 text-slate-400 hover:text-white cursor-grab active:cursor-grabbing"
          title="Geser toolbar rekaman ke mana saja di layar"
        >
          <GripVertical className="w-4 h-4" />
        </button>

        <div className="h-5 w-px bg-white/12" />

        {/* Direct Screen Selector Button */}
        <button
          onClick={() => {
            setShowOptions(false);
            setShowSources((v) => !v);
          }}
          disabled={isRecording || isSaving}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full hover:bg-white/10 text-xs font-semibold text-white transition cursor-pointer disabled:opacity-50"
          title={currentSource ? currentSource.label : "Pilih layar rekaman"}
        >
          <Monitor className="w-4 h-4 text-emerald-400" />
          <span>{currentSource ? currentSource.label.split(" ")[0] + " " + (currentSource.label.split(" ")[1] ?? "") : "Screen"}</span>
          <ChevronDown className="w-3 h-3 text-slate-400" />
        </button>

        <div className="h-5 w-px bg-white/12" />

        {/* Mic + Settings Pill Group */}
        <div className="flex items-center gap-0.5 px-1.5 py-1 rounded-full bg-white/[0.05] border border-white/10">
          <button
            onClick={() => setMicEnabled((v) => !v)}
            disabled={isRecording || isSaving}
            className={`p-1.5 rounded-full transition cursor-pointer disabled:opacity-40 ${
              micEnabled ? "text-white hover:bg-white/10" : "text-slate-500 hover:bg-white/5"
            }`}
            title={micEnabled ? "Mikrofon: Aktif" : "Mikrofon: Mati"}
          >
            {micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          </button>

          <button
            onClick={() => {
              setShowSources(false);
              setShowOptions((v) => !v);
            }}
            disabled={isRecording || isSaving}
            className={`p-1.5 rounded-full transition cursor-pointer disabled:opacity-40 ${
              showOptions ? "text-emerald-400 bg-white/10" : "text-slate-400 hover:text-white hover:bg-white/10"
            }`}
            title="Pengaturan Rekaman"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>

        {/* 60Hz Animated Cursor Toggle (hides OS mouse cursor automatically!) */}
        <button
          onClick={() => setCursorTrack((v) => !v)}
          disabled={isRecording || isSaving}
          className={`w-9 h-9 rounded-xl flex items-center justify-center transition cursor-pointer disabled:opacity-60 ${
            cursorTrack
              ? "bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/30 hover:bg-emerald-400"
              : "bg-white/5 text-slate-400 hover:bg-white/10"
          }`}
          title={
            cursorTrack
              ? "Mode Kursor Animasi: AKTIF (kursor asli disembunyikan, tanpa double cursor)"
              : "Mode Kursor Animasi: MATI (rekam kursor asli Windows)"
          }
        >
          <MousePointer2 className="w-4 h-4 fill-current" />
        </button>

        <div className="h-5 w-px bg-white/12 mx-0.5" />

        {/* Record / Stop Button */}
        {isSaving ? (
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 text-xs text-emerald-300 font-medium">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Menyimpan...</span>
          </div>
        ) : countdown !== null ? (
          <button
            onClick={cancelCountdown}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-mono font-bold shadow-lg cursor-pointer"
            title="Klik untuk membatalkan countdown"
          >
            <span>{countdown}s</span>
            <X className="w-3.5 h-3.5" />
          </button>
        ) : !isRecording ? (
          <button
            onClick={handleStart}
            className="w-10 h-10 rounded-full bg-[#2a1d21] hover:bg-[#3a2328] border border-rose-500/35 flex items-center justify-center transition cursor-pointer group"
            title="Mulai Rekam Layar"
          >
            <span className="w-4 h-4 rounded-full bg-[#f87171] group-hover:scale-110 transition-transform shadow-[0_0_12px_rgba(248,113,113,0.6)]" />
          </button>
        ) : (
          <button
            onClick={handleStop}
            className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-mono font-bold shadow-lg shadow-rose-600/30 cursor-pointer"
            title="Hentikan & Masukkan ke Editor"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>
              {mins}:{secs}
            </span>
          </button>
        )}

        {/* Back to Editor */}
        <button
          onClick={() => closeRecorderHud()}
          disabled={isRecording || isSaving}
          className="p-2 rounded-full text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-30 transition cursor-pointer"
          title="Kembali ke Studio Editor"
        >
          <Clapperboard className="w-4 h-4" />
        </button>

        <div className="h-5 w-px bg-white/12" />

        {/* Minimize Floating HUD */}
        <button
          onClick={() => windowMinimize()}
          className="p-2 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
          title="Minimize Toolbar"
        >
          <Minus className="w-4 h-4" />
        </button>

        {/* Close Floating HUD & Restore Editor */}
        <button
          onClick={() => closeRecorderHud()}
          disabled={isRecording || isSaving}
          className="p-2 rounded-full text-slate-400 hover:text-rose-400 hover:bg-white/10 disabled:opacity-30 transition cursor-pointer"
          title="Tutup Recorder"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
