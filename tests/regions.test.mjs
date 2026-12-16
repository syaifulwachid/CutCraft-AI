// Run: node --test tests/regions.test.mjs   (Node >= 22.18 strips TS types natively)
import test from "node:test";
import assert from "node:assert/strict";
import {
  bakeRegions,
  buildSegments,
  clipCanLiveOn,
  findCutAt,
  mergeCuts,
  nextFreeStart,
  outputDuration,
  pickDefaultTrack,
  speedAt,
  timelineToOutput,
  trackAccepts,
} from "../src/lib/regions.ts";

const mkClip = (o = {}) => ({
  id: "c1", assetId: "a1", name: "clip", trackId: "track-video", kind: "video",
  startTime: 0, sourceStart: 0, sourceEnd: 10, volume: 1, muted: false, speed: 1, opacity: 1,
  rotoscopeEnabled: false, gazeCorrectionEnabled: false, overlayText: null, overlaySubtitle: null,
  overlayStyle: null, overlayPosition: null, color: "#fff", zoomKeyframes: [], ...o,
});
const mkProject = (o = {}) => ({
  id: "p", name: "t", width: 1920, height: 1080, fps: 30, assets: [],
  tracks: [
    { id: "track-zoom", kind: "zoom" }, { id: "track-overlay", kind: "overlay" },
    { id: "track-broll", kind: "broll" }, { id: "track-video", kind: "video" },
    { id: "track-sfx", kind: "sfx" }, { id: "track-bgm", kind: "bgm" },
  ],
  clips: [mkClip()], markers: [], storyboard: [], cutRegions: [], speedRegions: [], ...o,
});

test("mergeCuts merges overlaps and drops tiny regions", () => {
  const r = mergeCuts([
    { id: "a", start: 5, end: 7 }, { id: "b", start: 1, end: 2 },
    { id: "c", start: 1.5, end: 3 }, { id: "tiny", start: 9, end: 9.01 },
  ]);
  assert.deepEqual(r.map((x) => [x.start, x.end]), [[1, 3], [5, 7]]);
});

test("findCutAt / speedAt", () => {
  assert.equal(findCutAt(2, [{ id: "a", start: 1, end: 3 }])?.id, "a");
  assert.equal(findCutAt(3, [{ id: "a", start: 1, end: 3 }]), null);
  assert.equal(speedAt(1, [{ id: "s", start: 0, end: 2, speed: 2 }]), 2);
  assert.equal(speedAt(5, [{ id: "s", start: 0, end: 2, speed: 2 }]), 1);
});

test("output duration with cut + speed", () => {
  // 10s timeline, cut 2..4 (-2s), 6..8 at 2x (-1s)  => 7s
  const d = outputDuration(10, [{ id: "c", start: 2, end: 4 }], [{ id: "s", start: 6, end: 8, speed: 2 }]);
  assert.ok(Math.abs(d - 7) < 1e-6, `got ${d}`);
  assert.ok(Math.abs(timelineToOutput(5, 10, [{ id: "c", start: 2, end: 4 }], []) - 3) < 1e-6);
});

test("segments cover the whole timeline", () => {
  const segs = buildSegments(10, [{ id: "c", start: 2, end: 4 }], [{ id: "s", start: 3, end: 6, speed: 2 }]);
  assert.equal(segs[0].a, 0);
  assert.equal(segs[segs.length - 1].b, 10);
});

test("bakeRegions is non-destructive and splits clip around a cut", () => {
  const p = mkProject({ cutRegions: [{ id: "c", start: 2, end: 4 }] });
  const before = JSON.stringify(p);
  const baked = bakeRegions(p);
  assert.equal(JSON.stringify(p), before, "original project must not be mutated");
  const v = baked.clips.filter((c) => c.kind === "video").sort((a, b) => a.startTime - b.startTime);
  assert.equal(v.length, 2);
  assert.deepEqual([v[0].sourceStart, v[0].sourceEnd, v[0].startTime], [0, 2, 0]);
  assert.deepEqual([v[1].sourceStart, v[1].sourceEnd, v[1].startTime], [4, 10, 2]);
});

test("bakeRegions applies speed region by multiplying clip speed", () => {
  const p = mkProject({ speedRegions: [{ id: "s", start: 2, end: 6, speed: 2 }] });
  const baked = bakeRegions(p);
  const v = baked.clips.sort((a, b) => a.startTime - b.startTime);
  assert.equal(v.length, 3);
  assert.equal(v[1].speed, 2);
  assert.deepEqual([v[1].sourceStart, v[1].sourceEnd], [2, 6]);
  assert.ok(Math.abs(v[1].startTime - 2) < 1e-6);
  assert.ok(Math.abs(v[2].startTime - 4) < 1e-6, "clip after the 2x region starts 2s earlier");
});

test("bakeRegions remaps overlays / zoom and drops those fully inside a cut", () => {
  const p = mkProject({
    cutRegions: [{ id: "c", start: 2, end: 4 }],
    clips: [
      mkClip(),
      mkClip({ id: "z1", kind: "zoom", trackId: "track-zoom", assetId: null, startTime: 5, sourceEnd: 2 }),
      mkClip({ id: "o1", kind: "overlay", trackId: "track-overlay", assetId: null, startTime: 2.5, sourceEnd: 1 }),
    ],
  });
  const baked = bakeRegions(p);
  const z = baked.clips.find((c) => c.id === "z1");
  assert.ok(Math.abs(z.startTime - 3) < 1e-6);
  assert.equal(baked.clips.find((c) => c.id === "o1"), undefined);
});

test("bakeRegions with a clip that has its own speed keeps source mapping", () => {
  const p = mkProject({
    clips: [mkClip({ speed: 2, sourceEnd: 10 })], // occupies 5s on timeline
    cutRegions: [{ id: "c", start: 1, end: 2 }],
  });
  const v = bakeRegions(p).clips.sort((a, b) => a.startTime - b.startTime);
  assert.equal(v.length, 2);
  assert.deepEqual([v[0].sourceStart, v[0].sourceEnd], [0, 2]);
  assert.deepEqual([v[1].sourceStart, v[1].sourceEnd], [4, 10]);
  assert.equal(v[1].speed, 2);
});

test("placement rules", () => {
  assert.ok(trackAccepts("video", "video"));
  assert.ok(trackAccepts("broll", "image"));
  assert.ok(!trackAccepts("zoom", "video"));
  assert.ok(!trackAccepts("sfx", "video"));
  assert.ok(trackAccepts("bgm", "audio"));
  assert.ok(clipCanLiveOn({ kind: "broll" }, { kind: "video" }));
  assert.ok(!clipCanLiveOn({ kind: "zoom" }, { kind: "video" }));
});

test("pickDefaultTrack: V1 first, then V2; audio by length", () => {
  const empty = mkProject({ clips: [] });
  assert.equal(pickDefaultTrack({ kind: "video", duration: 5 }, empty, 0), "track-video");
  const busy = mkProject();
  assert.equal(pickDefaultTrack({ kind: "video", duration: 5 }, busy, 0), "track-broll");
  assert.equal(pickDefaultTrack({ kind: "audio", duration: 3 }, busy, 0), "track-sfx");
  assert.equal(pickDefaultTrack({ kind: "audio", duration: 90 }, busy, 0), "track-bgm");
  assert.equal(nextFreeStart(busy.clips, "track-video", 0, 3), 10);
});
