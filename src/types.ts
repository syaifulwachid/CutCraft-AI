export interface StyleGuide {
  primaryColor: string;
  accentColor: string;
  textColor: string;
  bgColor: string;
  fontFamily: string;
  pacingSeconds: number;
}

export interface CursorSample {
  time: number;
  x: number;
  y: number;
  clicked: boolean;
  button: string;
}

export interface SuggestedZoomRegion {
  startTime: number;
  duration: number;
  scale: number;
  x: number;
  y: number;
  clickCount: number;
}

export interface CursorRecordingResult {
  samples: CursorSample[];
  suggestedZooms: SuggestedZoomRegion[];
  totalClicks: number;
}

export type CursorStyle =
  | "macos"
  | "windows"
  | "win11-light"
  | "win11-dark"
  | "glass-lens"
  | "pixel-candy"
  | "pop-coral"
  | "prism-glow"
  | "star-sprout"
  | "studio-ink"
  | "pointer"
  | "ring"
  | "dot"
  | "crosshair"
  | "spotlight";

export interface CursorConfig {
  enabled: boolean;
  style: CursorStyle;
  scale: number; // 0.5..3
  smoothness: number; // 0..1
  clickRipple: boolean;
  rippleColor: string;
  followCursorOnZoom: boolean;
  opacity: number; // 0.2..1
  color: string; // fill color of the pointer body
  outlineColor: string;
  shadow: boolean;
  clickBounce: number; // 0..0.5 (how much the pointer squeezes on click)
  rippleSize: number; // px, 20..120
  rippleDuration: number; // sec, 0.2..1.2
  motionBlur: number; // 0..1
  hideWhenIdle: boolean;
  idleTimeoutSec: number; // 0.5..8
  spotlightRadius: number; // px, 40..260
  spotlightDim: number; // 0..0.9
  zoomFollowStrength: number; // 0..1 how strongly zoom camera follows the cursor
}

export interface CutRegion {
  id: string;
  start: number; // timeline seconds
  end: number;
}

export interface SpeedRegion {
  id: string;
  start: number; // timeline seconds
  end: number;
  speed: number; // 0.25 .. 16
}

export interface MediaAsset {
  id: string;
  name: string;
  path: string;
  kind: "video" | "audio" | "image";
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  waveform: number[];
  cursorEvents?: CursorSample[];
}

export interface ZoomKeyframe {
  id: string;
  time: number; // relative to clip start (seconds)
  scale: number; // 1.0 - 2.5
  x: number; // 0.0 - 1.0
  y: number; // 0.0 - 1.0
}

export type DeviceFrameStyle = "none" | "window" | "laptop" | "phone" | "monitor";
export type AspectPreset = "auto" | "16:9" | "9:16" | "1:1" | "4:3" | "4:5" | "16:10" | "10:16";
export type BgMode = "image" | "gradient" | "color";
export type BgAnimation = "none" | "drift" | "aurora" | "waves";

export interface CanvasFrame {
  wallpaper: "none" | "midnight" | "aurora" | "sunset" | "emerald" | "obsidian" | "slate";
  padding: number; // 0..0.14
  borderRadius: number; // 0..28
  shadow: boolean;
  deviceStyle?: DeviceFrameStyle;
  deviceTheme?: "light" | "dark";
  aspectPreset?: AspectPreset;
  bgMode?: BgMode;
  bgImage?: string;
  bgColor?: string;
  bgAnimation?: BgAnimation;
}

export type OverlayStyle =
  | "title"
  | "lower-third"
  | "callout"
  | "stat-counter"
  | "step-list"
  | "behind-subject"
  | "highlight-box"
  | "arrow"
  | "keycap";

export interface Clip {
  id: string;
  assetId: string | null;
  name: string;
  trackId: string;
  kind: "video" | "audio" | "broll" | "overlay" | "zoom" | "sfx" | "bgm";
  startTime: number;
  sourceStart: number;
  sourceEnd: number;
  volume: number;
  muted: boolean;
  speed: number;
  opacity: number;
  colorKeyEnabled?: boolean;
  colorKeyColor?: string;
  colorKeySimilarity?: number;
  colorKeyBlend?: number;
  rotoscopeEnabled: boolean;
  gazeCorrectionEnabled: boolean;
  overlayText: string | null;
  overlaySubtitle: string | null;
  overlayStyle: OverlayStyle | null;
  overlayPosition: "center" | "bottom" | "top" | null;
  overlayX?: number | null;
  overlayY?: number | null;
  overlayW?: number | null;
  overlayH?: number | null;
  overlayScale?: number | null;
  overlayRotation?: number | null;
  overlayColor?: string | null;
  overlayFontSize?: number | null;
  renderedOverlayPath?: string | null;
  zoomScale?: number | null;
  zoomX?: number | null;
  zoomY?: number | null;
  zoomEaseSec?: number | null;
  zoomFollowCursor?: boolean | null;
  color: string;
  zoomKeyframes: ZoomKeyframe[];
}

export interface Track {
  id: string;
  name: string;
  kind: "zoom" | "video" | "broll" | "overlay" | "audio" | "sfx" | "bgm";
  muted: boolean;
  locked: boolean;
  visible: boolean;
}

export interface Marker {
  id: string;
  time: number;
  label: string;
  color: string;
}

export interface StoryboardCard {
  id: string;
  title: string;
  description: string;
  startTime: number;
  duration: number;
  kind: "b-roll" | "motion-graphic" | "sfx";
  status: "pending" | "accepted" | "rejected";
}

export interface ScoringWeights {
  motion: number;
  visualQuality: number;
  beatMatch: number;
  sceneDuration: number;
  uniqueness: number;
}

export interface EditPlanSegment {
  id: string;
  assetId: string;
  assetName: string;
  sourceStart: number;
  sourceEnd: number;
  timelineStart: number;
  duration: number;
  score: number;
  motionScore: number;
  visualScore: number;
  beatScore: number;
  durationScore: number;
  uniquenessScore: number;
  transition: string;
  beatAligned: boolean;
  accepted: boolean;
  reason: string;
}

export interface EditPlan {
  id: string;
  schemaVersion: number;
  name: string;
  preset: string;
  createdAt: string;
  targetDurationSec: number;
  bpm: number;
  beatTimes: number[];
  sceneCount: number;
  weights: ScoringWeights;
  segments: EditPlanSegment[];
}

export interface SmartEditRequest {
  assets: MediaAsset[];
  audioPath: string | null;
  preset: string;
  targetDurationSec: number;
  sceneThreshold: number;
  beatSync: boolean;
  weights: ScoringWeights;
}

export interface AudioDuckingConfig {
  enabled: boolean;
  duckDb: number;
  thresholdDb: number;
  attackMs: number;
  releaseMs: number;
}

export interface VoiceSegment {
  start: number;
  end: number;
  duration: number;
  avgDb: number;
  peakDb: number;
}

export interface VoiceActivityReport {
  totalDuration: number;
  speechDuration: number;
  speechRatio: number;
  segments: VoiceSegment[];
  recommendedDuckDb: number;
}

export interface HighlightBoxSuggestion {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
}

export interface TutorialStep {
  id: string;
  index: number;
  title: string;
  startTime: number;
  endTime: number;
  duration: number;
  focusX: number;
  focusY: number;
  clickCount: number;
  suggestedZoomScale: number;
  suggestedHighlightBox?: HighlightBoxSuggestion | null;
  suggestedAnnotation: string;
  source: "cursor_telemetry" | "visual_scene_fallback" | string;
}

export interface IdlePacingRegion {
  start: number;
  end: number;
  duration: number;
  recommendedSpeed: number;
}

export interface TutorialAnalysisReport {
  sourceMode: "cursor_telemetry" | "visual_scene_fallback" | string;
  note: string;
  totalDuration: number;
  totalClicks: number;
  steps: TutorialStep[];
  idleRegions: IdlePacingRegion[];
}

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

export interface TranscriptionResult {
  engineUsed: string;
  language: string;
  segments: TranscriptSegment[];
  srt: string;
  message: string;
}

export interface TranscriptHighlight {
  start: number;
  end: number;
  duration: number;
  score: number;
  text: string;
  reason: string;
}

export interface Project {
  id: string;
  schemaVersion?: number;
  name: string;
  width: number;
  height: number;
  fps: number;
  assets: MediaAsset[];
  tracks: Track[];
  clips: Clip[];
  markers: Marker[];
  storyboard: StoryboardCard[];
  styleGuide: StyleGuide;
  canvasFrame: CanvasFrame;
  cursorConfig: CursorConfig;
  cutRegions: CutRegion[];
  speedRegions: SpeedRegion[];
  editPlans?: EditPlan[];
  audioDucking?: AudioDuckingConfig;
}

export interface MediaProbeResult {
  path: string;
  name: string;
  kind: "video" | "audio" | "image";
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  codec: string;
}

export interface SilenceInterval {
  start: number;
  end: number;
  duration: number;
}

export interface KeptSegment {
  start: number;
  end: number;
  duration: number;
}

export interface RoughCutPreview {
  originalDuration: number;
  newDuration: number;
  savedSeconds: number;
  silencesRemoved: number;
  silences: SilenceInterval[];
  keptSegments: KeptSegment[];
}

export interface ReferenceStyleAnalysis {
  sourceName: string;
  duration: number;
  width: number;
  height: number;
  fps: number;
  sceneCuts: number;
  avgShotSeconds: number;
  pacingLabel: string;
  primaryColor: string;
  accentColor: string;
  bgColor: string;
  palette: string[];
  summary: string;
}

export interface LocalBrollItem {
  path: string;
  name: string;
  kind: "video" | "image";
  sizeMb: number;
  folder: string;
}

export interface StockBrollResult {
  id: string;
  title: string;
  source: "pexels" | "pixabay" | "unsplash" | "giphy" | "freesound" | "wikimedia";
  thumbnailUrl: string;
  downloadUrl: string;
  duration: number;
  width: number;
  height: number;
}

export interface ModelItemStatus {
  id: string;
  name: string;
  repo: string;
  category: "vision" | "audio";
  installed: boolean;
  sizeLabel: string;
  localPath: string;
  description: string;
  canOneClickDownload: boolean;
}

export interface SidecarEnvironmentStatus {
  pythonFound: boolean;
  pythonVersion: string;
  onnxruntimeInstalled: boolean;
  opencvInstalled: boolean;
  sidecarScriptFound: boolean;
  modelsDir: string;
  models: ModelItemStatus[];
}

export interface AudioFeedbackMemory {
  likedStyles: string[];
  dislikedStyles: string[];
  userNotes: string;
}

export interface VisionProcessResult {
  outputPath: string;
  engineUsed: string;
  message: string;
}

export interface SystemCapabilities {
  ffmpegFound: boolean;
  ffmpegPath: string;
  ffprobeFound: boolean;
  qsvAvailable: boolean;
  recommendedEncoder: string;
}

export interface ExportOptions {
  format: "mp4" | "gif" | "webm";
  width: number;
  height: number;
  fps: number;
  quality: "ultra" | "high" | "balanced" | "web";
  preferQsv: boolean;
  includeAudio: boolean;
  includeFrame: boolean;
  rangeStart: number | null;
  rangeEnd: number | null;
}

export interface QcCheckItem {
  name: string;
  passed: boolean;
  detail: string;
}

export interface ExportQcReport {
  passed: boolean;
  fileExists: boolean;
  fileSizeBytes: number;
  actualDurationSec: number;
  expectedDurationSec: number;
  durationDiffSec: number;
  width: number;
  height: number;
  fps: number;
  videoCodec: string;
  hasAudio: boolean;
  audioCodec: string;
  warnings: string[];
  checks: QcCheckItem[];
}

export interface ExportResult {
  outputPath: string;
  encoderUsed: string;
  durationSeconds: number;
  fileSizeMb: number;
  message: string;
  qc?: ExportQcReport;
}

export type AiProvider = "ollama" | "anthropic" | "gemini" | "openai" | "custom";

export interface AiSettings {
  aiEnabled?: boolean;
  provider: AiProvider;
  ollamaUrl: string;
  ollamaModel: string;
  openaiApiKey: string;
  openaiModel: string;
  anthropicApiKey: string;
  anthropicModel: string;
  geminiApiKey: string;
  geminiModel: string;
  customBaseUrl?: string;
  customApiKey?: string;
  customModel?: string;
  requestTimeoutSec?: number;
  pexelsApiKey: string;
  pixabayApiKey: string;
  unsplashApiKey?: string;
  giphyApiKey?: string;
  freesoundApiKey?: string;
  storageDir?: string;
}

export interface AiConnectionTestResult {
  ok: boolean;
  provider: string;
  latencyMs: number;
  message: string;
  models: string[];
}

export interface OllamaStatus {
  reachable: boolean;
  models: string[];
  error: string | null;
}

export interface EditorAction {
  tool: string;
  args: Record<string, unknown>;
}

export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  provider: string;
  model: string;
}

export interface AiChatResponse {
  reply: string;
  actions: EditorAction[];
  usage: TokenUsage;
}

export interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  actions?: EditorAction[];
  usage?: TokenUsage;
  timestamp: string;
}

export function getClipDuration(clip: Clip): number {
  const spd = clip.speed <= 0.05 ? 1 : clip.speed;
  return Math.max(0.05, clip.sourceEnd - clip.sourceStart) / spd;
}

export function getClipEndTime(clip: Clip): number {
  return clip.startTime + getClipDuration(clip);
}

export function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}
