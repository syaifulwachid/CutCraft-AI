import React, { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  Loader2,
  Music,
  Play,
  Sliders,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import {
  exportEdlFile,
  exportOtioFile,
  generateSmartEditPlan,
  pickInteropSavePath,
} from "../lib/tauriBridge";
import type { EditPlan, ScoringWeights } from "../types";

const PRESETS = [
  { id: "dynamic-montage", label: "Dynamic Montage", desc: "Potongan cepat & sinkron beat" },
  { id: "tutorial-tight", label: "Tutorial Tight", desc: "Pacing stabil untuk tutorial" },
  { id: "cinematic-slow", label: "Cinematic Slow", desc: "Shot panjang & transisi halus" },
  { id: "shorts-punchy", label: "Shorts Punchy", desc: "Hook cepat 1–3 detik/shot" },
];

const DEFAULT_WEIGHTS: ScoringWeights = {
  motion: 0.25,
  visualQuality: 0.25,
  beatMatch: 0.2,
  sceneDuration: 0.15,
  uniqueness: 0.15,
};

export const SmartEditTab: React.FC = () => {
  const project = useEditorStore((s) => s.project);
  const applyEditPlan = useEditorStore((s) => s.applyEditPlan);
  const setPlayhead = useEditorStore((s) => s.setPlayhead);
  const incrementLocalOps = useEditorStore((s) => s.incrementLocalOps);

  const [preset, setPreset] = useState("dynamic-montage");
  const [targetDur, setTargetDur] = useState(20);
  const [sceneThreshold, setSceneThreshold] = useState(0.3);
  const [beatSync, setBeatSync] = useState(true);
  const [audioAssetId, setAudioAssetId] = useState<string>("");
  const [weights, setWeights] = useState<ScoringWeights>(DEFAULT_WEIGHTS);
  const [showWeights, setShowWeights] = useState(false);
  const [replaceMain, setReplaceMain] = useState(true);

  const [plan, setPlan] = useState<EditPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const videoAssets = useMemo(() => project.assets.filter((a) => a.kind === "video"), [project.assets]);
  const audioAssets = useMemo(
    () => project.assets.filter((a) => a.kind === "audio" || a.hasAudio),
    [project.assets]
  );

  const handleGenerate = async () => {
    if (videoAssets.length === 0) {
      setMessage("Impor minimal 1 video di Media Bin atau muat Template terlebih dahulu.");
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const audioAsset = audioAssets.find((a) => a.id === audioAssetId);
      const res = await generateSmartEditPlan({
        assets: videoAssets,
        audioPath: audioAsset ? audioAsset.path : null,
        preset,
        targetDurationSec: targetDur,
        sceneThreshold,
        beatSync,
        weights,
      });
      setPlan(res);
      incrementLocalOps(1);
      setMessage(
        `Smart Edit Plan siap (${res.segments.length} segmen • ${res.sceneCount} scene${
          res.bpm > 0 ? ` • ${res.bpm} BPM` : ""
        }). Review lalu klik Apply!`
      );
    } catch (err) {
      setMessage(String(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleSeg = (id: string) => {
    if (!plan) return;
    setPlan({
      ...plan,
      segments: plan.segments.map((s) => (s.id === id ? { ...s, accepted: !s.accepted } : s)),
    });
  };

  const moveSeg = (idx: number, dir: -1 | 1) => {
    if (!plan) return;
    const target = idx + dir;
    if (target < 0 || target >= plan.segments.length) return;
    const next = [...plan.segments];
    [next[idx], next[target]] = [next[target], next[idx]];
    setPlan({ ...plan, segments: next });
  };

  const removeSeg = (id: string) => {
    if (!plan) return;
    setPlan({ ...plan, segments: plan.segments.filter((s) => s.id !== id) });
  };

  const handleApply = () => {
    if (!plan) return;
    const count = applyEditPlan(plan, replaceMain);
    if (count > 0) {
      setMessage(`${count} segmen diterapkan ke Track V1! Gunakan Ctrl+Z kapan saja untuk Undo.`);
    } else {
      setMessage("Pilih minimal 1 segmen yang dicentang untuk diterapkan.");
    }
  };

  const handleExportInterop = async (ext: "edl" | "otio") => {
    const p = await pickInteropSavePath(project.name.replace(/[^a-zA-Z0-9_-]+/g, "_"), ext);
    if (!p) return;
    try {
      if (ext === "edl") await exportEdlFile(project, p);
      else await exportOtioFile(project, p);
      setMessage(`Berhasil ekspor ${ext.toUpperCase()} ke ${p}`);
    } catch (err) {
      setMessage(String(err));
    }
  };

  const acceptedCount = plan ? plan.segments.filter((s) => s.accepted).length : 0;
  const acceptedDur = plan
    ? plan.segments.filter((s) => s.accepted).reduce((a, b) => a + b.duration, 0)
    : 0;

  return (
    <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
      <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-200">
        <strong>Smart Editing Engine (0-Token Lokal)</strong> — Scene Detection, Beat/BPM Sync, &amp;
        Weighted Clip Scoring. Review rencana sebelum diterapkan ke timeline.
      </div>

      {/* Preset Selector */}
      <div className="p-3 rounded-xl bg-[#131826] border border-[#232b40] space-y-2.5">
        <div className="text-[10px] uppercase text-slate-400 font-semibold">Gaya Montage &amp; Pacing</div>
        <div className="grid grid-cols-2 gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              onClick={() => setPreset(p.id)}
              className={`p-2 rounded-lg border text-left transition cursor-pointer ${
                preset === p.id
                  ? "bg-emerald-500/15 border-emerald-500 text-emerald-300"
                  : "bg-[#0d1019] border-[#232b40] text-slate-300 hover:border-slate-500"
              }`}
            >
              <div className="text-[11px] font-semibold">{p.label}</div>
              <div className="text-[9px] text-slate-400 mt-0.5">{p.desc}</div>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2 text-[10px]">
          <div>
            <div className="flex justify-between text-slate-400">
              <span>Target Durasi</span>
              <span className="font-mono text-emerald-400">{targetDur}s</span>
            </div>
            <input
              type="range"
              min={6}
              max={120}
              step={2}
              value={targetDur}
              onChange={(e) => setTargetDur(Number(e.target.value))}
              className="w-full accent-emerald-500"
            />
          </div>
          <div>
            <div className="flex justify-between text-slate-400">
              <span>Scene Sens.</span>
              <span className="font-mono text-emerald-400">{sceneThreshold.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.15}
              max={0.55}
              step={0.05}
              value={sceneThreshold}
              onChange={(e) => setSceneThreshold(Number(e.target.value))}
              className="w-full accent-emerald-500"
            />
          </div>
        </div>

        {/* Beat Sync */}
        <div className="space-y-1.5 pt-1 border-t border-[#1e2638]">
          <label className="flex items-center justify-between text-[11px] text-slate-200 cursor-pointer">
            <span className="flex items-center gap-1.5">
              <Music className="w-3.5 h-3.5 text-amber-400" />
              <span>Sinkronisasi Beat Musik (BPM)</span>
            </span>
            <input
              type="checkbox"
              checked={beatSync}
              onChange={(e) => setBeatSync(e.target.checked)}
              className="accent-emerald-500"
            />
          </label>
          {beatSync && audioAssets.length > 0 && (
            <select
              value={audioAssetId}
              onChange={(e) => setAudioAssetId(e.target.value)}
              className="w-full bg-[#0d1019] border border-[#242d45] rounded-lg px-2 py-1 text-[11px] text-white"
            >
              <option value="">Otomatis (audio video utama)</option>
              {audioAssets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.duration.toFixed(1)}s)
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Collapsible Configurable Scoring Weights */}
        <button
          type="button"
          onClick={() => setShowWeights((v) => !v)}
          className="w-full flex items-center justify-between text-[10px] text-slate-400 hover:text-emerald-300 pt-1 cursor-pointer"
        >
          <span className="flex items-center gap-1">
            <Sliders className="w-3 h-3" /> Bobot Clip Scoring (Configurable)
          </span>
          <span>{showWeights ? "▲" : "▼"}</span>
        </button>

        {showWeights && (
          <div className="p-2.5 rounded-lg bg-[#0d1019] border border-[#20283d] space-y-1.5 text-[10px]">
            {(
              [
                { key: "motion", label: "Motion / Action" },
                { key: "visualQuality", label: "Visual Quality" },
                { key: "beatMatch", label: "Beat Match" },
                { key: "sceneDuration", label: "Scene Duration" },
                { key: "uniqueness", label: "Uniqueness" },
              ] as const
            ).map((item) => (
              <div key={item.key}>
                <div className="flex justify-between text-slate-400">
                  <span>{item.label}</span>
                  <span className="font-mono text-sky-400">{Math.round(weights[item.key] * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.6}
                  step={0.05}
                  value={weights[item.key]}
                  onChange={(e) => setWeights({ ...weights, [item.key]: Number(e.target.value) })}
                  className="w-full accent-sky-500"
                />
              </div>
            ))}
          </div>
        )}

        <button
          onClick={handleGenerate}
          disabled={busy || videoAssets.length === 0}
          className="w-full keep-dark-btn py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
          <span>{busy ? "Menganalisis Scene & Beat..." : "Generate Smart Edit Plan (0 Token)"}</span>
        </button>
      </div>

      {/* Edit Plan Preview & Review */}
      {plan && (
        <div className="p-3 rounded-xl bg-[#131826] border border-emerald-500/35 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-white flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
              <span>Preview Edit Plan</span>
            </span>
            <span className="text-[10px] font-mono text-emerald-400">
              {acceptedCount}/{plan.segments.length} • {acceptedDur.toFixed(1)}s
              {plan.bpm > 0 ? ` • ${plan.bpm} BPM` : ""}
            </span>
          </div>

          <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
            {plan.segments.map((seg, idx) => (
              <div
                key={seg.id}
                className={`p-2 rounded-lg border text-[10px] flex items-center gap-2 ${
                  seg.accepted
                    ? "bg-[#0d1019] border-[#25304a]"
                    : "bg-[#0d1019]/50 border-[#1b2234] opacity-50"
                }`}
              >
                <input
                  type="checkbox"
                  checked={seg.accepted}
                  onChange={() => toggleSeg(seg.id)}
                  className="accent-emerald-500 shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold text-slate-200 truncate">
                      #{idx + 1} {seg.assetName}
                    </span>
                    <span className="font-mono text-emerald-400 shrink-0">
                      {Math.round(seg.score * 100)} pts
                    </span>
                  </div>
                  <div className="text-slate-400 flex items-center gap-1.5 mt-0.5">
                    <span className="font-mono">
                      {seg.sourceStart.toFixed(1)}s–{seg.sourceEnd.toFixed(1)}s ({seg.duration.toFixed(1)}s)
                    </span>
                    {seg.beatAligned && (
                      <span className="px-1 rounded bg-amber-500/20 text-amber-300 text-[9px]">Beat</span>
                    )}
                  </div>
                  <div className="text-[9px] text-slate-500 truncate">{seg.reason}</div>
                </div>
                <div className="flex flex-col gap-0.5 shrink-0">
                  <button
                    onClick={() => moveSeg(idx, -1)}
                    disabled={idx === 0}
                    className="p-0.5 text-slate-400 hover:text-white disabled:opacity-25 cursor-pointer"
                    title="Naikkan urutan"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    onClick={() => moveSeg(idx, 1)}
                    disabled={idx === plan.segments.length - 1}
                    className="p-0.5 text-slate-400 hover:text-white disabled:opacity-25 cursor-pointer"
                    title="Turunkan urutan"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                </div>
                <button
                  onClick={() => setPlayhead(seg.timelineStart)}
                  className="p-1 text-sky-400 hover:text-sky-300 cursor-pointer"
                  title="Lompat ke posisi timeline"
                >
                  <Play className="w-3 h-3" />
                </button>
                <button
                  onClick={() => removeSeg(seg.id)}
                  className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                  title="Hapus dari rencana"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>

          <label className="flex items-center justify-between text-[10px] text-slate-300 cursor-pointer">
            <span>Ganti klip pada Track V1 (bisa Undo Ctrl+Z)</span>
            <input
              type="checkbox"
              checked={replaceMain}
              onChange={(e) => setReplaceMain(e.target.checked)}
              className="accent-emerald-500"
            />
          </label>

          <button
            onClick={handleApply}
            disabled={acceptedCount === 0}
            className="w-full keep-dark-btn py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>Apply {acceptedCount} Segmen ke Timeline</span>
          </button>
        </div>
      )}

      {/* NLE Interoperability Export (CMX 3600 EDL & OpenTimelineIO) */}
      <div className="p-3 rounded-xl bg-[#131826] border border-[#232b40] space-y-2">
        <div className="text-[10px] uppercase text-slate-400 font-semibold">
          NLE Interoperability (Premiere / DaVinci Resolve)
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            onClick={() => handleExportInterop("edl")}
            disabled={project.clips.length === 0}
            className="py-1.5 px-2 rounded-lg bg-[#0d1019] hover:bg-[#1a2234] border border-[#242d45] text-slate-200 text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3 h-3 text-sky-400" />
            <span>Export .EDL</span>
          </button>
          <button
            onClick={() => handleExportInterop("otio")}
            disabled={project.clips.length === 0}
            className="py-1.5 px-2 rounded-lg bg-[#0d1019] hover:bg-[#1a2234] border border-[#242d45] text-slate-200 text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3 h-3 text-emerald-400" />
            <span>Export .OTIO</span>
          </button>
        </div>
      </div>

      {message && (
        <div className="p-2 rounded-lg bg-sky-500/10 border border-sky-500/30 text-[11px] text-sky-200">
          {message}
        </div>
      )}
    </div>
  );
};
