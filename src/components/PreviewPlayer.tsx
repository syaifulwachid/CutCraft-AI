import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Crosshair,
  Eye,
  Film,
  Mic,
  Pause,
  Play,
  Scissors,
  SkipBack,
  SkipForward,
  Sparkles,
  Square,
  ZoomIn,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { saveVoiceover, toMediaUrl } from "../lib/tauriBridge";
import {
  type Clip,
  type CursorSample,
  type ZoomKeyframe,
  formatTimecode,
  getClipDuration,
  getClipEndTime,
} from "../types";
import { MotionGraphicsRenderer } from "./MotionGraphicsRenderer";
import { findCutAt, hasRegions, mergeCuts, outputDuration, projectTimelineEnd, speedAt } from "../lib/regions";
import { CursorOverlay, sampleSmoothedCursor } from "./CursorOverlay";

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  }
  return [0, 255, 0];
}

const ColorKeyLayer: React.FC<{
  src: string;
  isImage: boolean;
  sourceTime: number;
  isPlaying: boolean;
  speed: number;
  keyColor: string;
  similarity: number;
  blend: number;
}> = ({ src, isImage, sourceTime, isPlaying, speed, keyColor, similarity, blend }) => {
  const hiddenVideoRef = useRef<HTMLVideoElement | null>(null);
  const hiddenImgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const vid = hiddenVideoRef.current;
    if (!vid || isImage) return;
    if (vid.src !== src) {
      vid.src = src;
      vid.load();
    }
    vid.playbackRate = Math.max(0.25, Math.min(4, speed || 1));
    if (Math.abs((vid.currentTime || 0) - sourceTime) > (isPlaying ? 0.28 : 0.04)) {
      try {
        vid.currentTime = Math.max(0, sourceTime);
      } catch {
        // ignore seek before metadata
      }
    }
    if (isPlaying) {
      vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  }, [src, isImage, sourceTime, isPlaying, speed]);

  useEffect(() => {
    let rafId = 0;
    const [kr, kg, kb] = parseHexRgb(keyColor);
    const sim = Math.max(0.01, Math.min(0.9, similarity));
    const bl = Math.max(0, Math.min(0.8, blend));
    const maxDist = 441.6729559; // sqrt(255^2 * 3)

    const renderFrame = () => {
      const canvas = canvasRef.current;
      const sourceEl = isImage ? hiddenImgRef.current : hiddenVideoRef.current;
      if (!canvas || !sourceEl) return;

      const natW = isImage
        ? (sourceEl as HTMLImageElement).naturalWidth
        : (sourceEl as HTMLVideoElement).videoWidth;
      const natH = isImage
        ? (sourceEl as HTMLImageElement).naturalHeight
        : (sourceEl as HTMLVideoElement).videoHeight;

      if (natW > 0 && natH > 0) {
        const targetW = Math.min(natW, 640);
        const targetH = Math.max(2, Math.round((natH * targetW) / natW));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          ctx.clearRect(0, 0, targetW, targetH);
          ctx.drawImage(sourceEl, 0, 0, targetW, targetH);
          try {
            const imgData = ctx.getImageData(0, 0, targetW, targetH);
            const data = imgData.data;
            for (let i = 0; i < data.length; i += 4) {
              const dr = data[i] - kr;
              const dg = data[i + 1] - kg;
              const db = data[i + 2] - kb;
              const dist = Math.sqrt(dr * dr + dg * dg + db * db) / maxDist;
              if (dist < sim) {
                data[i + 3] = 0;
              } else if (bl > 0 && dist < sim + bl) {
                data[i + 3] = Math.round(((dist - sim) / bl) * data[i + 3]);
              }
            }
            ctx.putImageData(imgData, 0, 0);
          } catch {
            // cross-origin fallback
          }
        }
      }

      if (isPlaying && !isImage) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    const vid = hiddenVideoRef.current;
    const onReady = () => renderFrame();
    if (!isImage && vid) {
      vid.addEventListener("loadeddata", onReady);
      vid.addEventListener("seeked", onReady);
    }
    const img = hiddenImgRef.current;
    if (isImage && img) {
      img.addEventListener("load", onReady);
    }

    renderFrame();
    return () => {
      cancelAnimationFrame(rafId);
      if (!isImage && vid) {
        vid.removeEventListener("loadeddata", onReady);
        vid.removeEventListener("seeked", onReady);
      }
      if (isImage && img) {
        img.removeEventListener("load", onReady);
      }
    };
  }, [src, isImage, sourceTime, isPlaying, keyColor, similarity, blend]);

  return (
    <>
      {!isImage ? (
        <video
          ref={hiddenVideoRef}
          crossOrigin="anonymous"
          muted
          playsInline
          preload="auto"
          className="hidden"
        />
      ) : (
        <img
          ref={hiddenImgRef}
          src={src}
          crossOrigin="anonymous"
          alt=""
          className="hidden"
        />
      )}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full object-contain pointer-events-none z-10"
      />
    </>
  );
};

const WALLPAPER_GRADIENTS: Record<string, string> = {
  none: "#000000",
  midnight: "linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #0c4a6e 100%)",
  aurora: "linear-gradient(135deg, #090d1f 0%, #312e81 45%, #0ea5e9 100%)",
  sunset: "linear-gradient(135deg, #1f1024 0%, #6d28d9 48%, #db2777 100%)",
  emerald: "linear-gradient(135deg, #041f1e 0%, #065f46 50%, #0f766e 100%)",
  obsidian: "radial-gradient(circle at 25% 20%, #27272a 0%, #09090b 75%)",
  slate: "linear-gradient(135deg, #1e293b 0%, #334155 50%, #0f172a 100%)",
};

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 0.5 - 0.5 * Math.cos(Math.PI * c);
}

function evaluateZoomBlock(
  block: Clip,
  playhead: number,
  cursorEvents: CursorSample[] | undefined,
  sourceTime: number,
  followGlobal: boolean,
  smoothness: number,
  followStrength: number
): { scale: number; x: number; y: number; phase: string } {
  const dur = Math.max(0.4, getClipDuration(block));
  const local = playhead - block.startTime;
  const ramp = Math.min(block.zoomEaseSec ?? 0.42, dur * 0.35);

  let factor = 1;
  let phase = "HOLD";
  if (local < ramp) {
    factor = smoothstep(local / ramp);
    phase = "ZOOM IN";
  } else if (local > dur - ramp) {
    factor = smoothstep((dur - local) / ramp);
    phase = "ZOOM OUT";
  }

  const targetScale = block.zoomScale ?? 1.6;
  let fx = block.zoomX ?? 0.5;
  let fy = block.zoomY ?? 0.5;

  // Smart Cursor Follow during active Zoom block
  if (
    followGlobal &&
    block.zoomFollowCursor !== false &&
    cursorEvents &&
    cursorEvents.length > 0
  ) {
    const cur = sampleSmoothedCursor(cursorEvents, sourceTime, Math.min(1, smoothness + 0.15));
    if (cur) {
      // Blend static anchor (35%) + live smoothed cursor (65%) so camera glides naturally without jitter
      const k = Math.max(0, Math.min(1, followStrength));
      fx = fx * (1 - k) + cur.x * k;
      fy = fy * (1 - k) + cur.y * k;
    }
  }

  return {
    scale: 1 + (targetScale - 1) * factor,
    x: Math.max(0.08, Math.min(0.92, fx)),
    y: Math.max(0.08, Math.min(0.92, fy)),
    phase,
  };
}

function evaluateZoomKeyframes(
  keyframes: ZoomKeyframe[],
  localTime: number
): { scale: number; x: number; y: number; phase: string } {
  if (keyframes.length === 0) return { scale: 1, x: 0.5, y: 0.5, phase: "" };
  const sorted = [...keyframes].sort((a, b) => a.time - b.time);
  if (localTime <= sorted[0].time) {
    return { scale: sorted[0].scale, x: sorted[0].x, y: sorted[0].y, phase: "ZOOM" };
  }
  const last = sorted[sorted.length - 1];
  if (localTime >= last.time) {
    return { scale: last.scale, x: last.x, y: last.y, phase: "ZOOM" };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (localTime >= a.time && localTime <= b.time) {
      const span = Math.max(0.001, b.time - a.time);
      const t = smoothstep((localTime - a.time) / span);
      return {
        scale: a.scale + (b.scale - a.scale) * t,
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        phase: "ZOOM",
      };
    }
  }
  return { scale: 1, x: 0.5, y: 0.5, phase: "" };
}

/** Largest box with `aspect` that fits inside the referenced element (tracks resizes). */
function useContainBox(ref: React.RefObject<HTMLElement | null>, aspect: number) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const compute = () => {
      const cw = el.clientWidth;
      const ch = el.clientHeight;
      if (!cw || !ch) return;
      let w = cw;
      let h = w / aspect;
      if (h > ch) {
        h = ch;
        w = h * aspect;
      }
      setSize((prev) => (Math.abs(prev.w - w) < 0.5 && Math.abs(prev.h - h) < 0.5 ? prev : { w, h }));
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, aspect]);
  return size;
}

interface PreviewPlayerProps {
  onVoiceoverRecorded: (filePath: string, startTime: number) => Promise<void>;
}

export const PreviewPlayer: React.FC<PreviewPlayerProps> = ({ onVoiceoverRecorded }) => {
  const project = useEditorStore((s) => s.project);
  const playhead = useEditorStore((s) => s.playhead);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const setPlayhead = useEditorStore((s) => s.setPlayhead);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const setSelectedClipId = useEditorStore((s) => s.setSelectedClipId);
  const splitClipAtTime = useEditorStore((s) => s.splitClipAtTime);
  const setProjectResolution = useEditorStore((s) => s.setProjectResolution);
  const addZoomBlock = useEditorStore((s) => s.addZoomBlock);
  const updateClip = useEditorStore((s) => s.updateClip);
  const duplicateClip = useEditorStore((s) => s.duplicateClip);
  const deleteClip = useEditorStore((s) => s.deleteClip);
  const setStatusBanner = useEditorStore((s) => s.setStatusBanner);
  const getTimelineDuration = useEditorStore((s) => s.getTimelineDuration);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const sfxAudioRef = useRef<HTMLAudioElement | null>(null);
  const bgmAudioRef = useRef<HTMLAudioElement | null>(null);
  const innerFrameRef = useRef<HTMLDivElement | null>(null);
  const lastAssetIdRef = useRef<string | null>(null);
  const lastSfxClipRef = useRef<string | null>(null);
  const lastBgmClipRef = useRef<string | null>(null);

  const [isRecordingVo, setIsRecordingVo] = useState(false);
  const voRecorderRef = useRef<MediaRecorder | null>(null);
  const voChunksRef = useRef<Blob[]>([]);
  const voStartTimeRef = useRef<number>(0);

  const visibleTrackIds = useMemo(
    () => new Set(project.tracks.filter((t) => t.visible).map((t) => t.id)),
    [project.tracks]
  );

  const mutedTrackIds = useMemo(
    () => new Set(project.tracks.filter((t) => t.muted).map((t) => t.id)),
    [project.tracks]
  );

  const { activeVideoClip, activeKeyedBrollClip } = useMemo(() => {
    const candidates = project.clips.filter(
      (c) =>
        (c.kind === "broll" || c.kind === "video") &&
        visibleTrackIds.has(c.trackId) &&
        playhead >= c.startTime &&
        playhead < getClipEndTime(c)
    );
    const broll = candidates.find((c) => c.kind === "broll") ?? null;
    const baseVideo = candidates.find((c) => c.kind === "video") ?? null;
    if (broll && broll.colorKeyEnabled && baseVideo) {
      return { activeVideoClip: baseVideo, activeKeyedBrollClip: broll };
    }
    return { activeVideoClip: broll ?? baseVideo ?? null, activeKeyedBrollClip: null };
  }, [project.clips, visibleTrackIds, playhead]);

  const activeKeyedBrollAsset = useMemo(() => {
    if (!activeKeyedBrollClip?.assetId) return null;
    return project.assets.find((a) => a.id === activeKeyedBrollClip.assetId) ?? null;
  }, [activeKeyedBrollClip, project.assets]);

  const activeKeyedBrollSourceTime = useMemo(() => {
    if (!activeKeyedBrollClip) return 0;
    return (
      activeKeyedBrollClip.sourceStart +
      (playhead - activeKeyedBrollClip.startTime) * activeKeyedBrollClip.speed
    );
  }, [activeKeyedBrollClip, playhead]);

  const activeAsset = useMemo(() => {
    if (!activeVideoClip?.assetId) return null;
    return project.assets.find((a) => a.id === activeVideoClip.assetId) ?? null;
  }, [activeVideoClip, project.assets]);

  const activeSourceTime = useMemo(() => {
    if (!activeVideoClip) return 0;
    return activeVideoClip.sourceStart + (playhead - activeVideoClip.startTime) * activeVideoClip.speed;
  }, [activeVideoClip, playhead]);

  const activeZoomBlock = useMemo(
    () =>
      project.clips.find(
        (c) =>
          c.kind === "zoom" &&
          visibleTrackIds.has(c.trackId) &&
          playhead >= c.startTime &&
          playhead < getClipEndTime(c)
      ) ?? null,
    [project.clips, visibleTrackIds, playhead]
  );

  const selectedZoomClip = useMemo(
    () => project.clips.find((c) => c.id === selectedClipId && c.kind === "zoom") ?? null,
    [project.clips, selectedClipId]
  );

  const activeOverlays = useMemo(
    () =>
      project.clips.filter(
        (c) =>
          c.kind === "overlay" &&
          visibleTrackIds.has(c.trackId) &&
          playhead >= c.startTime &&
          playhead < getClipEndTime(c)
      ),
    [project.clips, visibleTrackIds, playhead]
  );

  const activeSfxClip = useMemo(
    () =>
      project.clips.find(
        (c) =>
          c.kind === "sfx" &&
          !c.muted &&
          !mutedTrackIds.has(c.trackId) &&
          playhead >= c.startTime &&
          playhead < getClipEndTime(c)
      ) ?? null,
    [project.clips, mutedTrackIds, playhead]
  );

  const activeBgmClip = useMemo(
    () =>
      project.clips.find(
        (c) =>
          (c.kind === "bgm" || c.kind === "audio") &&
          !c.muted &&
          !mutedTrackIds.has(c.trackId) &&
          playhead >= c.startTime &&
          playhead < getClipEndTime(c)
      ) ?? null,
    [project.clips, mutedTrackIds, playhead]
  );

  const liveZoom = useMemo(() => {
    if (activeZoomBlock) {
      return evaluateZoomBlock(
        activeZoomBlock,
        playhead,
        activeAsset?.cursorEvents,
        activeSourceTime,
        project.cursorConfig.followCursorOnZoom,
        project.cursorConfig.smoothness,
        project.cursorConfig.zoomFollowStrength ?? 0.65
      );
    }
    if (activeVideoClip && activeVideoClip.zoomKeyframes.length > 0) {
      return evaluateZoomKeyframes(activeVideoClip.zoomKeyframes, playhead - activeVideoClip.startTime);
    }
    return { scale: 1, x: 0.5, y: 0.5, phase: "" };
  }, [
    activeZoomBlock,
    activeVideoClip,
    activeAsset,
    activeSourceTime,
    playhead,
    project.cursorConfig.followCursorOnZoom,
    project.cursorConfig.smoothness,
    project.cursorConfig.zoomFollowStrength,
  ]);

  // Region-aware playback clock: skips CUT regions and runs SPEED regions faster/slower.
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();
    let lastEmit = lastTs;
    let acc = useEditorStore.getState().playhead;

    const tick = (now: number) => {
      const st = useEditorStore.getState();
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      const cuts = mergeCuts(st.project.cutRegions ?? []);
      const end = projectTimelineEnd(st.project) || st.getTimelineDuration();

      let cut = findCutAt(acc, cuts);
      if (cut) acc = cut.end;
      acc += dt * speedAt(acc, st.project.speedRegions ?? []);
      cut = findCutAt(acc, cuts);
      if (cut) acc = cut.end;

      if (acc >= end) {
        setPlayhead(0);
        setIsPlaying(false);
        return;
      }
      if (now - lastEmit >= 32) {
        lastEmit = now;
        setPlayhead(acc);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, setPlayhead, setIsPlaying]);

  const regionRate = useMemo(
    () => speedAt(playhead, project.speedRegions ?? []),
    [playhead, project.speedRegions]
  );

  // Keep the <video> element in sync. The element is ALWAYS mounted (so it never loses its src),
  // and the loaded URL is tracked on the element itself instead of in a ref.
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (!activeVideoClip || !activeAsset || activeAsset.kind !== "video") {
      if (!vid.paused) vid.pause();
      return;
    }

    const srcUrl = toMediaUrl(activeAsset.path);
    if (vid.dataset.srcUrl !== srcUrl) {
      vid.dataset.srcUrl = srcUrl;
      vid.src = srcUrl;
      vid.load();
    }

    const rate = Math.max(0.0625, Math.min(16, activeVideoClip.speed * regionRate));
    if (Math.abs(vid.playbackRate - rate) > 0.001) vid.playbackRate = rate;
    vid.volume = Math.max(0, Math.min(1, activeVideoClip.volume));
    vid.muted = activeVideoClip.muted || mutedTrackIds.has(activeVideoClip.trackId) || rate > 4;

    const target = Math.max(0, activeSourceTime);
    const applyState = () => {
      const tolerance = isPlaying ? 0.35 : 0.04;
      if (Math.abs(vid.currentTime - target) > tolerance) {
        try {
          vid.currentTime = target;
        } catch {
          /* metadata not ready yet; loadedmetadata handler below will retry */
        }
      }
      if (isPlaying) {
        if (vid.paused) vid.play().catch(() => {});
      } else if (!vid.paused) {
        vid.pause();
      }
    };

    if (vid.readyState >= 1) {
      applyState();
    } else {
      vid.addEventListener("loadedmetadata", applyState, { once: true });
      return () => vid.removeEventListener("loadedmetadata", applyState);
    }
  }, [activeVideoClip, activeAsset, activeSourceTime, isPlaying, regionRate, mutedTrackIds]);

  // Sync live SFX & BGM
  useEffect(() => {
    const syncAudioTrack = (
      el: HTMLAudioElement | null,
      clip: typeof activeSfxClip,
      lastRef: React.MutableRefObject<string | null>
    ) => {
      if (!el || !clip?.assetId) {
        if (el && !el.paused) el.pause();
        return;
      }
      const asset = project.assets.find((a) => a.id === clip.assetId);
      if (!asset) return;
      if (lastRef.current !== clip.id) {
        el.src = toMediaUrl(asset.path);
        lastRef.current = clip.id;
      }
      el.volume = Math.max(0, Math.min(1, clip.volume));
      const target = clip.sourceStart + (playhead - clip.startTime) * clip.speed;
      if (Math.abs(el.currentTime - target) > 0.35) {
        if (el.readyState >= 1) el.currentTime = Math.max(0, target);
      }
      if (isPlaying) {
        if (el.paused) el.play().catch(() => {});
      } else if (!el.paused) {
        el.pause();
      }
    };

    syncAudioTrack(sfxAudioRef.current, activeSfxClip, lastSfxClipRef);
    syncAudioTrack(bgmAudioRef.current, activeBgmClip, lastBgmClipRef);
  }, [activeSfxClip, activeBgmClip, project.assets, playhead, isPlaying]);

  // Click empty canvas: Shift+Click drops a Zoom Block; regular click deselects or repositions selected Zoom target
  const handleStageMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!innerFrameRef.current) return;
    const rect = innerFrameRef.current.getBoundingClientRect();
    const relX = Number(Math.max(0.08, Math.min(0.92, (e.clientX - rect.left) / rect.width)).toFixed(3));
    const relY = Number(Math.max(0.08, Math.min(0.92, (e.clientY - rect.top) / rect.height)).toFixed(3));

    if (e.shiftKey) {
      addZoomBlock({ startTime: playhead, duration: 2.8, scale: 1.65, x: relX, y: relY });
      setStatusBanner(
        `Zoom Block 1.65x ditambahkan ke track ZOOM pada ${formatTimecode(playhead)}.`
      );
      return;
    }

    if (selectedZoomClip) {
      updateClip(selectedZoomClip.id, { zoomX: relX, zoomY: relY });
      setStatusBanner(`Fokus Zoom dipindah ke (${Math.round(relX * 100)}%, ${Math.round(relY * 100)}%).`);
    }
  };

  // Drag Zoom Target Crosshair directly on Preview!
  const startZoomCrosshairDrag = (e: React.MouseEvent, zoomClip: Clip) => {
    e.stopPropagation();
    const stage = innerFrameRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const onMove = (ev: MouseEvent) => {
      const nx = Math.max(0.08, Math.min(0.92, (ev.clientX - rect.left) / rect.width));
      const ny = Math.max(0.08, Math.min(0.92, (ev.clientY - rect.top) / rect.height));
      updateClip(zoomClip.id, {
        zoomX: Number(nx.toFixed(3)),
        zoomY: Number(ny.toFixed(3)),
      });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const toggleVoiceover = async () => {
    if (isRecordingVo) {
      voRecorderRef.current?.stop();
      setIsRecordingVo(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voChunksRef.current = [];
      voStartTimeRef.current = useEditorStore.getState().playhead;
      const rec = new MediaRecorder(stream);
      voRecorderRef.current = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) voChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setIsPlaying(false);
        try {
          const blob = new Blob(voChunksRef.current, { type: "audio/webm" });
          const buf = await blob.arrayBuffer();
          const savedPath = await saveVoiceover(new Uint8Array(buf), true);
          await onVoiceoverRecorded(savedPath, voStartTimeRef.current);
        } catch (err) {
          setStatusBanner(`Gagal simpan Voiceover: ${String(err)}`);
        }
      };
      rec.start(250);
      setIsRecordingVo(true);
      setIsPlaying(true);
      setStatusBanner("Merekam Voiceover... Klik tombol Stop VO saat selesai (otomatis Studio Sound).");
    } catch (err) {
      setStatusBanner(`Mikrofon tidak tersedia: ${String(err)}`);
    }
  };

  const showVideo = !!activeAsset && activeAsset.kind === "video";
  const showImage = !!activeAsset && activeAsset.kind === "image";
  const mediaAspect =
    activeAsset && activeAsset.width > 0 && activeAsset.height > 0 ? activeAsset.width / activeAsset.height : 16 / 9;
  const mediaBox = useContainBox(innerFrameRef, mediaAspect);
  const isVertical = project.height > project.width;
  const totalDuration = getTimelineDuration();
  const frame = project.canvasFrame;
  const bgMode = frame.bgMode ?? "gradient";
  const bgAnimClass =
    frame.bgAnimation === "drift"
      ? "bg-anim-drift"
      : frame.bgAnimation === "aurora"
      ? "bg-anim-aurora"
      : frame.bgAnimation === "waves"
      ? "bg-anim-waves"
      : "";
  const wallpaperBg =
    bgMode === "color"
      ? frame.bgColor ?? "#0f172a"
      : WALLPAPER_GRADIENTS[frame.wallpaper] ?? WALLPAPER_GRADIENTS.midnight;
  const bgImageUrl =
    bgMode === "image" && frame.bgImage
      ? frame.bgImage.startsWith("/")
        ? frame.bgImage
        : toMediaUrl(frame.bgImage)
      : null;
  const padPct = bgMode === "gradient" && frame.wallpaper === "none" ? 0 : Math.round(frame.padding * 100);

  // Apply zoom transform to a shared wrapper containing BOTH video AND CursorOverlay so cursor stays 100% locked!
  const cameraZoomStyle: React.CSSProperties =
    liveZoom.scale > 1.005
      ? {
          transform: `scale(${liveZoom.scale.toFixed(3)})`,
          transformOrigin: `${(liveZoom.x * 100).toFixed(1)}% ${(liveZoom.y * 100).toFixed(1)}%`,
          willChange: "transform",
        }
      : {};

  return (
    <section className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#080a0f]">
      <audio ref={sfxAudioRef} preload="auto" />
      <audio ref={bgmAudioRef} preload="auto" />

      {/* Preview Header */}
      <div className="h-8 px-3 border-b border-[#1b2130] bg-[#0d1018] flex items-center justify-between text-[11px] text-slate-400 gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0 truncate">
          <span className="font-medium text-slate-300 shrink-0">Interactive Canvas</span>
          <span className="text-slate-600">•</span>
          <span className="truncate">
            {project.width}×{project.height} • {project.fps}fps
          </span>
          {liveZoom.scale > 1.02 && (
            <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[10px] font-mono flex items-center gap-1 shrink-0">
              <ZoomIn className="w-2.5 h-2.5" />
              {liveZoom.phase} {liveZoom.scale.toFixed(2)}x
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="hidden xl:inline text-[10px] text-slate-500 mr-1">
            Drag & Resize objek langsung • Shift+Klik = Zoom
          </span>
          <button
            onClick={() => setProjectResolution(1920, 1080)}
            className={`px-2 py-0.5 rounded text-[10px] transition cursor-pointer ${
              !isVertical
                ? "bg-sky-500/20 text-sky-300 border border-sky-500/40"
                : "bg-[#151a27] text-slate-400 hover:text-white"
            }`}
          >
            16:9
          </button>
          <button
            onClick={() => setProjectResolution(1080, 1920)}
            className={`px-2 py-0.5 rounded text-[10px] transition cursor-pointer ${
              isVertical
                ? "bg-sky-500/20 text-sky-300 border border-sky-500/40"
                : "bg-[#151a27] text-slate-400 hover:text-white"
            }`}
          >
            9:16
          </button>
        </div>
      </div>

      {/* Stage Area with Wallpaper & Optional Device Mockup Frame */}
      <div className="flex-1 checkerboard-bg flex items-center justify-center p-2.5 overflow-hidden relative min-h-0">
        <div
          style={{
            padding: `${padPct}%`,
            aspectRatio: `${project.width} / ${project.height}`,
          }}
          className={`keep-dark relative rounded-xl overflow-hidden shadow-2xl border border-[#232a3d] flex items-center justify-center ${
            isVertical ? "h-full max-w-full" : "max-h-full max-w-full w-full max-w-3xl"
          }`}
        >
          {/* Animated Background Layer (Image / Gradient / Solid Color) */}
          <div
            style={
              bgImageUrl
                ? { backgroundImage: `url("${bgImageUrl}")`, backgroundSize: "cover", backgroundPosition: "center" }
                : { background: wallpaperBg }
            }
            className={`absolute inset-0 pointer-events-none ${bgAnimClass}`}
          />
          {/* Optional Device Mockup Chrome Wrapper */}
          <div className="relative z-10 w-full h-full flex items-center justify-center">
          {(() => {
            const dev = frame.deviceStyle ?? "none";
            const isLightDev = (frame.deviceTheme ?? "light") === "light";
            const stageInner = (
              <div
                ref={innerFrameRef}
                onMouseDown={handleStageMouseDown}
                style={{
                  borderRadius:
                    dev === "laptop" || dev === "monitor"
                      ? "8px"
                      : dev === "phone"
                      ? "22px"
                      : dev === "window"
                      ? `0 0 ${frame.borderRadius}px ${frame.borderRadius}px`
                      : frame.wallpaper === "none"
                      ? 0
                      : `${frame.borderRadius}px`,
                  boxShadow:
                    dev === "none" && frame.shadow && frame.wallpaper !== "none"
                      ? "0 20px 55px rgba(0,0,0,0.65), 0 0 0 1px rgba(255,255,255,0.12)"
                      : "none",
                }}
                className="relative w-full h-full bg-black overflow-hidden flex items-center justify-center"
              >
                {/* Camera Zoom Container (Video + Synchronized Smooth Cursor Overlay) */}
                <div style={cameraZoomStyle} className="relative w-full h-full flex items-center justify-center">
                  {/* Media box that exactly matches the video's aspect ratio so cursor/overlays line up with pixels */}
                  <div
                    style={{
                      width: mediaBox.w || "100%",
                      height: mediaBox.h || "100%",
                      display: showVideo || showImage ? "block" : "none",
                    }}
                    className="relative"
                  >
                    <video
                      ref={videoRef}
                      style={{
                        display: showVideo ? "block" : "none",
                        opacity: activeVideoClip?.colorKeyEnabled ? 0 : 1,
                      }}
                      className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                      playsInline
                      preload="auto"
                    />
                    {showImage && activeAsset && !activeVideoClip?.colorKeyEnabled && (
                      <img
                        src={toMediaUrl(activeAsset.path)}
                        alt={activeAsset.name}
                        className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                      />
                    )}
                    {activeVideoClip?.colorKeyEnabled && activeAsset && (showVideo || showImage) && (
                      <ColorKeyLayer
                        src={toMediaUrl(activeAsset.path)}
                        isImage={showImage}
                        sourceTime={activeSourceTime}
                        isPlaying={isPlaying}
                        speed={activeVideoClip.speed}
                        keyColor={activeVideoClip.colorKeyColor ?? "#00ff00"}
                        similarity={activeVideoClip.colorKeySimilarity ?? 0.25}
                        blend={activeVideoClip.colorKeyBlend ?? 0.1}
                      />
                    )}
                    {activeKeyedBrollClip && activeKeyedBrollAsset && (
                      <ColorKeyLayer
                        src={toMediaUrl(activeKeyedBrollAsset.path)}
                        isImage={activeKeyedBrollAsset.kind === "image"}
                        sourceTime={activeKeyedBrollSourceTime}
                        isPlaying={isPlaying}
                        speed={activeKeyedBrollClip.speed}
                        keyColor={activeKeyedBrollClip.colorKeyColor ?? "#00ff00"}
                        similarity={activeKeyedBrollClip.colorKeySimilarity ?? 0.25}
                        blend={activeKeyedBrollClip.colorKeyBlend ?? 0.1}
                      />
                    )}
                    {activeAsset?.cursorEvents && activeAsset.cursorEvents.length > 0 && showVideo && (
                      <CursorOverlay
                        samples={activeAsset.cursorEvents}
                        sourceTime={activeSourceTime}
                        config={project.cursorConfig}
                      />
                    )}
                  </div>
                  {!showVideo && !showImage && (
                    <div className="flex flex-col items-center gap-2 text-slate-400 px-6 text-center pointer-events-none">
                      <Film className="w-9 h-9 opacity-40" />
                      <div className="text-xs font-medium text-slate-300">
                        {project.clips.length === 0
                          ? "Klik Screen Rec (60Hz Cursor + Smart Zoom), Import video, atau pilih Template proyek"
                          : "Tidak ada klip video pada posisi playhead"}
                      </div>
                    </div>
                  )}
                </div>

                {/* Draggable Zoom Focal Crosshair when a ZOOM block is selected */}
                {selectedZoomClip && !isPlaying && (
                  <div
                    onMouseDown={(e) => startZoomCrosshairDrag(e, selectedZoomClip)}
                    style={{
                      left: `${(selectedZoomClip.zoomX ?? 0.5) * 100}%`,
                      top: `${(selectedZoomClip.zoomY ?? 0.5) * 100}%`,
                      transform: "translate(-50%, -50%)",
                    }}
                    title="Drag titik ini untuk mengubah target fokus Zoom!"
                    className="absolute z-40 w-10 h-10 rounded-full border-2 border-emerald-400 bg-emerald-500/20 flex items-center justify-center cursor-grab active:cursor-grabbing shadow-[0_0_20px_rgba(16,185,129,0.6)]"
                  >
                    <Crosshair className="w-5 h-5 text-emerald-300" />
                  </div>
                )}

                {activeVideoClip &&
                  (activeVideoClip.rotoscopeEnabled || activeVideoClip.gazeCorrectionEnabled) && (
                    <div className="absolute top-3 left-3 flex items-center gap-1.5 z-30 pointer-events-none">
                      {activeVideoClip.rotoscopeEnabled && (
                        <span className="px-2 py-0.5 rounded-full bg-fuchsia-500/85 text-white text-[10px] font-semibold flex items-center gap-1">
                          <Sparkles className="w-2.5 h-2.5" /> RVM Rotoscope
                        </span>
                      )}
                      {activeVideoClip.gazeCorrectionEnabled && (
                        <span className="px-2 py-0.5 rounded-full bg-cyan-500/85 text-white text-[10px] font-semibold flex items-center gap-1">
                          <Eye className="w-2.5 h-2.5" /> Eye Correction
                        </span>
                      )}
                    </div>
                  )}

                {/* 100% Interactive Draggable & Resizable Tutorial Annotations & Motion Overlays */}
                {activeOverlays.map((ov) => (
                  <MotionGraphicsRenderer
                    key={ov.id}
                    clip={ov}
                    playhead={playhead}
                    styleGuide={project.styleGuide}
                    isSelected={ov.id === selectedClipId}
                    stageRef={innerFrameRef}
                    onSelect={setSelectedClipId}
                    onUpdate={updateClip}
                    onDuplicate={duplicateClip}
                    onDelete={deleteClip}
                  />
                ))}
              </div>
            );

            if (dev === "window") {
              return (
                <div
                  style={{
                    borderRadius: `${frame.borderRadius}px`,
                    boxShadow: frame.shadow ? "0 22px 55px rgba(0,0,0,0.55)" : "none",
                  }}
                  className="w-full h-full flex flex-col overflow-hidden border border-white/15"
                >
                  <div
                    className={`h-6 px-2.5 flex items-center gap-1.5 shrink-0 ${
                      isLightDev ? "bg-[#f1f5f9] border-b border-slate-300" : "bg-[#1a1f2e] border-b border-white/10"
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full bg-[#ff5f56]" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#ffbd2e]" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#27c93f]" />
                    <span className={`ml-2 text-[9px] font-medium truncate ${isLightDev ? "text-slate-500" : "text-slate-400"}`}>
                      {project.name}
                    </span>
                  </div>
                  <div className="flex-1 min-h-0">{stageInner}</div>
                </div>
              );
            }

            if (dev === "laptop") {
              return (
                <div className="w-full h-full flex flex-col items-center justify-center">
                  <div
                    style={{ boxShadow: frame.shadow ? "0 20px 50px rgba(0,0,0,0.65)" : "none" }}
                    className="w-[90%] flex-1 min-h-0 rounded-t-2xl bg-[#0d0f14] border-[5px] border-[#1f2430] p-1.5 pb-2 relative flex flex-col"
                  >
                    <div className="w-1.5 h-1.5 rounded-full bg-slate-600 mx-auto mb-1 shrink-0" />
                    <div className="flex-1 min-h-0">{stageInner}</div>
                  </div>
                  <div
                    className={`w-full h-3.5 rounded-b-xl relative flex items-start justify-center shadow-lg ${
                      isLightDev
                        ? "bg-gradient-to-b from-[#e2e8f0] via-[#cbd5e1] to-[#94a3b8]"
                        : "bg-gradient-to-b from-[#333946] via-[#232833] to-[#14171f]"
                    }`}
                  >
                    <div className={`w-14 h-1 rounded-b-md ${isLightDev ? "bg-slate-400/80" : "bg-slate-600/80"}`} />
                  </div>
                </div>
              );
            }

            if (dev === "phone") {
              return (
                <div
                  style={{ boxShadow: frame.shadow ? "0 22px 55px rgba(0,0,0,0.65)" : "none" }}
                  className={`h-full aspect-[9/19] max-w-full rounded-[28px] p-2 border-[4px] flex flex-col relative ${
                    isLightDev ? "bg-[#e2e8f0] border-[#cbd5e1]" : "bg-[#11141c] border-[#2b3245]"
                  }`}
                >
                  <div className="w-14 h-3 rounded-full bg-black mx-auto mb-1.5 shrink-0" />
                  <div className="flex-1 min-h-0">{stageInner}</div>
                </div>
              );
            }

            if (dev === "monitor") {
              return (
                <div className="w-full h-full flex flex-col items-center justify-center">
                  <div
                    style={{ boxShadow: frame.shadow ? "0 22px 55px rgba(0,0,0,0.6)" : "none" }}
                    className={`w-[92%] flex-1 min-h-0 rounded-xl p-2 border-[3px] flex flex-col ${
                      isLightDev ? "bg-[#e2e8f0] border-[#cbd5e1]" : "bg-[#141821] border-[#282f40]"
                    }`}
                  >
                    <div className="flex-1 min-h-0">{stageInner}</div>
                  </div>
                  <div className={`w-10 h-3 ${isLightDev ? "bg-slate-300" : "bg-[#242a38]"}`} />
                  <div className={`w-28 h-1.5 rounded-full ${isLightDev ? "bg-slate-400" : "bg-[#323a4d]"}`} />
                </div>
              );
            }

            return stageInner;
          })()}
          </div>
        </div>
      </div>

      {/* Transport Bar */}
      <div className="h-10 px-4 border-t border-[#1b2130] bg-[#0d1018] flex items-center justify-between gap-2 shrink-0">
        <div className="font-mono text-xs text-sky-400 shrink-0">
          {formatTimecode(playhead)}{" "}
          <span className="text-slate-600">/ {formatTimecode(totalDuration)}</span>
          {hasRegions(project) && (
            <span className="ml-2 text-[10px] text-amber-300" title="Durasi hasil export setelah Cut & Speed">
              out {formatTimecode(outputDuration(projectTimelineEnd(project), project.cutRegions ?? [], project.speedRegions ?? []))}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setPlayhead(0)}
            className="p-1.5 rounded hover:bg-[#1a2030] text-slate-400 hover:text-white transition cursor-pointer"
            title="Jump to Start"
          >
            <SkipBack className="w-4 h-4" />
          </button>
          <button
            onClick={() => setIsPlaying(!isPlaying)}
            className="w-8 h-8 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 flex items-center justify-center shadow-lg shadow-amber-500/20 transition cursor-pointer"
            title="Play / Pause (Space)"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>
          <button
            onClick={() => setPlayhead(Math.min(totalDuration, playhead + 5))}
            className="p-1.5 rounded hover:bg-[#1a2030] text-slate-400 hover:text-white transition cursor-pointer"
            title="Forward 5s"
          >
            <SkipForward className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={toggleVoiceover}
            className={`flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-medium transition cursor-pointer ${
              isRecordingVo
                ? "bg-rose-600 border-rose-400 text-white animate-pulse"
                : "bg-[#161c2b] hover:bg-[#1f273c] border-[#252f46] text-rose-300"
            }`}
            title="Rekam Voiceover di posisi playhead (otomatis Studio Sound)"
          >
            {isRecordingVo ? <Square className="w-3 h-3 fill-current" /> : <Mic className="w-3 h-3" />}
            <span>{isRecordingVo ? "Stop VO" : "Voiceover"}</span>
          </button>

          <button
            onClick={() => splitClipAtTime(playhead)}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#161c2b] hover:bg-[#1f273c] border border-[#252f46] text-[11px] text-slate-200 transition cursor-pointer"
            title="Split clip at playhead (Ctrl+B)"
          >
            <Scissors className="w-3 h-3 text-sky-400" />
            <span>Split</span>
          </button>
        </div>
      </div>
    </section>
  );
};
