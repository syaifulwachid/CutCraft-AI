import React, { useState } from "react";
import {
  AppWindow,
  Check,
  ImagePlus,
  Laptop,
  Loader2,
  Monitor,
  Palette,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  SquareDashed,
  Wand2,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { analyzeReferenceStyle, pickMediaFiles, pickSingleVideoFile } from "../lib/tauriBridge";
import type { AspectPreset, BgAnimation, BgMode, DeviceFrameStyle, OverlayStyle } from "../types";

const BG_IMAGES = Array.from({ length: 18 }, (_, i) => `/wallpapers/bg-${String(i + 1).padStart(2, "0")}.jpg`);
const SOLID_SWATCHES = ["#0f172a", "#18181b", "#1e1b4b", "#064e3b", "#4c1d95", "#f8fafc", "#e2e8f0", "#fef3c7"];

const ASPECT_PRESETS: { id: AspectPreset; label: string; w: number; h: number }[] = [
  { id: "auto", label: "Auto", w: 1920, h: 1080 },
  { id: "16:9", label: "16:9", w: 1920, h: 1080 },
  { id: "9:16", label: "9:16", w: 1080, h: 1920 },
  { id: "1:1", label: "1:1", w: 1080, h: 1080 },
  { id: "4:3", label: "4:3", w: 1440, h: 1080 },
  { id: "4:5", label: "4:5", w: 1080, h: 1350 },
  { id: "16:10", label: "16:10", w: 1920, h: 1200 },
  { id: "10:16", label: "10:16", w: 1200, h: 1920 },
];

const DEVICE_STYLES: { id: DeviceFrameStyle; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "none", label: "None", icon: SquareDashed },
  { id: "window", label: "Window", icon: AppWindow },
  { id: "laptop", label: "Laptop", icon: Laptop },
  { id: "phone", label: "Phone", icon: Smartphone },
  { id: "monitor", label: "Monitor", icon: Monitor },
];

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
  const projWidth = useEditorStore((s) => s.project.width);
  const projHeight = useEditorStore((s) => s.project.height);
  const setProjectResolution = useEditorStore((s) => s.setProjectResolution);
  const addTextOverlay = useEditorStore((s) => s.addTextOverlay);
  const updateStyleGuide = useEditorStore((s) => s.updateStyleGuide);
  const updateCanvasFrame = useEditorStore((s) => s.updateCanvasFrame);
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
      {/* Composition Studio: Aspect Ratio, Device Mockup Frame, Theme & Wallpaper */}
      <div className="p-3 rounded-xl bg-[#131826] border border-[#232b40] space-y-3">
        <div className="font-semibold text-white flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400" />
            <span>Composition</span>
          </span>
          <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 font-medium">
            Live
          </span>
        </div>

        {/* Aspect Ratio 4x2 Grid */}
        <div className="grid grid-cols-4 gap-1.5">
          {ASPECT_PRESETS.map((ap) => {
            const active = (canvasFrame.aspectPreset ?? "auto") === ap.id;
            return (
              <button
                key={ap.id}
                onClick={() => {
                  updateCanvasFrame({ aspectPreset: ap.id });
                  setProjectResolution(ap.w, ap.h);
                }}
                className={`py-1.5 rounded-lg border text-[11px] font-medium transition cursor-pointer ${
                  active
                    ? "bg-emerald-500/15 border-emerald-500 text-emerald-400"
                    : "bg-[#0d1019] border-[#232b40] text-slate-300 hover:border-slate-500"
                }`}
              >
                {ap.label}
              </button>
            );
          })}
        </div>

        {/* Original Resolution Readout */}
        <div className="space-y-1">
          <div className="text-[10px] text-slate-400">Output Canvas</div>
          <div className="w-full py-1.5 px-2.5 rounded-lg bg-[#0d1019] border border-[#232b40] text-center text-[11px] font-mono text-slate-300">
            {canvasFrame.aspectPreset && canvasFrame.aspectPreset !== "auto"
              ? `${canvasFrame.aspectPreset} · `
              : ""}
            {projWidth}×{projHeight}
          </div>
        </div>

        {/* Device Frame Style Selector */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-slate-300 font-medium">Style</span>
            <span className="text-slate-400 capitalize">{canvasFrame.deviceStyle ?? "none"}</span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {DEVICE_STYLES.map((ds) => {
              const Icon = ds.icon;
              const active = (canvasFrame.deviceStyle ?? "none") === ds.id;
              return (
                <button
                  key={ds.id}
                  onClick={() => updateCanvasFrame({ deviceStyle: ds.id })}
                  title={ds.label}
                  className={`h-9 rounded-lg border flex items-center justify-center transition cursor-pointer ${
                    active
                      ? "bg-emerald-500/15 border-emerald-500 text-emerald-400"
                      : "bg-[#0d1019] border-[#232b40] text-slate-400 hover:text-white hover:border-slate-500"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </button>
              );
            })}
          </div>
        </div>

        {/* Device Frame Theme (Light / Dark) */}
        <div className="space-y-1.5">
          <div className="text-[10px] text-slate-300 font-medium">Frame Theme</div>
          <div className="grid grid-cols-2 gap-1.5">
            {(["light", "dark"] as const).map((th) => {
              const active = (canvasFrame.deviceTheme ?? "light") === th;
              return (
                <button
                  key={th}
                  onClick={() => updateCanvasFrame({ deviceTheme: th })}
                  className={`py-1.5 rounded-lg border text-[11px] font-medium capitalize transition cursor-pointer ${
                    active
                      ? "bg-emerald-500/15 border-emerald-500 text-emerald-400"
                      : "bg-[#0d1019] border-[#232b40] text-slate-400 hover:text-white"
                  }`}
                >
                  {th}
                </button>
              );
            })}
          </div>
        </div>

        {/* Background Mode: Image | Gradient | Color + Animation */}
        <div className="space-y-2 pt-1 border-t border-[#1e2638]">
          <div className="text-[10px] text-slate-300 font-semibold">Background</div>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0d1019] border border-[#232b40]">
            {(
              [
                { id: "image", label: "Image" },
                { id: "gradient", label: "Gradient" },
                { id: "color", label: "Color" },
              ] as { id: BgMode; label: string }[]
            ).map((bm) => {
              const active = (canvasFrame.bgMode ?? "gradient") === bm.id;
              return (
                <button
                  key={bm.id}
                  onClick={() => updateCanvasFrame({ bgMode: bm.id })}
                  className={`py-1 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                    active
                      ? "bg-[#1a2234] text-white shadow-xs"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {bm.label}
                </button>
              );
            })}
          </div>

          {(canvasFrame.bgMode ?? "gradient") === "image" && (
            <div className="grid grid-cols-6 gap-1.5">
              <button
                onClick={async () => {
                  const files = await pickMediaFiles();
                  const img = files.find((f) => /\.(png|jpe?g|webp)$/i.test(f));
                  if (img) updateCanvasFrame({ bgMode: "image", bgImage: img });
                }}
                title="Pilih gambar background custom"
                className="aspect-square rounded-lg border border-dashed border-[#334155] hover:border-emerald-400 flex items-center justify-center text-slate-400 hover:text-emerald-400 transition cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" />
              </button>
              {BG_IMAGES.map((src) => {
                const active = canvasFrame.bgImage === src;
                return (
                  <button
                    key={src}
                    onClick={() => updateCanvasFrame({ bgMode: "image", bgImage: src })}
                    className={`aspect-square rounded-lg overflow-hidden border transition cursor-pointer ${
                      active
                        ? "border-emerald-400 ring-2 ring-emerald-400/60"
                        : "border-white/10 hover:border-slate-400"
                    }`}
                  >
                    <img src={src} alt="" className="w-full h-full object-cover" loading="lazy" />
                  </button>
                );
              })}
            </div>
          )}

          {(canvasFrame.bgMode ?? "gradient") === "gradient" && (
            <div className="grid grid-cols-4 gap-1.5">
              {WALLPAPERS.map((wp) => (
                <button
                  key={wp.id}
                  onClick={() => updateCanvasFrame({ bgMode: "gradient", wallpaper: wp.id })}
                  className={`p-1 rounded-lg border text-center cursor-pointer transition ${
                    canvasFrame.wallpaper === wp.id
                      ? "border-emerald-400 ring-1 ring-emerald-400/50"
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
          )}

          {(canvasFrame.bgMode ?? "gradient") === "color" && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={canvasFrame.bgColor ?? "#0f172a"}
                  onChange={(e) => updateCanvasFrame({ bgMode: "color", bgColor: e.target.value })}
                  className="w-10 h-7 rounded bg-transparent cursor-pointer"
                />
                <span className="text-[11px] font-mono text-slate-300">{canvasFrame.bgColor ?? "#0f172a"}</span>
              </div>
              <div className="grid grid-cols-8 gap-1">
                {SOLID_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    onClick={() => updateCanvasFrame({ bgMode: "color", bgColor: hex })}
                    style={{ backgroundColor: hex }}
                    className={`h-6 rounded border cursor-pointer ${
                      canvasFrame.bgColor === hex ? "border-emerald-400 ring-1 ring-emerald-400" : "border-white/20"
                    }`}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Background Animation */}
          <div className="space-y-1">
            <div className="text-[10px] text-slate-300 font-medium">Animation</div>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: "none", label: "None" },
                  { id: "drift", label: "Drift" },
                  { id: "aurora", label: "Aurora" },
                  { id: "waves", label: "Waves" },
                ] as { id: BgAnimation; label: string }[]
              ).map((an) => {
                const active = (canvasFrame.bgAnimation ?? "none") === an.id;
                return (
                  <button
                    key={an.id}
                    onClick={() => updateCanvasFrame({ bgAnimation: an.id })}
                    className={`py-1.5 rounded-lg border text-[10px] font-medium transition cursor-pointer ${
                      active
                        ? "bg-emerald-500/15 border-emerald-500 text-emerald-400"
                        : "bg-[#0d1019] border-[#232b40] text-slate-400 hover:text-white"
                    }`}
                  >
                    {an.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[10px]">
          <div>
            <div className="flex justify-between text-slate-400 mb-0.5">
              <span>Padding</span>
              <span className="font-mono text-emerald-400">{Math.round(canvasFrame.padding * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={0.14}
              step={0.01}
              value={canvasFrame.padding}
              onChange={(e) => updateCanvasFrame({ padding: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </div>
          <div>
            <div className="flex justify-between text-slate-400 mb-0.5">
              <span>Rounded</span>
              <span className="font-mono text-emerald-400">{canvasFrame.borderRadius}px</span>
            </div>
            <input
              type="range"
              min={0}
              max={28}
              step={2}
              value={canvasFrame.borderRadius}
              onChange={(e) => updateCanvasFrame({ borderRadius: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </div>
        </div>

        <label className="flex items-center justify-between text-[11px] text-slate-300 cursor-pointer">
          <span>Soft Drop Shadow</span>
          <input
            type="checkbox"
            checked={canvasFrame.shadow}
            onChange={(e) => updateCanvasFrame({ shadow: e.target.checked })}
            className="accent-emerald-500"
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
