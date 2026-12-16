/**
 * Non-destructive CUT / SPEED regions + media placement helpers.
 *
 * IMPORTANT: this module is intentionally dependency-free (type-only imports) so it can be
 * unit-tested directly with `node --test` (see tests/regions.test.mjs).
 *
 * Model
 *  - Regions live on the *timeline* (the arrangement of clips). Source media and clips are NEVER modified.
 *  - Cut region  : the part of the timeline is skipped in preview and removed from the export.
 *  - Speed region: the part of the timeline plays at N× in preview and is exported at N×.
 *  - Removing a region instantly restores the original (that is what makes it non-destructive).
 */
import type { Clip, CutRegion, MediaAsset, Project, SpeedRegion, Track } from "../types";

export const MIN_REGION_SEC = 0.1;
export const SPEED_PRESETS = [0.25, 0.5, 0.75, 1.5, 2, 3, 4, 8];

const EPS = 1e-6;

export function clipDur(c: Pick<Clip, "sourceStart" | "sourceEnd" | "speed">): number {
  const spd = c.speed <= 0.05 ? 1 : c.speed;
  return Math.max(0.05, c.sourceEnd - c.sourceStart) / spd;
}

export function clipEnd(c: Pick<Clip, "startTime" | "sourceStart" | "sourceEnd" | "speed">): number {
  return c.startTime + clipDur(c);
}

/** Sort + merge overlapping / touching cut regions. */
export function mergeCuts(cuts: CutRegion[]): CutRegion[] {
  const sorted = cuts
    .filter((c) => c.end - c.start >= MIN_REGION_SEC - EPS)
    .map((c) => ({ ...c }))
    .sort((a, b) => a.start - b.start);
  const out: CutRegion[] = [];
  for (const c of sorted) {
    const last = out[out.length - 1];
    if (last && c.start <= last.end + EPS) {
      last.end = Math.max(last.end, c.end);
    } else {
      out.push(c);
    }
  }
  return out;
}

export function findCutAt(t: number, cuts: CutRegion[]): CutRegion | null {
  for (const c of cuts) {
    if (t >= c.start - EPS && t < c.end - EPS) return c;
  }
  return null;
}

/** Playback speed multiplier of the region covering `t` (1 when none). Latest-starting region wins on overlap. */
export function speedAt(t: number, speeds: SpeedRegion[]): number {
  let best: SpeedRegion | null = null;
  for (const s of speeds) {
    if (t >= s.start - EPS && t < s.end - EPS) {
      if (!best || s.start >= best.start) best = s;
    }
  }
  return best ? clampSpeed(best.speed) : 1;
}

export function clampSpeed(v: number): number {
  if (!Number.isFinite(v) || v <= 0) return 1;
  return Math.max(0.1, Math.min(16, v));
}

export interface Segment {
  a: number; // timeline start
  b: number; // timeline end
  cut: boolean;
  speed: number;
  outStart: number; // output time where this segment starts
}

/** Splits [0, total] at every region boundary. */
export function buildSegments(total: number, cutsIn: CutRegion[], speeds: SpeedRegion[]): Segment[] {
  const cuts = mergeCuts(cutsIn);
  const bounds = new Set<number>([0, Math.max(0, total)]);
  for (const c of cuts) {
    bounds.add(Math.max(0, Math.min(total, c.start)));
    bounds.add(Math.max(0, Math.min(total, c.end)));
  }
  for (const s of speeds) {
    bounds.add(Math.max(0, Math.min(total, s.start)));
    bounds.add(Math.max(0, Math.min(total, s.end)));
  }
  const pts = [...bounds].sort((x, y) => x - y);
  const out: Segment[] = [];
  let outCursor = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (b - a <= EPS) continue;
    const mid = (a + b) / 2;
    const cut = findCutAt(mid, cuts) !== null;
    const speed = cut ? 1 : speedAt(mid, speeds);
    out.push({ a, b, cut, speed, outStart: outCursor });
    if (!cut) outCursor += (b - a) / speed;
  }
  return out;
}

/** Maps a timeline time to the exported (output) time. Times inside a cut collapse onto the cut start. */
export function timelineToOutput(t: number, total: number, cuts: CutRegion[], speeds: SpeedRegion[]): number {
  const segs = buildSegments(Math.max(total, t), cuts, speeds);
  let acc = 0;
  for (const s of segs) {
    if (t >= s.b - EPS) {
      if (!s.cut) acc += (s.b - s.a) / s.speed;
      continue;
    }
    if (t > s.a && !s.cut) acc += (t - s.a) / s.speed;
    break;
  }
  return acc;
}

export function outputDuration(total: number, cuts: CutRegion[], speeds: SpeedRegion[]): number {
  return timelineToOutput(total, total, cuts, speeds);
}

export function projectTimelineEnd(project: Pick<Project, "clips">): number {
  return project.clips.reduce((m, c) => Math.max(m, clipEnd(c)), 0);
}

export function hasRegions(project: Pick<Project, "cutRegions" | "speedRegions">): boolean {
  return (project.cutRegions?.length ?? 0) > 0 || (project.speedRegions?.length ?? 0) > 0;
}

const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/**
 * Produces a *derived* project in which every cut/speed region is applied to the clips.
 * The original project is untouched; this is only used to feed the exporter.
 */
export function bakeRegions(project: Project): Project {
  const cuts = mergeCuts(project.cutRegions ?? []);
  const speeds = project.speedRegions ?? [];
  if (cuts.length === 0 && speeds.length === 0) return project;

  const total = projectTimelineEnd(project);
  const segs = buildSegments(total, cuts, speeds);
  const map = (t: number) => timelineToOutput(t, total, cuts, speeds);

  const clips: Clip[] = [];
  for (const c of project.clips) {
    const cs = c.startTime;
    const ce = clipEnd(c);

    if (c.kind === "zoom" || c.kind === "overlay") {
      const ns = map(cs);
      const ne = map(ce);
      if (ne - ns < 0.05) continue;
      clips.push({ ...c, startTime: ns, sourceStart: 0, sourceEnd: ne - ns, speed: 1 });
      continue;
    }

    const spd = c.speed <= 0.05 ? 1 : c.speed;
    const pieces: Clip[] = [];
    for (const s of segs) {
      if (s.cut) continue;
      const a = Math.max(cs, s.a);
      const b = Math.min(ce, s.b);
      if (b - a < 0.04) continue;
      const srcA = c.sourceStart + (a - cs) * spd;
      const srcB = c.sourceStart + (b - cs) * spd;
      const outA = s.outStart + (a - s.a) / s.speed;
      const last = pieces[pieces.length - 1];
      const newSpeed = spd * s.speed;
      // merge with previous piece when continuous (same speed + contiguous source)
      if (
        last &&
        Math.abs(last.speed - newSpeed) < 1e-6 &&
        Math.abs(last.sourceEnd - srcA) < 1e-4 &&
        Math.abs(clipEnd(last) - outA) < 1e-4
      ) {
        last.sourceEnd = srcB;
        continue;
      }
      pieces.push({
        ...c,
        id: pieces.length === 0 ? c.id : uid(),
        startTime: outA,
        sourceStart: srcA,
        sourceEnd: srcB,
        speed: newSpeed,
        zoomKeyframes: pieces.length === 0 ? c.zoomKeyframes : [],
      });
    }
    clips.push(...pieces);
  }

  return {
    ...project,
    clips,
    markers: project.markers.map((m) => ({ ...m, time: map(m.time) })),
    cutRegions: [],
    speedRegions: [],
  };
}

// ---------------------------------------------------------------------------
// Media placement helpers (which timeline lane may hold which media)
// ---------------------------------------------------------------------------

export type AssetKind = MediaAsset["kind"];

export function trackAccepts(trackKind: Track["kind"], assetKind: AssetKind): boolean {
  if (assetKind === "audio") return trackKind === "sfx" || trackKind === "bgm" || trackKind === "audio";
  // video + image
  return trackKind === "video" || trackKind === "broll";
}

export function clipKindForTrack(trackKind: Track["kind"], assetKind: AssetKind): Clip["kind"] {
  if (trackKind === "broll") return "broll";
  if (trackKind === "sfx") return "sfx";
  if (trackKind === "bgm") return "bgm";
  if (trackKind === "audio") return "audio";
  if (trackKind === "video") return assetKind === "audio" ? "bgm" : "video";
  return "video";
}

/** Can an existing clip be moved onto `track`? */
export function clipCanLiveOn(clip: Pick<Clip, "kind">, track: Pick<Track, "kind">): boolean {
  switch (clip.kind) {
    case "video":
    case "broll":
      return track.kind === "video" || track.kind === "broll";
    case "sfx":
    case "bgm":
    case "audio":
      return track.kind === "sfx" || track.kind === "bgm" || track.kind === "audio";
    case "zoom":
      return track.kind === "zoom";
    case "overlay":
      return track.kind === "overlay";
    default:
      return false;
  }
}

export function isRangeFree(
  clips: Clip[],
  trackId: string,
  start: number,
  duration: number,
  ignoreClipId?: string
): boolean {
  const end = start + duration;
  return !clips.some(
    (c) => c.trackId === trackId && c.id !== ignoreClipId && c.startTime < end - 1e-3 && clipEnd(c) > start + 1e-3
  );
}

/** Smart default lane: V1 first, then V2 for video; SFX for short audio, BGM for long audio. */
export function pickDefaultTrack(
  asset: Pick<MediaAsset, "kind" | "duration">,
  project: Pick<Project, "clips" | "tracks">,
  atTime: number
): string {
  const has = (id: string) => project.tracks.some((t) => t.id === id);
  if (asset.kind === "audio") {
    if (asset.duration <= 12 && has("track-sfx")) return "track-sfx";
    return has("track-bgm") ? "track-bgm" : "track-sfx";
  }
  const dur = Math.max(0.5, asset.duration || 3);
  if (has("track-video") && isRangeFree(project.clips, "track-video", atTime, dur)) return "track-video";
  if (has("track-broll")) return "track-broll";
  return "track-video";
}

/** First free start >= `from` on a lane for a clip of `duration`. */
export function nextFreeStart(clips: Clip[], trackId: string, from: number, duration: number): number {
  let t = Math.max(0, from);
  const lane = clips.filter((c) => c.trackId === trackId).sort((a, b) => a.startTime - b.startTime);
  for (const c of lane) {
    if (c.startTime < t + duration - 1e-3 && clipEnd(c) > t + 1e-3) {
      t = clipEnd(c);
    }
  }
  return t;
}
