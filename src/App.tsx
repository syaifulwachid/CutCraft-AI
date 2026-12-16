import React, { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { TopBar } from "./components/TopBar";
import { MediaBin } from "./components/MediaBin";
import { PreviewPlayer } from "./components/PreviewPlayer";
import { Timeline } from "./components/Timeline";
import { RightStudioPanel } from "./components/RightStudioPanel";
import { SettingsModal } from "./components/SettingsModal";
import { ExportModal } from "./components/ExportModal";
import { ScreenRecorderModal } from "./components/ScreenRecorderModal";
import { ModelManagerModal } from "./components/ModelManagerModal";
import { AboutModal } from "./components/AboutModal";
import { ShortcutsModal } from "./components/ShortcutsModal";
import { TemplatesModal } from "./components/TemplatesModal";
import { AssetDragGhost } from "./components/AssetDragGhost";
import { TEMPLATES, buildTemplateProject, makeDemoCursor } from "./templates";
import { useEditorStore } from "./store/useEditorStore";
import {
  analyzeRoughCut,
  createTemplateMedia,
  enhanceStudioSound,
  extractWaveform,
  generateLocalBgm,
  generateLocalSfx,
  getSystemCapabilities,
  isTauriRuntime,
  loadAiSettings,
  loadProjectFile,
  openRecorderHud,
  pickMediaFiles,
  pickProjectOpenPath,
  pickProjectSavePath,
  probeMedia,
  runAiChat,
  saveProjectFile,
} from "./lib/tauriBridge";

export function App() {
  // IMPORTANT: App NEVER subscribes to `playhead` -> eliminates full-tree re-renders during playback!
  const aiSettings = useEditorStore((s) => s.aiSettings);
  const uiTheme = useEditorStore((s) => s.uiTheme);
  const statusBanner = useEditorStore((s) => s.statusBanner);
  const setCapabilities = useEditorStore((s) => s.setCapabilities);
  const setAiSettings = useEditorStore((s) => s.setAiSettings);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const setStatusBanner = useEditorStore((s) => s.setStatusBanner);
  const setRoughCutPreview = useEditorStore((s) => s.setRoughCutPreview);
  const setRightTab = useEditorStore((s) => s.setRightTab);
  const addAsset = useEditorStore((s) => s.addAsset);
  const updateClip = useEditorStore((s) => s.updateClip);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const splitClipAtTime = useEditorStore((s) => s.splitClipAtTime);
  const duplicateClip = useEditorStore((s) => s.duplicateClip);
  const deleteClip = useEditorStore((s) => s.deleteClip);
  const appendChatMessage = useEditorStore((s) => s.appendChatMessage);
  const recordTokenUsage = useEditorStore((s) => s.recordTokenUsage);
  const incrementLocalOps = useEditorStore((s) => s.incrementLocalOps);
  const applyEditorActions = useEditorStore((s) => s.applyEditorActions);
  const applyRoughCutAsRegions = useEditorStore((s) => s.applyRoughCutAsRegions);
  const addZoomBlock = useEditorStore((s) => s.addZoomBlock);
  const addSuggestedZooms = useEditorStore((s) => s.addSuggestedZooms);
  const loadProject = useEditorStore((s) => s.loadProject);
  const removeRegion = useEditorStore((s) => s.removeRegion);

  const [showSettings, setShowSettings] = useState(false);
  const [showModels, setShowModels] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showRecorder, setShowRecorder] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [templateBusy, setTemplateBusy] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [isAiThinking, setIsAiThinking] = useState(false);
  const [isAnalyzingRoughCut, setIsAnalyzingRoughCut] = useState(false);
  const [isEnhancingAudio, setIsEnhancingAudio] = useState(false);

  useEffect(() => {
    getSystemCapabilities()
      .then(setCapabilities)
      .catch(() => {});
    loadAiSettings()
      .then(setAiSettings)
      .catch(() => {});
  }, [setCapabilities, setAiSettings]);

  // Receive finished recordings from the standalone always-on-top Recorder HUD window
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | null = null;
    listen<{
      filePath: string;
      applyAutoZoom: boolean;
      cursorResult: import("./types").CursorRecordingResult;
    }>("recorder-finished", (ev) => {
      handleRecordingSaved(ev.payload.filePath, ev.payload.applyAutoZoom, ev.payload.cursorResult);
    })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  // Global NLE Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      const key = e.key.toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;

      if (e.code === "Space") {
        e.preventDefault();
        setIsPlaying(!useEditorStore.getState().isPlaying);
      } else if (ctrl && key === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (ctrl && (key === "y" || (e.shiftKey && key === "z"))) {
        e.preventDefault();
        redo();
      } else if ((ctrl && key === "b") || (!ctrl && !e.altKey && key === "s")) {
        e.preventDefault();
        splitClipAtTime(useEditorStore.getState().playhead);
      } else if (ctrl && key === "s") {
        e.preventDefault();
        handleSaveProject();
      } else if (ctrl && key === "e") {
        e.preventDefault();
        setShowExport(true);
      } else if (ctrl && key === "r") {
        e.preventDefault();
        handleOpenRecorder();
      } else if (e.key === "?" || (ctrl && e.key === "/")) {
        e.preventDefault();
        setShowShortcuts((v) => !v);
      } else if (!ctrl && !e.altKey && key === "c") {
        e.preventDefault();
        const ph = useEditorStore.getState().playhead;
        useEditorStore.getState().addCutRegion(ph, ph + 2);
      } else if (!ctrl && !e.altKey && key === "x") {
        e.preventDefault();
        const ph = useEditorStore.getState().playhead;
        useEditorStore.getState().addSpeedRegion(ph, ph + 2, 2);
      } else if (!ctrl && !e.altKey && key === "z") {
        e.preventDefault();
        addZoomBlock({ startTime: useEditorStore.getState().playhead, duration: 2.8, scale: 1.5, x: 0.5, y: 0.5 });
      } else if (!ctrl && !e.altKey && key === "m") {
        e.preventDefault();
        const st = useEditorStore.getState();
        st.addMarker(st.playhead, `Step ${st.project.markers.length + 1}`);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        const step = e.shiftKey ? 1 : 0.1;
        const st = useEditorStore.getState();
        st.setPlayhead(Math.max(0, st.playhead - step));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        const step = e.shiftKey ? 1 : 0.1;
        const st = useEditorStore.getState();
        st.setPlayhead(st.playhead + step);
      } else if (e.key === "Home") {
        e.preventDefault();
        useEditorStore.getState().setPlayhead(0);
      } else if (e.key === "End") {
        e.preventDefault();
        const st = useEditorStore.getState();
        st.setPlayhead(st.getTimelineDuration());
      } else if (ctrl && key === "d") {
        const sel = useEditorStore.getState().selectedClipId;
        if (sel) {
          e.preventDefault();
          duplicateClip(sel);
        }
      } else if (e.key === "Delete" || e.key === "Backspace") {
        const reg = useEditorStore.getState().selectedRegion;
        if (reg) {
          e.preventDefault();
          removeRegion(reg.kind, reg.id);
          return;
        }
        const sel = useEditorStore.getState().selectedClipId;
        if (sel) {
          e.preventDefault();
          deleteClip(sel);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setIsPlaying, undo, redo, splitClipAtTime, duplicateClip, deleteClip, removeRegion]);

  const handleOpenRecorder = async () => {
    if (isTauriRuntime()) {
      try {
        await openRecorderHud();
      } catch (err) {
        flashBanner(`Recorder HUD fallback: ${String(err)}`);
        setShowRecorder(true);
      }
    } else {
      setShowRecorder(true);
    }
  };

  const flashBanner = (msg: string) => {
    setStatusBanner(msg);
    setTimeout(() => {
      if (useEditorStore.getState().statusBanner === msg) {
        setStatusBanner(null);
      }
    }, 4500);
  };

  const importSinglePath = async (
    path: string,
    targetTrackId?: string,
    atTime?: number,
    autoPlace = true,
    cursorEvents?: import("./types").CursorSample[]
  ): Promise<{ assetId: string; clipId: string | null }> => {
    const probe = await probeMedia(path);
    let waveform: number[] = [];
    if (probe.hasAudio) {
      waveform = await extractWaveform(path, 120).catch(() => []);
    }
    const assetId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    addAsset(
      {
        id: assetId,
        name: probe.name,
        path: probe.path,
        kind: probe.kind,
        duration: probe.duration,
        width: probe.width,
        height: probe.height,
        fps: probe.fps,
        hasAudio: probe.hasAudio,
        waveform,
        cursorEvents: cursorEvents ?? [],
      },
      autoPlace,
      targetTrackId,
      atTime
    );
    return { assetId, clipId: autoPlace ? useEditorStore.getState().selectedClipId : null };
  };

  const handleImportMedia = async () => {
    const paths = await pickMediaFiles();
    if (paths.length === 0) return;

    setIsImporting(true);
    try {
      for (const path of paths) {
        await importSinglePath(path);
      }
      flashBanner(`Berhasil mengimpor ${paths.length} media ke timeline (0 token).`);
    } catch (err) {
      flashBanner(`Gagal impor media: ${String(err)}`);
    } finally {
      setIsImporting(false);
    }
  };

  const handleInsertBrollFile = async (filePath: string) => {
    setIsImporting(true);
    try {
      await importSinglePath(filePath, "track-broll", useEditorStore.getState().playhead);
      flashBanner("B-Roll berhasil dimasukkan ke track V2 pada posisi playhead!");
    } catch (err) {
      flashBanner(`Gagal masukkan B-Roll: ${String(err)}`);
    } finally {
      setIsImporting(false);
    }
  };

  const handleInsertAudioFile = async (
    filePath: string,
    trackId: "track-sfx" | "track-bgm",
    atTime: number,
    volume: number
  ) => {
    const { clipId } = await importSinglePath(filePath, trackId, atTime, true);
    if (clipId) {
      updateClip(clipId, { volume, muted: false });
    }
  };

  const handleVoiceoverRecorded = async (filePath: string, startTime: number) => {
    await handleInsertAudioFile(filePath, "track-sfx", startTime, 1.0);
    incrementLocalOps(1);
    flashBanner("Voiceover berhasil direkam + Studio Sound Enhance & dipasang ke track A1!");
  };

  const handleEnhanceStudioSound = async (clipId: string) => {
    const st = useEditorStore.getState();
    const clip = st.project.clips.find((c) => c.id === clipId);
    if (!clip?.assetId) return;
    const asset = st.project.assets.find((a) => a.id === clip.assetId);
    if (!asset) return;

    setIsEnhancingAudio(true);
    try {
      const enhancedPath = await enhanceStudioSound(asset.path);
      const { assetId } = await importSinglePath(enhancedPath, undefined, undefined, false);
      updateClip(clipId, { assetId, name: `${clip.name} (Studio Audio)` });
      incrementLocalOps(1);
      flashBanner("Studio Sound Enhance selesai! Noise dikurangi & volume narasi distabilkan (0 token).");
    } catch (err) {
      flashBanner(String(err));
    } finally {
      setIsEnhancingAudio(false);
    }
  };

  const handleReplaceClipWithProcessed = async (
    clipId: string,
    newVideoPath: string,
    label: string
  ) => {
    const { assetId } = await importSinglePath(newVideoPath, undefined, undefined, false);
    updateClip(clipId, {
      assetId,
      name: label,
      rotoscopeEnabled: label.startsWith("RVM"),
      gazeCorrectionEnabled: label.startsWith("Eye"),
    });
  };

  const handleRecordingSaved = async (
    filePath: string,
    withAutoZoom: boolean,
    cursorResult: import("./types").CursorRecordingResult
  ) => {
    await importSinglePath(filePath, "track-video", undefined, true, cursorResult.samples);
    if (withAutoZoom) {
      if (cursorResult.suggestedZooms.length > 0) {
        addSuggestedZooms(cursorResult.suggestedZooms);
        flashBanner(
          `Rekaman masuk! ${cursorResult.totalClicks} klik mouse direkam → ${cursorResult.suggestedZooms.length} Smart Auto-Zoom In/Out otomatis dibuat!`
        );
      } else {
        addZoomBlock({ startTime: 1.5, duration: 3.0, scale: 1.55, x: 0.5, y: 0.5 });
        flashBanner(
          `Rekaman masuk (${cursorResult.samples.length} sample kursor 60Hz) + 1 Zoom Block awal ditambahkan!`
        );
      }
    } else {
      flashBanner(
        `Rekaman masuk ke Timeline dengan ${cursorResult.samples.length} sample animasi kursor 60Hz!`
      );
    }
  };

  const handleAnalyzeRoughCut = async (
    clipId: string,
    noiseDb: number,
    minSilenceSec: number,
    paddingSec: number,
    autoApply = false
  ) => {
    const st = useEditorStore.getState();
    const clip = st.project.clips.find((c) => c.id === clipId);
    if (!clip?.assetId) return;
    const asset = st.project.assets.find((a) => a.id === clip.assetId);
    if (!asset) return;

    setIsAnalyzingRoughCut(true);
    try {
      const preview = await analyzeRoughCut(
        asset.path,
        asset.duration,
        noiseDb,
        minSilenceSec,
        paddingSec
      );
      incrementLocalOps(1);
      if (autoApply) {
        applyRoughCutAsRegions(clipId, preview.silences);
        flashBanner(
          `Auto Rough Cut selesai! ${preview.silencesRemoved} jeda dihapus (hemat ${preview.savedSeconds.toFixed(1)} detik).`
        );
      } else {
        setRoughCutPreview(preview);
        flashBanner(
          `Analisis selesai: ${preview.silencesRemoved} jeda diam ditemukan (-${preview.savedSeconds.toFixed(1)}s).`
        );
      }
    } catch (err) {
      flashBanner(`Rough cut gagal: ${String(err)}`);
    } finally {
      setIsAnalyzingRoughCut(false);
    }
  };

  const handleSendAiMessage = async (text: string) => {
    const nowTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    appendChatMessage({
      id: `u-${Date.now()}`,
      role: "user",
      content: text,
      timestamp: nowTime,
    });

    setIsAiThinking(true);
    try {
      const st = useEditorStore.getState();
      const historyPayload = st.chatMessages
        .filter((m) => m.id !== "welcome")
        .map((m) => ({ role: m.role, content: m.content }));

      const response = await runAiChat(st.aiSettings, st.project, st.playhead, historyPayload, text);
      recordTokenUsage(response.usage.promptTokens, response.usage.completionTokens);

      await applyEditorActions(response.actions, {
        onAutoRoughCut: async (args) => {
          const cur = useEditorStore.getState();
          const clipId =
            (typeof args.clipId === "string" ? args.clipId : null) ??
            cur.selectedClipId ??
            cur.project.clips.find((c) => c.kind === "video")?.id;
          if (clipId) {
            setRightTab("rough-cut");
            await handleAnalyzeRoughCut(
              clipId,
              Number(args.noiseDb ?? -30),
              Number(args.minSilenceSec ?? 0.45),
              Number(args.paddingSec ?? 0.08),
              true
            );
          }
        },
        onGenerateSfx: async (args) => {
          const preset = String(args.preset ?? "whoosh");
          const atTime = Number(args.time ?? useEditorStore.getState().playhead);
          const p = await generateLocalSfx(preset, 0.55);
          await handleInsertAudioFile(p, "track-sfx", atTime, 0.85);
          incrementLocalOps(1);
        },
        onGenerateBgm: async (args) => {
          const mood = String(args.mood ?? "tech");
          const dur = Number(args.duration ?? 20);
          const bpm = Number(args.bpm ?? 105);
          const p = await generateLocalBgm(mood, dur, bpm);
          await handleInsertAudioFile(p, "track-bgm", useEditorStore.getState().playhead, 0.28);
          incrementLocalOps(1);
        },
      });

      appendChatMessage({
        id: `a-${Date.now()}`,
        role: "assistant",
        content: response.reply,
        actions: response.actions,
        usage: response.usage,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      });
    } catch (err) {
      appendChatMessage({
        id: `err-${Date.now()}`,
        role: "assistant",
        content: `⚠️ ${String(err)}`,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      });
    } finally {
      setIsAiThinking(false);
    }
  };

  const handleCreateFromTemplate = async (id: (typeof TEMPLATES)[number]["id"]) => {
    if (id === "blank") {
      loadProject(buildTemplateProject("blank", null));
      setShowTemplates(false);
      flashBanner("Proyek kosong dibuat.");
      return;
    }
    setTemplateBusy(id);
    try {
      const [screenPath, brollPath] = await createTemplateMedia();
      const mk = async (path: string, withWave: boolean, cursor?: import("./types").CursorSample[]) => {
        const probe = await probeMedia(path);
        const waveform = withWave && probe.hasAudio ? await extractWaveform(path, 120).catch(() => []) : [];
        return {
          id: `tpl-${Math.random().toString(36).slice(2, 8)}`,
          name: probe.name,
          path: probe.path,
          kind: probe.kind,
          duration: probe.duration,
          width: probe.width,
          height: probe.height,
          fps: probe.fps,
          hasAudio: probe.hasAudio,
          waveform,
          cursorEvents: cursor ?? [],
        } as import("./types").MediaAsset;
      };
      const screenProbeDur = (await probeMedia(screenPath)).duration;
      const screen = await mk(screenPath, true, makeDemoCursor(screenProbeDur));
      const broll = await mk(brollPath, false);
      const sfx = await generateLocalSfx("whoosh", 0.55).then((p) => mk(p, true)).catch(() => null);
      const bgm = await generateLocalBgm("tech", 24, 105).then((p) => mk(p, true)).catch(() => null);
      loadProject(buildTemplateProject(id, { screen, broll, sfx, bgm }));
      setShowTemplates(false);
      flashBanner(`Template dimuat: ${TEMPLATES.find((t) => t.id === id)?.name}. Tekan Space untuk memutar.`);
    } catch (err) {
      flashBanner(`Gagal membuat template: ${String(err)}`);
    } finally {
      setTemplateBusy(null);
    }
  };

  const handleSaveProject = async () => {
    const curProj = useEditorStore.getState().project;
    const path = await pickProjectSavePath(curProj.name.replace(/[^a-zA-Z0-9_-]+/g, "_"));
    if (!path) return;
    try {
      await saveProjectFile(path, curProj);
      flashBanner(`Proyek disimpan: ${path}`);
    } catch (err) {
      flashBanner(`Gagal simpan proyek: ${String(err)}`);
    }
  };

  const handleOpenProject = async () => {
    const path = await pickProjectOpenPath();
    if (!path) return;
    try {
      const loaded = await loadProjectFile(path);
      loadProject(loaded);
      flashBanner(`Proyek dimuat: ${loaded.name}`);
    } catch (err) {
      flashBanner(`Gagal buka proyek: ${String(err)}`);
    }
  };

  return (
    <div
      className={`h-screen w-screen flex flex-col bg-[#0b0d12] text-slate-100 overflow-hidden border border-[#232b40] ${
        uiTheme === "light" ? "theme-light" : ""
      }`}
    >
      <TopBar
        onOpenSettings={() => setShowSettings(true)}
        onOpenModels={() => setShowModels(true)}
        onOpenExport={() => setShowExport(true)}
        onOpenAbout={() => setShowAbout(true)}
        onOpenShortcuts={() => setShowShortcuts(true)}
        onSaveProject={handleSaveProject}
        onOpenProject={handleOpenProject}
      />

      {statusBanner && (
        <div className="bg-sky-500/15 border-b border-sky-500/30 px-4 py-1 text-[11px] text-sky-200 flex items-center justify-between shrink-0">
          <span>{statusBanner}</span>
          <button
            onClick={() => setStatusBanner(null)}
            className="text-sky-400 hover:text-white ml-4 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Upper 3-Column Studio Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <MediaBin
          onOpenAbout={() => setShowAbout(true)}
          onOpenTemplates={() => setShowTemplates(true)}
          onImportMedia={handleImportMedia}
          onOpenRecorder={handleOpenRecorder}
          isImporting={isImporting}
        />

        <PreviewPlayer onVoiceoverRecorded={handleVoiceoverRecorded} />

        <RightStudioPanel
          onSendAiMessage={handleSendAiMessage}
          isAiThinking={isAiThinking}
          onAnalyzeRoughCut={(id, db, minS, pad) => handleAnalyzeRoughCut(id, db, minS, pad, false)}
          isAnalyzingRoughCut={isAnalyzingRoughCut}
          onOpenSettings={() => setShowSettings(true)}
          onOpenModels={() => setShowModels(true)}
          onInsertBrollFile={handleInsertBrollFile}
          onInsertAudioFile={handleInsertAudioFile}
          onReplaceClipWithProcessed={handleReplaceClipWithProcessed}
          onEnhanceStudioSound={handleEnhanceStudioSound}
          isEnhancingAudio={isEnhancingAudio}
        />
      </div>

      {/* Full-Width Vertically Scrollable & Resizable Bottom Timeline */}
      <Timeline />

      {/* Subtle Developer Credit Footer */}
      <footer className="h-6 px-3 bg-[#0a0c12] border-t border-[#181e2d] flex items-center justify-between text-[10px] text-slate-500 shrink-0 select-none">
        <span>CutCraft AI v0.1.0 • Offline AI-Native Screen Tutorial & Video Editor</span>
        <button
          onClick={() => setShowAbout(true)}
          className="hover:text-sky-400 transition cursor-pointer"
        >
          Copyright © 2026 Syaiful Wachid — SWD Soft Developer
        </button>
      </footer>

      {showSettings && (
        <SettingsModal
          settings={aiSettings}
          onSave={setAiSettings}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showModels && <ModelManagerModal onClose={() => setShowModels(false)} />}

      {showAbout && <AboutModal onClose={() => setShowAbout(false)} />}

      {showShortcuts && <ShortcutsModal onClose={() => setShowShortcuts(false)} />}

      {showTemplates && (
        <TemplatesModal
          busyId={templateBusy}
          onPick={handleCreateFromTemplate}
          onClose={() => setShowTemplates(false)}
        />
      )}

      <AssetDragGhost />

      {showExport && <ExportModal onClose={() => setShowExport(false)} />}

      {showRecorder && (
        <ScreenRecorderModal
          onClose={() => setShowRecorder(false)}
          onRecordingSaved={handleRecordingSaved}
        />
      )}
    </div>
  );
}

export default App;
