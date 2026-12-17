import React, { useEffect, useState } from "react";
import {
  Download,
  Film,
  FolderSearch,
  Globe,
  Image as ImageIcon,
  Link2,
  Loader2,
  Plus,
  Search,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import {
  downloadBroll,
  downloadYtdlpClip,
  getYtdlpStatus,
  installYtdlp,
  type YtdlpMode,
  type YtdlpStatus,
  pickFolder,
  scanLocalBroll,
  type StockProvider,
  searchStockBroll,
} from "../lib/tauriBridge";
import type { LocalBrollItem, StockBrollResult } from "../types";

interface BrollTabProps {
  onInsertBrollFile: (filePath: string) => Promise<void>;
  onInsertAudioFile: (
    filePath: string,
    trackId: "track-sfx" | "track-bgm",
    atTime: number,
    volume: number
  ) => Promise<void>;
  onOpenSettings: () => void;
}

export const BrollTab: React.FC<BrollTabProps> = ({
  onInsertBrollFile,
  onInsertAudioFile,
  onOpenSettings,
}) => {
  const aiSettings = useEditorStore((s) => s.aiSettings);
  const brollSearchQuery = useEditorStore((s) => s.brollSearchQuery);
  const setBrollSearchQuery = useEditorStore((s) => s.setBrollSearchQuery);
  const incrementLocalOps = useEditorStore((s) => s.incrementLocalOps);
  const [ytStatus, setYtStatus] = useState<YtdlpStatus | null>(null);
  const [ytInstalling, setYtInstalling] = useState(false);

  const [sourceMode, setSourceMode] = useState<"local" | "stock" | "ytdlp">("local");
  const [localFolder, setLocalFolder] = useState("");
  const [localItems, setLocalItems] = useState<LocalBrollItem[]>([]);
  const [stockProvider, setStockProvider] = useState<StockProvider>("pixabay");
  const [stockItems, setStockItems] = useState<StockBrollResult[]>([]);
  const [ytUrl, setYtUrl] = useState("");
  const [ytStart, setYtStart] = useState("0");
  const [ytEnd, setYtEnd] = useState("10");
  const [ytMode, setYtMode] = useState<YtdlpMode>("both");
  const [loading, setLoading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const handleChooseFolder = async () => {
    const folder = await pickFolder("Pilih Folder B-Roll Lokal Anda");
    if (!folder) return;
    setLocalFolder(folder);
    setLoading(true);
    setMessage(null);
    try {
      const items = await scanLocalBroll(folder, brollSearchQuery);
      setLocalItems(items);
      incrementLocalOps(1);
    } catch (err) {
      setMessage(String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleFilterLocal = async () => {
    if (!localFolder) return;
    setLoading(true);
    try {
      const items = await scanLocalBroll(localFolder, brollSearchQuery);
      setLocalItems(items);
    } catch (err) {
      setMessage(String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (sourceMode === "local" && localFolder) {
      handleFilterLocal();
    }
  }, [brollSearchQuery]);

  const handleStockSearch = async () => {
    const q = brollSearchQuery.trim();
    if (!q) return;
    const keyMap: Record<StockProvider, string> = {
      pexels: aiSettings.pexelsApiKey ?? "",
      pixabay: aiSettings.pixabayApiKey ?? "",
      unsplash: aiSettings.unsplashApiKey ?? "",
      giphy: aiSettings.giphyApiKey ?? "",
      freesound: aiSettings.freesoundApiKey ?? "",
      wikimedia: "",
    };
    const key = keyMap[stockProvider];
    if (stockProvider !== "wikimedia" && !key) {
      setMessage(
        `API key gratis ${stockProvider.toUpperCase()} belum diisi. Klik Set API Key untuk memasukkannya.`
      );
      return;
    }
    setLoading(true);
    setMessage(null);
    try {
      const res = await searchStockBroll(stockProvider, key, q);
      setStockItems(res);
      if (res.length === 0) setMessage("Tidak ada hasil ditemukan.");
    } catch (err) {
      setMessage(String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadStock = async (item: StockBrollResult) => {
    setDownloadingId(item.id);
    setMessage(null);
    try {
      const savedPath = await downloadBroll(item.downloadUrl, item.title);
      if (item.source === "freesound") {
        const atTime = useEditorStore.getState().playhead;
        await onInsertAudioFile(savedPath, "track-sfx", atTime, 0.9);
        setMessage(`SFX "${item.title}" berhasil diunduh & dipasang ke track SFX!`);
      } else {
        await onInsertBrollFile(savedPath);
        setMessage(`B-Roll "${item.title}" berhasil diunduh & dipasang ke track V2!`);
      }
    } catch (err) {
      setMessage(String(err));
    } finally {
      setDownloadingId(null);
    }
  };

  useEffect(() => {
    if (sourceMode === "ytdlp") getYtdlpStatus().then(setYtStatus).catch(() => {});
  }, [sourceMode]);

  const handleInstallYtdlp = async (force = false) => {
    setYtInstalling(true);
    setMessage(force ? "Memperbarui yt-dlp..." : "Mengunduh yt-dlp (± 18 MB, sekali saja)...");
    try {
      const st = await installYtdlp(force);
      setYtStatus(st);
      setMessage(`yt-dlp siap (versi ${st.version}).`);
    } catch (err) {
      setMessage(String(err));
    } finally {
      setYtInstalling(false);
    }
  };

  const handleDownloadYtdlp = async () => {
    if (!ytUrl.trim()) return;
    setLoading(true);
    setMessage(null);
    try {
      // auto-install yt-dlp on first use
      let st = ytStatus ?? (await getYtdlpStatus());
      if (!st.found) {
        setMessage("yt-dlp belum ada — mengunduh otomatis (sekali saja)...");
        st = await installYtdlp(false);
        setYtStatus(st);
      }
      setMessage(
        ytMode === "audio"
          ? "Mengunduh & mengekstrak audio MP3..."
          : ytMode === "video"
          ? "Mengunduh video saja (tanpa audio)..."
          : "Mengunduh video + audio MP4..."
      );
      const s = ytStart.trim() ? Number(ytStart) : undefined;
      const e = ytEnd.trim() ? Number(ytEnd) : undefined;
      const savedPath = await downloadYtdlpClip(ytUrl.trim(), s, e, ytMode);
      if (ytMode === "audio") {
        await onInsertAudioFile(savedPath, "track-bgm", useEditorStore.getState().playhead, 0.85);
        setMessage("Audio MP3 berhasil diunduh & dipasang ke track A2 BGM!");
      } else {
        await onInsertBrollFile(savedPath);
        setMessage(
          ytMode === "video"
            ? "Video (tanpa audio) berhasil diunduh & dipasang ke track V2!"
            : "Video + Audio berhasil diunduh & dipasang ke track V2!"
        );
      }
    } catch (err) {
      setMessage(String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
      {/* Sub-mode switch */}
      <div className="grid grid-cols-3 gap-1 bg-[#0c0f17] p-1 rounded-lg border border-[#1f2638] text-[10px]">
        <button
          onClick={() => setSourceMode("local")}
          className={`py-1.5 rounded font-medium flex items-center justify-center gap-1 cursor-pointer ${
            sourceMode === "local" ? "bg-sky-500/20 text-sky-300" : "text-slate-400 hover:text-white"
          }`}
        >
          <FolderSearch className="w-3 h-3" /> Lokal
        </button>
        <button
          onClick={() => setSourceMode("stock")}
          className={`py-1.5 rounded font-medium flex items-center justify-center gap-1 cursor-pointer ${
            sourceMode === "stock" ? "bg-sky-500/20 text-sky-300" : "text-slate-400 hover:text-white"
          }`}
        >
          <Globe className="w-3 h-3" /> Free Stock
        </button>
        <button
          onClick={() => setSourceMode("ytdlp")}
          className={`py-1.5 rounded font-medium flex items-center justify-center gap-1 cursor-pointer ${
            sourceMode === "ytdlp" ? "bg-sky-500/20 text-sky-300" : "text-slate-400 hover:text-white"
          }`}
        >
          <Link2 className="w-3 h-3" /> yt-dlp
        </button>
      </div>

      {message && (
        <div className="p-2.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-[11px] text-sky-200">
          {message}
        </div>
      )}

      {/* MODE 1: LOCAL OFFLINE B-ROLL INDEXER */}
      {sourceMode === "local" && (
        <div className="space-y-2.5">
          <button
            onClick={handleChooseFolder}
            className="w-full py-2 rounded-lg bg-[#161c2b] hover:bg-[#1f273c] border border-[#28334d] text-slate-200 font-medium flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <FolderSearch className="w-3.5 h-3.5 text-emerald-400" />
            <span>{localFolder ? "Ganti Folder B-Roll Lokal" : "Pilih Folder B-Roll Lokal (0 Token)"}</span>
          </button>

          {localFolder && (
            <>
              <div className="text-[10px] text-slate-400 truncate" title={localFolder}>
                Folder: {localFolder}
              </div>
              <div className="flex gap-1.5">
                <input
                  value={brollSearchQuery}
                  onChange={(e) => setBrollSearchQuery(e.target.value)}
                  placeholder="Filter nama file / subfolder..."
                  className="flex-1 bg-[#0c0f17] border border-[#242d45] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                />
              </div>
            </>
          )}

          {loading && (
            <div className="flex items-center justify-center py-6 text-slate-400 gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
              <span>Memindai folder...</span>
            </div>
          )}

          {!loading && localItems.length > 0 && (
            <div className="space-y-1.5">
              {localItems.map((item) => (
                <div
                  key={item.path}
                  className="p-2 rounded-lg bg-[#141926] border border-[#222a40] flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {item.kind === "video" ? (
                      <Film className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <ImageIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-[11px] text-white font-medium truncate" title={item.name}>
                        {item.name}
                      </div>
                      <div className="text-[9px] text-slate-500">
                        {item.folder} • {item.sizeMb} MB
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => onInsertBrollFile(item.path)}
                    className="px-2 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-300 text-[10px] font-semibold flex items-center gap-0.5 shrink-0 cursor-pointer"
                    title="Insert ke V2 B-Roll di posisi playhead"
                  >
                    <Plus className="w-3 h-3" /> V2
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODE 2: FREE STOCK (PEXELS / PIXABAY) */}
      {sourceMode === "stock" && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-[10px]">
            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: "pixabay", label: "Pixabay" },
                  { id: "unsplash", label: "Unsplash" },
                  { id: "giphy", label: "GIPHY" },
                  { id: "freesound", label: "Freesound" },
                  { id: "wikimedia", label: "Wikimedia" },
                  { id: "pexels", label: "Pexels" },
                ] as { id: StockProvider; label: string }[]
              ).map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    setStockProvider(p.id);
                    setStockItems([]);
                    setMessage(null);
                  }}
                  className={`px-2 py-1 rounded cursor-pointer ${
                    stockProvider === p.id
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                      : "bg-[#151a28] text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <button onClick={onOpenSettings} className="text-sky-400 hover:underline shrink-0 cursor-pointer">
              Set API Key
            </button>
          </div>

          <div className="flex gap-1.5">
            <input
              value={brollSearchQuery}
              onChange={(e) => setBrollSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleStockSearch()}
              placeholder="Cari B-Roll (mis. coding laptop, city)..."
              className="flex-1 bg-[#0c0f17] border border-[#242d45] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
            />
            <button
              onClick={handleStockSearch}
              disabled={loading}
              className="px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold flex items-center cursor-pointer"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {stockItems.map((item) => (
              <div
                key={item.id}
                className="rounded-lg overflow-hidden bg-[#141926] border border-[#222a40] flex flex-col"
              >
                {item.thumbnailUrl && (
                  <img
                    src={item.thumbnailUrl}
                    alt={item.title}
                    className="w-full h-20 object-cover bg-black"
                  />
                )}
                <div className="p-2 flex-1 flex flex-col justify-between gap-1.5">
                  <div className="text-[10px] text-slate-200 line-clamp-2">{item.title}</div>
                  <button
                    onClick={() => handleDownloadStock(item)}
                    disabled={downloadingId === item.id}
                    className="w-full py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-300 text-[10px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    {downloadingId === item.id ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Download className="w-3 h-3" />
                    )}
                    <span>{item.duration}s • + V2</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODE 3: YT-DLP URL CLIPPER */}
      {sourceMode === "ytdlp" && (
        <div className="p-3 rounded-xl bg-[#131826] border border-[#232b40] space-y-2.5">
          <div className="text-[11px] font-semibold text-white">Download Klip dari URL (yt-dlp)</div>
          <p className="text-[10px] text-slate-400">
            Tarik potongan B-Roll langsung dari YouTube/URL ke Track V2 (yt-dlp dipasang otomatis).
          </p>
          <div className="flex items-center justify-between text-[10px] px-2 py-1 rounded bg-[#0c0f17] border border-[#242d45]">
            <span className={ytStatus?.found ? "text-emerald-400" : "text-amber-300"}>
              {ytStatus?.found ? `yt-dlp ${ytStatus.version} (${ytStatus.source})` : "yt-dlp belum terpasang"}
            </span>
            <button
              onClick={() => handleInstallYtdlp(!!ytStatus?.found)}
              disabled={ytInstalling}
              className="text-sky-400 hover:underline disabled:opacity-40 cursor-pointer"
            >
              {ytInstalling ? "..." : ytStatus?.found ? "Update" : "Install"}
            </button>
          </div>
          <input
            value={ytUrl}
            onChange={(e) => setYtUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
            className="w-full bg-[#0c0f17] border border-[#242d45] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
          />
          {/* Format Mode Selector: Video+Audio / Video Only / MP3 Only */}
          <div className="space-y-1">
            <label className="text-[10px] text-slate-400">Format Unduhan</label>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: "both", label: "Video + Audio" },
                  { id: "video", label: "Video Saja" },
                  { id: "audio", label: "MP3 Saja" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setYtMode(m.id)}
                  className={`py-1.5 px-1 rounded-lg border text-[10px] font-medium transition cursor-pointer ${
                    ytMode === m.id
                      ? "bg-emerald-500/20 border-emerald-400 text-emerald-300"
                      : "bg-[#0c0f17] border-[#242d45] text-slate-400 hover:text-white"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-slate-400">Start (detik, opsional)</label>
              <input
                type="number"
                min={0}
                value={ytStart}
                onChange={(e) => setYtStart(e.target.value)}
                placeholder="0"
                className="mt-1 w-full bg-[#0c0f17] border border-[#242d45] rounded px-2 py-1 text-xs text-white"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400">End (detik, kosong = penuh)</label>
              <input
                type="number"
                min={1}
                value={ytEnd}
                onChange={(e) => setYtEnd(e.target.value)}
                placeholder="Penuh"
                className="mt-1 w-full bg-[#0c0f17] border border-[#242d45] rounded px-2 py-1 text-xs text-white"
              />
            </div>
          </div>
          <button
            onClick={handleDownloadYtdlp}
            disabled={loading || !ytUrl.trim()}
            className="w-full py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            <span>
              {ytMode === "audio"
                ? "Download MP3 & Insert to A2"
                : ytMode === "video"
                ? "Download Video Saja & Insert to V2"
                : "Download Video+Audio & Insert to V2"}
            </span>
          </button>
        </div>
      )}
    </div>
  );
};
