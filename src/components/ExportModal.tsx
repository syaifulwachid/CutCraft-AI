import React, { useState } from "react";
import { CheckCircle2, Cpu, Download, Film, FolderOpen, Image, Loader2, X } from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { bakeRegions } from "../lib/regions";
import { renderOverlayToPng } from "../lib/overlayRenderer";
import { exportProject, openInExplorer, pickExportPath, saveTempOverlayPng } from "../lib/tauriBridge";
import type { ExportOptions, ExportResult } from "../types";

interface ExportModalProps {
  onClose: () => void;
}

const RESOLUTIONS = [
  { id: "1080p", label: "1080p Full HD", w: 1920, h: 1080 },
  { id: "4k", label: "4K Ultra HD", w: 3840, h: 2160 },
  { id: "720p", label: "720p Compact", w: 1280, h: 720 },
  { id: "shorts", label: "9:16 Shorts", w: 1080, h: 1920 },
] as const;

export const ExportModal: React.FC<ExportModalProps> = ({ onClose }) => {
  const project = useEditorStore((s) => s.project);
  const capabilities = useEditorStore((s) => s.capabilities);
  const incrementLocalOps = useEditorStore((s) => s.incrementLocalOps);
  const getTimelineDuration = useEditorStore((s) => s.getTimelineDuration);

  const [format, setFormat] = useState<ExportOptions["format"]>("mp4");
  const [resId, setResId] = useState<string>(
    project.height > project.width ? "shorts" : project.width >= 3840 ? "4k" : "1080p"
  );
  const [fps, setFps] = useState<number>(project.fps >= 55 ? 60 : 30);
  const [quality, setQuality] = useState<ExportOptions["quality"]>("high");
  const [preferQsv, setPreferQsv] = useState(capabilities?.qsvAvailable ?? true);
  const [includeAudio, setIncludeAudio] = useState(true);
  const [includeFrame, setIncludeFrame] = useState(true);
  const [useCustomRange, setUseCustomRange] = useState(false);
  const [rangeStart, setRangeStart] = useState("0");
  const [rangeEnd, setRangeEnd] = useState(String(Math.round(getTimelineDuration())));

  const [isExporting, setIsExporting] = useState(false);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const chosenRes = RESOLUTIONS.find((r) => r.id === resId) ?? RESOLUTIONS[0];
  const activeFpsChoices = format === "gif" ? [12, 15, 20] : [24, 30, 60];
  const effectiveFps = activeFpsChoices.includes(fps)
    ? fps
    : format === "gif"
    ? 15
    : 30;

  const handleExport = async () => {
    setError(null);
    setResult(null);
    const savePath = await pickExportPath(
      project.name.replace(/[^a-zA-Z0-9_-]+/g, "_"),
      format
    );
    if (!savePath) return;

    const options: ExportOptions = {
      format,
      width: format === "gif" ? Math.min(1280, chosenRes.w) : chosenRes.w,
      height:
        format === "gif"
          ? Math.round((Math.min(1280, chosenRes.w) / chosenRes.w) * chosenRes.h)
          : chosenRes.h,
      fps: effectiveFps,
      quality,
      preferQsv,
      includeAudio: format === "gif" ? false : includeAudio,
      includeFrame,
      rangeStart: useCustomRange ? Math.max(0, Number(rangeStart) || 0) : null,
      rangeEnd: useCustomRange ? Math.max(0.5, Number(rangeEnd) || 10) : null,
    };

    setIsExporting(true);
    try {
      const baked = bakeRegions(project);
      const visibleTracks = new Set(baked.tracks.filter((t) => t.visible).map((t) => t.id));
      const padRatio =
        options.includeFrame && baked.canvasFrame.wallpaper !== "none"
          ? Math.max(0, Math.min(0.14, baked.canvasFrame.padding))
          : 0;

      // Render every visible overlay WYSIWYG to a transparent PNG at target export resolution
      const renderedClips = await Promise.all(
        baked.clips.map(async (c) => {
          if (c.kind !== "overlay" || !visibleTracks.has(c.trackId)) return c;
          try {
            const png = await renderOverlayToPng(c, baked.styleGuide, options.width, options.height, padRatio);
            if (!png) return c;
            const path = await saveTempOverlayPng(png);
            return path ? { ...c, renderedOverlayPath: path } : c;
          } catch {
            return c;
          }
        })
      );

      const res = await exportProject({ ...baked, clips: renderedClips }, savePath, options);
      setResult(res);
      incrementLocalOps(1);
    } catch (err) {
      setError(String(err));
    } finally {
      setIsExporting(false);
    }
  };

  const zoomCount = project.clips.filter((c) => c.kind === "zoom").length;
  const overlayCount = project.clips.filter((c) => c.kind === "overlay").length;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-[#111521] border border-[#252e45] rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#1f273b] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Download className="w-4 h-4 text-sky-400" />
              Pro Export Studio
            </h2>
            <p className="text-[11px] text-slate-400">
              {project.clips.length} klip • {zoomCount} Zoom In/Out • {overlayCount} Anotasi/MG
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[#1c2336] text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs max-h-[76vh] overflow-y-auto">
          {/* Format Selector */}
          <div>
            <div className="text-[10px] uppercase font-semibold text-slate-400 mb-1.5">
              Output Format
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "mp4", title: "MP4 (H.264)", desc: "YouTube & Tutorial", icon: Film },
                  { id: "gif", title: "Animated GIF", desc: "Docs & GitHub README", icon: Image },
                  { id: "webm", title: "WebM (VP9)", desc: "Web Ringan", icon: Film },
                ] as const
              ).map((f) => {
                const Icon = f.icon;
                const active = format === f.id;
                return (
                  <button
                    key={f.id}
                    onClick={() => {
                      setFormat(f.id);
                      if (f.id === "gif") setFps(15);
                      else if (fps < 24) setFps(30);
                    }}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      active
                        ? "bg-sky-500/15 border-sky-400 text-white"
                        : "bg-[#0d1019] border-[#222a40] text-slate-400 hover:text-white"
                    }`}
                  >
                    <div className="font-semibold flex items-center gap-1.5">
                      <Icon className="w-3.5 h-3.5 text-sky-400" />
                      {f.title}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">{f.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Resolution & FPS */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-[10px] uppercase font-semibold text-slate-400 mb-1.5">
                Resolution
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {RESOLUTIONS.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => setResId(r.id)}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer ${
                      resId === r.id
                        ? "bg-sky-500/20 border-sky-400 text-sky-200"
                        : "bg-[#0d1019] border-[#222a40] text-slate-400 hover:text-white"
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <div>
                <div className="text-[10px] uppercase font-semibold text-slate-400 mb-1.5">
                  Frame Rate ({format === "gif" ? "GIF Smoothness" : "FPS"})
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {activeFpsChoices.map((rate) => (
                    <button
                      key={rate}
                      onClick={() => setFps(rate)}
                      className={`py-1.5 rounded-lg border text-[11px] font-mono font-semibold cursor-pointer ${
                        effectiveFps === rate
                          ? "bg-amber-500/20 border-amber-400 text-amber-200"
                          : "bg-[#0d1019] border-[#222a40] text-slate-400 hover:text-white"
                      }`}
                    >
                      {rate}fps
                    </button>
                  ))}
                </div>
              </div>

              {format !== "gif" && (
                <div>
                  <div className="text-[10px] uppercase font-semibold text-slate-400 mb-1">
                    Quality Preset
                  </div>
                  <select
                    value={quality}
                    onChange={(e) => setQuality(e.target.value as ExportOptions["quality"])}
                    className="w-full bg-[#0d1019] border border-[#222a40] rounded-lg px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="ultra">Ultra (Master • CRF 16)</option>
                    <option value="high">High (YouTube Recommended • CRF 19)</option>
                    <option value="balanced">Balanced (CRF 23)</option>
                    <option value="web">Small Web / Chat (CRF 27)</option>
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* Export Range */}
          <div className="p-3 rounded-xl bg-[#0d1019] border border-[#1f273b] space-y-2">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="font-medium text-slate-200">Custom Export Range (Potong Bagian Tertentu)</span>
              <input
                type="checkbox"
                checked={useCustomRange}
                onChange={(e) => setUseCustomRange(e.target.checked)}
                className="accent-sky-400"
              />
            </label>
            {useCustomRange && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <label className="text-[10px] text-slate-400">Start (detik)</label>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={rangeStart}
                    onChange={(e) => setRangeStart(e.target.value)}
                    className="mt-1 w-full bg-[#141926] border border-[#252e45] rounded px-2 py-1 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-400">End (detik)</label>
                  <input
                    type="number"
                    min={0.5}
                    step={0.5}
                    value={rangeEnd}
                    onChange={(e) => setRangeEnd(e.target.value)}
                    className="mt-1 w-full bg-[#141926] border border-[#252e45] rounded px-2 py-1 text-xs text-white"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Feature Toggles */}
          <div className="space-y-2">
            {format === "mp4" && (
              <label className="flex items-center justify-between p-2.5 rounded-xl bg-[#0d1019] border border-[#1f273b] cursor-pointer">
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-emerald-400" />
                  <div>
                    <div className="font-medium text-white">Intel Quick Sync (h264_qsv)</div>
                    <div className="text-[10px] text-slate-400">
                      Akselerasi hardware Intel UHD 620 (otomatis fallback ke libx264)
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={preferQsv}
                  onChange={(e) => setPreferQsv(e.target.checked)}
                  className="accent-emerald-500"
                />
              </label>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center justify-between p-2.5 rounded-xl bg-[#0d1019] border border-[#1f273b] cursor-pointer">
                <span className="text-slate-200">Wallpaper Frame & Padding</span>
                <input
                  type="checkbox"
                  checked={includeFrame}
                  onChange={(e) => setIncludeFrame(e.target.checked)}
                  className="accent-sky-400"
                />
              </label>
              {format !== "gif" && (
                <label className="flex items-center justify-between p-2.5 rounded-xl bg-[#0d1019] border border-[#1f273b] cursor-pointer">
                  <span className="text-slate-200">Include Audio Mix</span>
                  <input
                    type="checkbox"
                    checked={includeAudio}
                    onChange={(e) => setIncludeAudio(e.target.checked)}
                    className="accent-sky-400"
                  />
                </label>
              )}
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 whitespace-pre-wrap text-[11px]">
              {error}
            </div>
          )}

          {result && (
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 space-y-2">
              <div className="font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>{result.message}</span>
              </div>
              <div className="text-[11px] text-slate-300 break-all">{result.outputPath}</div>
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span>
                  {result.encoderUsed} • {result.durationSeconds.toFixed(1)}s •{" "}
                  <strong className="text-white">{result.fileSizeMb} MB</strong>
                </span>
                <button
                  onClick={() => openInExplorer(result.outputPath)}
                  className="px-2.5 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-200 font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <FolderOpen className="w-3 h-3" /> Open Folder
                </button>
              </div>
              {result.qc && (
                <div className="pt-2 mt-1 border-t border-emerald-500/20 space-y-1.5 text-[10px]">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-200">Render Quality Control (FFprobe)</span>
                    <span
                      className={`px-1.5 py-0.5 rounded font-bold ${
                        result.qc.passed
                          ? "bg-emerald-500/25 text-emerald-200"
                          : "bg-amber-500/25 text-amber-200"
                      }`}
                    >
                      {result.qc.passed ? "QC PASSED" : "QC WARNING"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {result.qc.checks.map((ck) => (
                      <div
                        key={ck.name}
                        className="flex items-center justify-between px-2 py-1 rounded bg-black/25 text-slate-300"
                      >
                        <span className="truncate">{ck.name}</span>
                        <span className={ck.passed ? "text-emerald-300 font-mono" : "text-amber-300 font-mono"}>
                          {ck.passed ? "✓" : "!"} {ck.detail}
                        </span>
                      </div>
                    ))}
                  </div>
                  {result.qc.warnings.length > 0 && (
                    <div className="text-amber-300 space-y-0.5">
                      {result.qc.warnings.map((w, i) => (
                        <div key={i}>⚠ {w}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-[#1f273b] bg-[#0d1018] flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[#192030] hover:bg-[#222b40] text-xs text-slate-300 cursor-pointer"
          >
            Close
          </button>
          <button
            onClick={handleExport}
            disabled={isExporting || project.clips.length === 0}
            className="px-4 py-1.5 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 disabled:opacity-40 text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            {isExporting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Rendering {format.toUpperCase()}...</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Export {format.toUpperCase()}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
