import type { Clip, StyleGuide } from "../types";

function hexToRgba(hex: string, alpha: number): string {
  const s = hex.replace("#", "").trim();
  if (s.length === 6) {
    const r = parseInt(s.slice(0, 2), 16);
    const g = parseInt(s.slice(2, 4), 16);
    const b = parseInt(s.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r},${g},${b},${alpha})`;
    }
  }
  return `rgba(15,23,42,${alpha})`;
}

/**
 * Renders a single overlay clip into a transparent RGBA PNG at the exact export resolution,
 * matching MotionGraphicsRenderer.tsx WYSIWYG (glass cards, gradients, borders, shadows,
 * arrows, keycaps, checkmarks, highlight boxes, position, scale, and rotation).
 */
export async function renderOverlayToPng(
  clip: Clip,
  styleGuide: StyleGuide,
  canvasW: number,
  canvasH: number,
  framePadRatio = 0
): Promise<Uint8Array | null> {
  const style = clip.overlayStyle ?? "title";
  const text = (clip.overlayText ?? "").trim();
  const subtitle = (clip.overlaySubtitle ?? "").trim();
  if (!text && style !== "highlight-box" && style !== "arrow") return null;

  const canvas = document.createElement("canvas");
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Inner stage rect (matches FFmpeg pad ratio when canvas frame is enabled)
  const innerW = Math.round(canvasW * (1 - framePadRatio * 2));
  const innerH = Math.round(canvasH * (1 - framePadRatio * 2));
  const innerX = (canvasW - innerW) / 2;
  const innerY = (canvasH - innerH) / 2;

  // Editor preview inner stage is ~432px tall; scaling by innerH / 432 gives exact visual proportion!
  const u = innerH / 432;
  const scale = Math.max(0.3, Math.min(3.5, clip.overlayScale ?? 1.0));
  const rotRad = ((clip.overlayRotation ?? 0) * Math.PI) / 180;
  const posX = clip.overlayX ?? 0.5;
  const posY =
    clip.overlayY ??
    (clip.overlayPosition === "top" ? 0.14 : clip.overlayPosition === "bottom" ? 0.84 : 0.5);

  const cx = innerX + posX * innerW;
  const cy = innerY + posY * innerH;
  const customColor = clip.overlayColor || styleGuide.primaryColor || "#38bdf8";
  const accentColor = styleGuide.accentColor || "#8b5cf6";
  const bgBase = styleGuide.bgColor || "#0f172a";
  const fontFam = styleGuide.fontFamily || "Inter, system-ui, sans-serif";

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotRad);

  if (style === "highlight-box") {
    const bw = (clip.overlayW ?? 0.26) * innerW;
    const bh = (clip.overlayH ?? 0.14) * innerH;
    const boxCol = clip.overlayColor || "#f59e0b";
    const rad = 12 * u;

    // Outer glow + translucent fill
    ctx.save();
    ctx.shadowColor = hexToRgba(boxCol, 0.55);
    ctx.shadowBlur = 24 * u;
    ctx.fillStyle = "rgba(251, 191, 36, 0.12)";
    ctx.strokeStyle = boxCol;
    ctx.lineWidth = Math.max(2, 2.5 * u);
    ctx.beginPath();
    ctx.roundRect(-bw / 2, -bh / 2, bw, bh, rad);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Top-left label badge
    if (text) {
      ctx.font = `700 ${Math.round(11 * u)}px ${fontFam}`;
      const tw = ctx.measureText(text).width;
      const padX = 8 * u;
      const badgeH = 20 * u;
      const badgeW = tw + padX * 2;
      const bx = -bw / 2;
      const by = -bh / 2 - badgeH - 4 * u;
      ctx.fillStyle = boxCol;
      ctx.beginPath();
      ctx.roundRect(bx, by, badgeW, badgeH, 5 * u);
      ctx.fill();
      ctx.fillStyle = "#020617";
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.fillText(text, bx + padX, by + badgeH / 2);
    }
  } else {
    ctx.scale(scale, scale);

    if (style === "arrow") {
      const col = clip.overlayColor || "#fb7185";
      const iconS = 42 * u;
      ctx.font = `700 ${Math.round(12 * u)}px ${fontFam}`;
      const labelW = text ? ctx.measureText(text).width + 20 * u : 0;
      const totalW = iconS + (text ? 6 * u + labelW : 0);
      const startX = -totalW / 2;
      const startY = -iconS / 2;

      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = 10 * u;
      ctx.strokeStyle = col;
      ctx.lineWidth = 4.5 * u;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(startX + 36 * u, startY + 6 * u);
      ctx.lineTo(startX + 10 * u, startY + 32 * u);
      ctx.moveTo(startX + 10 * u, startY + 32 * u);
      ctx.lineTo(startX + 24 * u, startY + 32 * u);
      ctx.moveTo(startX + 10 * u, startY + 32 * u);
      ctx.lineTo(startX + 10 * u, startY + 18 * u);
      ctx.stroke();
      ctx.restore();

      if (text) {
        const bx = startX + iconS + 6 * u;
        const bh = 24 * u;
        const by = startY + 2 * u;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.roundRect(bx, by, labelW, bh, 8 * u);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.22)";
        ctx.lineWidth = 1 * u;
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(text, bx + labelW / 2, by + bh / 2);
      }
    } else if (style === "keycap") {
      const keys = text
        .split("+")
        .map((k) => k.trim())
        .filter(Boolean);
      const kFont = `700 ${Math.round(16 * u)}px ui-monospace, SFMono-Regular, Consolas, monospace`;
      const sFont = `500 ${Math.round(12 * u)}px ${fontFam}`;
      ctx.font = kFont;
      const keyWidths = keys.map((k) => ctx.measureText(k).width + 24 * u);
      const plusW = 18 * u;
      let contentW =
        keyWidths.reduce((a, b) => a + b, 0) + Math.max(0, keys.length - 1) * plusW;
      ctx.font = sFont;
      const subW = subtitle ? ctx.measureText(subtitle).width + 20 * u : 0;
      contentW += subW;

      const boxW = contentW + 32 * u;
      const boxH = 54 * u;
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = 22 * u;
      ctx.fillStyle = "rgba(2, 6, 23, 0.88)";
      ctx.strokeStyle = "rgba(255,255,255,0.16)";
      ctx.lineWidth = 1.2 * u;
      ctx.beginPath();
      ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 16 * u);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      let curX = -boxW / 2 + 16 * u;
      const kh = 34 * u;
      keys.forEach((k, idx) => {
        const kw = keyWidths[idx];
        const grad = ctx.createLinearGradient(0, -kh / 2, 0, kh / 2);
        grad.addColorStop(0, "#334155");
        grad.addColorStop(1, "#1e293b");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(curX, -kh / 2, kw, kh, 8 * u);
        ctx.fill();
        ctx.strokeStyle = "rgba(100,116,139,0.7)";
        ctx.lineWidth = 1.2 * u;
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.font = kFont;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(k, curX + kw / 2, 0);
        curX += kw;
        if (idx < keys.length - 1) {
          ctx.fillStyle = customColor;
          ctx.font = `700 ${Math.round(14 * u)}px ${fontFam}`;
          ctx.fillText("+", curX + plusW / 2, 0);
          curX += plusW;
        }
      });

      if (subtitle) {
        ctx.strokeStyle = "rgba(255,255,255,0.18)";
        ctx.lineWidth = 1 * u;
        ctx.beginPath();
        ctx.moveTo(curX + 8 * u, -12 * u);
        ctx.lineTo(curX + 8 * u, 12 * u);
        ctx.stroke();
        ctx.fillStyle = "#cbd5e1";
        ctx.font = sFont;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(subtitle, curX + 18 * u, 0);
      }
    } else if (style === "lower-third") {
      const tFont = `700 ${Math.round(18 * u)}px ${fontFam}`;
      const sFont = `500 ${Math.round(12 * u)}px ${fontFam}`;
      ctx.font = tFont;
      const tw = ctx.measureText(text).width;
      ctx.font = sFont;
      const sw = subtitle ? ctx.measureText(subtitle).width : 0;
      const boxW = Math.max(tw, sw) + 44 * u;
      const boxH = subtitle ? 56 * u : 40 * u;

      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = 22 * u;
      ctx.fillStyle = hexToRgba(bgBase, 0.92);
      ctx.beginPath();
      ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, [0, 12 * u, 12 * u, 0]);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = customColor;
      ctx.fillRect(-boxW / 2, -boxH / 2, 4.5 * u, boxH);

      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      ctx.font = tFont;
      ctx.fillText(text, -boxW / 2 + 20 * u, subtitle ? -8 * u : 0);
      if (subtitle) {
        ctx.fillStyle = customColor;
        ctx.font = sFont;
        ctx.fillText(subtitle, -boxW / 2 + 20 * u, 12 * u);
      }
    } else if (style === "callout") {
      const tFont = `800 ${Math.round(16 * u)}px ${fontFam}`;
      ctx.font = tFont;
      const tw = ctx.measureText(text).width;
      const boxW = tw + 48 * u;
      const boxH = 38 * u;

      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = 20 * u;
      const grad = ctx.createLinearGradient(-boxW / 2, -boxH / 2, boxW / 2, boxH / 2);
      grad.addColorStop(0, customColor);
      grad.addColorStop(1, accentColor);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, boxH / 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.28)";
      ctx.lineWidth = 1.2 * u;
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, 0, 0);
    } else if (style === "stat-counter") {
      const nFont = `900 ${Math.round(48 * u)}px ${fontFam}`;
      const sFont = `600 ${Math.round(12 * u)}px ${fontFam}`;
      ctx.font = nFont;
      const nw = ctx.measureText(text).width;
      ctx.font = sFont;
      const sw = subtitle ? ctx.measureText(subtitle.toUpperCase()).width : 0;
      const boxW = Math.max(nw, sw) + 64 * u;
      const boxH = subtitle ? 104 * u : 80 * u;

      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = 24 * u;
      ctx.fillStyle = hexToRgba(bgBase, 0.88);
      ctx.strokeStyle = hexToRgba(customColor, 0.45);
      ctx.lineWidth = 1.5 * u;
      ctx.beginPath();
      ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 16 * u);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      const grad = ctx.createLinearGradient(-nw / 2, 0, nw / 2, 0);
      grad.addColorStop(0, customColor);
      grad.addColorStop(1, accentColor);
      ctx.fillStyle = grad;
      ctx.font = nFont;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, 0, subtitle ? -10 * u : 0);

      if (subtitle) {
        ctx.fillStyle = "#e2e8f0";
        ctx.font = sFont;
        ctx.fillText(subtitle.toUpperCase(), 0, 28 * u);
      }
    } else if (style === "step-list") {
      const items = (subtitle || "Langkah 1|Langkah 2|Langkah 3")
        .split(/\||\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      const hFont = `700 ${Math.round(14 * u)}px ${fontFam}`;
      const iFont = `500 ${Math.round(14 * u)}px ${fontFam}`;
      ctx.font = hFont;
      let maxW = Math.max(200 * u, ctx.measureText(text.toUpperCase()).width);
      ctx.font = iFont;
      for (const it of items) {
        maxW = Math.max(maxW, ctx.measureText(it).width + 28 * u);
      }
      const boxW = maxW + 40 * u;
      const rowH = 26 * u;
      const boxH = 44 * u + items.length * rowH;

      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = 24 * u;
      ctx.fillStyle = hexToRgba(bgBase, 0.92);
      ctx.strokeStyle = hexToRgba(customColor, 0.4);
      ctx.lineWidth = 1.5 * u;
      ctx.beginPath();
      ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 16 * u);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      const lx = -boxW / 2 + 20 * u;
      let ty = -boxH / 2 + 22 * u;
      ctx.fillStyle = customColor;
      ctx.font = hFont;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(text.toUpperCase(), lx, ty);

      ty += 24 * u;
      ctx.font = iFont;
      for (const it of items) {
        // Checkmark circle
        ctx.strokeStyle = customColor;
        ctx.lineWidth = 1.8 * u;
        ctx.beginPath();
        ctx.arc(lx + 7 * u, ty, 6.5 * u, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(lx + 4.5 * u, ty);
        ctx.lineTo(lx + 6.5 * u, ty + 2.2 * u);
        ctx.lineTo(lx + 10 * u, ty - 2.2 * u);
        ctx.stroke();

        ctx.fillStyle = "#ffffff";
        ctx.fillText(it, lx + 22 * u, ty);
        ty += rowH;
      }
    } else if (style === "behind-subject") {
      ctx.save();
      ctx.shadowColor = hexToRgba(customColor, 0.55);
      ctx.shadowBlur = 28 * u;
      ctx.fillStyle = clip.overlayColor || "#ffffff";
      ctx.font = `900 ${Math.round(48 * u)}px ${fontFam}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text.toUpperCase(), 0, 0);
      ctx.restore();
    } else {
      // "title"
      const tFont = `800 ${Math.round(24 * u)}px ${fontFam}`;
      const sFont = `500 ${Math.round(12 * u)}px ${fontFam}`;
      ctx.font = tFont;
      const tw = ctx.measureText(text).width;
      ctx.font = sFont;
      const sw = subtitle ? ctx.measureText(subtitle).width : 0;
      const boxW = Math.max(tw, sw) + 56 * u;
      const boxH = subtitle ? 82 * u : 62 * u;

      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = 24 * u;
      ctx.fillStyle = hexToRgba(bgBase, 0.84);
      ctx.strokeStyle = "rgba(255,255,255,0.16)";
      ctx.lineWidth = 1.2 * u;
      ctx.beginPath();
      ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 16 * u);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = clip.overlayColor || styleGuide.textColor || "#ffffff";
      ctx.font = tFont;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, 0, subtitle ? -12 * u : -4 * u);

      const barW = Math.max(tw, 80 * u);
      const grad = ctx.createLinearGradient(-barW / 2, 0, barW / 2, 0);
      grad.addColorStop(0, customColor);
      grad.addColorStop(1, accentColor);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(-barW / 2, subtitle ? 8 * u : 16 * u, barW, 4 * u, 2 * u);
      ctx.fill();

      if (subtitle) {
        ctx.fillStyle = "#cbd5e1";
        ctx.font = sFont;
        ctx.fillText(subtitle, 0, 24 * u);
      }
    }
  }

  ctx.restore();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) return null;
  return new Uint8Array(await blob.arrayBuffer());
}
