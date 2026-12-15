import React, { useEffect, useMemo, useState } from "react";
import {
  Boxes,
  Eye,
  Loader2,
  Music,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  Wand2,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import {
  generateLocalBgm,
  generateLocalSfx,
  loadAudioFeedback,
  runVisionEffect,
  saveAudioFeedback,
} from "../lib/tauriBridge";
import type { AudioFeedbackMemory } from "../types";

interface AudioFxTabProps {
  onInsertAudioFile: (
    filePath: string,
    trackId: "track-sfx" | "track-bgm",
    atTime: number,
    volume: number
  ) => Promise<void>;
  onReplaceClipWithProcessed: (clipId: string, newVideoPath: string, label: string) => Promise<void>;
  onOpenModels: () => void;
}

const SFX_PRESETS = [
  { id: "whoosh", label: "Whoosh", dur: 0.55 },
  { id: "pop", label: "Pop", dur: 0.25 },
  { id: "click", label: "UI Click", dur: 0.2 },
  { id: "chime", label: "Chime", dur: 0.9 },
  { id: "impact", label: "Impact", dur: 0.8 },
  { id: "riser", label: "Riser", dur: 1.8 },
  { id: "pulse", label: "Tech Pulse", dur: 0.45 },
];

const BGM_MOODS = [
  { id: "tech", label: "Upbeat Tech / Explainer", defaultBpm: 112 },
  { id: "suspense", label: "Suspense / Intrigue Hook", defaultBpm: 88 },
  { id: "inspirational", label: "Inspirational Story", defaultBpm: 96 },
  { id: "lofi", label: "Calm Lo-Fi Study", defaultBpm: 80 },
  { id: "triumphant", label: "Triumphant Climax", defaultBpm: 120 },
];

export const AudioFxTab: React.FC<AudioFxTabProps> = ({
  onInsertAudioFile,
  onReplaceClipWithProcessed,
  onOpenModels,
}) => {
  const clips = useEditorStore((s) => s.project.clips);
  const assets = useEditorStore((s) => s.project.assets);
  const primaryColor = useEditorStore((s) => s.project.styleGuide.primaryColor);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const incrementLocalOps = useEditorStore((s) => s.incrementLocalOps);
  const setStatusBanner = useEditorStore((s) => s.setStatusBanner);

  const [mood, setMood] = useState("tech");
  const [bgmDuration, setBgmDuration] = useState(20);
  const [bpm, setBpm] = useState(112);
  const [rotoText, setRotoText] = useState("NEXT LEVEL");
  const [busyTask, setBusyTask] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<AudioFeedbackMemory>({
    likedStyles: [],
    dislikedStyles: [],
    userNotes: "",
  });
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    loadAudioFeedback()
      .then(setFeedback)
      .catch(() => {});
  }, []);

  const targetVideoClip = useMemo(() => {
    const sel = clips.find((c) => c.id === selectedClipId && c.kind === "video");
    return sel ?? clips.find((c) => c.kind === "video") ?? null;
  }, [clips, selectedClipId]);

  const handleGenerateSfx = async (preset: string, dur: number, atTime?: number) => {
    setBusyTask(`sfx-${preset}`);
    setMsg(null);
    try {
      const path = await generateLocalSfx(preset, dur);
      await onInsertAudioFile(
        path,
        "track-sfx",
        atTime ?? useEditorStore.getState().playhead,
        0.85
      );
      incrementLocalOps(1);
      setStatusBanner(`SFX "${preset}" dibuat lokal (0 token) & dipasang ke track A1 SFX!`);
    } catch (err) {
      setMsg(String(err));
    } finally {
      setBusyTask(null);
    }
  };

  const handleAutoSyncSfxToOverlays = async () => {
    const overlays = clips.filter((c) => c.kind === "overlay");
    if (overlays.length === 0) {
      setMsg("Belum ada Motion Graphics di timeline. Tambahkan overlay terlebih dahulu.");
      return;
    }
    setBusyTask("auto-sfx");
    setMsg(null);
    try {
      for (const ov of overlays) {
        const preset =
          ov.overlayStyle === "callout"
            ? "pop"
            : ov.overlayStyle === "stat-counter"
            ? "chime"
            : "whoosh";
        const dur = preset === "pop" ? 0.25 : preset === "chime" ? 0.85 : 0.5;
        const path = await generateLocalSfx(preset, dur);
        await onInsertAudioFile(path, "track-sfx", ov.startTime, 0.8);
      }
      incrementLocalOps(overlays.length);
      setStatusBanner(`Berhasil sinkronisasi ${overlays.length} SFX otomatis ke semua Motion Graphics!`);
    } catch (err) {
      setMsg(String(err));
    } finally {
      setBusyTask(null);
    }
  };

  const handleGenerateBgm = async () => {
    setBusyTask("bgm");
    setMsg(null);
    try {
      const path = await generateLocalBgm(mood, bgmDuration, bpm);
      await onInsertAudioFile(path, "track-bgm", useEditorStore.getState().playhead, 0.28);
      incrementLocalOps(1);
      setStatusBanner(
        `Musik latar (${mood}, ${bgmDuration}s, bebas copyright) berhasil dipasang ke track A2 BGM!`
      );
    } catch (err) {
      setMsg(String(err));
    } finally {
      setBusyTask(null);
    }
  };

  const recordMoodPreference = async (liked: boolean) => {
    const tag = `${mood}@${bpm}bpm`;
    const next: AudioFeedbackMemory = {
      likedStyles: liked
        ? Array.from(new Set([...feedback.likedStyles, tag]))
        : feedback.likedStyles.filter((t) => t !== tag),
      dislikedStyles: !liked
        ? Array.from(new Set([...feedback.dislikedStyles, tag]))
        : feedback.dislikedStyles.filter((t) => t !== tag),
      userNotes: feedback.userNotes,
    };
    setFeedback(next);
    await saveAudioFeedback(next).catch(() => {});
    setMsg(liked ? `Disimpan ke selera favorit: ${tag}` : `Dicatat untuk dihindari: ${tag}`);
  };

  const handleRunVision = async (task: "rotoscope" | "gaze") => {
    if (!targetVideoClip?.assetId) {
      setMsg("Impor video ke timeline terlebih dahulu.");
      return;
    }
    const asset = assets.find((a) => a.id === targetVideoClip.assetId);
    if (!asset) return;

    setBusyTask(task);
    setMsg(null);
    try {
      const res = await runVisionEffect(
        task,
        asset.path,
        task === "rotoscope" ? rotoText : undefined,
        primaryColor
      );
      await onReplaceClipWithProcessed(
        targetVideoClip.id,
        res.outputPath,
        task === "rotoscope" ? `RVM: ${rotoText}` : "Eye-Corrected"
      );
      incrementLocalOps(1);
      setMsg(`${res.message} [${res.engineUsed}]`);
      setStatusBanner(res.message);
    } catch (err) {
      setMsg(String(err));
    } finally {
      setBusyTask(null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
      {msg && (
        <div className="p-2.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-[11px] text-sky-200 whitespace-pre-wrap">
          {msg}
        </div>
      )}

      {/* 1. LOCAL SFX STUDIO (0-TOKEN + MMAUDIO) */}
      <div className="p-3 rounded-xl bg-[#131826] border border-[#222b40] space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-amber-300 flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5" /> Local SFX Studio (0 Token)
          </span>
          <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
            Offline
          </span>
        </div>

        <button
          onClick={handleAutoSyncSfxToOverlays}
          disabled={busyTask !== null}
          className="w-full py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-semibold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
        >
          {busyTask === "auto-sfx" ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Wand2 className="w-3.5 h-3.5" />
          )}
          <span>Auto-Sync SFX ke Semua Motion Graphics</span>
        </button>

        <div className="grid grid-cols-3 gap-1.5">
          {SFX_PRESETS.map((p) => (
            <button
              key={p.id}
              disabled={busyTask !== null}
              onClick={() => handleGenerateSfx(p.id, p.dur)}
              className="py-1.5 px-2 rounded-lg bg-[#0d1019] hover:bg-[#1a2235] border border-[#242e47] text-[10px] text-slate-200 font-medium cursor-pointer disabled:opacity-40"
            >
              {busyTask === `sfx-${p.id}` ? "..." : `+ ${p.label}`}
            </button>
          ))}
        </div>
      </div>

      {/* 2. MOOD-AWARE LOCAL BGM + ITERATIVE FEEDBACK MEMORY */}
      <div className="p-3 rounded-xl bg-[#131826] border border-[#222b40] space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-violet-300 flex items-center gap-1.5">
            <Music className="w-3.5 h-3.5" /> Mood-Aware BGM (No Copyright)
          </span>
          <span className="text-[9px] px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300">
            Offline
          </span>
        </div>

        <div>
          <label className="text-[10px] text-slate-400">Video Section Mood</label>
          <select
            value={mood}
            onChange={(e) => {
              setMood(e.target.value);
              const found = BGM_MOODS.find((m) => m.id === e.target.value);
              if (found) setBpm(found.defaultBpm);
            }}
            className="mt-1 w-full bg-[#0c0f17] border border-[#242d45] rounded-lg px-2.5 py-1.5 text-xs text-white"
          >
            {BGM_MOODS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>Durasi</span>
              <span className="font-mono text-sky-400">{bgmDuration}s</span>
            </div>
            <input
              type="range"
              min={6}
              max={60}
              value={bgmDuration}
              onChange={(e) => setBgmDuration(Number(e.target.value))}
              className="w-full accent-violet-500"
            />
          </div>
          <div>
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>Tempo</span>
              <span className="font-mono text-sky-400">{bpm} BPM</span>
            </div>
            <input
              type="range"
              min={70}
              max={140}
              value={bpm}
              onChange={(e) => setBpm(Number(e.target.value))}
              className="w-full accent-violet-500"
            />
          </div>
        </div>

        <button
          onClick={handleGenerateBgm}
          disabled={busyTask !== null}
          className="w-full py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {busyTask === "bgm" ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Mensintesis BGM Lokal...</span>
            </>
          ) : (
            <>
              <Music className="w-3.5 h-3.5" />
              <span>Generate & Insert to A2 BGM</span>
            </>
          )}
        </button>

        {/* Iterative Feedback Memory (like Matt Penny recommends!) */}
        <div className="pt-2 border-t border-[#1e2638] space-y-1.5">
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span>Iterative Audio Feedback Memory</span>
            <div className="flex gap-1">
              <button
                onClick={() => recordMoodPreference(true)}
                className="p-1 rounded bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-300 cursor-pointer"
                title="Suka style mood ini"
              >
                <ThumbsUp className="w-3 h-3" />
              </button>
              <button
                onClick={() => recordMoodPreference(false)}
                className="p-1 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 cursor-pointer"
                title="Kurang cocok"
              >
                <ThumbsDown className="w-3 h-3" />
              </button>
            </div>
          </div>
          {feedback.likedStyles.length > 0 && (
            <div className="text-[10px] text-emerald-300 truncate">
              Favorit: {feedback.likedStyles.join(", ")}
            </div>
          )}
        </div>
      </div>

      {/* 3. LOCAL ONNX VISION SIDE-CAR (ROTOSCOPING & EYE CORRECTION) */}
      <div className="p-3 rounded-xl bg-gradient-to-br from-fuchsia-500/10 to-cyan-500/10 border border-fuchsia-500/30 space-y-3">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-fuchsia-200 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-fuchsia-400" /> AI Vision Sidecar (ONNX)
          </span>
          <button
            onClick={onOpenModels}
            className="text-[10px] text-sky-400 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <Boxes className="w-3 h-3" /> Models
          </button>
        </div>

        {/* Rotoscoping RVM */}
        <div className="space-y-1.5">
          <label className="text-[10px] text-slate-300 font-medium">
            Teks di Belakang Subjek (RobustVideoMatting ONNX)
          </label>
          <input
            value={rotoText}
            onChange={(e) => setRotoText(e.target.value)}
            placeholder="NEXT LEVEL"
            className="w-full bg-[#0c0f17] border border-[#242d45] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
          />
          <button
            onClick={() => handleRunVision("rotoscope")}
            disabled={busyTask !== null || !targetVideoClip}
            className="w-full py-1.5 rounded-lg bg-fuchsia-600/80 hover:bg-fuchsia-500 disabled:opacity-40 text-white font-semibold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {busyTask === "rotoscope" ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Memproses RVM ONNX...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Run RVM Rotoscope on Selected Clip</span>
              </>
            )}
          </button>
        </div>

        {/* Eye Contact Correction */}
        <div className="pt-2 border-t border-white/10">
          <button
            onClick={() => handleRunVision("gaze")}
            disabled={busyTask !== null || !targetVideoClip}
            className="w-full py-1.5 rounded-lg bg-cyan-600/80 hover:bg-cyan-500 disabled:opacity-40 text-white font-semibold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {busyTask === "gaze" ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Mengkoreksi Kontak Mata...</span>
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5" />
                <span>Run Eye Contact Correction</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
