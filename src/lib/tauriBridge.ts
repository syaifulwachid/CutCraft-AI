import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open, save } from "@tauri-apps/plugin-dialog";
import type {
  AiChatResponse,
  AiConnectionTestResult,
  AiSettings,
  AudioFeedbackMemory,
  CursorRecordingResult,
  CursorSample,
  EditPlan,
  ExportOptions,
  ExportResult,
  LocalBrollItem,
  MediaProbeResult,
  OllamaStatus,
  Project,
  ReferenceStyleAnalysis,
  RoughCutPreview,
  SidecarEnvironmentStatus,
  SmartEditRequest,
  StockBrollResult,
  SystemCapabilities,
  TranscriptHighlight,
  TranscriptSegment,
  TranscriptionResult,
  TutorialAnalysisReport,
  VisionProcessResult,
  VoiceActivityReport,
} from "../types";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function toMediaUrl(filePath: string): string {
  if (!filePath) return "";
  if (filePath.startsWith("http") || filePath.startsWith("blob:")) return filePath;
  if (isTauriRuntime()) {
    return convertFileSrc(filePath);
  }
  return filePath;
}

export async function getSystemCapabilities(): Promise<SystemCapabilities> {
  if (!isTauriRuntime()) {
    return {
      ffmpegFound: true,
      ffmpegPath: "bundled/ffmpeg.exe (browser preview)",
      ffprobeFound: true,
      qsvAvailable: true,
      recommendedEncoder: "h264_qsv (Intel Quick Sync)",
    };
  }
  return invoke<SystemCapabilities>("get_system_capabilities");
}

export async function pickMediaFiles(): Promise<string[]> {
  if (!isTauriRuntime()) return [];
  const selected = await open({
    multiple: true,
    title: "Import Video, Audio, or Image",
    filters: [
      {
        name: "Media Files",
        extensions: ["mp4", "mov", "mkv", "webm", "avi", "mp3", "wav", "m4a", "png", "jpg", "jpeg"],
      },
    ],
  });
  if (!selected) return [];
  return Array.isArray(selected) ? selected : [selected];
}

export async function pickSingleVideoFile(title = "Select Reference Video"): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await open({
    multiple: false,
    title,
    filters: [{ name: "Videos", extensions: ["mp4", "mov", "mkv", "webm", "avi"] }],
  });
  return typeof selected === "string" ? selected : null;
}

export async function pickFolder(title = "Select Local B-Roll Folder"): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await open({
    directory: true,
    multiple: false,
    title,
  });
  return typeof selected === "string" ? selected : null;
}

export async function pickExportPath(
  defaultName: string,
  format: "mp4" | "gif" | "webm" = "mp4"
): Promise<string | null> {
  if (!isTauriRuntime()) return `${defaultName}.${format}`;
  const label =
    format === "gif" ? "Animated GIF" : format === "webm" ? "WebM Video" : "MP4 Video";
  return save({
    title: `Export ${label}`,
    defaultPath: `${defaultName}.${format}`,
    filters: [{ name: label, extensions: [format] }],
  });
}

export async function pickProjectSavePath(defaultName: string): Promise<string | null> {
  if (!isTauriRuntime()) return `${defaultName}.cutcraft.json`;
  return save({
    title: "Save CutCraft Project",
    defaultPath: `${defaultName}.cutcraft.json`,
    filters: [{ name: "CutCraft Project", extensions: ["json"] }],
  });
}

export async function pickProjectOpenPath(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const res = await open({
    multiple: false,
    title: "Open CutCraft Project",
    filters: [{ name: "CutCraft Project", extensions: ["json"] }],
  });
  return typeof res === "string" ? res : null;
}

export async function probeMedia(path: string): Promise<MediaProbeResult> {
  return invoke<MediaProbeResult>("probe_media", { path });
}

export async function extractWaveform(path: string, buckets = 160): Promise<number[]> {
  return invoke<number[]>("extract_waveform", { path, buckets });
}

export async function analyzeRoughCut(
  path: string,
  duration: number,
  noiseDb = -30,
  minSilenceSec = 0.45,
  paddingSec = 0.08
): Promise<RoughCutPreview> {
  return invoke<RoughCutPreview>("analyze_rough_cut", {
    path,
    duration,
    noiseDb,
    minSilenceSec,
    paddingSec,
  });
}

export async function exportProject(
  project: Project,
  outputPath: string,
  options: ExportOptions
): Promise<ExportResult> {
  return invoke<ExportResult>("export_project", {
    project,
    outputPath,
    options,
  });
}

export async function openInExplorer(path: string): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke("open_in_explorer", { path });
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!isTauriRuntime()) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  return invoke("open_external_url", { url });
}

export async function windowMinimize(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().minimize();
}

export async function windowToggleMaximize(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().toggleMaximize();
}

export async function windowClose(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().close();
}

export async function windowStartDragging(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().startDragging();
}

export interface CaptureSource {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  isPrimary: boolean;
}

export interface NativeRecordingResult {
  filePath: string;
  cursorResult: CursorRecordingResult;
}

export async function fetchYoutubeSuggestions(query: string): Promise<string[]> {
  if (!isTauriRuntime()) return [];
  return invoke<string[]>("fetch_youtube_suggestions", { query });
}

export async function extractVideoThumbnail(
  videoPath: string,
  timeSec: number,
  headline?: string
): Promise<string> {
  return invoke<string>("extract_video_thumbnail", {
    videoPath,
    timeSec,
    headline: headline?.trim() ? headline.trim() : null,
  });
}

export async function generateSmartEditPlan(request: SmartEditRequest): Promise<EditPlan> {
  return invoke<EditPlan>("generate_smart_edit_plan", { request });
}

export async function pickInteropSavePath(defaultName: string, ext: "edl" | "otio"): Promise<string | null> {
  if (!isTauriRuntime()) return `${defaultName}.${ext}`;
  return save({
    title: ext === "edl" ? "Export CMX 3600 EDL" : "Export OpenTimelineIO (.otio)",
    defaultPath: `${defaultName}.${ext}`,
    filters: [{ name: ext === "edl" ? "CMX 3600 EDL" : "OpenTimelineIO", extensions: [ext] }],
  });
}

export async function exportEdlFile(project: Project, outputPath: string): Promise<string> {
  return invoke<string>("export_edl_file", { project, outputPath });
}

export async function exportOtioFile(project: Project, outputPath: string): Promise<string> {
  return invoke<string>("export_otio_file", { project, outputPath });
}

export async function saveTempOverlayPng(bytes: Uint8Array): Promise<string> {
  if (!isTauriRuntime()) return "";
  return invoke<string>("save_temp_overlay_png", { bytes: Array.from(bytes) });
}

export async function savePublishBundle(params: {
  platform: "youtube" | "linkedin";
  title: string;
  body: string;
  tags: string;
  srtContent: string;
}): Promise<string> {
  return invoke<string>("save_publish_bundle", params);
}

export async function listCaptureSources(): Promise<CaptureSource[]> {
  if (!isTauriRuntime()) {
    return [{ id: "display-1", label: "Display 1 (1920×1080 • Utama)", x: 0, y: 0, width: 1920, height: 1080, isPrimary: true }];
  }
  return invoke<CaptureSource[]>("list_capture_sources");
}

export async function startNativeRecording(params: {
  x: number;
  y: number;
  width: number;
  height: number;
  hideOsCursor: boolean;
  micEnabled: boolean;
  cursorTrack: boolean;
}): Promise<string> {
  return invoke<string>("start_native_recording", params);
}

export async function stopNativeRecording(): Promise<NativeRecordingResult> {
  return invoke<NativeRecordingResult>("stop_native_recording");
}

export async function openRecorderHud(): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke("open_recorder_hud");
}

export async function closeRecorderHud(): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke("close_recorder_hud");
}

export async function finishRecorderHud(
  filePath: string,
  applyAutoZoom: boolean,
  cursorResult: CursorRecordingResult
): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke("finish_recorder_hud", { filePath, applyAutoZoom, cursorResult });
}

export async function startCursorTracking(): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke("start_cursor_tracking");
}

export async function stopCursorTracking(): Promise<CursorRecordingResult> {
  if (!isTauriRuntime()) {
    return { samples: [], suggestedZooms: [], totalClicks: 0 };
  }
  return invoke<CursorRecordingResult>("stop_cursor_tracking");
}

export async function loadAiSettings(): Promise<AiSettings> {
  if (!isTauriRuntime()) {
    return {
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
    };
  }
  return invoke<AiSettings>("load_ai_settings");
}

export async function saveAiSettings(settings: AiSettings): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke("save_ai_settings", { settings });
}

export async function checkOllama(url: string): Promise<OllamaStatus> {
  if (!isTauriRuntime()) {
    return { reachable: false, models: [], error: "Run inside Tauri desktop app" };
  }
  return invoke<OllamaStatus>("check_ollama", { url });
}

export async function testAiConnection(settings: AiSettings): Promise<AiConnectionTestResult> {
  if (!isTauriRuntime()) {
    return { ok: false, provider: settings.provider, latencyMs: 0, message: "Run inside Tauri desktop app", models: [] };
  }
  return invoke<AiConnectionTestResult>("test_ai_connection", { settings });
}

export async function runAiChat(
  settings: AiSettings,
  project: Project,
  playhead: number,
  history: { role: string; content: string }[],
  userMessage: string
): Promise<AiChatResponse> {
  return invoke<AiChatResponse>("ai_chat", {
    settings,
    project,
    playhead,
    history,
    userMessage,
  });
}

export async function saveProjectFile(path: string, project: Project): Promise<void> {
  return invoke("save_project_file", { path, project });
}

export async function loadProjectFile(path: string): Promise<Project> {
  return invoke<Project>("load_project_file", { path });
}

// --- Phase 2 Bridges ---

export async function analyzeReferenceStyle(path: string): Promise<ReferenceStyleAnalysis> {
  return invoke<ReferenceStyleAnalysis>("analyze_reference_style", { path });
}

export async function scanLocalBroll(
  folderPath: string,
  query?: string
): Promise<LocalBrollItem[]> {
  return invoke<LocalBrollItem[]>("scan_local_broll", {
    folderPath,
    query: query?.trim() ? query.trim() : null,
  });
}

export type StockProvider = "pexels" | "pixabay" | "unsplash" | "giphy" | "freesound" | "wikimedia";

export async function searchStockBroll(
  provider: StockProvider,
  apiKey: string,
  query: string
): Promise<StockBrollResult[]> {
  return invoke<StockBrollResult[]>("search_stock_broll", {
    provider,
    apiKey,
    query,
  });
}

export async function downloadBroll(url: string, filenameHint: string): Promise<string> {
  return invoke<string>("download_broll", { url, filenameHint });
}

export type YtdlpMode = "both" | "video" | "audio";

export async function downloadYtdlpClip(
  url: string,
  startSec?: number,
  endSec?: number,
  mode: YtdlpMode = "both"
): Promise<string> {
  return invoke<string>("download_ytdlp_clip", {
    url,
    startSec: startSec ?? null,
    endSec: endSec ?? null,
    mode,
  });
}

export interface YtdlpStatus {
  found: boolean;
  path: string;
  version: string;
  source: "local" | "bundled" | "path" | "missing";
}

export async function getYtdlpStatus(): Promise<YtdlpStatus> {
  if (!isTauriRuntime()) return { found: false, path: "", version: "", source: "missing" };
  return invoke<YtdlpStatus>("get_ytdlp_status");
}

export async function installYtdlp(force = false): Promise<YtdlpStatus> {
  return invoke<YtdlpStatus>("install_ytdlp", { force });
}

export async function createTemplateMedia(): Promise<string[]> {
  return invoke<string[]>("create_template_media");
}

export async function saveRecordedMedia(bytes: Uint8Array, prefix: string): Promise<string> {
  return invoke<string>("save_recorded_media", {
    bytes: Array.from(bytes),
    prefix,
  });
}

export async function saveVoiceover(bytes: Uint8Array, studioEnhance = true): Promise<string> {
  return invoke<string>("save_voiceover", {
    bytes: Array.from(bytes),
    studioEnhance,
  });
}

export async function enhanceStudioSound(inputPath: string): Promise<string> {
  return invoke<string>("enhance_studio_sound", { inputPath });
}

export async function analyzeVoiceActivity(
  path: string,
  thresholdDb = -32.0
): Promise<VoiceActivityReport> {
  return invoke<VoiceActivityReport>("analyze_voice_activity", { path, thresholdDb });
}

export async function analyzeTutorialIntelligence(
  mediaPath: string,
  totalDuration: number,
  cursorEvents: CursorSample[]
): Promise<TutorialAnalysisReport> {
  return invoke<TutorialAnalysisReport>("analyze_tutorial_intelligence", {
    mediaPath,
    totalDuration,
    cursorEvents,
  });
}

// --- Phase 3 Bridges: Local SFX/BGM, ONNX Vision Sidecar, Model Manager ---

export async function getSidecarStatus(): Promise<SidecarEnvironmentStatus> {
  if (!isTauriRuntime()) {
    return {
      pythonFound: true,
      pythonVersion: "Python 3.15 (preview)",
      onnxruntimeInstalled: false,
      opencvInstalled: false,
      sidecarScriptFound: true,
      modelsDir: "%LOCALAPPDATA%/CutCraftAI/models",
      models: [],
    };
  }
  return invoke<SidecarEnvironmentStatus>("get_sidecar_status");
}

export async function downloadRvmModel(): Promise<string> {
  return invoke<string>("download_rvm_model");
}

export async function installVisionDeps(): Promise<string> {
  return invoke<string>("install_vision_deps");
}

export async function generateLocalSfx(preset: string, durationSec = 0.55): Promise<string> {
  return invoke<string>("generate_local_sfx", { preset, durationSec });
}

export async function generateLocalBgm(
  mood: string,
  durationSec = 20,
  bpm = 105
): Promise<string> {
  return invoke<string>("generate_local_bgm", { mood, durationSec, bpm });
}

export async function loadAudioFeedback(): Promise<AudioFeedbackMemory> {
  if (!isTauriRuntime()) {
    return { likedStyles: [], dislikedStyles: [], userNotes: "" };
  }
  return invoke<AudioFeedbackMemory>("load_audio_feedback");
}

export async function saveAudioFeedback(memory: AudioFeedbackMemory): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke("save_audio_feedback", { memory });
}

export async function runVisionEffect(
  task: "rotoscope" | "gaze",
  inputPath: string,
  overlayText?: string,
  primaryColor?: string
): Promise<VisionProcessResult> {
  return invoke<VisionProcessResult>("run_vision_effect", {
    task,
    inputPath,
    overlayText: overlayText ?? null,
    primaryColor: primaryColor ?? null,
  });
}

export async function transcribeMediaLocal(
  inputPath: string,
  language?: string,
  modelSize = "base"
): Promise<TranscriptionResult> {
  return invoke<TranscriptionResult>("transcribe_media_local", {
    inputPath,
    language: language && language !== "auto" ? language : null,
    modelSize,
  });
}

export async function extractTranscriptHighlights(
  segments: TranscriptSegment[],
  maxHighlights = 5
): Promise<TranscriptHighlight[]> {
  return invoke<TranscriptHighlight[]>("extract_transcript_highlights", {
    segments,
    maxHighlights,
  });
}
