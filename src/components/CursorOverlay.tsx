import React, { useMemo } from "react";
import type { CursorConfig, CursorSample, CursorStyle } from "../types";

interface CursorOverlayProps {
  samples: CursorSample[];
  sourceTime: number;
  config: CursorConfig;
}

export interface CursorState {
  x: number;
  y: number;
  clickAge: number | null;
  button: string;
  /** normalized screen-widths per second */
  speed: number;
  /** seconds since the pointer last moved */
  idleFor: number;
}

/**
 * Evaluates smoothed cursor position & recent click state at exact `sourceTime`
 * using Gaussian temporal smoothing and click ripples.
 */
export function sampleSmoothedCursor(
  samples: CursorSample[],
  sourceTime: number,
  smoothness: number,
  clickWindowSec = 0.45
): CursorState | null {
  if (!samples || samples.length === 0) return null;

  // Binary search for index around sourceTime
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].time < sourceTime) lo = mid + 1;
    else hi = mid;
  }

  const sm = Math.max(0, Math.min(1, smoothness));
  const windowSec = 0.012 + sm * 0.25;
  let sumX = 0;
  let sumY = 0;
  let totalW = 0;

  const startIdx = Math.max(0, lo - 30);
  const endIdx = Math.min(samples.length - 1, lo + 8);
  for (let i = startIdx; i <= endIdx; i++) {
    const s = samples[i];
    const dt = sourceTime - s.time;
    if (dt < -0.05 || dt > windowSec * 2.2) continue;
    const w = Math.exp(-(dt * dt) / (2 * windowSec * windowSec));
    sumX += s.x * w;
    sumY += s.y * w;
    totalW += w;
  }

  const base = samples[lo] ?? samples[samples.length - 1];
  const x = totalW > 0.0001 ? sumX / totalW : base.x;
  const y = totalW > 0.0001 ? sumY / totalW : base.y;

  // Most recent click within the ripple window
  let clickAge: number | null = null;
  let button = "left";
  for (let i = Math.min(lo, samples.length - 1); i >= Math.max(0, lo - 90); i--) {
    const s = samples[i];
    if (s.clicked) {
      const age = sourceTime - s.time;
      if (age >= 0 && age <= clickWindowSec) {
        clickAge = age;
        button = s.button || "left";
        break;
      }
      if (age > clickWindowSec) break;
    }
  }

  // Velocity (for motion blur) over a short window
  const prev = samples[Math.max(0, lo - 3)];
  const dtv = Math.max(0.001, base.time - prev.time);
  const speed = Math.hypot(base.x - prev.x, base.y - prev.y) / dtv;

  // Idle detection: how long has the pointer stayed (almost) still?
  let idleFor = 0;
  const here = base;
  const lowest = Math.max(0, lo - 600);
  let movedAt: number | null = null;
  for (let i = lo; i >= lowest; i--) {
    const s = samples[i];
    if (Math.hypot(s.x - here.x, s.y - here.y) > 0.004) {
      movedAt = s.time;
      break;
    }
  }
  idleFor = movedAt === null ? sourceTime - samples[lowest].time : Math.max(0, sourceTime - movedAt);

  return { x, y, clickAge, button, speed, idleFor };
}

const ARROW_PATHS: Partial<Record<CursorStyle, string>> = {
  macos: "M4 2 L4 23 L10 17.5 L14.2 25 L17.4 23.4 L13.2 16 L21.5 16 Z",
  windows: "M3 2 L3 21 L7.8 16.6 L11.2 24.2 L14.2 22.9 L10.9 15.4 L17.8 15 Z",
  pointer: "M4 2 L4 23 L10 17.5 L14.2 25 L17.4 23.4 L13.2 16 L21.5 16 Z",
  spotlight: "M4 2 L4 23 L10 17.5 L14.2 25 L17.4 23.4 L13.2 16 L21.5 16 Z",
};

const IMAGE_CURSORS: Partial<Record<CursorStyle, string>> = {
  "win11-light": "/cursors/win11-light/arrow.png",
  "win11-dark": "/cursors/win11-dark/arrow.png",
  "glass-lens": "/cursors/glass-lens/arrow.png",
  "pixel-candy": "/cursors/pixel-candy/arrow.png",
  "pop-coral": "/cursors/pop-coral/arrow.png",
  "prism-glow": "/cursors/prism-glow/arrow.png",
  "star-sprout": "/cursors/star-sprout/arrow.png",
  "studio-ink": "/cursors/studio-ink/arrow.png",
};

/** Hotspot (tip) offset inside the 28px glyph box so the *tip* sits on the recorded position. */
const TIP_OFFSET: Partial<Record<CursorStyle, [number, number]>> = {
  macos: [4, 2],
  windows: [3, 2],
  "win11-light": [2, 2],
  "win11-dark": [2, 2],
  "glass-lens": [4, 3],
  "pixel-candy": [4, 3],
  "pop-coral": [4, 3],
  "prism-glow": [4, 3],
  "star-sprout": [4, 3],
  "studio-ink": [4, 3],
  pointer: [4, 2],
  spotlight: [4, 2],
};

export const CURSOR_STYLES: { id: CursorStyle; label: string; hint: string }[] = [
  { id: "macos", label: "Classic", hint: "Panah hitam, outline putih" },
  { id: "win11-light", label: "Win11 Light", hint: "Windows 11 Concept Light" },
  { id: "win11-dark", label: "Win11 Dark", hint: "Windows 11 Concept Dark" },
  { id: "windows", label: "Windows", hint: "Panah vektor klasik" },
  { id: "glass-lens", label: "Glass", hint: "Gaya kaca modern" },
  { id: "prism-glow", label: "Prism", hint: "Gaya gradien prisma" },
  { id: "pop-coral", label: "Coral", hint: "Gaya pop warna coral" },
  { id: "pixel-candy", label: "Pixel", hint: "Gaya retro pixel art" },
  { id: "star-sprout", label: "Star", hint: "Panah aksen bintang" },
  { id: "studio-ink", label: "Ink", hint: "Gaya sketsa tinta" },
  { id: "pointer", label: "Accent", hint: "Panah berwarna + glow" },
  { id: "ring", label: "Ring", hint: "Lingkaran transparan" },
  { id: "dot", label: "Dot", hint: "Titik solid minimalis" },
  { id: "crosshair", label: "Crosshair", hint: "Bidik presisi" },
  { id: "spotlight", label: "Spotlight", hint: "Sorot area kursor" },
];

interface GlyphProps {
  style: CursorStyle;
  color: string;
  outline: string;
  accent: string;
  shadow?: boolean;
  size?: number;
}

/** Pure glyph (used by the live overlay and by the settings preview chips). */
export const CursorGlyph: React.FC<GlyphProps> = ({ style, color, outline, accent, shadow = true, size = 28 }) => {
  const filter = shadow ? "drop-shadow(0 3px 6px rgba(0,0,0,0.7))" : undefined;
  const imgSrc = IMAGE_CURSORS[style];
  if (imgSrc) {
    return (
      <img
        src={imgSrc}
        alt={style}
        width={size}
        height={size}
        draggable={false}
        style={{ width: size, height: size, objectFit: "contain", filter }}
      />
    );
  }
  if (style === "ring") {
    return (
      <div
        style={{
          width: size,
          height: size,
          borderColor: accent,
          boxShadow: shadow ? `0 0 16px ${accent}aa` : undefined,
        }}
        className="rounded-full border-[3px] bg-white/15"
      />
    );
  }
  if (style === "dot") {
    return (
      <div
        style={{
          width: size * 0.55,
          height: size * 0.55,
          background: accent,
          boxShadow: `0 0 0 3px ${outline}cc${shadow ? `, 0 4px 12px rgba(0,0,0,0.6)` : ""}`,
        }}
        className="rounded-full"
      />
    );
  }
  if (style === "crosshair") {
    return (
      <svg width={size} height={size} viewBox="0 0 28 28" style={{ filter }}>
        <circle cx="14" cy="14" r="8" fill="none" stroke={accent} strokeWidth="2.2" />
        <path d="M14 1 V9 M14 19 V27 M1 14 H9 M19 14 H27" stroke={outline} strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="14" cy="14" r="1.6" fill={accent} />
      </svg>
    );
  }
  const path = ARROW_PATHS[style] ?? ARROW_PATHS.macos!;
  const fill = style === "pointer" ? accent : color;
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" style={{ filter }}>
      <path d={path} fill={fill} stroke={outline} strokeWidth="2.1" strokeLinejoin="round" />
    </svg>
  );
};

const CENTERED: CursorStyle[] = ["ring", "dot", "crosshair"];

export const CursorOverlay: React.FC<CursorOverlayProps> = React.memo(({ samples, sourceTime, config }) => {
  const rippleDur = Math.max(0.15, config.rippleDuration ?? 0.45);
  const state = useMemo(() => {
    if (!config.enabled || samples.length === 0) return null;
    return sampleSmoothedCursor(samples, sourceTime, config.smoothness, Math.max(0.45, rippleDur));
  }, [samples, sourceTime, config.enabled, config.smoothness, rippleDur]);

  if (!state) return null;

  const opacityBase = config.opacity ?? 1;
  const idleTimeout = config.idleTimeoutSec ?? 2.5;
  let fade = 1;
  if (config.hideWhenIdle) {
    const over = state.idleFor - idleTimeout;
    fade = over <= 0 ? 1 : Math.max(0, 1 - over / 0.35);
  }
  const clickProgress = state.clickAge !== null ? Math.min(1, state.clickAge / rippleDur) : null;
  const bounceAmt = config.clickBounce ?? 0.22;
  const bounce =
    clickProgress !== null ? 1 - bounceAmt * Math.sin(Math.min(1, clickProgress * 2.5) * Math.PI) : 1;
  const finalScale = Math.max(0.2, config.scale * bounce);
  const rippleColor = state.button === "right" ? "#f43f5e" : config.rippleColor;
  const rippleBase = config.rippleSize ?? 46;
  const blurPx = Math.min(3.5, (config.motionBlur ?? 0) * state.speed * 3.2);

  const centered = CENTERED.includes(config.style);
  const tip = TIP_OFFSET[config.style] ?? [0, 0];
  const transform = centered
    ? `translate(-50%, -50%) scale(${finalScale.toFixed(3)})`
    : `translate(${-tip[0] * finalScale}px, ${-tip[1] * finalScale}px) scale(${finalScale.toFixed(3)})`;

  return (
    <div className="absolute inset-0 pointer-events-none z-25 overflow-hidden">
      {/* Spotlight dim */}
      {config.style === "spotlight" && (
        <div
          style={{
            opacity: fade,
            background: `radial-gradient(circle ${config.spotlightRadius ?? 115}px at ${(state.x * 100).toFixed(
              2
            )}% ${(state.y * 100).toFixed(2)}%, transparent 0%, transparent 55%, rgba(0,0,0,${
              config.spotlightDim ?? 0.45
            }) 100%)`,
          }}
          className="absolute inset-0"
        />
      )}

      {/* Click ripple ring */}
      {config.clickRipple && clickProgress !== null && (
        <div
          style={{
            left: `${(state.x * 100).toFixed(2)}%`,
            top: `${(state.y * 100).toFixed(2)}%`,
            width: `${rippleBase * 0.6 + clickProgress * rippleBase}px`,
            height: `${rippleBase * 0.6 + clickProgress * rippleBase}px`,
            opacity: Math.max(0, 1 - clickProgress) * fade,
            borderColor: rippleColor,
            boxShadow: `0 0 18px ${rippleColor}`,
            transform: "translate(-50%, -50%)",
          }}
          className="absolute rounded-full border-[3px]"
        />
      )}

      {/* Cursor body */}
      <div
        style={{
          left: `${(state.x * 100).toFixed(2)}%`,
          top: `${(state.y * 100).toFixed(2)}%`,
          transform,
          transformOrigin: centered ? "center" : "top left",
          opacity: opacityBase * fade,
          filter: blurPx > 0.15 ? `blur(${blurPx.toFixed(2)}px)` : undefined,
          transition: config.hideWhenIdle ? "opacity 120ms linear" : undefined,
        }}
        className="absolute"
      >
        <CursorGlyph
          style={config.style}
          color={config.color}
          outline={config.outlineColor}
          accent={config.rippleColor}
          shadow={config.shadow}
        />
      </div>
    </div>
  );
});
