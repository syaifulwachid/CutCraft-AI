import React, { useState } from "react";
import { Check, Loader2, Palette, Sparkles, Wand2 } from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { analyzeReferenceStyle, pickSingleVideoFile } from "../lib/tauriBridge";
import type { OverlayStyle } from "../types";

const MG_TEMPLATES: {
  style: OverlayStyle;
  name: string;
  sampleText: string;
  sampleSub: string;
  desc: string;
}[] = [
  {
    style: "title",
    name: "Kinetic Title Card",
    sampleText: "10x Faster AI Editing",
    sampleSub: "CutCraft AI Studio Workflow",
    desc: "Judul utama animasi + garis aksen gradien",
  },
  {
    style: "lower-third",
    name: "Broadcast Lower Third",
    sampleText: "Syaiful Wachid",
    sampleSub: "AI Video Creator",
    desc: "Label nama/jabatan di pojok kiri bawah",
  },
  {
    style: "callout",
    name: "Glowing Pill Callout",
    sampleText: "Hemat 90% Token AI!",
    sampleSub: "",
    desc: "Badge pop-in gradien untuk sorotan penting",
  },
  {
    style: "stat-counter",
    name: "Animated Stat Counter",
    sampleText: "10x",
    sampleSub: "FASTER WORKFLOW",
    desc: "Angka KPI otomatis menghitung naik (0 → target)",
  },
  {
    style: "step-list",
    name: "Animated Checklist",
    sampleText: "3 Langkah Utama",
    sampleSub: "Auto Rough Cut|Tambah Motion Graphics|Export Intel QSV",
    desc: "Daftar poin muncul bertahap sesuai durasi klip",
  },
  {
    style: "behind-subject",
    name: "Behind-Subject Giant Text",
    sampleText: "NEXT LEVEL",
    sampleSub: "",
    desc: "Tipografi raksasa untuk efek rotoscoping",
  },
];

export const StyleClonerTab: React.FC = () => {
  const styleGuide = useEditorStore((s) => s.project.styleGuide);
  const canvasFrame = useEditorStore((s) => s.project.canvasFrame);
  const cursorConfig = useEditorStore((s) => s.project.cursorConfig);
  const addTextOverlay = useEditorStore((s) => s.addTextOverlay);
  const updateStyleGuide = useEditorStore((s) => s.updateStyleGuide);
  const updateCanvasFrame = useEditorStore((s) => s.updateCanvasFrame);
  const updateCursorConfig = useEditorStore((s) => s.updateCursorConfig);
  const referenceStyle = useEditorStore((s) => s.referenceStyle);
  const setReferenceStyle = useEditorStore((s) => s.setReferenceStyle);
  const incrementLocalOps = useEditorStore((s) => s.incrementLocalOps);
  const setStatusBanner = useEditorStore((s) => s.setStatusBanner);

  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const WALLPAPERS = [
    { id: "midnight", label: "Midnight", css: "linear-gradient(135deg,#0f172a,#1e1b4b,#0c4a6e)" },
    { id: "aurora", label: "Aurora", css: "linear-gradient(135deg,#090d1f,#312e81,#0ea5e9)" },
    { id: "sunset", label: "Sunset", css: "linear-gradient(135deg,#1f1024,#6d28d9,#db2777)" },
    { id: "emerald", label: "Emerald", css: "linear-gradient(135deg,#041f1e,#065f46,#0f766e)" },
    { id: "obsidian", label: "Obsidian", css: "radial-gradient(circle,#27272a,#09090b)" },
    { id: "slate", label: "Slate", css: "linear-gradient(135deg,#1e293b,#334155,#0f172a)" },
    { id: "none", label: "Full / None", css: "#000000" },
  ] as const;

  const handleAnalyzeReference = async () => {
    const file = await pickSingleVideoFile("Pilih Video Referensi (MP4/MOV)");
    if (!file) return;
    setAnalyzing(true);
    setError(null);
    try {
      const analysis = await analyzeReferenceStyle(file);
      setReferenceStyle(analysis);
      incrementLocalOps(1);
    } catch (err) {
      setError(String(err));
    } finally {
      setAnalyzing(false);
    }
  };

  const applyExtractedStyle = () => {
    if (!referenceStyle) return;
    updateStyleGuide({
      primaryColor: referenceStyle.primaryColor,
      accentColor: referenceStyle.accentColor,
      bgColor: referenceStyle.bgColor,
      pacingSeconds: Number(referenceStyle.avgShotSeconds.toFixed(1)),
    });
    setStatusBanner(`Style Guide dari "${referenceStyle.sourceName}" berhasil diterapkan!`);
  };

  return (
    <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
      {/* Screen Recording Frame Studio (OpenScreen / Klipt Style) */}
      <div className="p-3 rounded-xl bg-[#131826] border border-sky-500/30 space-y-2.5">
        <div className="font-semibold text-sky-300 flex items-center justify-between">
          <span>Screen Tutorial Frame (OpenScreen)</span>
          <span className="text-[9px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300">Live</span>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {WALLPAPERS.map((wp) => (
            <button
              key={wp.id}
              onClick={() => updateCanvasFrame({ wallpaper: wp.id })}
              className={`p-1 rounded-lg border text-center cursor-pointer transition ${
                canvasFrame.wallpaper === wp.id
                  ? "border-amber-400 ring-1 ring-amber-400/50"
                  : "border-[#252f46] hover:border-slate-500"
              }`}
            >
              <div
                style={{ background: wp.css }}
                className="h-5 w-full rounded mb-1 border border-white/10"
              />
              <div className="text-[9px] text-slate-300 truncate">{wp.label}</div>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2 text-[10px]">
          <div>
            <div className="flex justify-between text-slate-400 mb-0.5">
              <span>Padding</span>
              <span className="font-mono text-sky-400">{Math.round(canvasFrame.padding * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={0.14}
              step={0.01}
              value={canvasFrame.padding}
              onChange={(e) => updateCanvasFrame({ padding: Number(e.target.value) })}
              className="w-full accent-sky-500"
            />
          </div>
          <div>
            <div className="flex justify-between text-slate-400 mb-0.5">
              <span>Rounded</span>
              <span className="font-mono text-sky-400">{canvasFrame.borderRadius}px</span>
            </div>
            <input
              type="range"
              min={0}
              max={28}
              step={2}
              value={canvasFrame.borderRadius}
              onChange={(e) => updateCanvasFrame({ borderRadius: Number(e.target.value) })}
              className="w-full accent-sky-500"
            />
          </div>
        </div>

        <label className="flex items-center justify-between text-[11px] text-slate-300 cursor-pointer">
          <span>Soft Drop Shadow</span>
          <input
            type="checkbox"
            checked={canvasFrame.shadow}
            onChange={(e) => updateCanvasFrame({ shadow: e.target.checked })}
            className="accent-sky-500"
          />
        </label>
      </div>

      {/* Mouse & Cursor Animation Studio (OpenScreen Style) */}
      <div className="p-3 rounded-xl bg-[#131826] border border-cyan-500/30 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-cyan-300">Cursor & Click Animation</span>
          <label className="flex items-center gap-1.5 text-[10px] text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={cursorConfig.enabled}
              onChange={(e) => updateCursorConfig({ enabled: e.target.checked })}
              className="accent-cyan-400"
            />
            <span>Aktif</span>
          </label>
        </div>

        <div className="grid grid-cols-4 gap-1 text-[10px]">
          {(
            [
              { id: "macos", label: "macOS" },
              { id: "pointer", label: "Cyan" },
              { id: "ring", label: "Ring" },
              { id: "spotlight", label: "Spot" },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              onClick={() => updateCursorConfig({ style: st.id })}
              className={`py-1 rounded border cursor-pointer ${
                cursorConfig.style === st.id
                  ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 font-semibold"
                  : "bg-[#0d1019] border-[#232b40] text-slate-400"
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2 text-[10px]">
          <div>
            <div className="flex justify-between text-slate-400 mb-0.5">
              <span>Cursor Size</span>
              <span className="font-mono text-cyan-300">{cursorConfig.scale.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.8}
              max={2.4}
              step={0.05}
              value={cursorConfig.scale}
              onChange={(e) => updateCursorConfig({ scale: Number(e.target.value) })}
              className="w-full accent-cyan-400"
            />
          </div>
          <div>
            <div className="flex justify-between text-slate-400 mb-0.5">
              <span>Smoothness</span>
              <span className="font-mono text-cyan-300">{Math.round(cursorConfig.smoothness * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1.0}
              step={0.05}
              value={cursorConfig.smoothness}
              onChange={(e) => updateCursorConfig({ smoothness: Number(e.target.value) })}
              className="w-full accent-cyan-400"
            />
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-300">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={cursorConfig.clickRipple}
              onChange={(e) => updateCursorConfig({ clickRipple: e.target.checked })}
              className="accent-cyan-400"
            />
            <span>Click Ripple</span>
          </label>
          <input
            type="color"
            value={cursorConfig.rippleColor}
            onChange={(e) => updateCursorConfig({ rippleColor: e.target.value })}
            className="w-7 h-5 rounded bg-transparent cursor-pointer"
            title="Warna ripple & pointer"
          />
        </div>

        <label className="flex items-center justify-between text-[11px] text-slate-300 cursor-pointer">
          <span>Camera Follow Cursor saat Zoom</span>
          <input
            type="checkbox"
            checked={cursorConfig.followCursorOnZoom}
            onChange={(e) => updateCursorConfig({ followCursorOnZoom: e.target.checked })}
            className="accent-cyan-400"
          />
        </label>
      </div>

      {/* Reverse Any Video (HyperFrames Style Cloner) */}
      <div className="p-3 rounded-xl bg-gradient-to-br from-violet-500/10 to-sky-500/10 border border-violet-500/30 space-y-2.5">
        <div className="flex items-center gap-1.5 font-semibold text-violet-200">
          <Wand2 className="w-4 h-4 text-violet-400" />
          <span>Reverse Any Video (Style Cloner • 0 Token)</span>
        </div>
        <p className="text-[11px] text-slate-300 leading-relaxed">
          Pilih video referensi lokal — FFmpeg akan mengekstrak palet warna dominan, ritme potongan
          (<em>pacing</em>), dan menerapkannya ke seluruh Motion Graphics Anda.
        </p>

        <button
          onClick={handleAnalyzeReference}
          disabled={analyzing}
          className="w-full py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {analyzing ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Menganalisis Palet & Pacing...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5" />
              <span>Analyze Reference Video</span>
            </>
          )}
        </button>

        {error && <div className="text-[11px] text-rose-300">{error}</div>}

        {referenceStyle && (
          <div className="p-2.5 rounded-lg bg-[#0d1019] border border-[#232b40] space-y-2">
            <div className="font-semibold text-white truncate">{referenceStyle.sourceName}</div>
            <div className="text-[10px] text-slate-300">{referenceStyle.summary}</div>
            <div className="flex items-center gap-1.5">
              {referenceStyle.palette.map((hex) => (
                <div
                  key={hex}
                  style={{ backgroundColor: hex }}
                  title={hex}
                  className="w-6 h-6 rounded-md border border-white/20 shadow"
                />
              ))}
            </div>
            <button
              onClick={applyExtractedStyle}
              className="w-full py-1.5 rounded bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-500/40 text-emerald-300 font-semibold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" /> Apply Style to Brand Guide
            </button>
          </div>
        )}
      </div>

      {/* Brand Style Guide Controls */}
      <div className="p-3 rounded-xl bg-[#131826] border border-[#222b40] space-y-2.5">
        <div className="flex items-center gap-1.5 font-semibold text-slate-200">
          <Palette className="w-3.5 h-3.5 text-sky-400" />
          <span>Brand Style Guide</span>
        </div>
        <div className="grid grid-cols-3 gap-2 text-[10px]">
          <label className="flex flex-col gap-1">
            <span className="text-slate-400">Primary</span>
            <input
              type="color"
              value={styleGuide.primaryColor}
              onChange={(e) => updateStyleGuide({ primaryColor: e.target.value })}
              className="w-full h-7 rounded bg-transparent cursor-pointer"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-slate-400">Accent</span>
            <input
              type="color"
              value={styleGuide.accentColor}
              onChange={(e) => updateStyleGuide({ accentColor: e.target.value })}
              className="w-full h-7 rounded bg-transparent cursor-pointer"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-slate-400">Card BG</span>
            <input
              type="color"
              value={styleGuide.bgColor}
              onChange={(e) => updateStyleGuide({ bgColor: e.target.value })}
              className="w-full h-7 rounded bg-transparent cursor-pointer"
            />
          </label>
        </div>
      </div>

      {/* 1-Click HTML Motion Graphics Gallery */}
      <div className="space-y-2">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Motion Graphics Templates (HTML Live)
        </div>
        {MG_TEMPLATES.map((tpl) => (
          <button
            key={tpl.style}
            onClick={() =>
              addTextOverlay({
                text: tpl.sampleText,
                subtitle: tpl.sampleSub,
                startTime: useEditorStore.getState().playhead,
                duration: 3.5,
                style: tpl.style,
                position: tpl.style === "lower-third" ? "bottom" : "center",
              })
            }
            className="w-full p-2.5 rounded-xl bg-[#141926] hover:bg-[#1c2438] border border-[#232b40] hover:border-sky-500/40 text-left transition cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white text-xs">{tpl.name}</span>
              <span className="text-[10px] text-sky-400 font-medium">+ Insert</span>
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">{tpl.desc}</div>
          </button>
        ))}
      </div>
    </div>
  );
};
