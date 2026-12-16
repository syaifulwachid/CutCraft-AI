import React from "react";
import {
  Boxes,
  Cpu,
  Download,
  FolderOpen,
  Info,
  Keyboard,
  Minus,
  Moon,
  Redo2,
  Save,
  Scissors,
  Settings,
  Sparkles,
  Square,
  Sun,
  Undo2,
  X,
  Zap,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import {
  windowClose,
  windowMinimize,
  windowStartDragging,
  windowToggleMaximize,
} from "../lib/tauriBridge";

interface TopBarProps {
  onOpenSettings: () => void;
  onOpenModels: () => void;
  onOpenExport: () => void;
  onOpenAbout: () => void;
  onOpenShortcuts: () => void;
  onSaveProject: () => void;
  onOpenProject: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  onOpenSettings,
  onOpenModels,
  onOpenExport,
  onOpenAbout,
  onOpenShortcuts,
  onSaveProject,
  onOpenProject,
}) => {
  const uiTheme = useEditorStore((s) => s.uiTheme);
  const setUiTheme = useEditorStore((s) => s.setUiTheme);
  const projectName = useEditorStore((s) => s.project.name);
  const setProjectName = useEditorStore((s) => s.setProjectName);
  const canUndo = useEditorStore((s) => s.past.length > 0);
  const canRedo = useEditorStore((s) => s.future.length > 0);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const capabilities = useEditorStore((s) => s.capabilities);
  const aiProvider = useEditorStore((s) => s.aiSettings.provider);
  const totalPromptTokens = useEditorStore((s) => s.totalPromptTokens);
  const totalCompletionTokens = useEditorStore((s) => s.totalCompletionTokens);
  const localZeroTokenOps = useEditorStore((s) => s.localZeroTokenOps);

  const totalTokens = totalPromptTokens + totalCompletionTokens;

  const handleTitleBarMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    // Allow dragging borderless window from any empty space in the TopBar
    if ((e.target as HTMLElement).closest("button, input")) return;
    if (e.detail === 2) {
      windowToggleMaximize();
    } else if (e.button === 0) {
      windowStartDragging();
    }
  };

  return (
    <header
      onMouseDown={handleTitleBarMouseDown}
      data-tauri-drag-region
      className="h-11 bg-[#0d1018] border-b border-[#1d2333] pl-3 flex items-center justify-between gap-2 shrink-0 select-none"
    >
      {/* Left: Brand & Project Name */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          onClick={onOpenAbout}
          className="flex items-center gap-2 shrink-0 group cursor-pointer"
          title="About CutCraft AI — SWD Soft Developer"
        >
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shadow-md shadow-emerald-500/20">
            <Scissors className="w-4 h-4 text-white" />
          </div>
          <div className="text-left leading-tight">
            <div className="font-bold text-xs tracking-tight text-white group-hover:text-emerald-400 transition">
              CutCraft <span className="text-emerald-400">AI</span>
            </div>
            <div className="text-[9px] text-slate-500 font-medium">by SWD Soft Developer</div>
          </div>
        </button>

        <div className="h-5 w-px bg-[#22293b]" />

        <input
          value={projectName}
          onChange={(e) => setProjectName(e.target.value)}
          className="bg-transparent text-xs font-medium text-slate-200 hover:bg-[#161b29] focus:bg-[#161b29] px-2 py-1 rounded border border-transparent focus:border-sky-500/50 outline-none w-44 truncate transition-colors"
          title="Rename project"
        />

        <div className="flex items-center gap-0.5">
          <button
            onClick={undo}
            disabled={!canUndo}
            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-[#1a2030] disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={redo}
            disabled={!canRedo}
            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-[#1a2030] disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
            title="Redo (Ctrl+Y)"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onOpenProject}
            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-[#1a2030] transition cursor-pointer"
            title="Open .cutcraft.json"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onSaveProject}
            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-[#1a2030] transition cursor-pointer"
            title="Save project (.cutcraft.json)"
          >
            <Save className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Center: Draggable Area + Hardware & Token Efficiency Badges */}
      <div
        data-tauri-drag-region
        className="hidden xl:flex items-center gap-2 text-[11px] flex-1 justify-center"
      >
        <div
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#131826] border border-[#22293d] text-slate-300 pointer-events-none"
          title={capabilities?.ffmpegPath ?? "Checking FFmpeg..."}
        >
          <Cpu className="w-3 h-3 text-emerald-400" />
          <span>
            {capabilities?.ffmpegFound
              ? capabilities.qsvAvailable
                ? "FFmpeg • Intel QSV"
                : "FFmpeg • libx264"
              : "FFmpeg Checking..."}
          </span>
        </div>

        <div
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#131826] border border-[#22293d] text-slate-300 pointer-events-none"
          title="Operasi lokal (0 token) vs Total token LLM terpakai sesi ini"
        >
          <Zap className="w-3 h-3 text-amber-400" />
          <span>
            Local 0-Tok: <strong className="text-emerald-400">{localZeroTokenOps}</strong>
          </span>
          <span className="text-slate-600">|</span>
          <span>
            LLM: <strong className="text-sky-400">{totalTokens.toLocaleString()}</strong>
          </span>
        </div>
      </div>

      {/* Right: Studio Actions + Borderless Native Window Controls */}
      <div className="flex items-center gap-1.5 shrink-0 h-full">
        <button
          onClick={onOpenModels}
          className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#151a27] hover:bg-[#1d2436] border border-[#262f45] text-[11px] text-slate-200 transition cursor-pointer"
          title="Kelola Model AI Lokal"
        >
          <Boxes className="w-3.5 h-3.5 text-fuchsia-400" />
          <span className="hidden lg:inline">AI Models</span>
        </button>

        <button
          onClick={onOpenSettings}
          className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#151a27] hover:bg-[#1d2436] border border-[#262f45] text-[11px] text-slate-200 transition cursor-pointer"
          title="Konfigurasi AI (Ollama Offline / Claude / Gemini / OpenAI)"
        >
          <Sparkles className="w-3.5 h-3.5 text-violet-400" />
          <span className="capitalize hidden sm:inline">
            {aiProvider === "ollama" ? "Ollama" : aiProvider}
          </span>
          <Settings className="w-3 h-3 text-slate-400" />
        </button>

        <button
          onClick={() => setUiTheme(uiTheme === "light" ? "dark" : "light")}
          className="p-1.5 rounded-lg bg-[#151a27] hover:bg-[#1d2436] border border-[#262f45] text-slate-300 hover:text-emerald-400 transition cursor-pointer"
          title={uiTheme === "light" ? "Ganti ke Dark Theme" : "Ganti ke Light Theme"}
        >
          {uiTheme === "light" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
        </button>

        <button
          onClick={onOpenShortcuts}
          className="p-1.5 rounded-lg bg-[#151a27] hover:bg-[#1d2436] border border-[#262f45] text-slate-300 hover:text-emerald-400 transition cursor-pointer"
          title="Keyboard Shortcuts (?)"
        >
          <Keyboard className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={onOpenAbout}
          className="p-1.5 rounded-lg bg-[#151a27] hover:bg-[#1d2436] border border-[#262f45] text-slate-300 hover:text-sky-300 transition cursor-pointer"
          title="About Developer — Syaiful Wachid (SWD Soft Developer)"
        >
          <Info className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={onOpenExport}
          className="keep-dark-btn flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-white shadow-md shadow-emerald-500/20 transition cursor-pointer"
          title="Export Video (Ctrl+E)"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export</span>
        </button>

        {/* Native Borderless Window Controls */}
        <div className="flex items-center h-full ml-1 border-l border-[#1f2638]">
          <button
            onClick={windowMinimize}
            className="h-full px-3 text-slate-400 hover:text-white hover:bg-[#1b2234] transition cursor-pointer flex items-center"
            title="Minimize"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={windowToggleMaximize}
            className="h-full px-3 text-slate-400 hover:text-white hover:bg-[#1b2234] transition cursor-pointer flex items-center"
            title="Maximize / Restore"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            onClick={windowClose}
            className="h-full px-3 text-slate-400 hover:text-white hover:bg-rose-600 transition cursor-pointer flex items-center"
            title="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};
