import type { Clip, CursorSample, MediaAsset, OverlayStyle, Project, StoryboardCard } from "./types";
import { DEFAULT_CURSOR_CONFIG, createInitialProject } from "./store/useEditorStore";

export interface TemplateMeta {
  id: "full" | "tutorial" | "shorts" | "blank";
  name: string;
  desc: string;
  features: string[];
}

export const TEMPLATES: TemplateMeta[] = [
  {
    id: "full",
    name: "Full Feature Showcase",
    desc: "Satu proyek yang memakai SEMUA fitur CutCraft AI — cocok untuk belajar & menguji.",
    features: [
      "V1 screen + V2 B-Roll + A1 SFX + A2 BGM",
      "Cut region & Speed region (non-destruktif)",
      "3 Zoom block (follow cursor)",
      "9 gaya overlay: title, lower-third, callout, stat, steps, behind-subject, box, arrow, keycap",
      "Animasi kursor 60Hz + klik ripple",
      "Marker, Storyboard, Canvas frame wallpaper",
    ],
  },
  {
    id: "tutorial",
    name: "Tutorial Layar Cepat",
    desc: "Rekaman layar + zoom otomatis + sorotan klik + keycap. Siap tinggal ganti media.",
    features: ["Zoom + kursor Tutorial Bold", "Highlight box, arrow, keycap", "Wallpaper aurora", "Cut jeda diam"],
  },
  {
    id: "shorts",
    name: "Shorts / Reels 9:16",
    desc: "Format vertikal 1080×1920 dengan judul besar, speed ramp, dan BGM.",
    features: ["9:16 vertikal", "Judul stat-counter", "Speed ramp 2×", "BGM + SFX"],
  },
  {
    id: "blank",
    name: "Proyek Kosong",
    desc: "Mulai dari nol.",
    features: ["Semua lane kosong"],
  },
];

const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** Synthetic 60Hz pointer path (waypoints + clicks) so the cursor animation can be demonstrated without a real recording. */
export function makeDemoCursor(duration: number): CursorSample[] {
  const wp: { t: number; x: number; y: number; click?: boolean }[] = [
    { t: 0, x: 0.2, y: 0.25 },
    { t: 2.6, x: 0.3, y: 0.35 },
    { t: 3.2, x: 0.3, y: 0.35, click: true },
    { t: 6.5, x: 0.55, y: 0.5 },
    { t: 8, x: 0.62, y: 0.28, click: true },
    { t: 11, x: 0.7, y: 0.52 },
    { t: 12.4, x: 0.7, y: 0.5, click: true },
    { t: 15, x: 0.4, y: 0.7 },
    { t: 17.5, x: 0.45, y: 0.72, click: true },
    { t: 20.5, x: 0.8, y: 0.3 },
    { t: duration, x: 0.6, y: 0.45 },
  ];
  const out: CursorSample[] = [];
  const step = 1 / 60;
  const ease = (u: number) => 0.5 - 0.5 * Math.cos(Math.PI * u);
  for (let t = 0; t <= duration; t += step) {
    let i = 0;
    while (i < wp.length - 2 && t > wp[i + 1].t) i++;
    const a = wp[i];
    const b = wp[i + 1];
    const u = Math.max(0, Math.min(1, (t - a.t) / Math.max(0.001, b.t - a.t)));
    const k = ease(u);
    const clicked = wp.some((w) => w.click && Math.abs(w.t - t) < step / 2 + 0.001);
    out.push({
      time: Number(t.toFixed(4)),
      x: a.x + (b.x - a.x) * k + Math.sin(t * 7) * 0.002,
      y: a.y + (b.y - a.y) * k + Math.cos(t * 6) * 0.002,
      clicked,
      button: "left",
    });
  }
  return out;
}

interface TemplateAssets {
  screen: MediaAsset;
  broll: MediaAsset;
  sfx: MediaAsset | null;
  bgm: MediaAsset | null;
}

function baseClip(o: Partial<Clip> & Pick<Clip, "trackId" | "kind" | "startTime" | "sourceStart" | "sourceEnd" | "name">): Clip {
  return {
    id: uid(),
    assetId: null,
    volume: 1,
    muted: false,
    speed: 1,
    opacity: 1,
    rotoscopeEnabled: false,
    gazeCorrectionEnabled: false,
    overlayText: null,
    overlaySubtitle: null,
    overlayStyle: null,
    overlayPosition: null,
    color: "#3b82f6",
    zoomKeyframes: [],
    ...o,
  };
}

const overlay = (
  style: OverlayStyle,
  text: string,
  start: number,
  dur: number,
  extra: Partial<Clip> = {}
): Clip =>
  baseClip({
    trackId: "track-overlay",
    kind: "overlay",
    name: text.slice(0, 24),
    startTime: start,
    sourceStart: 0,
    sourceEnd: dur,
    overlayText: text,
    overlayStyle: style,
    overlayPosition: "center",
    color: "#ec4899",
    rotoscopeEnabled: style === "behind-subject",
    ...extra,
  });

const zoom = (start: number, dur: number, scale: number, x: number, y: number): Clip =>
  baseClip({
    trackId: "track-zoom",
    kind: "zoom",
    name: `Zoom ${scale.toFixed(1)}x`,
    startTime: start,
    sourceStart: 0,
    sourceEnd: dur,
    volume: 0,
    muted: true,
    zoomScale: scale,
    zoomX: x,
    zoomY: y,
    zoomEaseSec: 0.42,
    zoomFollowCursor: true,
    color: "#0ea5e9",
  });

export function buildTemplateProject(id: TemplateMeta["id"], a: TemplateAssets | null): Project {
  const p = createInitialProject();
  if (id === "blank" || !a) return p;

  const dur = a.screen.duration;
  p.assets = [a.screen, a.broll, ...(a.sfx ? [a.sfx] : []), ...(a.bgm ? [a.bgm] : [])];

  const screenClip = baseClip({
    assetId: a.screen.id,
    name: "Demo Screen Recording",
    trackId: "track-video",
    kind: "video",
    startTime: 0,
    sourceStart: 0,
    sourceEnd: dur,
    color: "#3b82f6",
  });
  p.clips.push(screenClip);

  const bgmClip = a.bgm
    ? baseClip({
        assetId: a.bgm.id,
        name: "Mood BGM",
        trackId: "track-bgm",
        kind: "bgm",
        startTime: 0,
        sourceStart: 0,
        sourceEnd: Math.min(a.bgm.duration, dur),
        volume: 0.25,
        color: "#8b5cf6",
      })
    : null;
  if (bgmClip) p.clips.push(bgmClip);

  const sfxAt = (t: number) =>
    a.sfx
      ? baseClip({
          assetId: a.sfx.id,
          name: "SFX whoosh",
          trackId: "track-sfx",
          kind: "sfx",
          startTime: t,
          sourceStart: 0,
          sourceEnd: a.sfx.duration,
          volume: 0.85,
          color: "#f59e0b",
        })
      : null;

  if (id === "full") {
    p.name = "Template — Full Feature Showcase";
    p.clips.push(
      baseClip({
        assetId: a.broll.id,
        name: "B-Roll cutaway",
        trackId: "track-broll",
        kind: "broll",
        startTime: 8,
        sourceStart: 0,
        sourceEnd: 4,
        volume: 0,
        muted: true,
        color: "#10b981",
      }),
      zoom(3, 3, 1.6, 0.3, 0.35),
      zoom(12, 3, 1.8, 0.7, 0.5),
      zoom(18, 3, 1.5, 0.45, 0.72),
      overlay("title", "CutCraft AI", 0.4, 2.6, { overlaySubtitle: "Full Feature Showcase" }),
      overlay("lower-third", "Syaiful Wachid", 4, 3, { overlaySubtitle: "SWD Soft Developer", overlayPosition: "bottom" }),
      overlay("highlight-box", "Klik di sini", 6, 3, { overlayX: 0.62, overlayY: 0.28, overlayW: 0.22, overlayH: 0.14, color: "#f59e0b" }),
      overlay("callout", "Langkah 1", 7, 3, { overlaySubtitle: "Buka menu", overlayPosition: "top" }),
      overlay("arrow", "Menu ini", 9, 2.5, { overlayX: 0.45, overlayY: 0.45, color: "#f43f5e" }),
      overlay("stat-counter", "10x", 10, 3, { overlaySubtitle: "lebih cepat" }),
      overlay("step-list", "Cara kerja", 13, 3, { overlaySubtitle: "Rekam|Edit|Export" }),
      overlay("keycap", "Ctrl + S", 14, 3, { overlaySubtitle: "Simpan", overlayPosition: "bottom", color: "#06b6d4" }),
      overlay("behind-subject", "BEHIND", 19, 3)
    );
    const s1 = sfxAt(3);
    if (s1) p.clips.push(s1);
    const s2 = sfxAt(12);
    if (s2) p.clips.push(s2);

    // Non-destructive regions: remove two silent gaps, speed up one stretch, slow-mo another
    p.cutRegions = [
      { id: uid(), start: 4.4, end: 5.9 },
      { id: uid(), start: 16.4, end: 17.9 },
    ];
    p.speedRegions = [
      { id: uid(), start: 12.5, end: 14.5, speed: 2 },
      { id: uid(), start: 19, end: 21, speed: 0.5 },
    ];
    p.markers = [
      { id: uid(), time: 0.4, label: "Intro", color: "#38bdf8" },
      { id: uid(), time: 8, label: "B-Roll", color: "#10b981" },
      { id: uid(), time: 13, label: "Speed 2x", color: "#f59e0b" },
    ];
    const cards: Omit<StoryboardCard, "id">[] = [
      { title: "Drone shot kota", description: "Cutaway untuk narasi pembuka", startTime: 8, duration: 3, kind: "b-roll", status: "accepted" },
      { title: "Counter 10x", description: "Motion graphic statistik", startTime: 10, duration: 3, kind: "motion-graphic", status: "accepted" },
      { title: "Whoosh transisi", description: "SFX saat zoom", startTime: 3, duration: 1, kind: "sfx", status: "pending" },
    ];
    p.storyboard = cards.map((c) => ({ ...c, id: uid() }));
    p.canvasFrame = { wallpaper: "aurora", padding: 0.06, borderRadius: 18, shadow: true };
    p.cursorConfig = { ...DEFAULT_CURSOR_CONFIG, style: "pointer", scale: 1.5, rippleSize: 64, motionBlur: 0.2 };
  } else if (id === "tutorial") {
    p.name = "Template — Tutorial Layar Cepat";
    p.clips.push(
      zoom(3, 3, 1.7, 0.3, 0.35),
      zoom(11.5, 3, 1.6, 0.7, 0.5),
      overlay("highlight-box", "Klik di sini", 6, 3, { overlayX: 0.62, overlayY: 0.28, overlayW: 0.22, overlayH: 0.14, color: "#f59e0b" }),
      overlay("arrow", "Lalu menu ini", 9, 2.5, { overlayX: 0.45, overlayY: 0.45, color: "#f43f5e" }),
      overlay("keycap", "Ctrl + S", 14, 3, { overlaySubtitle: "Simpan", overlayPosition: "bottom", color: "#06b6d4" })
    );
    p.cutRegions = [{ id: uid(), start: 4.4, end: 5.9 }];
    p.canvasFrame = { wallpaper: "sunset", padding: 0.05, borderRadius: 16, shadow: true };
    p.cursorConfig = { ...DEFAULT_CURSOR_CONFIG, style: "pointer", scale: 1.7, rippleSize: 72, clickBounce: 0.3 };
  } else if (id === "shorts") {
    p.name = "Template — Shorts 9:16";
    p.width = 1080;
    p.height = 1920;
    p.clips.push(
      overlay("stat-counter", "3x Lebih Cepat", 0.3, 3, { overlaySubtitle: "Edit video offline" }),
      overlay("callout", "Tonton sampai habis", 18, 4, { overlayPosition: "bottom" }),
      zoom(6, 2.5, 1.8, 0.5, 0.45)
    );
    p.speedRegions = [{ id: uid(), start: 8, end: 12, speed: 2 }];
    p.canvasFrame = { wallpaper: "emerald", padding: 0.04, borderRadius: 22, shadow: true };
    const s = sfxAt(0.3);
    if (s) p.clips.push(s);
  }

  p.cursorConfig = p.cursorConfig ?? { ...DEFAULT_CURSOR_CONFIG };
  return p;
}
