import { create } from "zustand";
import {
  type AiSettings,
  type CanvasFrame,
  type ChatMessageItem,
  type Clip,
  type CursorConfig,
  type CutRegion,
  type EditPlan,
  type EditorAction,
  type KeptSegment,
  type MediaAsset,
  type OverlayStyle,
  type Project,
  type ReferenceStyleAnalysis,
  type RoughCutPreview,
  type SpeedRegion,
  type StoryboardCard,
  type StyleGuide,
  type SuggestedZoomRegion,
  type SystemCapabilities,
  type ZoomKeyframe,
  getClipDuration,
  getClipEndTime,
} from "../types";
import {
  MIN_REGION_SEC,
  clampSpeed,
  clipCanLiveOn,
  clipKindForTrack,
  mergeCuts,
  nextFreeStart,
  pickDefaultTrack,
  trackAccepts,
} from "../lib/regions";

const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export const DEFAULT_STYLE_GUIDE: StyleGuide = {
  primaryColor: "#38bdf8",
  accentColor: "#8b5cf6",
  textColor: "#ffffff",
  bgColor: "#0f172a",
  fontFamily: "Inter, system-ui, sans-serif",
  pacingSeconds: 3.5,
};

export const DEFAULT_CANVAS_FRAME: CanvasFrame = {
  wallpaper: "midnight",
  padding: 0.05,
  borderRadius: 16,
  shadow: true,
  deviceStyle: "none",
  deviceTheme: "light",
  aspectPreset: "auto",
  bgMode: "image",
  bgImage: "/wallpapers/bg-03.jpg",
  bgColor: "#0f172a",
  bgAnimation: "none",
};

export const DEFAULT_CURSOR_CONFIG: CursorConfig = {
  enabled: true,
  style: "macos",
  scale: 1.25,
  smoothness: 0.72,
  clickRipple: true,
  rippleColor: "#38bdf8",
  followCursorOnZoom: true,
  opacity: 1,
  color: "#0b0d12",
  outlineColor: "#ffffff",
  shadow: true,
  clickBounce: 0.22,
  rippleSize: 46,
  rippleDuration: 0.45,
  motionBlur: 0,
  hideWhenIdle: false,
  idleTimeoutSec: 2.5,
  spotlightRadius: 115,
  spotlightDim: 0.45,
  zoomFollowStrength: 0.65,
};

export function createInitialProject(): Project {
  return {
    id: uid(),
    name: "Untitled Tutorial Project",
    width: 1920,
    height: 1080,
    fps: 30,
    assets: [],
    tracks: [
      { id: "track-zoom", name: "ZOOM", kind: "zoom", muted: false, locked: false, visible: true },
      { id: "track-overlay", name: "ANNOT", kind: "overlay", muted: false, locked: false, visible: true },
      { id: "track-broll", name: "V2", kind: "broll", muted: false, locked: false, visible: true },
      { id: "track-video", name: "V1", kind: "video", muted: false, locked: false, visible: true },
      { id: "track-sfx", name: "A1", kind: "sfx", muted: false, locked: false, visible: true },
      { id: "track-bgm", name: "A2", kind: "bgm", muted: false, locked: false, visible: true },
    ],
    clips: [],
    markers: [],
    storyboard: [],
    styleGuide: { ...DEFAULT_STYLE_GUIDE },
    canvasFrame: { ...DEFAULT_CANVAS_FRAME },
    cursorConfig: { ...DEFAULT_CURSOR_CONFIG },
    cutRegions: [],
    speedRegions: [],
    audioDucking: {
      enabled: false,
      duckDb: -10,
      thresholdDb: -32,
      attackMs: 40,
      releaseMs: 350,
    },
  };
}

export type RightTab =
  | "ai"
  | "smart-edit"
  | "rough-cut"
  | "storyboard"
  | "style"
  | "broll"
  | "audio"
  | "cursor"
  | "publish"
  | "inspector";

interface EditorStore {
  project: Project;
  past: Project[];
  future: Project[];
  playhead: number;
  isPlaying: boolean;
  pixelsPerSecond: number;
  selectedClipId: string | null;
  selectedRegion: { kind: "cut" | "speed"; id: string } | null;
  rightTab: RightTab;
  capabilities: SystemCapabilities | null;
  aiSettings: AiSettings;
  chatMessages: ChatMessageItem[];
  roughCutPreview: RoughCutPreview | null;
  referenceStyle: ReferenceStyleAnalysis | null;
  brollSearchQuery: string;
  totalPromptTokens: number;
  totalCompletionTokens: number;
  localZeroTokenOps: number;
  statusBanner: string | null;
  uiTheme: "light" | "dark";

  // Core setters
  setUiTheme: (t: "light" | "dark") => void;
  setCapabilities: (cap: SystemCapabilities) => void;
  setAiSettings: (s: AiSettings) => void;
  setPlayhead: (t: number) => void;
  setIsPlaying: (p: boolean) => void;
  setPixelsPerSecond: (pps: number) => void;
  setSelectedClipId: (id: string | null) => void;
  setRightTab: (tab: RightTab) => void;
  setRoughCutPreview: (p: RoughCutPreview | null) => void;
  setReferenceStyle: (r: ReferenceStyleAnalysis | null) => void;
  setBrollSearchQuery: (q: string) => void;
  setStatusBanner: (msg: string | null) => void;
  setProjectName: (name: string) => void;
  setProjectResolution: (width: number, height: number) => void;
  updateStyleGuide: (patch: Partial<StyleGuide>) => void;
  updateCanvasFrame: (patch: Partial<CanvasFrame>) => void;
  updateCursorConfig: (patch: Partial<CursorConfig>) => void;
  updateAudioDucking: (patch: Partial<import("../types").AudioDuckingConfig>) => void;
  loadProject: (proj: Project) => void;
  newProject: (proj?: Project) => void;
  snapshot: () => void;

  // Non-destructive CUT / SPEED regions
  setSelectedRegion: (r: { kind: "cut" | "speed"; id: string } | null) => void;
  addCutRegion: (start: number, end: number) => string | null;
  addSpeedRegion: (start: number, end: number, speed?: number) => string | null;
  updateCutRegion: (id: string, patch: Partial<CutRegion>) => void;
  updateSpeedRegion: (id: string, patch: Partial<SpeedRegion>) => void;
  removeRegion: (kind: "cut" | "speed", id: string) => void;
  clearRegions: () => void;

  // Undo/Redo
  undo: () => void;
  redo: () => void;

  // Media & Timeline ops
  addAsset: (asset: MediaAsset, autoPlaceOnTimeline?: boolean, targetTrackId?: string, atTime?: number) => void;
  addAssetToTimeline: (assetId: string, trackId?: string, explicitStartTime?: number) => void;
  moveClip: (clipId: string, newStartTime: number, newTrackId?: string, record?: boolean) => void;
  trimClip: (
    clipId: string,
    sourceStart: number,
    sourceEnd: number,
    startTime?: number,
    record?: boolean
  ) => void;
  updateClip: (clipId: string, patch: Partial<Clip>) => void;
  duplicateClip: (clipId: string) => void;
  deleteClip: (clipId: string) => void;
  splitClipAtTime: (time: number, clipId?: string) => void;
  cutRange: (startTime: number, endTime: number, ripple?: boolean) => void;
  applyRoughCutSegments: (clipId: string, segments: KeptSegment[]) => void;
  applyRoughCutAsRegions: (clipId: string, silences: { start: number; end: number }[]) => number;
  applyEditPlan: (plan: EditPlan, replaceMainTrack?: boolean) => number;
  addTextOverlay: (params: {
    text: string;
    subtitle?: string;
    startTime: number;
    duration: number;
    style?: OverlayStyle;
    position?: Clip["overlayPosition"];
    overlayX?: number;
    overlayY?: number;
    overlayW?: number;
    overlayH?: number;
  }) => void;
  addZoomBlock: (params: {
    startTime: number;
    duration?: number;
    scale?: number;
    x?: number;
    y?: number;
    easeSec?: number;
    followCursor?: boolean;
  }) => void;
  addSuggestedZooms: (regions: SuggestedZoomRegion[]) => void;
  closeGapsOnMainTrack: () => void;
  addZoomKeyframe: (clipId: string, kf: Omit<ZoomKeyframe, "id">) => void;
  removeZoomKeyframe: (clipId: string, keyframeId: string) => void;
  applyAutoZoomPreset: (clipId: string) => void;
  addMarker: (time: number, label: string, color?: string) => void;
  toggleTrackMute: (trackId: string) => void;
  toggleTrackVisible: (trackId: string) => void;

  // Storyboard
  addStoryboardCard: (card: Omit<StoryboardCard, "id" | "status">) => void;
  updateStoryboardCard: (cardId: string, patch: Partial<StoryboardCard>) => void;
  acceptStoryboardCard: (cardId: string) => void;
  rejectStoryboardCard: (cardId: string) => void;

  // AI Chat & Tool execution
  appendChatMessage: (msg: ChatMessageItem) => void;
  recordTokenUsage: (prompt: number, completion: number) => void;
  incrementLocalOps: (count?: number) => void;
  applyEditorActions: (
    actions: EditorAction[],
    hooks?: {
      onAutoRoughCut?: (args: Record<string, unknown>) => Promise<void>;
      onGenerateSfx?: (args: Record<string, unknown>) => Promise<void>;
      onGenerateBgm?: (args: Record<string, unknown>) => Promise<void>;
    }
  ) => Promise<string[]>;
  getTimelineDuration: () => number;
}

const cloneProject = (p: Project): Project => JSON.parse(JSON.stringify(p));

function clipColorForKind(kind: Clip["kind"]): string {
  switch (kind) {
    case "video":
      return "#3b82f6";
    case "broll":
      return "#10b981";
    case "bgm":
      return "#8b5cf6";
    case "sfx":
      return "#f59e0b";
    case "audio":
      return "#a78bfa";
    case "zoom":
      return "#0ea5e9";
    default:
      return "#ec4899";
  }
}

export const useEditorStore = create<EditorStore>((set, get) => {
  const pushHistory = () => {
    const { project, past } = get();
    set({
      past: [...past.slice(-29), cloneProject(project)],
      future: [],
    });
  };

  return {
    project: createInitialProject(),
    past: [],
    future: [],
    playhead: 0,
    isPlaying: false,
    pixelsPerSecond: 48,
    selectedClipId: null,
    selectedRegion: null,
    rightTab: "ai",
    capabilities: null,
    aiSettings: {
      provider: "ollama",
      ollamaUrl: "http://localhost:11434",
      ollamaModel: "qwen2.5:7b",
      openaiApiKey: "",
      openaiModel: "gpt-4o-mini",
      anthropicApiKey: "",
      anthropicModel: "claude-sonnet-4-20250514",
      geminiApiKey: "",
      geminiModel: "gemini-2.5-flash",
      pexelsApiKey: "",
      pixabayApiKey: "",
      storageDir: "",
    },
    chatMessages: [
      {
        id: "welcome",
        role: "assistant",
        content:
          "Halo! Saya CutCraft AI. Impor video mentah di panel kiri atau rekam layar langsung (Screen Rec), lalu ketik perintah seperti \"auto rough cut video ini\", \"tambah stat counter 10x di detik 2\", atau \"cari b-roll laptop\". Semua edit diterapkan instan & non-destruktif!",
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      },
    ],
    roughCutPreview: null,
    referenceStyle: null,
    brollSearchQuery: "",
    totalPromptTokens: 0,
    totalCompletionTokens: 0,
    localZeroTokenOps: 0,
    statusBanner: null,
    uiTheme: (typeof window !== "undefined" && localStorage.getItem("cutcraft-ui-theme") === "light") ? "light" : "dark",

    setUiTheme: (uiTheme) => {
      if (typeof window !== "undefined") localStorage.setItem("cutcraft-ui-theme", uiTheme);
      set({ uiTheme });
    },
    setCapabilities: (capabilities) => set({ capabilities }),
    setAiSettings: (aiSettings) => set({ aiSettings }),
    setPlayhead: (playhead) => set({ playhead: Math.max(0, playhead) }),
    setIsPlaying: (isPlaying) => set({ isPlaying }),
    setPixelsPerSecond: (pixelsPerSecond) =>
      set({ pixelsPerSecond: Math.max(12, Math.min(200, pixelsPerSecond)) }),
    setSelectedClipId: (selectedClipId) =>
      set(selectedClipId ? { selectedClipId, selectedRegion: null } : { selectedClipId }),
    setRightTab: (rightTab) => set({ rightTab }),
    setRoughCutPreview: (roughCutPreview) => set({ roughCutPreview }),
    setReferenceStyle: (referenceStyle) => set({ referenceStyle }),
    setBrollSearchQuery: (brollSearchQuery) => set({ brollSearchQuery }),
    setStatusBanner: (statusBanner) => set({ statusBanner }),
    setProjectName: (name) =>
      set((s) => ({ project: { ...s.project, name } })),
    setProjectResolution: (width, height) =>
      set((s) => ({ project: { ...s.project, width, height } })),
    updateStyleGuide: (patch) => {
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          styleGuide: { ...s.project.styleGuide, ...patch },
        },
        localZeroTokenOps: s.localZeroTokenOps + 1,
      }));
    },
    updateCanvasFrame: (patch) => {
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          canvasFrame: { ...s.project.canvasFrame, ...patch },
        },
        localZeroTokenOps: s.localZeroTokenOps + 1,
      }));
    },
    updateCursorConfig: (patch) => {
      // history snapshots are taken by the UI (snapshot()) on pointer-down so sliders don't flood undo
      set((s) => ({
        project: {
          ...s.project,
          cursorConfig: { ...s.project.cursorConfig, ...patch },
        },
        localZeroTokenOps: s.localZeroTokenOps + 1,
      }));
    },
    updateAudioDucking: (patch) => {
      set((s) => ({
        project: {
          ...s.project,
          audioDucking: {
            enabled: false,
            duckDb: -10,
            thresholdDb: -32,
            attackMs: 40,
            releaseMs: 350,
            ...(s.project.audioDucking ?? {}),
            ...patch,
          },
        },
        localZeroTokenOps: s.localZeroTokenOps + 1,
      }));
    },
    loadProject: (proj) => {
      const hasZoomTrack = proj.tracks.some((t) => t.id === "track-zoom");
      const tracks = hasZoomTrack
        ? proj.tracks
        : [
            { id: "track-zoom", name: "ZOOM", kind: "zoom" as const, muted: false, locked: false, visible: true },
            ...proj.tracks,
          ];
      set({
        project: {
          ...proj,
          tracks,
          styleGuide: proj.styleGuide ?? { ...DEFAULT_STYLE_GUIDE },
          canvasFrame: proj.canvasFrame ?? { ...DEFAULT_CANVAS_FRAME },
          cursorConfig: { ...DEFAULT_CURSOR_CONFIG, ...(proj.cursorConfig ?? {}) },
          cutRegions: proj.cutRegions ?? [],
          speedRegions: proj.speedRegions ?? [],
          audioDucking: {
            enabled: false,
            duckDb: -10,
            thresholdDb: -32,
            attackMs: 40,
            releaseMs: 350,
            ...(proj.audioDucking ?? {}),
          },
        },
        past: [],
        future: [],
        playhead: 0,
        isPlaying: false,
        selectedClipId: null,
        selectedRegion: null,
        roughCutPreview: null,
      });
    },

    newProject: (proj) => {
      get().loadProject(proj ?? createInitialProject());
    },

    snapshot: () => pushHistory(),

    setSelectedRegion: (selectedRegion) =>
      set(selectedRegion ? { selectedRegion, selectedClipId: null } : { selectedRegion }),

    addCutRegion: (start, end) => {
      const a = Math.max(0, Math.min(start, end));
      const b = Math.max(start, end);
      if (b - a < MIN_REGION_SEC) return null;
      pushHistory();
      const id = uid();
      set((s) => ({
        project: {
          ...s.project,
          cutRegions: mergeCuts([...(s.project.cutRegions ?? []), { id, start: a, end: b }]),
        },
        selectedRegion: { kind: "cut", id },
        selectedClipId: null,
        localZeroTokenOps: s.localZeroTokenOps + 1,
      }));
      // merging may have changed ids: keep the selection valid
      const regions = get().project.cutRegions;
      const mine = regions.find((r) => r.start <= a + 1e-6 && r.end >= b - 1e-6);
      if (mine) set({ selectedRegion: { kind: "cut", id: mine.id } });
      return mine?.id ?? id;
    },

    addSpeedRegion: (start, end, speed = 2) => {
      const a = Math.max(0, Math.min(start, end));
      const b = Math.max(start, end);
      if (b - a < MIN_REGION_SEC) return null;
      pushHistory();
      const id = uid();
      set((s) => ({
        project: {
          ...s.project,
          // a new speed region replaces whatever it overlaps (regions never overlap)
          speedRegions: [
            ...(s.project.speedRegions ?? []).flatMap((r) => {
              if (r.end <= a || r.start >= b) return [r];
              const out: SpeedRegion[] = [];
              if (r.start < a - MIN_REGION_SEC) out.push({ ...r, end: a });
              if (r.end > b + MIN_REGION_SEC) out.push({ ...r, id: uid(), start: b });
              return out;
            }),
            { id, start: a, end: b, speed: clampSpeed(speed) },
          ].sort((x, y) => x.start - y.start),
        },
        selectedRegion: { kind: "speed", id },
        selectedClipId: null,
        localZeroTokenOps: s.localZeroTokenOps + 1,
      }));
      return id;
    },

    updateCutRegion: (id, patch) =>
      set((s) => ({
        project: {
          ...s.project,
          cutRegions: (s.project.cutRegions ?? []).map((r) => {
            if (r.id !== id) return r;
            const next = { ...r, ...patch };
            if (next.end - next.start < MIN_REGION_SEC) return r;
            return { ...next, start: Math.max(0, next.start) };
          }),
        },
      })),

    updateSpeedRegion: (id, patch) =>
      set((s) => ({
        project: {
          ...s.project,
          speedRegions: (s.project.speedRegions ?? []).map((r) => {
            if (r.id !== id) return r;
            const next = { ...r, ...patch };
            next.speed = clampSpeed(next.speed);
            if (next.end - next.start < MIN_REGION_SEC) return r;
            return { ...next, start: Math.max(0, next.start) };
          }),
        },
      })),

    removeRegion: (kind, id) => {
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          cutRegions:
            kind === "cut" ? (s.project.cutRegions ?? []).filter((r) => r.id !== id) : s.project.cutRegions ?? [],
          speedRegions:
            kind === "speed"
              ? (s.project.speedRegions ?? []).filter((r) => r.id !== id)
              : s.project.speedRegions ?? [],
        },
        selectedRegion:
          s.selectedRegion && s.selectedRegion.id === id ? null : s.selectedRegion,
      }));
    },

    clearRegions: () => {
      pushHistory();
      set((s) => ({
        project: { ...s.project, cutRegions: [], speedRegions: [] },
        selectedRegion: null,
      }));
    },

    undo: () => {
      const { past, project, future } = get();
      if (past.length === 0) return;
      const previous = past[past.length - 1];
      set({
        project: previous,
        past: past.slice(0, -1),
        future: [cloneProject(project), ...future.slice(0, 29)],
      });
    },

    redo: () => {
      const { past, project, future } = get();
      if (future.length === 0) return;
      const next = future[0];
      set({
        project: next,
        past: [...past, cloneProject(project)],
        future: future.slice(1),
      });
    },

    addAsset: (asset, autoPlaceOnTimeline = true, targetTrackId, atTime) => {
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          assets: [...s.project.assets, asset],
        },
        localZeroTokenOps: s.localZeroTokenOps + 1,
      }));
      if (autoPlaceOnTimeline) {
        get().addAssetToTimeline(asset.id, targetTrackId, atTime);
      }
    },

    addAssetToTimeline: (assetId, explicitTrackId, explicitStartTime) => {
      const { project, playhead } = get();
      const asset = project.assets.find((a) => a.id === assetId);
      if (!asset) return;

      const requested = explicitTrackId ? project.tracks.find((t) => t.id === explicitTrackId) : undefined;
      const assetDur =
        asset.kind === "image" ? (asset.duration > 0.5 ? asset.duration : 4) : Math.max(0.2, asset.duration);

      // Lane choice: explicit (if the lane can hold this media) -> otherwise smart default (V1, then V2 / A1 / A2)
      let trackId: string;
      if (requested && trackAccepts(requested.kind, asset.kind)) {
        trackId = requested.id;
      } else {
        const v1End = project.clips
          .filter((c) => c.trackId === "track-video")
          .reduce((acc, c) => Math.max(acc, getClipEndTime(c)), 0);
        trackId = pickDefaultTrack(asset, project, explicitStartTime ?? v1End);
      }
      const track = project.tracks.find((t) => t.id === trackId);
      const kind: Clip["kind"] = clipKindForTrack(track?.kind ?? "video", asset.kind);

      let startTime: number;
      if (explicitStartTime !== undefined) {
        startTime = Math.max(0, explicitStartTime);
      } else if (trackId === "track-video" || trackId === "track-bgm") {
        startTime = nextFreeStart(project.clips, trackId, 0, assetDur);
      } else {
        startTime = nextFreeStart(project.clips, trackId, playhead, assetDur);
      }

      const newClip: Clip = {
        id: uid(),
        assetId: asset.id,
        name: asset.name,
        trackId,
        kind,
        startTime,
        sourceStart: 0,
        sourceEnd: assetDur,
        volume: kind === "broll" ? 0.0 : 1.0,
        muted: kind === "broll",
        speed: 1.0,
        opacity: 1.0,
        rotoscopeEnabled: false,
        gazeCorrectionEnabled: false,
        overlayText: null,
        overlaySubtitle: null,
        overlayStyle: null,
        overlayPosition: null,
        color: clipColorForKind(kind),
        zoomKeyframes: [],
      };

      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          clips: [...s.project.clips, newClip],
        },
        selectedClipId: newClip.id,
        selectedRegion: null,
      }));
    },

    moveClip: (clipId, newStartTime, newTrackId, record = true) => {
      const st = get();
      const orig = st.project.clips.find((c) => c.id === clipId);
      if (!orig) return;
      const targetTrack = newTrackId ? st.project.tracks.find((t) => t.id === newTrackId) : undefined;
      const canSwitch = !!targetTrack && targetTrack.id !== orig.trackId && clipCanLiveOn(orig, targetTrack);
      if (record) pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          clips: s.project.clips.map((c) => {
            if (c.id !== clipId) return c;
            const next: Clip = { ...c, startTime: Math.max(0, newStartTime) };
            if (canSwitch && targetTrack) {
              const asset = s.project.assets.find((a) => a.id === c.assetId);
              next.trackId = targetTrack.id;
              if (asset) {
                next.kind = clipKindForTrack(targetTrack.kind, asset.kind);
                next.color = clipColorForKind(next.kind);
                if (next.kind === "broll" && c.kind !== "broll") {
                  next.muted = true;
                  next.volume = 0;
                } else if (next.kind === "video" && c.kind === "broll") {
                  next.muted = false;
                  next.volume = 1;
                }
              }
            }
            return next;
          }),
        },
      }));
    },

    trimClip: (clipId, sourceStart, sourceEnd, startTime, record = true) => {
      if (record) pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          clips: s.project.clips.map((c) =>
            c.id === clipId
              ? {
                  ...c,
                  sourceStart: Math.max(0, sourceStart),
                  sourceEnd: Math.max(sourceStart + 0.1, sourceEnd),
                  startTime: startTime !== undefined ? Math.max(0, startTime) : c.startTime,
                }
              : c
          ),
        },
        localZeroTokenOps: s.localZeroTokenOps + 1,
      }));
    },

    updateClip: (clipId, patch) => {
      set((s) => ({
        project: {
          ...s.project,
          clips: s.project.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
        },
      }));
    },

    duplicateClip: (clipId) => {
      const orig = get().project.clips.find((c) => c.id === clipId);
      if (!orig) return;
      pushHistory();
      const copy: Clip = {
        ...JSON.parse(JSON.stringify(orig)),
        id: uid(),
        name: `${orig.name} (Copy)`,
        startTime: getClipEndTime(orig) + 0.15,
      };
      set((s) => ({
        project: { ...s.project, clips: [...s.project.clips, copy] },
        selectedClipId: copy.id,
        localZeroTokenOps: s.localZeroTokenOps + 1,
      }));
    },

    deleteClip: (clipId) => {
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          clips: s.project.clips.filter((c) => c.id !== clipId),
        },
        selectedClipId: s.selectedClipId === clipId ? null : s.selectedClipId,
        localZeroTokenOps: s.localZeroTokenOps + 1,
      }));
    },

    splitClipAtTime: (time, clipId) => {
      const { project, selectedClipId } = get();
      const targetId = clipId ?? selectedClipId;
      const candidate =
        (targetId ? project.clips.find((c) => c.id === targetId) : null) ??
        project.clips.find((c) => time > c.startTime + 0.05 && time < getClipEndTime(c) - 0.05);

      if (!candidate) return;
      const end = getClipEndTime(candidate);
      if (time <= candidate.startTime + 0.05 || time >= end - 0.05) return;

      const offsetTimeline = time - candidate.startTime;
      const splitSource = candidate.sourceStart + offsetTimeline * candidate.speed;

      const leftClip: Clip = { ...candidate, sourceEnd: splitSource };
      const rightClip: Clip = {
        ...candidate,
        id: uid(),
        name: `${candidate.name} (2)`,
        startTime: time,
        sourceStart: splitSource,
        zoomKeyframes: [],
      };

      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          clips: s.project.clips.flatMap((c) => (c.id === candidate.id ? [leftClip, rightClip] : [c])),
        },
        selectedClipId: rightClip.id,
        localZeroTokenOps: s.localZeroTokenOps + 1,
      }));
    },

    cutRange: (startTime, endTime, ripple = true) => {
      if (endTime <= startTime + 0.05) return;
      const rangeDur = endTime - startTime;
      pushHistory();
      set((s) => {
        const nextClips: Clip[] = [];
        for (const c of s.project.clips) {
          if (c.trackId !== "track-video") {
            nextClips.push(c);
            continue;
          }
          const cStart = c.startTime;
          const cEnd = getClipEndTime(c);
          if (cEnd <= startTime) {
            nextClips.push(c);
          } else if (cStart >= endTime) {
            nextClips.push({
              ...c,
              startTime: ripple ? Math.max(0, cStart - rangeDur) : cStart,
            });
          } else {
            if (cStart < startTime - 0.05) {
              const keepLeftDur = startTime - cStart;
              nextClips.push({
                ...c,
                sourceEnd: c.sourceStart + keepLeftDur * c.speed,
              });
            }
            if (cEnd > endTime + 0.05) {
              const trimOffset = endTime - cStart;
              nextClips.push({
                ...c,
                id: uid(),
                startTime: ripple ? startTime : endTime,
                sourceStart: c.sourceStart + trimOffset * c.speed,
              });
            }
          }
        }
        return { project: { ...s.project, clips: nextClips } };
      });
    },

    applyRoughCutSegments: (clipId, segments) => {
      const { project } = get();
      const target = project.clips.find((c) => c.id === clipId);
      if (!target || segments.length === 0) return;

      pushHistory();
      let cursor = target.startTime;
      const replacements: Clip[] = segments.map((seg, i) => {
        const c: Clip = {
          ...target,
          id: i === 0 ? target.id : uid(),
          name: `${target.name} #${i + 1}`,
          startTime: cursor,
          sourceStart: seg.start,
          sourceEnd: seg.end,
        };
        cursor += getClipDuration(c);
        return c;
      });

      set((s) => ({
        project: {
          ...s.project,
          clips: s.project.clips.flatMap((c) => (c.id === clipId ? replacements : [c])),
        },
        selectedClipId: replacements[0].id,
        localZeroTokenOps: s.localZeroTokenOps + 1,
      }));
    },

    applyRoughCutAsRegions: (clipId, silences) => {
      const clip = get().project.clips.find((c) => c.id === clipId);
      if (!clip || silences.length === 0) return 0;
      const spd = clip.speed <= 0.05 ? 1 : clip.speed;
      const clipStart = clip.startTime;
      const clipEnd = getClipEndTime(clip);
      const regions: { start: number; end: number }[] = [];
      for (const sil of silences) {
        const a = Math.max(clip.sourceStart, sil.start);
        const b = Math.min(clip.sourceEnd, sil.end);
        if (b - a < MIN_REGION_SEC) continue;
        const ta = Math.max(clipStart, clipStart + (a - clip.sourceStart) / spd);
        const tb = Math.min(clipEnd, clipStart + (b - clip.sourceStart) / spd);
        if (tb - ta >= MIN_REGION_SEC) regions.push({ start: ta, end: tb });
      }
      if (regions.length === 0) return 0;
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          cutRegions: mergeCuts([
            ...(s.project.cutRegions ?? []),
            ...regions.map((r) => ({ id: uid(), start: r.start, end: r.end })),
          ]),
        },
        localZeroTokenOps: s.localZeroTokenOps + 1,
      }));
      return regions.length;
    },

    applyEditPlan: (plan, replaceMainTrack = true) => {
      const accepted = plan.segments.filter((seg) => seg.accepted && seg.sourceEnd > seg.sourceStart + 0.1);
      if (accepted.length === 0) return 0;

      pushHistory();
      const st = get();
      let cursor = replaceMainTrack
        ? 0
        : st.project.clips
            .filter((c) => c.trackId === "track-video")
            .reduce((acc, c) => Math.max(acc, getClipEndTime(c)), 0);

      const newClips: Clip[] = accepted.map((seg, i) => {
        const dur = Math.max(0.2, seg.sourceEnd - seg.sourceStart);
        const clip: Clip = {
          id: uid(),
          assetId: seg.assetId,
          name: `${seg.assetName} #${i + 1}`,
          trackId: "track-video",
          kind: "video",
          startTime: cursor,
          sourceStart: seg.sourceStart,
          sourceEnd: seg.sourceEnd,
          volume: 1.0,
          muted: false,
          speed: 1.0,
          opacity: 1.0,
          rotoscopeEnabled: false,
          gazeCorrectionEnabled: false,
          overlayText: null,
          overlaySubtitle: null,
          overlayStyle: null,
          overlayPosition: null,
          color: "#3b82f6",
          zoomKeyframes: [],
        };
        cursor += dur;
        return clip;
      });

      set((s) => ({
        project: {
          ...s.project,
          clips: replaceMainTrack
            ? [...s.project.clips.filter((c) => c.trackId !== "track-video"), ...newClips]
            : [...s.project.clips, ...newClips],
          editPlans: [...(s.project.editPlans ?? []).slice(-9), plan],
        },
        selectedClipId: newClips[0]?.id ?? null,
        localZeroTokenOps: s.localZeroTokenOps + 1,
      }));
      return newClips.length;
    },

    addTextOverlay: ({
      text,
      subtitle = "",
      startTime,
      duration,
      style = "title",
      position = "center",
      overlayX = 0.5,
      overlayY = 0.5,
      overlayW = 0.28,
      overlayH = 0.16,
    }) => {
      pushHistory();
      const clip: Clip = {
        id: uid(),
        assetId: null,
        name: text.slice(0, 24) || style,
        trackId: "track-overlay",
        kind: "overlay",
        startTime: Math.max(0, startTime),
        sourceStart: 0,
        sourceEnd: Math.max(0.5, duration),
        volume: 1,
        muted: false,
        speed: 1,
        opacity: 1,
        rotoscopeEnabled: style === "behind-subject",
        gazeCorrectionEnabled: false,
        overlayText: text,
        overlaySubtitle: subtitle || null,
        overlayStyle: style,
        overlayPosition: position,
        overlayX,
        overlayY,
        overlayW,
        overlayH,
        color:
          style === "highlight-box"
            ? "#f59e0b"
            : style === "arrow"
            ? "#f43f5e"
            : style === "keycap"
            ? "#06b6d4"
            : "#ec4899",
        zoomKeyframes: [],
      };
      set((s) => ({
        project: { ...s.project, clips: [...s.project.clips, clip] },
        selectedClipId: clip.id,
        localZeroTokenOps: s.localZeroTokenOps + 1,
      }));
    },

    addZoomBlock: ({
      startTime,
      duration = 2.8,
      scale = 1.6,
      x = 0.5,
      y = 0.5,
      easeSec = 0.42,
      followCursor = true,
    }) => {
      pushHistory();
      const clip: Clip = {
        id: uid(),
        assetId: null,
        name: `Zoom ${scale.toFixed(1)}x`,
        trackId: "track-zoom",
        kind: "zoom",
        startTime: Math.max(0, startTime),
        sourceStart: 0,
        sourceEnd: Math.max(0.6, duration),
        volume: 0,
        muted: true,
        speed: 1,
        opacity: 1,
        rotoscopeEnabled: false,
        gazeCorrectionEnabled: false,
        overlayText: null,
        overlaySubtitle: null,
        overlayStyle: null,
        overlayPosition: null,
        zoomScale: scale,
        zoomX: x,
        zoomY: y,
        zoomEaseSec: easeSec,
        zoomFollowCursor: followCursor,
        color: "#0ea5e9",
        zoomKeyframes: [],
      };
      set((s) => ({
        project: { ...s.project, clips: [...s.project.clips, clip] },
        selectedClipId: clip.id,
        localZeroTokenOps: s.localZeroTokenOps + 1,
      }));
    },

    addSuggestedZooms: (regions) => {
      if (regions.length === 0) return;
      pushHistory();
      const newBlocks: Clip[] = regions.map((r, i) => ({
        id: uid(),
        assetId: null,
        name: `Auto Zoom #${i + 1} (${r.scale.toFixed(1)}x)`,
        trackId: "track-zoom",
        kind: "zoom",
        startTime: Math.max(0, r.startTime),
        sourceStart: 0,
        sourceEnd: Math.max(0.8, r.duration),
        volume: 0,
        muted: true,
        speed: 1,
        opacity: 1,
        rotoscopeEnabled: false,
        gazeCorrectionEnabled: false,
        overlayText: null,
        overlaySubtitle: null,
        overlayStyle: null,
        overlayPosition: null,
        zoomScale: r.scale,
        zoomX: r.x,
        zoomY: r.y,
        zoomEaseSec: 0.42,
        zoomFollowCursor: true,
        color: "#0ea5e9",
        zoomKeyframes: [],
      }));
      set((s) => ({
        project: { ...s.project, clips: [...s.project.clips, ...newBlocks] },
        selectedClipId: newBlocks[0].id,
        localZeroTokenOps: s.localZeroTokenOps + newBlocks.length,
      }));
    },

    closeGapsOnMainTrack: () => {
      const { project } = get();
      const mainClips = project.clips
        .filter((c) => c.trackId === "track-video")
        .sort((a, b) => a.startTime - b.startTime);
      if (mainClips.length === 0) return;

      pushHistory();
      let cursor = 0;
      const updatedMap = new Map<string, number>();
      for (const c of mainClips) {
        updatedMap.set(c.id, cursor);
        cursor += getClipDuration(c);
      }

      set((s) => ({
        project: {
          ...s.project,
          clips: s.project.clips.map((c) =>
            updatedMap.has(c.id) ? { ...c, startTime: updatedMap.get(c.id)! } : c
          ),
        },
        localZeroTokenOps: s.localZeroTokenOps + 1,
      }));
    },

    addZoomKeyframe: (clipId, kf) => {
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          clips: s.project.clips.map((c) => {
            if (c.id !== clipId) return c;
            const next = [...c.zoomKeyframes, { ...kf, id: uid() }].sort((a, b) => a.time - b.time);
            return { ...c, zoomKeyframes: next };
          }),
        },
        localZeroTokenOps: s.localZeroTokenOps + 1,
      }));
    },

    removeZoomKeyframe: (clipId, keyframeId) => {
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          clips: s.project.clips.map((c) =>
            c.id === clipId
              ? { ...c, zoomKeyframes: c.zoomKeyframes.filter((z) => z.id !== keyframeId) }
              : c
          ),
        },
      }));
    },

    applyAutoZoomPreset: (clipId) => {
      const clip = get().project.clips.find((c) => c.id === clipId);
      if (!clip) return;
      const dur = getClipDuration(clip);
      const kfs: ZoomKeyframe[] = [
        { id: uid(), time: 0, scale: 1.0, x: 0.5, y: 0.5 },
        { id: uid(), time: Math.min(1.2, dur * 0.15), scale: 1.38, x: 0.45, y: 0.42 },
        { id: uid(), time: Math.min(dur * 0.55, dur - 1.0), scale: 1.48, x: 0.58, y: 0.48 },
        { id: uid(), time: Math.max(0.5, dur - 0.6), scale: 1.0, x: 0.5, y: 0.5 },
      ];
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          clips: s.project.clips.map((c) => (c.id === clipId ? { ...c, zoomKeyframes: kfs } : c)),
        },
        localZeroTokenOps: s.localZeroTokenOps + 1,
      }));
    },

    addMarker: (time, label, color = "#38bdf8") => {
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          markers: [...s.project.markers, { id: uid(), time, label, color }],
        },
      }));
    },

    toggleTrackMute: (trackId) =>
      set((s) => ({
        project: {
          ...s.project,
          tracks: s.project.tracks.map((t) => (t.id === trackId ? { ...t, muted: !t.muted } : t)),
        },
      })),

    toggleTrackVisible: (trackId) =>
      set((s) => ({
        project: {
          ...s.project,
          tracks: s.project.tracks.map((t) =>
            t.id === trackId ? { ...t, visible: !t.visible } : t
          ),
        },
      })),

    addStoryboardCard: (card) => {
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          storyboard: [...s.project.storyboard, { ...card, id: uid(), status: "pending" }],
        },
      }));
    },

    updateStoryboardCard: (cardId, patch) => {
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          storyboard: s.project.storyboard.map((c) => (c.id === cardId ? { ...c, ...patch } : c)),
        },
      }));
    },

    acceptStoryboardCard: (cardId) => {
      const card = get().project.storyboard.find((c) => c.id === cardId);
      if (!card) return;
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          storyboard: s.project.storyboard.map((c) =>
            c.id === cardId ? { ...c, status: "accepted" } : c
          ),
        },
      }));
      if (card.kind === "motion-graphic") {
        get().addTextOverlay({
          text: card.title,
          subtitle: card.description,
          startTime: card.startTime,
          duration: card.duration,
          style: "callout",
          position: "center",
        });
      } else {
        get().addMarker(card.startTime, `[${card.kind.toUpperCase()}] ${card.title}`, "#10b981");
        if (card.kind === "b-roll") {
          set({ brollSearchQuery: card.title, rightTab: "broll" });
        }
      }
    },

    rejectStoryboardCard: (cardId) => {
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          storyboard: s.project.storyboard.map((c) =>
            c.id === cardId ? { ...c, status: "rejected" } : c
          ),
        },
      }));
    },

    appendChatMessage: (msg) =>
      set((s) => ({ chatMessages: [...s.chatMessages, msg] })),

    recordTokenUsage: (prompt, completion) =>
      set((s) => ({
        totalPromptTokens: s.totalPromptTokens + prompt,
        totalCompletionTokens: s.totalCompletionTokens + completion,
      })),

    incrementLocalOps: (count = 1) =>
      set((s) => ({ localZeroTokenOps: s.localZeroTokenOps + count })),

    applyEditorActions: async (actions, hooks) => {
      const logs: string[] = [];
      for (const act of actions) {
        const a = act.args ?? {};
        switch (act.tool) {
          case "auto_rough_cut":
            if (hooks?.onAutoRoughCut) {
              await hooks.onAutoRoughCut(a);
              logs.push("Ran Auto Rough Cut (local FFmpeg)");
            }
            break;
          case "generate_sfx":
            if (hooks?.onGenerateSfx) {
              await hooks.onGenerateSfx(a);
              logs.push(`Generated local SFX (${String(a.preset ?? "whoosh")})`);
            }
            break;
          case "generate_bgm":
            if (hooks?.onGenerateBgm) {
              await hooks.onGenerateBgm(a);
              logs.push(`Generated local BGM (${String(a.mood ?? "tech")})`);
            }
            break;
          case "cut_range": {
            // Non-destructive: creates a removable CUT region instead of deleting media.
            const st = Number(a.startTime ?? 0);
            const en = Number(a.endTime ?? 0);
            const id = get().addCutRegion(st, en);
            if (id) logs.push(`Cut region ${st.toFixed(1)}s–${en.toFixed(1)}s (non-destruktif)`);
            break;
          }
          case "speed_range": {
            const st = Number(a.startTime ?? 0);
            const en = Number(a.endTime ?? 0);
            const spd = Number(a.speed ?? 2);
            const id = get().addSpeedRegion(st, en, spd);
            if (id) logs.push(`Speed region ${spd}x ${st.toFixed(1)}s–${en.toFixed(1)}s`);
            break;
          }
          case "split_clip": {
            const t = Number(a.time ?? get().playhead);
            get().splitClipAtTime(t, typeof a.clipId === "string" ? a.clipId : undefined);
            logs.push(`Split clip at ${t.toFixed(1)}s`);
            break;
          }
          case "delete_clip": {
            if (typeof a.clipId === "string") {
              get().deleteClip(a.clipId);
              logs.push(`Deleted clip ${a.clipId}`);
            }
            break;
          }
          case "set_volume": {
            const vol = Math.max(0, Math.min(3, Number(a.volume ?? 1)));
            const targetId =
              (typeof a.clipId === "string" ? a.clipId : null) ??
              get().selectedClipId ??
              get().project.clips.find((c) => c.kind === "video")?.id;
            if (targetId) {
              get().updateClip(targetId, { volume: vol });
              logs.push(`Volume → ${Math.round(vol * 100)}%`);
            }
            break;
          }
          case "set_speed": {
            const spd = Math.max(0.25, Math.min(16, Number(a.speed ?? 1)));
            const targetId =
              (typeof a.clipId === "string" ? a.clipId : null) ??
              get().selectedClipId ??
              get().project.clips.find((c) => c.kind === "video")?.id;
            if (targetId) {
              get().updateClip(targetId, { speed: spd });
              logs.push(`Speed → ${spd}x`);
            }
            break;
          }
          case "add_text_overlay": {
            get().addTextOverlay({
              text: String(a.text ?? "Title"),
              subtitle: typeof a.subtitle === "string" ? a.subtitle : "",
              startTime: Number(a.startTime ?? get().playhead),
              duration: Number(a.duration ?? 3),
              style: (a.style as OverlayStyle) ?? "title",
              position: (a.position as Clip["overlayPosition"]) ?? "center",
            });
            logs.push(`Added MG "${String(a.text ?? "Title")}"`);
            break;
          }
          case "add_storyboard_card": {
            get().addStoryboardCard({
              title: String(a.title ?? "Visual Idea"),
              description: String(a.description ?? ""),
              startTime: Number(a.startTime ?? get().playhead),
              duration: Number(a.duration ?? 3),
              kind: (a.kind as StoryboardCard["kind"]) ?? "motion-graphic",
            });
            set({ rightTab: "storyboard" });
            logs.push(`Storyboard card "${String(a.title ?? "Idea")}"`);
            break;
          }
          case "add_marker": {
            get().addMarker(
              Number(a.time ?? get().playhead),
              String(a.label ?? "Marker"),
              typeof a.color === "string" ? a.color : "#38bdf8"
            );
            logs.push(`Added marker "${String(a.label ?? "Marker")}"`);
            break;
          }
          case "toggle_effect": {
            const targetId =
              (typeof a.clipId === "string" ? a.clipId : null) ??
              get().selectedClipId ??
              get().project.clips.find((c) => c.kind === "video")?.id;
            if (targetId) {
              const eff = String(a.effect ?? "");
              const enabled = Boolean(a.enabled ?? true);
              if (eff === "rotoscope") {
                get().updateClip(targetId, { rotoscopeEnabled: enabled });
                logs.push(`Rotoscope ${enabled ? "ON" : "OFF"}`);
              } else if (eff === "gaze_correction") {
                get().updateClip(targetId, { gazeCorrectionEnabled: enabled });
                logs.push(`Eye Correction ${enabled ? "ON" : "OFF"}`);
              }
            }
            break;
          }
          case "add_zoom_keyframe": {
            const targetId =
              (typeof a.clipId === "string" ? a.clipId : null) ??
              get().selectedClipId ??
              get().project.clips.find((c) => c.kind === "video")?.id;
            if (targetId) {
              get().addZoomKeyframe(targetId, {
                time: Number(a.time ?? 0),
                scale: Math.max(1, Math.min(2.5, Number(a.scale ?? 1.4))),
                x: Math.max(0.1, Math.min(0.9, Number(a.x ?? 0.5))),
                y: Math.max(0.1, Math.min(0.9, Number(a.y ?? 0.5))),
              });
              logs.push(`Added zoom keyframe (${Number(a.scale ?? 1.4)}x)`);
            }
            break;
          }
          case "update_style_guide": {
            get().updateStyleGuide({
              ...(typeof a.primaryColor === "string" ? { primaryColor: a.primaryColor } : {}),
              ...(typeof a.accentColor === "string" ? { accentColor: a.accentColor } : {}),
              ...(typeof a.bgColor === "string" ? { bgColor: a.bgColor } : {}),
            });
            logs.push("Updated Brand Style Guide");
            break;
          }
          case "search_broll": {
            const q = String(a.query ?? "");
            set({ brollSearchQuery: q, rightTab: "broll" });
            logs.push(`Opened B-Roll Search: "${q}"`);
            break;
          }
          case "set_playhead": {
            get().setPlayhead(Number(a.time ?? 0));
            logs.push(`Seek → ${Number(a.time ?? 0).toFixed(1)}s`);
            break;
          }
        }
      }
      return logs;
    },

    getTimelineDuration: () => {
      const clips = get().project.clips;
      if (clips.length === 0) return 30;
      const maxEnd = clips.reduce((acc, c) => Math.max(acc, getClipEndTime(c)), 0);
      return Math.max(15, maxEnd + 5);
    },
  };
});
