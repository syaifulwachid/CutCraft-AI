import React, { useMemo, useState } from "react";
import {
  Camera,
  Check,
  Copy,
  ExternalLink,
  FolderOpen,
  Linkedin,
  Loader2,
  Save,
  Search,
  Sparkles,
  Wand2,
  Youtube,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import {
  extractVideoThumbnail,
  fetchYoutubeSuggestions,
  openExternalUrl,
  openInExplorer,
  runAiChat,
  savePublishBundle,
  toMediaUrl,
} from "../lib/tauriBridge";
import { getClipEndTime } from "../types";

type Platform = "youtube" | "linkedin";
type LinkedInTone = "edukasi" | "build-in-public" | "demo" | "story";

function fmtChapter(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function fmtSrtTime(sec: number): string {
  const safe = Math.max(0, sec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.round((safe % 1) * 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(
    2,
    "0"
  )},${String(ms).padStart(3, "0")}`;
}

export const PublishTab: React.FC = () => {
  const project = useEditorStore((s) => s.project);
  const aiSettings = useEditorStore((s) => s.aiSettings);
  const incrementLocalOps = useEditorStore((s) => s.incrementLocalOps);

  const [platform, setPlatform] = useState<Platform>("youtube");
  const [topic, setTopic] = useState(project.name || "Tutorial Video Editing");
  const [searchQuery, setSearchQuery] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [loadingSuggest, setLoadingSuggest] = useState(false);

  // YouTube fields
  const [ytTitle, setYtTitle] = useState("");
  const [ytTitleCandidates, setYtTitleCandidates] = useState<string[]>([]);
  const [ytDesc, setYtDesc] = useState("");
  const [ytTags, setYtTags] = useState("");
  const [madeForKids, setMadeForKids] = useState(false);
  const [aiDisclosure, setAiDisclosure] = useState(false);

  // LinkedIn fields
  const [liTone, setLiTone] = useState<LinkedInTone>("demo");
  const [liPost, setLiPost] = useState("");
  const [liHashtags, setLiHashtags] = useState("#VideoEditing #Productivity #TechTutorial #CreatorTools");

  // Thumbnail / Cover
  const [thumbHeadline, setThumbHeadline] = useState("");
  const [thumbPath, setThumbPath] = useState<string | null>(null);
  const [busyThumb, setBusyThumb] = useState(false);

  // Status
  const [busyAi, setBusyAi] = useState(false);
  const [savedPath, setSavedPath] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const chaptersText = useMemo(() => {
    const lines: string[] = [];
    if (project.markers.length > 0) {
      const sorted = [...project.markers].sort((a, b) => a.time - b.time);
      if (sorted[0].time > 0.5) lines.push("00:00 Intro");
      for (const m of sorted) lines.push(`${fmtChapter(m.time)} ${m.label}`);
    } else {
      const vids = project.clips
        .filter((c) => c.kind === "video" || c.kind === "overlay")
        .sort((a, b) => a.startTime - b.startTime)
        .slice(0, 8);
      if (vids.length === 0 || vids[0].startTime > 0.5) lines.push("00:00 Intro");
      for (const c of vids) {
        lines.push(`${fmtChapter(c.startTime)} ${c.overlayText || c.name}`);
      }
    }
    return lines.join("\n");
  }, [project.markers, project.clips]);

  const srtContent = useMemo(() => {
    const items = project.clips
      .filter((c) => c.kind === "overlay" && c.overlayText)
      .sort((a, b) => a.startTime - b.startTime);
    if (items.length === 0) {
      if (project.markers.length === 0) return "";
      const sorted = [...project.markers].sort((a, b) => a.time - b.time);
      return sorted
        .map((m, idx) => {
          const end = sorted[idx + 1]?.time ?? m.time + 3.0;
          return `${idx + 1}\n${fmtSrtTime(m.time)} --> ${fmtSrtTime(Math.max(m.time + 1, end))}\n${m.label}\n`;
        })
        .join("\n");
    }
    return items
      .map(
        (c, idx) =>
          `${idx + 1}\n${fmtSrtTime(c.startTime)} --> ${fmtSrtTime(getClipEndTime(c))}\n${
            c.overlayText
          }${c.overlaySubtitle ? `\n${c.overlaySubtitle}` : ""}\n`
      )
      .join("\n");
  }, [project.clips, project.markers]);

  const primaryVideo = useMemo(() => {
    const clip = project.clips.find((c) => c.kind === "video") ?? project.clips.find((c) => c.kind === "broll");
    if (!clip?.assetId) return null;
    const asset = project.assets.find((a) => a.id === clip.assetId);
    if (!asset || asset.kind !== "video") return null;
    return { clip, asset };
  }, [project.clips, project.assets]);

  const handleFetchSuggestions = async () => {
    const q = (searchQuery || topic).trim();
    if (!q) return;
    setLoadingSuggest(true);
    setMessage(null);
    try {
      const list = await fetchYoutubeSuggestions(q);
      setSuggestions(list);
      if (list.length === 0) setMessage("Tidak ada saran pencarian ditemukan untuk kata kunci ini.");
    } catch (err) {
      setMessage(String(err));
    } finally {
      setLoadingSuggest(false);
    }
  };

  const generateLocalPackage = () => {
    const kw = (suggestions[0] || searchQuery || topic || project.name).trim();
    if (platform === "youtube") {
      const titles = [
        `${kw} — Panduan Lengkap & Cepat`,
        `Cara ${kw} Tanpa Ribet (Step-by-Step)`,
        `${kw}: Workflow Praktis yang Langsung Bisa Dipakai`,
        `Rahasia ${kw} Lebih Cepat 10x`,
        `${kw} untuk Pemula hingga Pro`,
      ].map((t) => t.slice(0, 70));
      setYtTitleCandidates(titles);
      setYtTitle(titles[0]);
      setYtDesc(
        `Pelajari ${kw} secara lengkap dan praktis langsung dari contoh nyata di video ini.\n\nDi video ini kita membahas alur kerja langkah demi langkah agar hasil Anda lebih rapi, cepat, dan siap publikasi.\n\nChapters:\n${chaptersText}\n\nJika video ini bermanfaat, klik Like, Subscribe, dan tulis pertanyaan Anda di kolom komentar.\n\n#${kw
          .replace(/[^a-zA-Z0-9]+/g, "")
          .slice(0, 22)} #Tutorial #Workflow`
      );
      const tagList = [kw, ...suggestions.slice(0, 8), "tutorial", "workflow", "panduan lengkap"];
      setYtTags([...new Set(tagList.filter(Boolean))].join(", ").slice(0, 490));
      incrementLocalOps(1);
      setMessage("Paket SEO YouTube (0-Token) berhasil dibuat!");
    } else {
      const hookMap: Record<LinkedInTone, string> = {
        edukasi: `Kebanyakan orang menghabiskan terlalu banyak waktu untuk ${kw}.\n\nIni cara lebih ringkas yang baru saja saya dokumentasikan dalam video singkat di bawah:`,
        "build-in-public": `Update progres terbaru: membangun alur kerja ${kw} dari nol.\n\nBerikut demo singkat hasil yang sudah berjalan hari ini:`,
        demo: `Demo cepat: ${kw} dalam hitungan menit.\n\nTonton video singkat ini untuk melihat bagaimana prosesnya bekerja end-to-end:`,
        story: `Dulu proses ${kw} sering memakan waktu berjam-jam.\n\nSetelah menyederhanakan alur kerjanya, hasilnya jauh lebih konsisten. Ini ringkasannya:`,
      };
      setLiPost(
        `${hookMap[liTone]}\n\nPoin utama di video ini:\n• Masalah utama yang sering menghambat workflow\n• Langkah praktis yang langsung bisa diterapkan\n• Hasil akhir yang lebih rapi & hemat waktu\n\nMenurut Anda, bagian mana dari alur kerja ini yang paling berdampak di tim Anda? Tulis di komentar.`
      );
      setLiHashtags(
        `#${kw.replace(/[^a-zA-Z0-9]+/g, "").slice(0, 22) || "Productivity"} #Workflow #TechTutorial #BuildInPublic`
      );
      incrementLocalOps(1);
      setMessage("Draft post LinkedIn (0-Token) berhasil dibuat!");
    }
  };

  const generateWithAi = async () => {
    setBusyAi(true);
    setMessage(null);
    try {
      const kw = (suggestions[0] || searchQuery || topic || project.name).trim();
      const prompt =
        platform === "youtube"
          ? `Buatkan paket SEO YouTube berbahasa Indonesia untuk video berjudul/topik "${kw}". Kata kunci pencarian YouTube: ${suggestions
              .slice(0, 6)
              .join(", ")}. Chapters timeline:\n${chaptersText}\nFormat jawaban singkat: 1) 5 pilihan judul (<70 karakter), 2) Deskripsi 2 baris pertama kuat + chapters, 3) Daftar tags dipisah koma (<500 karakter).`
          : `Buatkan post LinkedIn video native (gaya: ${liTone}) berbahasa Indonesia untuk topik "${kw}". Baris 1-2 (<210 karakter) harus menjadi hook kuat sebelum "see more", diikuti 3 bullet takeaway, CTA diskusi, dan 4 hashtag relevan.`;
      const res = await runAiChat(aiSettings, project, 0, [], prompt);
      if (platform === "youtube") {
        setYtDesc(res.reply);
        if (!ytTitle) setYtTitle(kw.slice(0, 70));
      } else {
        setLiPost(res.reply);
      }
      setMessage("Draft AI berhasil dibuat! Silakan rapikan sebelum dipublikasikan.");
    } catch (err) {
      setMessage(`AI tidak terjangkau (${String(err)}). Gunakan tombol "Buat 0-Token" di sebelah.`);
    } finally {
      setBusyAi(false);
    }
  };

  const handleExtractThumb = async () => {
    if (!primaryVideo) {
      setMessage("Belum ada klip video di timeline untuk diambil frame thumbnail-nya.");
      return;
    }
    setBusyThumb(true);
    setMessage(null);
    try {
      const ph = useEditorStore.getState().playhead;
      const srcT = Math.max(
        0,
        primaryVideo.clip.sourceStart + (ph - primaryVideo.clip.startTime) * primaryVideo.clip.speed
      );
      const out = await extractVideoThumbnail(
        primaryVideo.asset.path,
        srcT,
        thumbHeadline || (platform === "youtube" ? ytTitle.slice(0, 40) : "")
      );
      setThumbPath(out);
      incrementLocalOps(1);
      setMessage("Thumbnail 1280×720 berhasil diekstrak dari posisi playhead!");
    } catch (err) {
      setMessage(String(err));
    } finally {
      setBusyThumb(false);
    }
  };

  const handleSaveKit = async () => {
    try {
      const p = await savePublishBundle({
        platform,
        title: platform === "youtube" ? ytTitle || topic : topic,
        body: platform === "youtube" ? ytDesc : liPost,
        tags: platform === "youtube" ? ytTags : liHashtags,
        srtContent,
      });
      setSavedPath(p);
      setMessage("Publishing Kit (.md + captions .srt) tersimpan ke folder publish!");
    } catch (err) {
      setMessage(String(err));
    }
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const ytTitleLen = ytTitle.length;
  const ytTagsLen = ytTags.length;
  const liHookLen = liPost.split("\n").slice(0, 2).join(" ").length;
  const liTotalLen = liPost.length + liHashtags.length;

  return (
    <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
      {/* Platform Switcher: YouTube | LinkedIn */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0d1019] border border-[#222b40]">
        <button
          onClick={() => setPlatform("youtube")}
          className={`py-1.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
            platform === "youtube"
              ? "bg-rose-500/20 border border-rose-500/40 text-rose-300"
              : "text-slate-400 hover:text-white"
          }`}
        >
          <Youtube className="w-3.5 h-3.5" />
          <span>YouTube SEO</span>
        </button>
        <button
          onClick={() => setPlatform("linkedin")}
          className={`py-1.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
            platform === "linkedin"
              ? "bg-sky-500/20 border border-sky-500/40 text-sky-300"
              : "text-slate-400 hover:text-white"
          }`}
        >
          <Linkedin className="w-3.5 h-3.5" />
          <span>LinkedIn Post</span>
        </button>
      </div>

      {/* Topic + Generator Buttons */}
      <div className="p-3 rounded-xl bg-[#131826] border border-[#232b40] space-y-2">
        <label className="text-[10px] uppercase text-slate-400 font-semibold">Topik Utama Video</label>
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="mis. Cara Edit Video Tutorial Cepat"
          className="w-full bg-[#0d1019] border border-[#242d45] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
        />
        <div className="grid grid-cols-2 gap-1.5">
          <button
            onClick={generateLocalPackage}
            className="py-1.5 px-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
          >
            <Wand2 className="w-3 h-3" />
            <span>Buat 0-Token</span>
          </button>
          <button
            onClick={generateWithAi}
            disabled={busyAi}
            className="py-1.5 px-2 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/35 text-violet-300 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
          >
            {busyAi ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
            <span>AI Generate</span>
          </button>
        </div>
      </div>

      {/* YOUTUBE STUDIO MODE */}
      {platform === "youtube" && (
        <>
          {/* Live YouTube Autocomplete Keyword Finder */}
          <div className="p-3 rounded-xl bg-[#131826] border border-[#232b40] space-y-2">
            <div className="text-[10px] uppercase text-slate-400 font-semibold">
              Riset Keyword Pencarian YouTube (Gratis)
            </div>
            <div className="flex gap-1.5">
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleFetchSuggestions()}
                placeholder={topic || "Cari frase pencarian..."}
                className="flex-1 bg-[#0d1019] border border-[#242d45] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
              />
              <button
                onClick={handleFetchSuggestions}
                disabled={loadingSuggest}
                className="px-2.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 cursor-pointer"
                title="Cari saran autocomplete YouTube"
              >
                {loadingSuggest ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              </button>
            </div>
            {suggestions.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-1">
                {suggestions.map((sg) => (
                  <button
                    key={sg}
                    onClick={() => {
                      setYtTags((prev) => (prev ? `${prev}, ${sg}` : sg));
                      if (!ytTitle) setYtTitle(sg.slice(0, 70));
                    }}
                    className="px-2 py-0.5 rounded-full bg-[#0d1019] hover:bg-emerald-500/15 border border-[#242d45] hover:border-emerald-400/50 text-[10px] text-slate-300 cursor-pointer"
                    title="Klik untuk menambahkan ke Tags"
                  >
                    + {sg}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Title + Limit Checker */}
          <div className="p-3 rounded-xl bg-[#131826] border border-[#232b40] space-y-2">
            <div className="flex items-center justify-between text-[10px]">
              <span className="uppercase text-slate-400 font-semibold">Judul YouTube</span>
              <span
                className={`font-mono font-semibold ${
                  ytTitleLen > 100
                    ? "text-rose-400"
                    : ytTitleLen > 70
                    ? "text-amber-300"
                    : "text-emerald-400"
                }`}
              >
                {ytTitleLen}/70 (maks 100)
              </span>
            </div>
            <input
              value={ytTitle}
              onChange={(e) => setYtTitle(e.target.value)}
              placeholder="Judul utama dengan keyword di awal..."
              className="w-full bg-[#0d1019] border border-[#242d45] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
            />
            {ytTitleCandidates.length > 0 && (
              <div className="space-y-1">
                {ytTitleCandidates.map((cand) => (
                  <button
                    key={cand}
                    onClick={() => setYtTitle(cand)}
                    className="w-full text-left px-2 py-1 rounded bg-[#0d1019] hover:bg-[#192236] border border-[#20283d] text-[10px] text-slate-300 truncate cursor-pointer"
                  >
                    {cand}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Description & Auto-Chapters */}
          <div className="p-3 rounded-xl bg-[#131826] border border-[#232b40] space-y-2">
            <div className="flex items-center justify-between text-[10px]">
              <span className="uppercase text-slate-400 font-semibold">Deskripsi &amp; Chapters</span>
              <span className={`font-mono ${ytDesc.length > 5000 ? "text-rose-400" : "text-slate-400"}`}>
                {ytDesc.length}/5000
              </span>
            </div>
            <textarea
              rows={6}
              value={ytDesc}
              onChange={(e) => setYtDesc(e.target.value)}
              placeholder={`Hook 2 baris pertama...\n\nChapters:\n${chaptersText}`}
              className="w-full bg-[#0d1019] border border-[#242d45] rounded-lg p-2 text-[11px] text-white outline-none resize-y"
            />
            <div className="flex items-center justify-between text-[10px]">
              <span className="uppercase text-slate-400 font-semibold">Tags</span>
              <span className={`font-mono ${ytTagsLen > 500 ? "text-rose-400" : "text-emerald-400"}`}>
                {ytTagsLen}/500
              </span>
            </div>
            <input
              value={ytTags}
              onChange={(e) => setYtTags(e.target.value)}
              placeholder="tag1, tag2, tag3..."
              className="w-full bg-[#0d1019] border border-[#242d45] rounded-lg px-2.5 py-1.5 text-[11px] text-white outline-none"
            />
            <div className="grid grid-cols-2 gap-1.5 pt-1 text-[10px]">
              <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={madeForKids}
                  onChange={(e) => setMadeForKids(e.target.checked)}
                  className="accent-emerald-500"
                />
                <span>Made for Kids</span>
              </label>
              <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiDisclosure}
                  onChange={(e) => setAiDisclosure(e.target.checked)}
                  className="accent-emerald-500"
                />
                <span>Altered / AI Content</span>
              </label>
            </div>
          </div>
        </>
      )}

      {/* LINKEDIN VIDEO POST MODE */}
      {platform === "linkedin" && (
        <div className="p-3 rounded-xl bg-[#131826] border border-[#232b40] space-y-2.5">
          <div className="space-y-1">
            <span className="text-[10px] uppercase text-slate-400 font-semibold">Gaya Postingan LinkedIn</span>
            <div className="grid grid-cols-2 gap-1">
              {(
                [
                  { id: "demo", label: "Demo Produk" },
                  { id: "edukasi", label: "Insight / Edukasi" },
                  { id: "build-in-public", label: "Build in Public" },
                  { id: "story", label: "Storytelling" },
                ] as { id: LinkedInTone; label: string }[]
              ).map((t) => (
                <button
                  key={t.id}
                  onClick={() => setLiTone(t.id)}
                  className={`py-1 px-2 rounded-lg border text-[10px] font-medium cursor-pointer ${
                    liTone === t.id
                      ? "bg-sky-500/20 border-sky-400 text-sky-300"
                      : "bg-[#0d1019] border-[#232b40] text-slate-400"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between text-[10px]">
            <span className={liHookLen > 210 ? "text-amber-300" : "text-emerald-400"}>
              Hook 2 baris: {liHookLen}/210 (sebelum &ldquo;see more&rdquo;)
            </span>
            <span className={`font-mono ${liTotalLen > 3000 ? "text-rose-400" : "text-slate-400"}`}>
              {liTotalLen}/3000
            </span>
          </div>

          <textarea
            rows={7}
            value={liPost}
            onChange={(e) => setLiPost(e.target.value)}
            placeholder="Tulis hook kuat di 2 baris pertama, lalu poin nilai utama & CTA..."
            className="w-full bg-[#0d1019] border border-[#242d45] rounded-lg p-2 text-[11px] text-white outline-none resize-y"
          />

          <div>
            <label className="text-[10px] text-slate-400">Hashtags (3–5 disarankan)</label>
            <input
              value={liHashtags}
              onChange={(e) => setLiHashtags(e.target.value)}
              className="mt-1 w-full bg-[#0d1019] border border-[#242d45] rounded-lg px-2.5 py-1.5 text-[11px] text-sky-300 outline-none"
            />
          </div>

          {/* LinkedIn Video Specs Check */}
          <div className="p-2 rounded-lg bg-[#0d1019] border border-[#20283d] text-[10px] text-slate-300 flex flex-wrap gap-x-3 gap-y-1">
            <span>
              Rasio: <strong>{project.width}×{project.height}</strong>
            </span>
            <span>
              Captions .srt: <strong className={srtContent ? "text-emerald-400" : "text-amber-300"}>{srtContent ? "Siap" : "Kosong"}</strong>
            </span>
          </div>
        </div>
      )}

      {/* Thumbnail / Video Cover Extractor (from current playhead!) */}
      <div className="p-3 rounded-xl bg-[#131826] border border-[#232b40] space-y-2">
        <div className="text-[10px] uppercase text-slate-400 font-semibold">
          {platform === "youtube" ? "Thumbnail Generator (1280×720)" : "Video Cover Generator (1280×720)"}
        </div>
        <div className="flex gap-1.5">
          <input
            value={thumbHeadline}
            onChange={(e) => setThumbHeadline(e.target.value)}
            placeholder="Teks headline di thumbnail (opsional)"
            className="flex-1 bg-[#0d1019] border border-[#242d45] rounded-lg px-2.5 py-1.5 text-[11px] text-white outline-none"
          />
          <button
            onClick={handleExtractThumb}
            disabled={busyThumb || !primaryVideo}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-[11px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-40 shrink-0"
            title="Ambil frame pada posisi playhead sekarang"
          >
            {busyThumb ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
            <span>Capture</span>
          </button>
        </div>
        {thumbPath && (
          <div className="space-y-1">
            <img
              src={toMediaUrl(thumbPath)}
              alt="Thumbnail preview"
              className="w-full aspect-video object-cover rounded-lg border border-white/15"
            />
            <button
              onClick={() => openInExplorer(thumbPath)}
              className="text-[10px] text-sky-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <FolderOpen className="w-3 h-3" /> Buka file thumbnail di Explorer
            </button>
          </div>
        )}
      </div>

      {/* Action Bar: Copy / Save Kit + .srt / Open Platform */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          onClick={() =>
            copyText(
              "all",
              platform === "youtube"
                ? `${ytTitle}\n\n${ytDesc}\n\nTags: ${ytTags}`
                : `${liPost}\n\n${liHashtags}`
            )
          }
          className="py-2 rounded-lg bg-[#161c2b] hover:bg-[#1f283d] border border-[#26304a] text-slate-200 text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {copiedKey === "all" ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copiedKey === "all" ? "Tersalin!" : "Copy Teks"}</span>
        </button>

        <button
          onClick={handleSaveKit}
          className="py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" />
          <span>Simpan Kit + .SRT</span>
        </button>

        <button
          onClick={() =>
            openExternalUrl(
              platform === "youtube"
                ? "https://studio.youtube.com/"
                : "https://www.linkedin.com/feed/?shareActive=true"
            )
          }
          className="col-span-2 keep-dark-btn py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-emerald-500/20"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>
            {platform === "youtube" ? "Buka YouTube Studio Upload" : "Buka LinkedIn Post Composer"}
          </span>
        </button>
      </div>

      {savedPath && (
        <button
          onClick={() => openInExplorer(savedPath)}
          className="w-full py-1.5 px-2.5 rounded-lg bg-[#0d1019] border border-emerald-500/35 text-[10px] text-emerald-300 flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          <span className="truncate">Buka Folder Publish Kit</span>
        </button>
      )}

      {message && (
        <div className="p-2 rounded-lg bg-sky-500/10 border border-sky-500/30 text-[11px] text-sky-200">
          {message}
        </div>
      )}
    </div>
  );
};
