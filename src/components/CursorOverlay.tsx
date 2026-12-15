import React, { useMemo } from "react";
import type { CursorConfig, CursorSample } from "../types";

interface CursorOverlayProps {
  samples: CursorSample[];
  sourceTime: number;
  config: CursorConfig;
}

/**
 * Evaluates smoothed cursor position & recent click state at exact `sourceTime`
 * (OpenScreen / Screen Studio style spring-damped motion + click ripples).
 */
export function sampleSmoothedCursor(
  samples: CursorSample[],
  sourceTime: number,
  smoothness: number
): { x: number; y: number; clickAge: number | null; button: string } | null {
  if (!samples || samples.length === 0) return null;

  // Binary search for index around sourceTime
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].time < sourceTime) lo = mid + 1;
    else hi = mid;
  }

  const windowSec = 0.04 + Math.max(0, Math.min(1, smoothness)) * 0.22;
  let sumX = 0;
  let sumY = 0;
  let totalW = 0;

  // Weighted Gaussian-like temporal average around sourceTime for buttery motion!
  const startIdx = Math.max(0, lo - 24);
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

  // Find most recent click within 0.45s for animated ripple + pointer bounce
  let clickAge: number | null = null;
  let button = "left";
  for (let i = lo; i >= Math.max(0, lo - 40); i--) {
    const s = samples[i];
    if (s.clicked) {
      const age = sourceTime - s.time;
      if (age >= 0 && age <= 0.45) {
        clickAge = age;
        button = s.button || "left";
        break;
      }
      if (age > 0.45) break;
    }
  }

  return { x, y, clickAge, button };
}

export const CursorOverlay: React.FC<CursorOverlayProps> = React.memo(
  ({ samples, sourceTime, config }) => {
    const state = useMemo(() => {
      if (!config.enabled || samples.length === 0) return null;
      return sampleSmoothedCursor(samples, sourceTime, config.smoothness);
    }, [samples, sourceTime, config.enabled, config.smoothness]);

    if (!state) return null;

    const clickProgress = state.clickAge !== null ? state.clickAge / 0.45 : null;
    // Pointer subtly shrinks then bounces back on click
    const bounce =
      clickProgress !== null
        ? 1 - 0.22 * Math.sin(Math.min(1, clickProgress * 2.5) * Math.PI)
        : 1;
    const finalScale = config.scale * bounce;
    const rippleColor = state.button === "right" ? "#f43f5e" : config.rippleColor;

    return (
      <div className="absolute inset-0 pointer-events-none z-25 overflow-hidden">
        {/* Optional Spotlight Mode */}
        {config.style === "spotlight" && (
          <div
            style={{
              background: `radial-gradient(circle 115px at ${(state.x * 100).toFixed(2)}% ${(
                state.y * 100
              ).toFixed(2)}%, transparent 0%, rgba(0,0,0,0.45) 100%)`,
            }}
            className="absolute inset-0"
          />
        )}

        {/* Click Ripple Ring */}
        {config.clickRipple && clickProgress !== null && (
          <div
            style={{
              left: `${(state.x * 100).toFixed(2)}%`,
              top: `${(state.y * 100).toFixed(2)}%`,
              width: `${28 + clickProgress * 46}px`,
              height: `${28 + clickProgress * 46}px`,
              opacity: Math.max(0, 1 - clickProgress),
              borderColor: rippleColor,
              boxShadow: `0 0 18px ${rippleColor}`,
              transform: "translate(-50%, -50%)",
            }}
            className="absolute rounded-full border-[3px]"
          />
        )}

        {/* Animated Cursor Body */}
        <div
          style={{
            left: `${(state.x * 100).toFixed(2)}%`,
            top: `${(state.y * 100).toFixed(2)}%`,
            transform: `scale(${finalScale.toFixed(3)})`,
            transformOrigin: "top left",
          }}
          className="absolute"
        >
          {config.style === "ring" ? (
            <div
              style={{
                borderColor: config.rippleColor,
                boxShadow: `0 0 16px ${config.rippleColor}aa`,
                transform: "translate(-50%, -50%)",
              }}
              className="w-7 h-7 rounded-full border-[3px] bg-white/15 backdrop-blur-xs"
            />
          ) : (
            <svg
              width="28"
              height="28"
              viewBox="0 0 28 28"
              className="drop-shadow-[0_3px_8px_rgba(0,0,0,0.75)]"
            >
              <path
                d="M4 2 L4 23 L10 17.5 L14.2 25 L17.4 23.4 L13.2 16 L21.5 16 Z"
                fill={config.style === "pointer" ? config.rippleColor : "#0b0d12"}
                stroke="#ffffff"
                strokeWidth="2.1"
                strokeLinejoin="round"
              />
            </svg>
          )}
        </div>
      </div>
    );
  }
);
