import React from "react";
import { CheckCircle2, Copy, Sparkles, Trash2 } from "lucide-react";
import { type Clip, type StyleGuide, getClipDuration } from "../types";

interface Props {
  clip: Clip;
  playhead: number;
  styleGuide: StyleGuide;
  isSelected: boolean;
  stageRef: React.RefObject<HTMLDivElement | null>;
  onSelect: (clipId: string) => void;
  onUpdate: (clipId: string, patch: Partial<Clip>) => void;
  onDuplicate: (clipId: string) => void;
  onDelete: (clipId: string) => void;
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function animateNumericLabel(text: string, progress: number): string {
  const match = text.match(/^([^\d-]*)(-?\d+(?:\.\d+)?)(.*)$/);
  if (!match) return text;
  const [, prefix, numStr, suffix] = match;
  const target = parseFloat(numStr);
  const decimals = numStr.includes(".") ? numStr.split(".")[1].length : 0;
  const val = target * easeOutCubic(Math.min(1, progress / 0.45));
  return `${prefix}${val.toFixed(decimals)}${suffix}`;
}

export const MotionGraphicsRenderer: React.FC<Props> = React.memo(
  ({
    clip,
    playhead,
    styleGuide,
    isSelected,
    stageRef,
    onSelect,
    onUpdate,
    onDuplicate,
    onDelete,
  }) => {
    const dur = Math.max(0.2, getClipDuration(clip));
    const localT = Math.max(0, playhead - clip.startTime);
    const progress = Math.max(0, Math.min(1, localT / dur));

    const enter = easeOutCubic(Math.min(1, localT / 0.28));
    const exit = easeOutCubic(Math.min(1, (dur - localT) / 0.22));
    const alpha = Math.min(enter, exit) * (clip.opacity ?? 1);

    const style = clip.overlayStyle ?? "title";
    const text = clip.overlayText ?? "";
    const subtitle = clip.overlaySubtitle ?? "";

    // Unified normalized position (0..1) so EVERY element can be freely dragged anywhere!
    const defaultY =
      clip.overlayPosition === "top"
        ? 0.14
        : clip.overlayPosition === "bottom"
        ? 0.84
        : 0.5;
    const defaultX = style === "lower-third" ? 0.24 : 0.5;

    const posX = clip.overlayX ?? defaultX;
    const posY = clip.overlayY ?? defaultY;
    const scale = clip.overlayScale ?? 1.0;
    const rotation = clip.overlayRotation ?? 0;
    const customColor = clip.overlayColor || styleGuide.primaryColor;

    // Direct canvas drag handler (100% control over element X, Y)
    const startDrag = (e: React.MouseEvent) => {
      e.stopPropagation();
      onSelect(clip.id);
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const origX = posX;
      const origY = posY;

      const onMove = (ev: MouseEvent) => {
        const nx = Math.max(0.03, Math.min(0.97, origX + (ev.clientX - startClientX) / rect.width));
        const ny = Math.max(0.03, Math.min(0.97, origY + (ev.clientY - startClientY) / rect.height));
        onUpdate(clip.id, {
          overlayX: Number(nx.toFixed(3)),
          overlayY: Number(ny.toFixed(3)),
        });
      };
      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    };

    // Direct corner resize handler (resizes W/H for Highlight Box, or Scale for all other elements!)
    const startResize = (e: React.MouseEvent, corner: "nw" | "ne" | "sw" | "se") => {
      e.stopPropagation();
      onSelect(clip.id);
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const origW = clip.overlayW ?? 0.26;
      const origH = clip.overlayH ?? 0.14;
      const origScale = scale;

      const sx = corner === "ne" || corner === "se" ? 1 : -1;
      const sy = corner === "sw" || corner === "se" ? 1 : -1;

      const onMove = (ev: MouseEvent) => {
        const dx = ((ev.clientX - startClientX) / rect.width) * sx;
        const dy = ((ev.clientY - startClientY) / rect.height) * sy;

        if (style === "highlight-box") {
          const nw = Math.max(0.06, Math.min(0.92, origW + dx * 2));
          const nh = Math.max(0.05, Math.min(0.85, origH + dy * 2));
          onUpdate(clip.id, {
            overlayW: Number(nw.toFixed(3)),
            overlayH: Number(nh.toFixed(3)),
          });
        } else {
          const delta = (dx + dy) * 1.4;
          const nextScale = Math.max(0.4, Math.min(2.8, origScale + delta));
          onUpdate(clip.id, { overlayScale: Number(nextScale.toFixed(2)) });
        }
      };
      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    };

    const renderSelectionChrome = () =>
      isSelected && (
        <>
          {/* Selection Outline */}
          <div className="absolute -inset-1.5 border-2 border-amber-400 rounded-xl pointer-events-none shadow-[0_0_16px_rgba(251,191,36,0.35)]" />
          {/* 4 Corner Resize Handles */}
          {(["nw", "ne", "sw", "se"] as const).map((c) => {
            const pos =
              c === "nw"
                ? "-top-2.5 -left-2.5 cursor-nwse-resize"
                : c === "ne"
                ? "-top-2.5 -right-2.5 cursor-nesw-resize"
                : c === "sw"
                ? "-bottom-2.5 -left-2.5 cursor-nesw-resize"
                : "-bottom-2.5 -right-2.5 cursor-nwse-resize";
            return (
              <div
                key={c}
                onMouseDown={(e) => startResize(e, c)}
                className={`absolute w-3 h-3 rounded-full bg-amber-400 border-2 border-slate-950 shadow z-40 ${pos}`}
              />
            );
          })}
          {/* Floating Quick Action Pill */}
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className="absolute -top-9 right-0 flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-950/95 border border-amber-400/50 shadow-xl z-40"
          >
            <button
              onClick={() => onDuplicate(clip.id)}
              title="Duplicate (Ctrl+D)"
              className="p-0.5 text-slate-300 hover:text-sky-300 cursor-pointer"
            >
              <Copy className="w-3 h-3" />
            </button>
            <button
              onClick={() => onDelete(clip.id)}
              title="Delete (Del)"
              className="p-0.5 text-slate-300 hover:text-rose-400 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </>
      );

    // 1. HIGHLIGHT BOX (sized directly by overlayW & overlayH)
    if (style === "highlight-box") {
      const bw = (clip.overlayW ?? 0.26) * 100;
      const bh = (clip.overlayH ?? 0.14) * 100;
      const boxCol = clip.overlayColor || "#f59e0b";
      return (
        <div
          onMouseDown={startDrag}
          style={{
            left: `${posX * 100}%`,
            top: `${posY * 100}%`,
            width: `${bw}%`,
            height: `${bh}%`,
            opacity: alpha,
            transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
            borderColor: boxCol,
            boxShadow: `0 0 0 3px ${boxCol}44, 0 0 26px ${boxCol}66`,
          }}
          className="absolute z-30 rounded-xl border-2 bg-amber-400/10 cursor-move select-none"
        >
          {text && (
            <div
              style={{ backgroundColor: boxCol }}
              className="absolute -top-6 left-0 px-2 py-0.5 rounded text-slate-950 text-[11px] font-bold shadow whitespace-nowrap pointer-events-none"
            >
              {text}
            </div>
          )}
          {renderSelectionChrome()}
        </div>
      );
    }

    // All other elements share a unified draggable/scalable/rotatable container!
    let inner: React.ReactNode = null;

    if (style === "arrow") {
      const col = clip.overlayColor || "#fb7185";
      inner = (
        <div className="flex items-start gap-1.5">
          <svg width="42" height="42" viewBox="0 0 42 42" className="drop-shadow-lg shrink-0">
            <path
              d="M36 6 L10 32 M10 32 L24 32 M10 32 L10 18"
              stroke={col}
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </svg>
          {text && (
            <div
              style={{ backgroundColor: col }}
              className="mt-0.5 px-2.5 py-1 rounded-lg text-white text-xs font-bold shadow-xl border border-white/20 whitespace-nowrap"
            >
              {text}
            </div>
          )}
        </div>
      );
    } else if (style === "keycap") {
      const keys = text
        .split("+")
        .map((k) => k.trim())
        .filter(Boolean);
      inner = (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-slate-950/85 backdrop-blur-md border border-white/15 shadow-2xl whitespace-nowrap">
          {keys.map((k, idx) => (
            <React.Fragment key={idx}>
              <kbd className="px-3 py-1.5 rounded-lg bg-gradient-to-b from-slate-700 to-slate-800 border border-slate-500/70 border-b-4 border-b-slate-950 text-white font-mono font-bold text-base shadow-md">
                {k}
              </kbd>
              {idx < keys.length - 1 && (
                <span style={{ color: customColor }} className="font-bold text-sm">
                  +
                </span>
              )}
            </React.Fragment>
          ))}
          {subtitle && (
            <span className="ml-2 text-xs text-slate-300 font-medium border-l border-white/15 pl-2.5">
              {subtitle}
            </span>
          )}
        </div>
      );
    } else if (style === "lower-third") {
      inner = (
        <div
          style={{
            backgroundColor: `${styleGuide.bgColor}e6`,
            borderLeft: `4px solid ${customColor}`,
            fontFamily: styleGuide.fontFamily,
          }}
          className="backdrop-blur-md px-5 py-2.5 rounded-r-xl shadow-2xl border border-white/10 whitespace-nowrap"
        >
          <div className="text-lg font-bold tracking-tight text-white">{text}</div>
          {subtitle && (
            <div className="text-xs font-medium mt-0.5" style={{ color: customColor }}>
              {subtitle}
            </div>
          )}
        </div>
      );
    } else if (style === "callout") {
      inner = (
        <div
          style={{
            fontFamily: styleGuide.fontFamily,
            background: `linear-gradient(135deg, ${customColor}, ${styleGuide.accentColor})`,
          }}
          className="px-5 py-2 rounded-full shadow-2xl border border-white/25 flex items-center gap-2 whitespace-nowrap"
        >
          <Sparkles className="w-4 h-4 text-white shrink-0" />
          <span className="text-base font-extrabold text-white tracking-tight">{text}</span>
        </div>
      );
    } else if (style === "stat-counter") {
      const animatedVal = animateNumericLabel(text, progress);
      inner = (
        <div
          style={{
            fontFamily: styleGuide.fontFamily,
            backgroundColor: `${styleGuide.bgColor}dc`,
            borderColor: `${customColor}66`,
          }}
          className="px-8 py-4 rounded-2xl border backdrop-blur-md shadow-2xl text-center whitespace-nowrap"
        >
          <div
            style={{
              backgroundImage: `linear-gradient(90deg, ${customColor}, ${styleGuide.accentColor})`,
            }}
            className="text-5xl font-black tracking-tighter bg-clip-text text-transparent"
          >
            {animatedVal}
          </div>
          {subtitle && (
            <div className="text-xs font-semibold uppercase tracking-widest text-slate-200 mt-1">
              {subtitle}
            </div>
          )}
        </div>
      );
    } else if (style === "step-list") {
      const items = (subtitle || "Langkah 1|Langkah 2|Langkah 3")
        .split(/\||\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      inner = (
        <div
          style={{
            fontFamily: styleGuide.fontFamily,
            backgroundColor: `${styleGuide.bgColor}e8`,
            borderColor: `${customColor}55`,
          }}
          className="min-w-[240px] px-5 py-3.5 rounded-2xl border backdrop-blur-md shadow-2xl"
        >
          <div
            className="text-sm font-bold uppercase tracking-wider mb-2"
            style={{ color: customColor }}
          >
            {text}
          </div>
          <div className="space-y-1.5">
            {items.map((item, idx) => {
              const threshold = (idx + 0.3) / (items.length + 0.5);
              const shown = progress >= threshold;
              return (
                <div
                  key={idx}
                  style={{ opacity: shown ? 1 : 0.25 }}
                  className="flex items-center gap-2 text-sm font-medium text-white"
                >
                  <CheckCircle2
                    className="w-4 h-4 shrink-0"
                    style={{ color: shown ? customColor : "#475569" }}
                  />
                  <span>{item}</span>
                </div>
              );
            })}
          </div>
        </div>
      );
    } else if (style === "behind-subject") {
      inner = (
        <div
          style={{
            fontFamily: styleGuide.fontFamily,
            color: clip.overlayColor || "#ffffff",
            textShadow: `0 6px 32px ${customColor}88`,
          }}
          className="text-5xl font-black tracking-tighter uppercase whitespace-nowrap"
        >
          {text}
        </div>
      );
    } else {
      inner = (
        <div
          style={{
            fontFamily: styleGuide.fontFamily,
            backgroundColor: `${styleGuide.bgColor}cc`,
          }}
          className="px-7 py-3.5 rounded-2xl backdrop-blur-md border border-white/15 shadow-2xl text-center whitespace-nowrap"
        >
          <div
            className="text-2xl font-extrabold tracking-tight"
            style={{ color: clip.overlayColor || styleGuide.textColor }}
          >
            {text}
          </div>
          <div
            style={{
              width: `${Math.round(enter * 100)}%`,
              background: `linear-gradient(90deg, ${customColor}, ${styleGuide.accentColor})`,
            }}
            className="h-1 rounded-full mx-auto mt-2"
          />
          {subtitle && <div className="text-xs text-slate-300 mt-1.5 font-medium">{subtitle}</div>}
        </div>
      );
    }

    return (
      <div
        onMouseDown={startDrag}
        style={{
          left: `${posX * 100}%`,
          top: `${posY * 100}%`,
          opacity: alpha,
          transform: `translate(-50%, -50%) scale(${scale.toFixed(3)}) rotate(${rotation}deg)`,
        }}
        className="absolute z-30 cursor-move select-none"
      >
        {inner}
        {renderSelectionChrome()}
      </div>
    );
  }
);
