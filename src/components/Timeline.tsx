import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlignHorizontalJustifyStart,
  ArrowUpRight,
  Eye,
  EyeOff,
  FastForward,
  Flag,
  Keyboard,
  Maximize2,
  Scissors,
  SquareDashedMousePointer,
  Trash2,
  Type,
  Undo2,
  Redo2,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import {
  type Clip,
  type CutRegion,
  type MediaAsset,
  type SpeedRegion,
  formatTimecode,
  getClipDuration,
  getClipEndTime,
} from "../types";
import { MIN_REGION_SEC, SPEED_PRESETS, clipCanLiveOn, mergeCuts, outputDuration } from "../lib/regions";
import { laneAtPoint, useAssetDrag } from "../lib/assetDrag";

const WaveformBars = React.memo(({ waveform, color }: { waveform: number[]; color: string }) => {
  if (waveform.length === 0) return null;
  const sampled = waveform.length > 96 ? waveform.slice(0, 96) : waveform;
  return (
    <div className="absolute inset-0 flex items-end gap-[1px] opacity-30 pointer-events-none px-0.5">
      {sampled.map((peak, i) => (
        <div
          key={i}
          style={{ height: `${Math.round(peak * 82)}%`, backgroundColor: color }}
          className="flex-1 rounded-t-xs"
        />
      ))}
    </div>
  );
});

const HEADER_W = 84;
const ROW_H: Record<string, number> = { zoom: 20, overlay: 20, broll: 28, video: 34, sfx: 26, bgm: 26, audio: 26 };
const REGION_ROW_H = 18;

const TOOL_BTN =
  "flex items-center justify-center gap-1 h-6 px-1.5 rounded text-[10px] border cursor-pointer transition shrink-0 disabled:opacity-30";

export const Timeline: React.FC = () => {
  const tracks = useEditorStore((s) => s.project.tracks);
  const clips = useEditorStore((s) => s.project.clips);
  const assets = useEditorStore((s) => s.project.assets);
  const markers = useEditorStore((s) => s.project.markers);
  const cutRegions = useEditorStore((s) => s.project.cutRegions ?? []);
  const speedRegions = useEditorStore((s) => s.project.speedRegions ?? []);
  const playhead = useEditorStore((s) => s.playhead);
  const pixelsPerSecond = useEditorStore((s) => s.pixelsPerSecond);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const selectedRegion = useEditorStore((s) => s.selectedRegion);

  const setPlayhead = useEditorStore((s) => s.setPlayhead);
  const setPixelsPerSecond = useEditorStore((s) => s.setPixelsPerSecond);
  const setSelectedClipId = useEditorStore((s) => s.setSelectedClipId);
  const setSelectedRegion = useEditorStore((s) => s.setSelectedRegion);
  const moveClip = useEditorStore((s) => s.moveClip);
  const trimClip = useEditorStore((s) => s.trimClip);
  const snapshot = useEditorStore((s) => s.snapshot);
  const deleteClip = useEditorStore((s) => s.deleteClip);
  const splitClipAtTime = useEditorStore((s) => s.splitClipAtTime);
  const toggleTrackMute = useEditorStore((s) => s.toggleTrackMute);
  const toggleTrackVisible = useEditorStore((s) => s.toggleTrackVisible);
  const addZoomBlock = useEditorStore((s) => s.addZoomBlock);
  const addTextOverlay = useEditorStore((s) => s.addTextOverlay);
  const addMarker = useEditorStore((s) => s.addMarker);
  const closeGapsOnMainTrack = useEditorStore((s) => s.closeGapsOnMainTrack);
  const getTimelineDuration = useEditorStore((s) => s.getTimelineDuration);
  const addCutRegion = useEditorStore((s) => s.addCutRegion);
  const addSpeedRegion = useEditorStore((s) => s.addSpeedRegion);
  const updateCutRegion = useEditorStore((s) => s.updateCutRegion);
  const updateSpeedRegion = useEditorStore((s) => s.updateSpeedRegion);
  const removeRegion = useEditorStore((s) => s.removeRegion);
  const clearRegions = useEditorStore((s) => s.clearRegions);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);

  const dragAsset = useAssetDrag((s) => s.asset);
  const dragOverTrack = useAssetDrag((s) => s.overTrackId);
  const dragOverValid = useAssetDrag((s) => s.overValid);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [timelineHeight, setTimelineHeight] = useState(214);
  const [snapGuideTime, setSnapGuideTime] = useState<number | null>(null);
  const [moveOverTrack, setMoveOverTrack] = useState<{ id: string; ok: boolean } | null>(null);

  // Ctrl + Scroll to smoothly zoom timeline around the mouse cursor (non-passive to block WebView page zoom)
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const st = useEditorStore.getState();
      const oldPps = st.pixelsPerSecond;
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      const nextPps = Math.max(12, Math.min(200, Math.round(oldPps * factor)));
      if (nextPps === oldPps) return;

      const rect = el.getBoundingClientRect();
      const cursorX = Math.max(0, e.clientX - rect.left - HEADER_W);
      const timeAtCursor = (el.scrollLeft + cursorX) / oldPps;
      st.setPixelsPerSecond(nextPps);
      requestAnimationFrame(() => {
        el.scrollLeft = Math.max(0, timeAtCursor * nextPps - cursorX);
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const assetMap = useMemo(() => {
    const m = new Map<string, MediaAsset>();
    for (const a of assets) m.set(a.id, a);
    return m;
  }, [assets]);

  const contentEnd = useMemo(() => clips.reduce((m, c) => Math.max(m, getClipEndTime(c)), 0), [clips]);
  const totalDuration = Math.max(getTimelineDuration(), 20);
  const laneWidth = Math.max(900, Math.ceil(totalDuration * pixelsPerSecond) + 200);
  const exportLen = useMemo(
    () => outputDuration(contentEnd, cutRegions, speedRegions),
    [contentEnd, cutRegions, speedRegions]
  );
  const hasRegions = cutRegions.length + speedRegions.length > 0;

  const selectedSpeed: SpeedRegion | null =
    selectedRegion?.kind === "speed" ? speedRegions.find((r) => r.id === selectedRegion.id) ?? null : null;
  const selectedCut: CutRegion | null =
    selectedRegion?.kind === "cut" ? cutRegions.find((r) => r.id === selectedRegion.id) ?? null : null;

  const startVerticalResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = timelineHeight;
    const onMove = (ev: MouseEvent) => setTimelineHeight(Math.max(130, Math.min(520, startH + (startY - ev.clientY))));
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const seekFromClientX = (clientX: number) => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const xInTracks = clientX - rect.left + el.scrollLeft - HEADER_W;
    setPlayhead(Math.max(0, xInTracks / pixelsPerSecond));
  };

  const handleRulerMouseDown = (e: React.MouseEvent) => {
    seekFromClientX(e.clientX);
    const onMove = (ev: MouseEvent) => seekFromClientX(ev.clientX);
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // ---- Clip drag (move incl. vertical lane change) & trim ----
  const startClipDrag = (e: React.MouseEvent, clip: Clip, mode: "move" | "trim-left" | "trim-right") => {
    if (e.button !== 0) return;
    e.stopPropagation();
    setSelectedClipId(clip.id);
    const track = tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) return;

    const initialX = e.clientX;
    const origStartTime = clip.startTime;
    const origSourceStart = clip.sourceStart;
    const origSourceEnd = clip.sourceEnd;
    const speed = clip.speed <= 0.05 ? 1 : clip.speed;
    const clipDur = getClipDuration(clip);
    let recorded = false;
    const record = () => {
      if (!recorded) {
        snapshot();
        recorded = true;
      }
    };

    const st = useEditorStore.getState();
    const snapPoints: number[] = [0, st.playhead];
    for (const c of st.project.clips) {
      if (c.id === clip.id) continue;
      snapPoints.push(c.startTime, getClipEndTime(c));
    }
    for (const r of st.project.cutRegions ?? []) snapPoints.push(r.start, r.end);
    for (const r of st.project.speedRegions ?? []) snapPoints.push(r.start, r.end);
    const snapThreshSec = 9 / pixelsPerSecond;

    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - initialX;
      if (!recorded && Math.abs(dx) < 2 && Math.abs(ev.movementY) < 1 && mode !== "move") return;
      const dt = dx / pixelsPerSecond;

      if (mode === "move") {
        let nextStart = Math.max(0, origStartTime + dt);
        let snapped: number | null = null;
        if (!ev.altKey) {
          for (const sp of snapPoints) {
            if (Math.abs(nextStart - sp) <= snapThreshSec) {
              nextStart = sp;
              snapped = sp;
              break;
            }
            if (Math.abs(nextStart + clipDur - sp) <= snapThreshSec) {
              nextStart = Math.max(0, sp - clipDur);
              snapped = sp;
              break;
            }
          }
        }
        setSnapGuideTime(snapped);

        // vertical: switch lane when the pointer is over a compatible one
        const hit = laneAtPoint(ev.clientX, ev.clientY);
        let targetTrackId: string | undefined;
        if (hit) {
          const tr = useEditorStore.getState().project.tracks.find((t) => t.id === hit.trackId);
          if (tr && tr.id !== clip.trackId) {
            const ok = clipCanLiveOn(clip, tr);
            setMoveOverTrack({ id: tr.id, ok });
            if (ok) targetTrackId = tr.id;
          } else {
            setMoveOverTrack(null);
          }
        }
        if (Math.abs(dx) >= 2 || targetTrackId) {
          record();
          moveClip(clip.id, nextStart, targetTrackId, false);
        }
      } else if (mode === "trim-left") {
        record();
        const deltaSrc = dt * speed;
        const nextSrcStart = Math.max(0, Math.min(origSourceEnd - 0.15, origSourceStart + deltaSrc));
        const shift = (nextSrcStart - origSourceStart) / speed;
        trimClip(clip.id, nextSrcStart, origSourceEnd, Math.max(0, origStartTime + shift), false);
      } else {
        record();
        const deltaSrc = dt * speed;
        const nextSrcEnd = Math.max(origSourceStart + 0.15, origSourceEnd + deltaSrc);
        trimClip(clip.id, origSourceStart, nextSrcEnd, undefined, false);
      }
    };

    const onUp = () => {
      setSnapGuideTime(null);
      setMoveOverTrack(null);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // ---- Region drag (cut / speed) ----
  const startRegionDrag = (
    e: React.MouseEvent,
    kind: "cut" | "speed",
    region: CutRegion | SpeedRegion,
    mode: "move" | "l" | "r"
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    setSelectedRegion({ kind, id: region.id });
    snapshot();
    const x0 = e.clientX;
    const s0 = region.start;
    const e0 = region.end;
    const len = e0 - s0;
    const apply = (patch: Partial<CutRegion & SpeedRegion>) =>
      kind === "cut" ? updateCutRegion(region.id, patch) : updateSpeedRegion(region.id, patch);

    const onMove = (ev: MouseEvent) => {
      const dt = (ev.clientX - x0) / pixelsPerSecond;
      if (mode === "move") {
        const ns = Math.max(0, s0 + dt);
        apply({ start: ns, end: ns + len });
      } else if (mode === "l") {
        apply({ start: Math.max(0, Math.min(e0 - MIN_REGION_SEC, s0 + dt)) });
      } else {
        apply({ end: Math.max(s0 + MIN_REGION_SEC, e0 + dt) });
      }
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      if (kind === "cut") {
        useEditorStore.setState((s) => ({
          project: { ...s.project, cutRegions: mergeCuts(s.project.cutRegions ?? []) },
        }));
      }
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const createRegionAtClick = (e: React.MouseEvent, kind: "cut" | "speed") => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const t = Math.max(0, (e.clientX - rect.left) / pixelsPerSecond);
    if (kind === "cut") addCutRegion(t, t + 2);
    else addSpeedRegion(t, t + 2, 2);
  };

  const handleFitTimeline = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const availW = Math.max(400, el.clientWidth - HEADER_W - 40);
    const dur = Math.max(10, contentEnd || getTimelineDuration());
    setPixelsPerSecond(Math.round(availW / dur));
  };

  const regionSpan = (): [number, number] => {
    // default region: 2s starting at playhead (or the selected clip's span)
    const sel = clips.find((c) => c.id === selectedClipId && (c.kind === "video" || c.kind === "broll"));
    if (sel) return [sel.startTime, getClipEndTime(sel)];
    return [playhead, playhead + 2];
  };

  const tickStep = pixelsPerSecond >= 80 ? 1 : pixelsPerSecond >= 35 ? 2 : pixelsPerSecond >= 18 ? 5 : 10;
  const ticks = useMemo(() => {
    const arr: number[] = [];
    for (let t = 0; t <= totalDuration + tickStep; t += tickStep) arr.push(t);
    return arr;
  }, [totalDuration, tickStep]);

  const badgeColor = (kind: string) =>
    kind === "zoom"
      ? "text-sky-400"
      : kind === "overlay"
      ? "text-pink-400"
      : kind === "broll"
      ? "text-emerald-400"
      : kind === "video"
      ? "text-amber-300"
      : "text-violet-300";

  const laneBg = (trackId: string, kind: string) => {
    if (dragAsset && dragOverTrack === trackId) {
      return dragOverValid ? "bg-emerald-500/20 ring-1 ring-inset ring-emerald-400" : "bg-rose-500/20 ring-1 ring-inset ring-rose-400";
    }
    if (moveOverTrack && moveOverTrack.id === trackId) {
      return moveOverTrack.ok ? "bg-sky-500/15 ring-1 ring-inset ring-sky-400" : "bg-rose-500/15 ring-1 ring-inset ring-rose-400";
    }
    if (dragAsset) {
      // hint compatible lanes while dragging
      const ok = dragAsset.kind === "audio" ? kind === "sfx" || kind === "bgm" || kind === "audio" : kind === "video" || kind === "broll";
      return ok ? "bg-sky-500/[0.06]" : "";
    }
    return "";
  };

  return (
    <section
      style={{ height: timelineHeight }}
      className="w-full studio-panel border-t flex flex-col shrink-0 select-none relative"
    >
      {/* Vertical resize handle */}
      <div
        onMouseDown={startVerticalResize}
        title="Tarik untuk mengubah tinggi Timeline"
        className="h-1 w-full cursor-ns-resize bg-[#161b28] hover:bg-sky-500/70 transition-colors shrink-0"
      />

      {/* Compact toolbar */}
      <div className="h-8 px-2 border-b border-[#1d2333] bg-[#0e111a] flex items-center gap-1 text-xs shrink-0 overflow-x-auto">
        <button onClick={undo} className={`${TOOL_BTN} border-transparent text-slate-400 hover:text-white hover:bg-[#1a2030]`} title="Undo (Ctrl+Z)">
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button onClick={redo} className={`${TOOL_BTN} border-transparent text-slate-400 hover:text-white hover:bg-[#1a2030]`} title="Redo (Ctrl+Y)">
          <Redo2 className="w-3.5 h-3.5" />
        </button>
        <div className="h-4 w-px bg-[#22293b] mx-0.5" />
        <button onClick={() => setPixelsPerSecond(pixelsPerSecond - 10)} className={`${TOOL_BTN} border-transparent text-slate-400 hover:text-white hover:bg-[#1a2030]`} title="Zoom out timeline">
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <input
          type="range"
          min={12}
          max={200}
          value={pixelsPerSecond}
          onChange={(e) => setPixelsPerSecond(Number(e.target.value))}
          className="w-16 accent-amber-400 cursor-pointer shrink-0"
        />
        <button onClick={() => setPixelsPerSecond(pixelsPerSecond + 10)} className={`${TOOL_BTN} border-transparent text-slate-400 hover:text-white hover:bg-[#1a2030]`} title="Zoom in timeline">
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button onClick={handleFitTimeline} className={`${TOOL_BTN} border-transparent text-slate-400 hover:text-white hover:bg-[#1a2030]`} title="Fit ke layar">
          <Maximize2 className="w-3.5 h-3.5" />
        </button>

        <div className="h-4 w-px bg-[#22293b] mx-0.5" />

        <button
          onClick={() => splitClipAtTime(playhead)}
          className={`${TOOL_BTN} border-[#26304a] bg-[#171c2b] hover:bg-[#22293d] text-slate-200`}
          title="Split klip di playhead (Ctrl+B)"
        >
          <Scissors className="w-3 h-3 text-sky-400" />
          <span>Split</span>
        </button>
        <button
          onClick={() => {
            const [a, b] = regionSpan();
            addCutRegion(a, b);
          }}
          className={`${TOOL_BTN} border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-200`}
          title="Cut (non-destruktif): buang bagian ini dari preview & export. Bisa dikembalikan kapan saja. Atau double-klik lane CUT."
        >
          <Scissors className="w-3 h-3" />
          <span>Cut</span>
        </button>
        <button
          onClick={() => {
            const [a, b] = regionSpan();
            addSpeedRegion(a, b, 2);
          }}
          className={`${TOOL_BTN} border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200`}
          title="Speed (non-destruktif): percepat/perlambat bagian ini. Atau double-klik lane SPEED."
        >
          <FastForward className="w-3 h-3" />
          <span>Speed</span>
        </button>

        {selectedSpeed && (
          <div className="flex items-center gap-0.5 pl-1 shrink-0">
            {SPEED_PRESETS.map((sp) => (
              <button
                key={sp}
                onClick={() => {
                  snapshot();
                  updateSpeedRegion(selectedSpeed.id, { speed: sp });
                }}
                className={`h-6 px-1 rounded text-[10px] font-mono cursor-pointer border ${
                  Math.abs(selectedSpeed.speed - sp) < 0.001
                    ? "bg-amber-400 text-slate-950 border-amber-300"
                    : "bg-[#171c2b] border-[#26304a] text-amber-200 hover:bg-[#22293d]"
                }`}
              >
                {sp}×
              </button>
            ))}
            <input
              type="number"
              min={0.1}
              max={16}
              step={0.05}
              value={Number(selectedSpeed.speed.toFixed(2))}
              onFocus={snapshot}
              onChange={(e) => updateSpeedRegion(selectedSpeed.id, { speed: Number(e.target.value) })}
              className="w-14 h-6 bg-[#0c0f17] border border-[#26304a] rounded px-1 text-[10px] text-amber-200 font-mono"
              title="Kecepatan custom (0.1×–16×)"
            />
          </div>
        )}
        {(selectedSpeed || selectedCut) && (
          <button
            onClick={() => selectedRegion && removeRegion(selectedRegion.kind, selectedRegion.id)}
            className={`${TOOL_BTN} border-[#26304a] bg-[#171c2b] hover:bg-rose-500/20 text-slate-300 hover:text-rose-300`}
            title={selectedCut ? "Kembalikan bagian yang di-cut (hapus region)" : "Hapus region speed (kembali 1×)"}
          >
            <Trash2 className="w-3 h-3" />
            <span>{selectedCut ? "Restore" : "Hapus"}</span>
          </button>
        )}

        <div className="h-4 w-px bg-[#22293b] mx-0.5" />

        <button
          onClick={() => addZoomBlock({ startTime: playhead, duration: 2.8, scale: 1.5, x: 0.5, y: 0.5 })}
          className={`${TOOL_BTN} border-sky-500/35 bg-sky-500/15 hover:bg-sky-500/25 text-sky-200`}
          title="Tambah Zoom di lane ZOOM"
        >
          <ZoomIn className="w-3 h-3" />
          <span>Zoom</span>
        </button>
        <button
          onClick={() =>
            addTextOverlay({ text: "Klik di sini", startTime: playhead, duration: 3, style: "highlight-box", overlayX: 0.5, overlayY: 0.5, overlayW: 0.24, overlayH: 0.14 })
          }
          className={`${TOOL_BTN} border-[#26304a] bg-[#171c2b] hover:bg-[#22293d] text-amber-200`}
          title="Highlight Box"
        >
          <SquareDashedMousePointer className="w-3 h-3 text-amber-400" />
        </button>
        <button
          onClick={() => addTextOverlay({ text: "Menu ini", startTime: playhead, duration: 2.5, style: "arrow", overlayX: 0.45, overlayY: 0.45 })}
          className={`${TOOL_BTN} border-[#26304a] bg-[#171c2b] hover:bg-[#22293d] text-rose-200`}
          title="Panah penunjuk"
        >
          <ArrowUpRight className="w-3 h-3 text-rose-400" />
        </button>
        <button
          onClick={() => addTextOverlay({ text: "Ctrl + S", subtitle: "Simpan Proyek", startTime: playhead, duration: 2.5, style: "keycap", position: "bottom" })}
          className={`${TOOL_BTN} border-[#26304a] bg-[#171c2b] hover:bg-[#22293d] text-cyan-200`}
          title="Keycap shortcut"
        >
          <Keyboard className="w-3 h-3 text-cyan-400" />
        </button>
        <button
          onClick={() => addTextOverlay({ text: "Langkah 1", subtitle: "Penjelasan singkat", startTime: playhead, duration: 3, style: "callout", position: "top" })}
          className={`${TOOL_BTN} border-[#26304a] bg-[#171c2b] hover:bg-[#22293d] text-pink-200`}
          title="Teks callout"
        >
          <Type className="w-3 h-3 text-pink-400" />
        </button>
        <button
          onClick={() => addMarker(playhead, `Step ${markers.length + 1}`)}
          className={`${TOOL_BTN} border-[#26304a] bg-[#171c2b] hover:bg-[#22293d] text-slate-200`}
          title="Marker"
        >
          <Flag className="w-3 h-3 text-sky-400" />
        </button>
        <button
          onClick={closeGapsOnMainTrack}
          className={`${TOOL_BTN} border-[#26304a] bg-[#171c2b] hover:bg-[#22293d] text-emerald-300`}
          title="Rapatkan celah kosong di V1"
        >
          <AlignHorizontalJustifyStart className="w-3 h-3" />
        </button>
        <button
          onClick={() => selectedClipId && deleteClip(selectedClipId)}
          disabled={!selectedClipId}
          className={`${TOOL_BTN} border-[#26304a] bg-[#171c2b] hover:bg-rose-500/20 text-slate-300 hover:text-rose-300`}
          title="Hapus klip terpilih (Del)"
        >
          <Trash2 className="w-3 h-3" />
        </button>

        <div className="flex-1" />
        {hasRegions && (
          <button
            onClick={() => {
              if (window.confirm("Hapus semua region Cut & Speed? (media asli tidak berubah)")) clearRegions();
            }}
            className="text-[10px] text-slate-500 hover:text-rose-300 cursor-pointer shrink-0"
            title="Hapus semua region"
          >
            reset region
          </button>
        )}
        <span className="text-[10px] font-mono text-slate-500 shrink-0" title="Durasi hasil export setelah Cut & Speed">
          {formatTimecode(playhead)} · out {formatTimecode(exportLen)}
        </span>
      </div>

      {/* Scroll area */}
      <div ref={scrollContainerRef} className="flex-1 overflow-auto relative bg-[#090c12]">
        <div style={{ width: HEADER_W + laneWidth }} className="relative min-h-full">
          {/* Ruler */}
          <div className="sticky top-0 z-30 flex h-5 bg-[#0e121c] border-b border-[#1d2333]">
            <div
              style={{ width: HEADER_W }}
              className="sticky left-0 z-40 bg-[#0c0f17] border-r border-[#1d2333] px-2 flex items-center text-[9px] font-mono text-slate-500 shrink-0"
            >
              {formatTimecode(playhead).slice(0, 7)}
            </div>
            <div onMouseDown={handleRulerMouseDown} style={{ width: laneWidth }} className="relative cursor-ew-resize shrink-0">
              {ticks.map((t) => (
                <div
                  key={t}
                  style={{ left: t * pixelsPerSecond }}
                  className="absolute top-0 bottom-0 border-l border-[#232b40] pl-1 text-[9px] font-mono text-slate-500 flex items-center"
                >
                  {formatTimecode(t).slice(0, 5)}
                </div>
              ))}
              {markers.map((m) => (
                <div
                  key={m.id}
                  style={{ left: m.time * pixelsPerSecond }}
                  title={`${m.label} (${formatTimecode(m.time)})`}
                  className="absolute top-0 -translate-x-1/2 flex items-center gap-0.5 px-1 rounded bg-sky-500/25 border border-sky-400/60 text-[8px] text-sky-200 pointer-events-none"
                >
                  <Flag className="w-2 h-2" />
                  <span className="max-w-16 truncate">{m.label}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="relative">
            {/* CUT lane */}
            <div className="flex border-b border-[#141925]" style={{ height: REGION_ROW_H }}>
              <div
                style={{ width: HEADER_W }}
                className="sticky left-0 z-20 bg-[#0c0f17] border-r border-[#1d2333] px-2 flex items-center text-[9px] font-semibold text-rose-300 shrink-0"
                title="Region Cut (non-destruktif). Double-klik di lane untuk membuat."
              >
                ✂ CUT
              </div>
              <div
                onDoubleClick={(e) => e.target === e.currentTarget && createRegionAtClick(e, "cut")}
                onMouseDown={(e) => {
                  if (e.target === e.currentTarget) setSelectedRegion(null);
                }}
                style={{ width: laneWidth }}
                className="relative shrink-0"
              >
                {cutRegions.map((r) => {
                  const sel = selectedRegion?.kind === "cut" && selectedRegion.id === r.id;
                  return (
                    <div
                      key={r.id}
                      onMouseDown={(e) => startRegionDrag(e, "cut", r, "move")}
                      style={{
                        left: r.start * pixelsPerSecond,
                        width: Math.max(8, (r.end - r.start) * pixelsPerSecond),
                        backgroundImage:
                          "repeating-linear-gradient(45deg, rgba(244,63,94,0.45) 0 6px, rgba(244,63,94,0.2) 6px 12px)",
                      }}
                      className={`absolute top-0.5 bottom-0.5 rounded border cursor-grab ${
                        sel ? "border-rose-300 ring-1 ring-rose-300" : "border-rose-500/70"
                      }`}
                      title={`Cut ${formatTimecode(r.start)}–${formatTimecode(r.end)} (-${(r.end - r.start).toFixed(1)}s)`}
                    >
                      <span className="absolute inset-0 px-1 text-[9px] text-rose-100 truncate leading-[14px] pointer-events-none">
                        −{(r.end - r.start).toFixed(1)}s
                      </span>
                      <div onMouseDown={(e) => startRegionDrag(e, "cut", r, "l")} className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-white/60" />
                      <div onMouseDown={(e) => startRegionDrag(e, "cut", r, "r")} className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-white/60" />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* SPEED lane */}
            <div className="flex border-b border-[#141925]" style={{ height: REGION_ROW_H }}>
              <div
                style={{ width: HEADER_W }}
                className="sticky left-0 z-20 bg-[#0c0f17] border-r border-[#1d2333] px-2 flex items-center text-[9px] font-semibold text-amber-300 shrink-0"
                title="Region Speed (non-destruktif). Double-klik di lane untuk membuat."
              >
                ⏩ SPEED
              </div>
              <div
                onDoubleClick={(e) => e.target === e.currentTarget && createRegionAtClick(e, "speed")}
                onMouseDown={(e) => {
                  if (e.target === e.currentTarget) setSelectedRegion(null);
                }}
                style={{ width: laneWidth }}
                className="relative shrink-0"
              >
                {speedRegions.map((r) => {
                  const sel = selectedRegion?.kind === "speed" && selectedRegion.id === r.id;
                  const slow = r.speed < 1;
                  return (
                    <div
                      key={r.id}
                      onMouseDown={(e) => startRegionDrag(e, "speed", r, "move")}
                      style={{
                        left: r.start * pixelsPerSecond,
                        width: Math.max(8, (r.end - r.start) * pixelsPerSecond),
                      }}
                      className={`absolute top-0.5 bottom-0.5 rounded border cursor-grab ${
                        slow ? "bg-sky-500/35" : "bg-amber-500/35"
                      } ${sel ? "border-amber-200 ring-1 ring-amber-200" : slow ? "border-sky-400/70" : "border-amber-500/70"}`}
                      title={`Speed ${r.speed}× ${formatTimecode(r.start)}–${formatTimecode(r.end)}`}
                    >
                      <span className="absolute inset-0 px-1 text-[9px] font-mono text-white truncate leading-[14px] pointer-events-none">
                        {Number(r.speed.toFixed(2))}×
                      </span>
                      <div onMouseDown={(e) => startRegionDrag(e, "speed", r, "l")} className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-white/60" />
                      <div onMouseDown={(e) => startRegionDrag(e, "speed", r, "r")} className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-white/60" />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* TRACK ROWS */}
            {tracks.map((track) => {
              const laneClips = clips.filter((c) => c.trackId === track.id);
              const rowH = ROW_H[track.kind] ?? 26;
              return (
                <div key={track.id} className="flex border-b border-[#141925]" style={{ height: rowH }}>
                  <div
                    style={{ width: HEADER_W }}
                    className="sticky left-0 z-20 bg-[#0c0f17] border-r border-[#1d2333] px-1.5 flex items-center justify-between text-[10px] shrink-0"
                  >
                    <span className={`truncate font-semibold ${badgeColor(track.kind)}`} title={track.name}>
                      {track.name}
                    </span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        onClick={() => toggleTrackVisible(track.id)}
                        className={`p-0.5 rounded hover:bg-[#1c2233] cursor-pointer ${track.visible ? "text-slate-500" : "text-rose-400"}`}
                        title="Tampil/sembunyikan"
                      >
                        {track.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      </button>
                      {track.kind !== "zoom" && track.kind !== "overlay" && (
                        <button
                          onClick={() => toggleTrackMute(track.id)}
                          className={`p-0.5 rounded hover:bg-[#1c2233] cursor-pointer ${track.muted ? "text-amber-400" : "text-slate-500"}`}
                          title="Mute"
                        >
                          {track.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                        </button>
                      )}
                    </div>
                  </div>

                  <div
                    data-lane-track={track.id}
                    onMouseDown={(e) => {
                      if (e.target === e.currentTarget) {
                        setSelectedClipId(null);
                        setSelectedRegion(null);
                        seekFromClientX(e.clientX);
                      }
                    }}
                    style={{ width: laneWidth }}
                    className={`relative shrink-0 ${track.visible ? "" : "opacity-35"} ${laneBg(track.id, track.kind)}`}
                  >
                    {laneClips.map((clip) => {
                      const left = clip.startTime * pixelsPerSecond;
                      const width = Math.max(14, getClipDuration(clip) * pixelsPerSecond);
                      const isSelected = clip.id === selectedClipId;
                      const asset = clip.assetId ? assetMap.get(clip.assetId) : null;
                      return (
                        <div
                          key={clip.id}
                          onMouseDown={(e) => startClipDrag(e, clip, "move")}
                          style={{
                            left,
                            width,
                            backgroundColor: `${clip.color}32`,
                            borderColor: isSelected ? "#fbbf24" : `${clip.color}99`,
                          }}
                          className={`absolute top-0.5 bottom-0.5 rounded border overflow-hidden cursor-grab active:cursor-grabbing ${
                            isSelected ? "ring-1 ring-amber-400 shadow-lg shadow-amber-500/20 z-10" : ""
                          }`}
                        >
                          {asset && asset.waveform.length > 0 && (
                            <WaveformBars waveform={asset.waveform} color={clip.color} />
                          )}
                          <div className="relative z-10 h-full px-1.5 flex items-center justify-between gap-1 text-[10px] font-medium text-white truncate pointer-events-none">
                            <span className="truncate">
                              {clip.kind === "zoom"
                                ? `🔍 ${(clip.zoomScale ?? 1.5).toFixed(1)}x`
                                : clip.overlayText
                                ? `${clip.overlayStyle === "keycap" ? "⌨ " : clip.overlayStyle === "arrow" ? "↗ " : clip.overlayStyle === "highlight-box" ? "▢ " : "T: "}${clip.overlayText}`
                                : clip.name}
                            </span>
                            {clip.speed !== 1 && (
                              <span className="px-1 rounded bg-black/55 text-[9px] text-amber-300 shrink-0">
                                {clip.speed}x
                              </span>
                            )}
                          </div>
                          <div
                            onMouseDown={(e) => startClipDrag(e, clip, "trim-left")}
                            className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-amber-400/90 z-20"
                          />
                          <div
                            onMouseDown={(e) => startClipDrag(e, clip, "trim-right")}
                            className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-amber-400/90 z-20"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* Full-height cut shading + speed tint (visual feedback across every lane) */}
            <div className="absolute top-0 bottom-0 pointer-events-none z-[15]" style={{ left: HEADER_W, width: laneWidth }}>
              {cutRegions.map((r) => (
                <div
                  key={r.id}
                  style={{
                    left: r.start * pixelsPerSecond,
                    width: (r.end - r.start) * pixelsPerSecond,
                    backgroundImage:
                      "repeating-linear-gradient(45deg, rgba(244,63,94,0.16) 0 5px, rgba(244,63,94,0.05) 5px 10px)",
                  }}
                  className="absolute top-0 bottom-0 border-x border-rose-500/40"
                />
              ))}
              {speedRegions.map((r) => (
                <div
                  key={r.id}
                  style={{ left: r.start * pixelsPerSecond, width: (r.end - r.start) * pixelsPerSecond }}
                  className={`absolute top-0 bottom-0 ${r.speed < 1 ? "bg-sky-400/[0.07]" : "bg-amber-400/[0.07]"}`}
                />
              ))}
            </div>

            {/* Snap guide */}
            {snapGuideTime !== null && (
              <div
                style={{ left: HEADER_W + snapGuideTime * pixelsPerSecond }}
                className="absolute top-0 bottom-0 w-px bg-amber-400/90 z-[25] pointer-events-none"
              />
            )}
          </div>

          {/* Playhead */}
          <div
            style={{ left: HEADER_W + playhead * pixelsPerSecond }}
            className="playhead-needle absolute top-0 bottom-0 w-[1.5px] z-[35] pointer-events-none"
          >
            <div className="sticky top-0 w-2.5 h-3 bg-amber-500 -translate-x-1/2 rounded-b-sm shadow" />
          </div>
        </div>
      </div>
    </section>
  );
};
