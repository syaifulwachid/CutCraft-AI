import React, { useMemo, useRef, useState } from "react";
import {
  AlignHorizontalJustifyStart,
  ArrowUpRight,
  Eye,
  EyeOff,
  Flag,
  Keyboard,
  Maximize2,
  Scissors,
  SquareDashedMousePointer,
  Trash2,
  Type,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { type Clip, type MediaAsset, formatTimecode, getClipDuration, getClipEndTime } from "../types";

const WaveformBars = React.memo(({ waveform, color }: { waveform: number[]; color: string }) => {
  if (waveform.length === 0) return null;
  const sampled = waveform.length > 64 ? waveform.slice(0, 64) : waveform;
  return (
    <div className="absolute inset-0 flex items-end gap-[1px] opacity-30 pointer-events-none px-0.5">
      {sampled.map((peak, i) => (
        <div
          key={i}
          style={{
            height: `${Math.round(peak * 82)}%`,
            backgroundColor: color,
          }}
          className="flex-1 rounded-t-xs"
        />
      ))}
    </div>
  );
});

const HEADER_W = 148;

export const Timeline: React.FC = () => {
  // Granular Zustand selectors
  const tracks = useEditorStore((s) => s.project.tracks);
  const clips = useEditorStore((s) => s.project.clips);
  const assets = useEditorStore((s) => s.project.assets);
  const markers = useEditorStore((s) => s.project.markers);
  const playhead = useEditorStore((s) => s.playhead);
  const pixelsPerSecond = useEditorStore((s) => s.pixelsPerSecond);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);

  const setPlayhead = useEditorStore((s) => s.setPlayhead);
  const setPixelsPerSecond = useEditorStore((s) => s.setPixelsPerSecond);
  const setSelectedClipId = useEditorStore((s) => s.setSelectedClipId);
  const moveClip = useEditorStore((s) => s.moveClip);
  const trimClip = useEditorStore((s) => s.trimClip);
  const deleteClip = useEditorStore((s) => s.deleteClip);
  const splitClipAtTime = useEditorStore((s) => s.splitClipAtTime);
  const toggleTrackMute = useEditorStore((s) => s.toggleTrackMute);
  const toggleTrackVisible = useEditorStore((s) => s.toggleTrackVisible);
  const addZoomBlock = useEditorStore((s) => s.addZoomBlock);
  const addTextOverlay = useEditorStore((s) => s.addTextOverlay);
  const addMarker = useEditorStore((s) => s.addMarker);
  const closeGapsOnMainTrack = useEditorStore((s) => s.closeGapsOnMainTrack);
  const getTimelineDuration = useEditorStore((s) => s.getTimelineDuration);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [timelineHeight, setTimelineHeight] = useState(268);
  const [snapGuideTime, setSnapGuideTime] = useState<number | null>(null);

  const assetMap = useMemo(() => {
    const m = new Map<string, MediaAsset>();
    for (const a of assets) m.set(a.id, a);
    return m;
  }, [assets]);

  const totalDuration = Math.max(getTimelineDuration(), 30);
  const laneWidth = Math.max(1000, Math.ceil(totalDuration * pixelsPerSecond) + 260);

  // Draggable top splitter to resize timeline vertically
  const startVerticalResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = timelineHeight;
    const onMove = (ev: MouseEvent) => {
      const next = Math.max(170, Math.min(480, startH + (startY - ev.clientY)));
      setTimelineHeight(next);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Ruler scrubbing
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

  // Clip drag & trim with Magnetic Snapping (Alt disables snap)
  const startClipDrag = (
    e: React.MouseEvent,
    clip: Clip,
    mode: "move" | "trim-left" | "trim-right"
  ) => {
    e.stopPropagation();
    setSelectedClipId(clip.id);

    const initialX = e.clientX;
    const origStartTime = clip.startTime;
    const origSourceStart = clip.sourceStart;
    const origSourceEnd = clip.sourceEnd;
    const speed = clip.speed;
    const clipDur = getClipDuration(clip);

    // Precompute snap points once at drag start
    const snapPoints: number[] = [0, useEditorStore.getState().playhead];
    for (const c of useEditorStore.getState().project.clips) {
      if (c.id === clip.id) continue;
      snapPoints.push(c.startTime, getClipEndTime(c));
    }
    const snapThreshSec = 9 / pixelsPerSecond;

    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - initialX;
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
        moveClip(clip.id, nextStart);
      } else if (mode === "trim-left") {
        const deltaSrc = dt * speed;
        const nextSrcStart = Math.max(0, Math.min(origSourceEnd - 0.15, origSourceStart + deltaSrc));
        const shift = (nextSrcStart - origSourceStart) / speed;
        trimClip(clip.id, nextSrcStart, origSourceEnd, Math.max(0, origStartTime + shift));
      } else if (mode === "trim-right") {
        const deltaSrc = dt * speed;
        const nextSrcEnd = Math.max(origSourceStart + 0.15, origSourceEnd + deltaSrc);
        trimClip(clip.id, origSourceStart, nextSrcEnd);
      }
    };

    const onUp = () => {
      setSnapGuideTime(null);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const handleFitTimeline = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const availW = Math.max(400, el.clientWidth - HEADER_W - 40);
    const dur = Math.max(10, getTimelineDuration());
    setPixelsPerSecond(Math.round(availW / dur));
  };

  const tickStep = pixelsPerSecond >= 80 ? 1 : pixelsPerSecond >= 35 ? 2 : 5;
  const ticks = useMemo(() => {
    const arr: number[] = [];
    for (let t = 0; t <= totalDuration + tickStep; t += tickStep) arr.push(t);
    return arr;
  }, [totalDuration, tickStep]);

  return (
    <section
      style={{ height: timelineHeight }}
      className="w-full studio-panel border-t flex flex-col shrink-0 select-none relative"
    >
      {/* Draggable Vertical Resize Handle */}
      <div
        onMouseDown={startVerticalResize}
        title="Tarik ke atas/bawah untuk mengubah tinggi Timeline"
        className="h-1.5 w-full cursor-ns-resize bg-[#161b28] hover:bg-sky-500/70 transition-colors shrink-0 flex items-center justify-center"
      >
        <div className="w-10 h-0.5 rounded-full bg-slate-600" />
      </div>

      {/* Sous-Chef Style Quick Tutorial Action Bar */}
      <div className="h-9 px-3 border-b border-[#1d2333] bg-[#0e111a] flex items-center justify-between gap-2 text-xs shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Zoom Slider + Fit */}
          <button
            onClick={() => setPixelsPerSecond(pixelsPerSecond - 12)}
            className="p-1 rounded hover:bg-[#1a2030] text-slate-400 hover:text-white cursor-pointer"
            title="Zoom Out Timeline"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <input
            type="range"
            min={14}
            max={160}
            value={pixelsPerSecond}
            onChange={(e) => setPixelsPerSecond(Number(e.target.value))}
            className="w-20 accent-amber-400 cursor-pointer"
          />
          <button
            onClick={() => setPixelsPerSecond(pixelsPerSecond + 12)}
            className="p-1 rounded hover:bg-[#1a2030] text-slate-400 hover:text-white cursor-pointer"
            title="Zoom In Timeline"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleFitTimeline}
            className="p-1 rounded hover:bg-[#1a2030] text-slate-400 hover:text-white cursor-pointer"
            title="Fit timeline to screen"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>

          <div className="h-4 w-px bg-[#22293b] mx-1" />

          {/* Quick Tutorial Inserts */}
          <button
            onClick={() => addZoomBlock({ startTime: playhead, duration: 2.8, scale: 1.5, x: 0.5, y: 0.5 })}
            className="flex items-center gap-1 px-2 py-1 rounded bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-[11px] text-sky-200 font-medium cursor-pointer"
            title="Tambah Zoom Block di track ZOOM"
          >
            <ZoomIn className="w-3 h-3 text-sky-400" />
            <span>+ Zoom</span>
          </button>

          <button
            onClick={() =>
              addTextOverlay({
                text: "Klik di sini",
                startTime: playhead,
                duration: 3.0,
                style: "highlight-box",
                overlayX: 0.5,
                overlayY: 0.5,
                overlayW: 0.24,
                overlayH: 0.14,
              })
            }
            className="flex items-center gap-1 px-2 py-1 rounded bg-[#171c2b] hover:bg-[#22293d] border border-[#26304a] text-[11px] text-amber-200 cursor-pointer"
            title="Tambah Highlight Box untuk menyorot tombol/menu"
          >
            <SquareDashedMousePointer className="w-3 h-3 text-amber-400" />
            <span>Box</span>
          </button>

          <button
            onClick={() =>
              addTextOverlay({
                text: "Menu ini",
                startTime: playhead,
                duration: 2.5,
                style: "arrow",
                overlayX: 0.45,
                overlayY: 0.45,
              })
            }
            className="flex items-center gap-1 px-2 py-1 rounded bg-[#171c2b] hover:bg-[#22293d] border border-[#26304a] text-[11px] text-rose-200 cursor-pointer"
            title="Tambah Panah Penunjuk"
          >
            <ArrowUpRight className="w-3 h-3 text-rose-400" />
            <span>Arrow</span>
          </button>

          <button
            onClick={() =>
              addTextOverlay({
                text: "Ctrl + S",
                subtitle: "Simpan Proyek",
                startTime: playhead,
                duration: 2.5,
                style: "keycap",
                position: "bottom",
              })
            }
            className="flex items-center gap-1 px-2 py-1 rounded bg-[#171c2b] hover:bg-[#22293d] border border-[#26304a] text-[11px] text-cyan-200 cursor-pointer"
            title="Tambah Shortcut Keyboard Keycap"
          >
            <Keyboard className="w-3 h-3 text-cyan-400" />
            <span>Keys</span>
          </button>

          <button
            onClick={() =>
              addTextOverlay({
                text: "Langkah 1",
                subtitle: "Penjelasan singkat",
                startTime: playhead,
                duration: 3.0,
                style: "callout",
                position: "top",
              })
            }
            className="flex items-center gap-1 px-2 py-1 rounded bg-[#171c2b] hover:bg-[#22293d] border border-[#26304a] text-[11px] text-pink-200 cursor-pointer"
            title="Tambah Teks Callout"
          >
            <Type className="w-3 h-3 text-pink-400" />
            <span>Text</span>
          </button>

          <button
            onClick={() => addMarker(playhead, `Step ${markers.length + 1}`)}
            className="flex items-center gap-1 px-2 py-1 rounded bg-[#171c2b] hover:bg-[#22293d] border border-[#26304a] text-[11px] text-slate-200 cursor-pointer"
            title="Tambah Marker di playhead"
          >
            <Flag className="w-3 h-3 text-sky-400" />
            <span>Marker</span>
          </button>

          <div className="h-4 w-px bg-[#22293b] mx-1" />

          <button
            onClick={closeGapsOnMainTrack}
            className="flex items-center gap-1 px-2 py-1 rounded bg-[#171c2b] hover:bg-[#22293d] border border-[#26304a] text-[11px] text-emerald-300 cursor-pointer"
            title="Rapatkan semua celah kosong di track V1 Screen"
          >
            <AlignHorizontalJustifyStart className="w-3 h-3" />
            <span>Close Gaps</span>
          </button>

          <button
            onClick={() => splitClipAtTime(playhead)}
            className="flex items-center gap-1 px-2 py-1 rounded bg-[#171c2b] hover:bg-[#22293d] text-[11px] text-slate-200 cursor-pointer"
            title="Split clip (Ctrl+B)"
          >
            <Scissors className="w-3 h-3 text-sky-400" />
            <span>Split</span>
          </button>

          <button
            onClick={() => selectedClipId && deleteClip(selectedClipId)}
            disabled={!selectedClipId}
            className="flex items-center gap-1 px-2 py-1 rounded bg-[#171c2b] hover:bg-rose-500/20 text-[11px] text-slate-300 hover:text-rose-300 disabled:opacity-30 cursor-pointer"
            title="Hapus klip terpilih (Del)"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>

        <span className="hidden 2xl:inline text-[10px] text-slate-500 shrink-0">
          Drag klip (auto-snap, tahan Alt = bebas) • Tarik tepi untuk trim • Scroll vertikal untuk semua track
        </span>
      </div>

      {/* Unified Synchronized Vertical + Horizontal Scroll Area */}
      <div ref={scrollContainerRef} className="flex-1 overflow-auto relative bg-[#090c12]">
        <div style={{ width: HEADER_W + laneWidth }} className="relative min-h-full">
          {/* STICKY TOP RULER ROW */}
          <div className="sticky top-0 z-30 flex h-6 bg-[#0e121c] border-b border-[#1d2333]">
            {/* Sticky Top-Left Corner */}
            <div
              style={{ width: HEADER_W }}
              className="sticky left-0 z-40 bg-[#0c0f17] border-r border-[#1d2333] px-2.5 flex items-center text-[10px] font-mono text-slate-500 shrink-0"
            >
              TRACKS ({tracks.length})
            </div>

            {/* Ruler Scale */}
            <div
              onMouseDown={handleRulerMouseDown}
              style={{ width: laneWidth }}
              className="relative cursor-ew-resize shrink-0"
            >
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
                  className="absolute top-0.5 -translate-x-1/2 flex items-center gap-0.5 px-1 rounded bg-sky-500/25 border border-sky-400/60 text-[9px] text-sky-200 pointer-events-none"
                >
                  <Flag className="w-2.5 h-2.5" />
                  <span className="max-w-20 truncate">{m.label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* TRACK ROWS (Vertically Scrollable with Sticky Left Headers!) */}
          <div className="relative">
            {tracks.map((track) => {
              const laneClips = clips.filter((c) => c.trackId === track.id);
              const rowH = track.kind === "video" || track.kind === "sfx" ? "h-11" : "h-9";
              const badgeColor =
                track.kind === "zoom"
                  ? "text-sky-400"
                  : track.kind === "overlay"
                  ? "text-pink-400"
                  : track.kind === "broll"
                  ? "text-emerald-400"
                  : track.kind === "video"
                  ? "text-amber-300"
                  : "text-violet-300";

              return (
                <div key={track.id} className={`flex ${rowH} border-b border-[#141925]`}>
                  {/* Sticky Left Track Header */}
                  <div
                    style={{ width: HEADER_W }}
                    className="sticky left-0 z-20 bg-[#0c0f17] border-r border-[#1d2333] px-2.5 flex items-center justify-between text-[11px] shrink-0"
                  >
                    <span className={`truncate font-semibold ${badgeColor}`} title={track.name}>
                      {track.name}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => toggleTrackVisible(track.id)}
                        className={`p-0.5 rounded hover:bg-[#1c2233] cursor-pointer ${
                          track.visible ? "text-slate-400" : "text-rose-400"
                        }`}
                        title="Toggle visibility"
                      >
                        {track.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      </button>
                      {track.kind !== "zoom" && track.kind !== "overlay" && (
                        <button
                          onClick={() => toggleTrackMute(track.id)}
                          className={`p-0.5 rounded hover:bg-[#1c2233] cursor-pointer ${
                            track.muted ? "text-amber-400" : "text-slate-400"
                          }`}
                          title="Toggle mute"
                        >
                          {track.muted ? (
                            <VolumeX className="w-3 h-3" />
                          ) : (
                            <Volume2 className="w-3 h-3" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Track Lane */}
                  <div
                    onMouseDown={(e) => {
                      if (e.target === e.currentTarget) {
                        setSelectedClipId(null);
                        seekFromClientX(e.clientX);
                      }
                    }}
                    style={{ width: laneWidth }}
                    className={`relative shrink-0 ${track.visible ? "" : "opacity-35"}`}
                  >
                    {laneClips.map((clip) => {
                      const left = clip.startTime * pixelsPerSecond;
                      const width = Math.max(22, getClipDuration(clip) * pixelsPerSecond);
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
                          className={`absolute top-1 bottom-1 rounded-md border overflow-hidden cursor-grab active:cursor-grabbing transition-shadow ${
                            isSelected ? "ring-1 ring-amber-400 shadow-lg shadow-amber-500/20 z-10" : ""
                          }`}
                        >
                          {asset && asset.waveform.length > 0 && (
                            <WaveformBars waveform={asset.waveform} color={clip.color} />
                          )}

                          <div className="relative z-10 h-full px-2 flex items-center justify-between gap-1 text-[10px] font-medium text-white truncate pointer-events-none">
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

                          {/* Left & Right Trim Handles */}
                          <div
                            onMouseDown={(e) => startClipDrag(e, clip, "trim-left")}
                            className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize bg-white/0 hover:bg-amber-400/90 z-20"
                          />
                          <div
                            onMouseDown={(e) => startClipDrag(e, clip, "trim-right")}
                            className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize bg-white/0 hover:bg-amber-400/90 z-20"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* Magnetic Snap Guide Line */}
            {snapGuideTime !== null && (
              <div
                style={{ left: HEADER_W + snapGuideTime * pixelsPerSecond }}
                className="absolute top-0 bottom-0 w-px bg-amber-400/90 z-25 pointer-events-none"
              />
            )}
          </div>

          {/* Full-Height Playhead Needle across Ruler & All Scrollable Tracks */}
          <div
            style={{ left: HEADER_W + playhead * pixelsPerSecond }}
            className="absolute top-0 bottom-0 w-px bg-white z-35 pointer-events-none"
          >
            <div className="sticky top-0 w-2.5 h-3 bg-amber-400 -translate-x-1/2 rounded-b-sm shadow" />
          </div>
        </div>
      </div>
    </section>
  );
};
