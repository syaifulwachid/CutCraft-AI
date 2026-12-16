import React, { useMemo, useState } from "react";
import { BookmarkPlus, FastForward, Loader2, MousePointer2, RotateCcw, Sparkles, SquareDashed, ZoomIn } from "lucide-react";
import { DEFAULT_CURSOR_CONFIG, useEditorStore } from "../store/useEditorStore";
import { analyzeTutorialIntelligence } from "../lib/tauriBridge";
import type { CursorConfig, TutorialAnalysisReport } from "../types";
import { CURSOR_STYLES, CursorGlyph } from "./CursorOverlay";

const PRESETS: { name: string; desc: string; patch: Partial<CursorConfig> }[] = [
  {
    name: "Clean",
    desc: "Halus & netral",
    patch: { style: "macos", scale: 1.15, smoothness: 0.78, clickRipple: true, rippleSize: 40, motionBlur: 0.15, clickBounce: 0.18, opacity: 1 },
  },
  {
    name: "Tutorial Bold",
    desc: "Besar & jelas",
    patch: { style: "pointer", scale: 1.7, smoothness: 0.65, clickRipple: true, rippleSize: 72, rippleDuration: 0.6, clickBounce: 0.3, shadow: true },
  },
  {
    name: "Subtle",
    desc: "Hilang saat diam",
    patch: { style: "windows", scale: 1.0, smoothness: 0.85, clickRipple: false, hideWhenIdle: true, idleTimeoutSec: 1.6, opacity: 0.9 },
  },
  {
    name: "Spotlight",
    desc: "Sorot area kerja",
    patch: { style: "spotlight", scale: 1.3, smoothness: 0.8, spotlightRadius: 150, spotlightDim: 0.55, clickRipple: true },
  },
];

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  digits?: number;
  hint?: string;
  onChange: (v: number) => void;
}

const Slider: React.FC<SliderProps> = ({ label, value, min, max, step, unit = "", digits = 2, hint, onChange }) => {
  const snapshot = useEditorStore((s) => s.snapshot);
  return (
    <div title={hint}>
      <div className="flex justify-between mb-0.5 text-[11px]">
        <span className="text-slate-300">{label}</span>
        <span className="font-mono text-sky-400">
          {value.toFixed(digits)}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onPointerDown={snapshot}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-sky-500 cursor-pointer"
      />
    </div>
  );
};

const Toggle: React.FC<{ label: string; checked: boolean; onChange: (v: boolean) => void }> = ({
  label,
  checked,
  onChange,
}) => {
  const snapshot = useEditorStore((s) => s.snapshot);
  return (
    <label className="flex items-center justify-between p-2 rounded-lg bg-[#141926] border border-[#222b40] cursor-pointer text-[11px]">
      <span className="text-slate-200">{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => {
          snapshot();
          onChange(e.target.checked);
        }}
        className="accent-sky-400"
      />
    </label>
  );
};

const ColorField: React.FC<{ label: string; value: string; onChange: (v: string) => void }> = ({
  label,
  value,
  onChange,
}) => {
  const snapshot = useEditorStore((s) => s.snapshot);
  return (
    <label className="flex flex-col gap-1 text-[10px] text-slate-400">
      <span>{label}</span>
      <input
        type="color"
        value={value}
        onPointerDown={snapshot}
        onChange={(e) => onChange(e.target.value)}
        className="h-7 w-full rounded bg-transparent cursor-pointer"
      />
    </label>
  );
};

export const CursorTab: React.FC = () => {
  const cfg = useEditorStore((s) => s.project.cursorConfig);
  const clips = useEditorStore((s) => s.project.clips);
  const assets = useEditorStore((s) => s.project.assets);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const update = useEditorStore((s) => s.updateCursorConfig);
  const snapshot = useEditorStore((s) => s.snapshot);
  const setPlayhead = useEditorStore((s) => s.setPlayhead);
  const addMarker = useEditorStore((s) => s.addMarker);
  const addZoomBlock = useEditorStore((s) => s.addZoomBlock);
  const addTextOverlay = useEditorStore((s) => s.addTextOverlay);
  const addSpeedRegion = useEditorStore((s) => s.addSpeedRegion);
  const incrementLocalOps = useEditorStore((s) => s.incrementLocalOps);
  const setStatusBanner = useEditorStore((s) => s.setStatusBanner);

  const [tutBusy, setTutBusy] = useState(false);
  const [tutErr, setTutErr] = useState<string | null>(null);
  const [tutReport, setTutReport] = useState<TutorialAnalysisReport | null>(null);
  const [selectedStepIds, setSelectedStepIds] = useState<Record<string, boolean>>({});

  const targetVideoClip = useMemo(() => {
    const sel = clips.find((c) => c.id === selectedClipId && c.kind === "video");
    return sel ?? clips.find((c) => c.kind === "video") ?? null;
  }, [clips, selectedClipId]);

  const handleAnalyzeTutorial = async () => {
    if (!targetVideoClip?.assetId) {
      setTutErr("Impor atau rekam video layar di timeline terlebih dahulu.");
      return;
    }
    const asset = assets.find((a) => a.id === targetVideoClip.assetId);
    if (!asset) return;
    setTutBusy(true);
    setTutErr(null);
    try {
      const report = await analyzeTutorialIntelligence(
        asset.path,
        asset.duration,
        asset.cursorEvents ?? []
      );
      setTutReport(report);
      const initSel: Record<string, boolean> = {};
      for (const s of report.steps) initSel[s.id] = true;
      setSelectedStepIds(initSel);
      incrementLocalOps(1);
      setStatusBanner(report.note);
    } catch (err) {
      setTutErr(String(err));
    } finally {
      setTutBusy(false);
    }
  };

  const activeSteps = useMemo(() => {
    if (!tutReport) return [];
    return tutReport.steps.filter((s) => selectedStepIds[s.id] !== false);
  }, [tutReport, selectedStepIds]);

  const offset = targetVideoClip ? targetVideoClip.startTime - targetVideoClip.sourceStart : 0;

  const handleApplyChapters = () => {
    if (activeSteps.length === 0) return;
    snapshot();
    for (const s of activeSteps) {
      addMarker(Math.max(0, s.startTime + offset), s.title, "#38bdf8");
    }
    incrementLocalOps(activeSteps.length);
    setStatusBanner(`${activeSteps.length} chapter marker tutorial ditambahkan ke timeline!`);
  };

  const handleApplyZooms = () => {
    if (activeSteps.length === 0) return;
    snapshot();
    for (const s of activeSteps) {
      addZoomBlock({
        startTime: Math.max(0, s.startTime + offset),
        duration: Math.max(1.2, Math.min(4.5, s.duration)),
        scale: s.suggestedZoomScale,
        x: s.focusX,
        y: s.focusY,
        followCursor: true,
      });
    }
    incrementLocalOps(activeSteps.length);
    setStatusBanner(`${activeSteps.length} Smart Zoom tutorial diterapkan ke track ZOOM!`);
  };

  const handleApplyHighlights = () => {
    const withBox = activeSteps.filter((s) => s.suggestedHighlightBox);
    if (withBox.length === 0) {
      setTutErr("Highlight box otomatis hanya tersedia jika video memiliki telemetri kursor.");
      return;
    }
    snapshot();
    for (const s of withBox) {
      const hb = s.suggestedHighlightBox!;
      addTextOverlay({
        text: s.suggestedAnnotation,
        startTime: Math.max(0, s.startTime + offset),
        duration: Math.max(1.2, Math.min(4.0, s.duration)),
        style: "highlight-box",
        overlayX: hb.x,
        overlayY: hb.y,
        overlayW: hb.w,
        overlayH: hb.h,
      });
    }
    incrementLocalOps(withBox.length);
    setStatusBanner(`${withBox.length} Highlight Box & anotasi tutorial ditambahkan!`);
  };

  const handleApplyIdlePacing = () => {
    if (!tutReport || tutReport.idleRegions.length === 0) return;
    snapshot();
    let added = 0;
    for (const r of tutReport.idleRegions) {
      const id = addSpeedRegion(
        Math.max(0, r.start + offset),
        Math.max(0, r.end + offset),
        r.recommendedSpeed
      );
      if (id) added++;
    }
    incrementLocalOps(added);
    setStatusBanner(`${added} segmen jeda idle dipercepat non-destruktif (2x+)!`);
  };

  const apply = (patch: Partial<CursorConfig>) => {
    snapshot();
    update(patch);
  };

  const isArrow = cfg.style === "macos" || cfg.style === "windows" || cfg.style === "pointer" || cfg.style === "spotlight";

  return (
    <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
          <MousePointer2 className="w-3.5 h-3.5 text-sky-400" />
          Animasi Kursor
        </div>
        <button
          onClick={() => apply({ ...DEFAULT_CURSOR_CONFIG })}
          className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-sky-300 cursor-pointer"
          title="Kembalikan semua parameter kursor ke bawaan"
        >
          <RotateCcw className="w-3 h-3" /> Reset
        </button>
      </div>

      <Toggle label="Tampilkan kursor animasi" checked={cfg.enabled} onChange={(v) => update({ enabled: v })} />

      {/* Presets */}
      <div>
        <div className="text-[10px] uppercase text-slate-500 font-semibold mb-1.5">Preset Cepat</div>
        <div className="grid grid-cols-2 gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.name}
              onClick={() => apply(p.patch)}
              className="text-left px-2 py-1.5 rounded-lg bg-[#141926] hover:bg-[#1c2438] border border-[#222b40] cursor-pointer"
            >
              <div className="text-[11px] font-semibold text-slate-100">{p.name}</div>
              <div className="text-[9px] text-slate-500">{p.desc}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Style models */}
      <div>
        <div className="text-[10px] uppercase text-slate-500 font-semibold mb-1.5">Model Kursor</div>
        <div className="grid grid-cols-4 gap-1.5">
          {CURSOR_STYLES.map((s) => {
            const active = cfg.style === s.id;
            return (
              <button
                key={s.id}
                onClick={() => apply({ style: s.id })}
                title={s.hint}
                className={`h-16 rounded-lg border flex flex-col items-center justify-center gap-1 cursor-pointer transition ${
                  active
                    ? "bg-sky-500/15 border-sky-400 text-sky-200"
                    : "bg-[#141926] hover:bg-[#1c2438] border-[#222b40] text-slate-400"
                }`}
              >
                <div className="h-7 flex items-center justify-center scale-[0.8]">
                  <CursorGlyph
                    style={s.id}
                    color={cfg.color}
                    outline={cfg.outlineColor}
                    accent={cfg.rippleColor}
                    shadow={false}
                    size={26}
                  />
                </div>
                <span className="text-[9px]">{s.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Movement */}
      <div className="space-y-2.5">
        <div className="text-[10px] uppercase text-slate-500 font-semibold">Gerakan &amp; Ukuran</div>
        <Slider label="Ukuran" value={cfg.scale} min={0.5} max={3} step={0.05} unit="x" onChange={(v) => update({ scale: v })} />
        <Slider
          label="Kehalusan gerak"
          value={cfg.smoothness}
          min={0}
          max={1}
          step={0.01}
          hint="Makin tinggi makin 'meluncur' (rata-rata gerakan)"
          onChange={(v) => update({ smoothness: v })}
        />
        <Slider label="Motion blur" value={cfg.motionBlur} min={0} max={1} step={0.05} onChange={(v) => update({ motionBlur: v })} />
        <Slider label="Opasitas" value={cfg.opacity} min={0.2} max={1} step={0.05} digits={2} onChange={(v) => update({ opacity: v })} />
      </div>

      {/* Click effects */}
      <div className="space-y-2.5">
        <div className="text-[10px] uppercase text-slate-500 font-semibold">Efek Klik</div>
        <Toggle label="Ripple saat klik" checked={cfg.clickRipple} onChange={(v) => update({ clickRipple: v })} />
        {cfg.clickRipple && (
          <>
            <Slider label="Ukuran ripple" value={cfg.rippleSize} min={20} max={140} step={1} unit="px" digits={0} onChange={(v) => update({ rippleSize: v })} />
            <Slider label="Durasi ripple" value={cfg.rippleDuration} min={0.2} max={1.2} step={0.05} unit="s" onChange={(v) => update({ rippleDuration: v })} />
          </>
        )}
        <Slider
          label="Bounce klik"
          value={cfg.clickBounce}
          min={0}
          max={0.5}
          step={0.02}
          hint="Seberapa mengecil pointer saat klik"
          onChange={(v) => update({ clickBounce: v })}
        />
      </div>

      {/* Spotlight */}
      {cfg.style === "spotlight" && (
        <div className="space-y-2.5">
          <div className="text-[10px] uppercase text-slate-500 font-semibold">Spotlight</div>
          <Slider label="Radius" value={cfg.spotlightRadius} min={40} max={260} step={2} unit="px" digits={0} onChange={(v) => update({ spotlightRadius: v })} />
          <Slider label="Gelap sekitar" value={cfg.spotlightDim} min={0} max={0.9} step={0.05} onChange={(v) => update({ spotlightDim: v })} />
        </div>
      )}

      {/* Visibility */}
      <div className="space-y-2.5">
        <div className="text-[10px] uppercase text-slate-500 font-semibold">Visibilitas</div>
        <Toggle label="Sembunyikan saat diam" checked={cfg.hideWhenIdle} onChange={(v) => update({ hideWhenIdle: v })} />
        {cfg.hideWhenIdle && (
          <Slider label="Diam selama" value={cfg.idleTimeoutSec} min={0.5} max={8} step={0.1} unit="s" onChange={(v) => update({ idleTimeoutSec: v })} />
        )}
        <Toggle label="Bayangan (drop shadow)" checked={cfg.shadow} onChange={(v) => update({ shadow: v })} />
      </div>

      {/* Colors */}
      <div className="space-y-2">
        <div className="text-[10px] uppercase text-slate-500 font-semibold">Warna</div>
        <div className="grid grid-cols-3 gap-2">
          {isArrow && cfg.style !== "pointer" && (
            <ColorField label="Isi pointer" value={cfg.color} onChange={(v) => update({ color: v })} />
          )}
          <ColorField label="Outline" value={cfg.outlineColor} onChange={(v) => update({ outlineColor: v })} />
          <ColorField label="Aksen / ripple" value={cfg.rippleColor} onChange={(v) => update({ rippleColor: v })} />
        </div>
      </div>

      {/* Zoom follow */}
      <div className="space-y-2.5">
        <div className="text-[10px] uppercase text-slate-500 font-semibold">Kamera Zoom</div>
        <Toggle
          label="Zoom mengikuti kursor (Smart Follow)"
          checked={cfg.followCursorOnZoom}
          onChange={(v) => update({ followCursorOnZoom: v })}
        />
        {cfg.followCursorOnZoom && (
          <Slider
            label="Kekuatan follow"
            value={cfg.zoomFollowStrength}
            min={0}
            max={1}
            step={0.05}
            hint="0 = diam di titik fokus, 1 = selalu di kursor"
            onChange={(v) => update({ zoomFollowStrength: v })}
          />
        )}
      </div>

      {/* Tutorial Intelligence (Phase 6 — 100% Local) */}
      <div className="p-3 rounded-xl bg-[#131826] border border-[#222b40] space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-sky-300 flex items-center gap-1.5 text-xs">
            <Sparkles className="w-3.5 h-3.5" /> Tutorial Intelligence
          </span>
          <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
            Lokal • 0 Token
          </span>
        </div>
        <p className="text-[10px] text-slate-400 leading-relaxed">
          Segmentasi langkah tutorial, chapter marker, smart zoom, highlight box, dan percepatan jeda idle otomatis dari telemetri kursor (dengan fallback scene visual).
        </p>

        <button
          onClick={handleAnalyzeTutorial}
          disabled={tutBusy}
          className="w-full py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-200 font-semibold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
        >
          {tutBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
          <span>Analisis Tutorial Sekarang</span>
        </button>

        {tutErr && (
          <div className="p-2 rounded bg-rose-500/10 border border-rose-500/30 text-[10px] text-rose-200">
            {tutErr}
          </div>
        )}

        {tutReport && (
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-[10px] px-2 py-1 rounded bg-[#0d1019] border border-[#242e47]">
              <span className="text-slate-300">
                Mode:{" "}
                <strong className={tutReport.sourceMode === "cursor_telemetry" ? "text-emerald-300" : "text-amber-300"}>
                  {tutReport.sourceMode === "cursor_telemetry" ? "Telemetri Kursor" : "Visual Fallback"}
                </strong>
              </span>
              <span className="text-slate-400">
                {tutReport.steps.length} langkah • {tutReport.idleRegions.length} idle
              </span>
            </div>

            <p className="text-[10px] text-slate-400 leading-snug">{tutReport.note}</p>

            {tutReport.steps.length > 0 && (
              <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                {tutReport.steps.map((s) => {
                  const checked = selectedStepIds[s.id] !== false;
                  return (
                    <div
                      key={s.id}
                      className="flex items-center gap-1.5 px-2 py-1 rounded bg-[#0d1019] border border-[#242e47] text-[10px]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelectedStepIds((prev) => ({ ...prev, [s.id]: e.target.checked }))
                        }
                        className="accent-sky-400"
                      />
                      <button
                        onClick={() => setPlayhead(Math.max(0, s.startTime + offset))}
                        className="flex-1 text-left truncate text-slate-200 hover:text-sky-300 cursor-pointer"
                        title={`${s.title} (${s.startTime.toFixed(1)}s - ${s.endTime.toFixed(1)}s)`}
                      >
                        {s.title}
                      </button>
                      <span className="font-mono text-[9px] text-slate-400">
                        {s.startTime.toFixed(1)}s
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                onClick={handleApplyChapters}
                disabled={activeSteps.length === 0}
                className="py-1.5 px-2 rounded-lg bg-[#0d1019] hover:bg-[#1a2235] border border-[#242e47] text-[10px] text-sky-200 flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
              >
                <BookmarkPlus className="w-3 h-3" /> Chapters ({activeSteps.length})
              </button>
              <button
                onClick={handleApplyZooms}
                disabled={activeSteps.length === 0}
                className="py-1.5 px-2 rounded-lg bg-[#0d1019] hover:bg-[#1a2235] border border-[#242e47] text-[10px] text-cyan-200 flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
              >
                <ZoomIn className="w-3 h-3" /> Smart Zoom
              </button>
              <button
                onClick={handleApplyHighlights}
                disabled={activeSteps.every((s) => !s.suggestedHighlightBox)}
                className="py-1.5 px-2 rounded-lg bg-[#0d1019] hover:bg-[#1a2235] border border-[#242e47] text-[10px] text-amber-200 flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
              >
                <SquareDashed className="w-3 h-3" /> Highlight Box
              </button>
              <button
                onClick={handleApplyIdlePacing}
                disabled={tutReport.idleRegions.length === 0}
                className="py-1.5 px-2 rounded-lg bg-[#0d1019] hover:bg-[#1a2235] border border-[#242e47] text-[10px] text-emerald-200 flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
              >
                <FastForward className="w-3 h-3" /> Speed Idle ({tutReport.idleRegions.length})
              </button>
            </div>
          </div>
        )}
      </div>

      <p className="text-[10px] text-slate-500 leading-relaxed">
        Animasi kursor tampil pada rekaman layar yang memiliki data kursor (Screen Rec). Perubahan langsung terlihat di
        preview.
      </p>
    </div>
  );
};
