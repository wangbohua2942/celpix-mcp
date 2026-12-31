/**
 * Celpix zero-dependency TypeScript sprite sheet engine (DOM-free, unit-tested with Vitest).
 */

export type PackLayout = "horizontal" | "grid" | "vertical";
export type FrameAlign = "center" | "bottom-center";
export type AtlasFormat = "hash" | "phaser" | "godot" | "unity" | "sparrow" | "css";

export interface OpaqueBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  empty: boolean;
}

export interface FrameSize {
  width: number;
  height: number;
  name?: string;
  bounds?: OpaqueBounds;
}

export interface PackedRect {
  index: number;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  drawX: number;
  drawY: number;
  srcW: number;
  srcH: number;
  cropX: number;
  cropY: number;
  cropW: number;
  cropH: number;
}

export interface PackPlan {
  sheetWidth: number;
  sheetHeight: number;
  cellWidth: number;
  cellHeight: number;
  cols: number;
  rows: number;
  padding: number;
  align?: FrameAlign;
  rects: PackedRect[];
}

export interface PackOptions {
  align?: FrameAlign;
  columns?: number;
}

/** Scan RGBA buffer and return the tight opaque content bounds (for content-based foot alignment). */
export function measureOpaqueBounds(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  alphaThreshold = 10
): OpaqueBounds {
  const safeW = Math.max(0, Math.round(width));
  const safeH = Math.max(0, Math.round(height));
  if (safeW === 0 || safeH === 0 || rgba.length < safeW * safeH * 4) {
    return { minX: 0, minY: 0, maxX: Math.max(0, safeW - 1), maxY: Math.max(0, safeH - 1), width: safeW, height: safeH, empty: true };
  }
  let minX = safeW;
  let minY = safeH;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < safeH; y++) {
    const rowOff = y * safeW;
    for (let x = 0; x < safeW; x++) {
      if (rgba[(rowOff + x) * 4 + 3] > alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) {
    return { minX: 0, minY: 0, maxX: safeW - 1, maxY: safeH - 1, width: safeW, height: safeH, empty: true };
  }
  return { minX, minY, maxX, maxY, width: maxX - minX + 1, height: maxY - minY + 1, empty: false };
}

/** Natural filename sort comparator (walk_2 sorts before walk_10). */
export function compareNatural(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

function dedupeFrameName(rawName: string, used: Set<string>): string {
  if (!used.has(rawName)) {
    used.add(rawName);
    return rawName;
  }
  const dot = rawName.lastIndexOf(".");
  const stem = dot > 0 ? rawName.slice(0, dot) : rawName;
  const ext = dot > 0 ? rawName.slice(dot) : "";
  let n = 2;
  let candidate = `${stem}_${n}${ext}`;
  while (used.has(candidate)) {
    n++;
    candidate = `${stem}_${n}${ext}`;
  }
  used.add(candidate);
  return candidate;
}

export function computePackLayout(
  frames: FrameSize[],
  layout: PackLayout,
  padding: number,
  options: PackOptions = {}
): PackPlan {
  const pad = Math.max(0, Math.round(padding));
  const align: FrameAlign = options.align ?? "center";
  const count = frames.length;
  if (count === 0) {
    return { sheetWidth: 0, sheetHeight: 0, cellWidth: 0, cellHeight: 0, cols: 0, rows: 0, padding: pad, rects: [] };
  }

  let cellWidth = 1;
  let cellHeight = 1;
  for (const f of frames) {
    if (f.width > cellWidth) cellWidth = Math.round(f.width);
    if (f.height > cellHeight) cellHeight = Math.round(f.height);
  }

  const customCols =
    options.columns && Number.isFinite(options.columns) && options.columns > 0
      ? Math.min(count, Math.max(1, Math.round(options.columns)))
      : null;
  const cols =
    layout === "horizontal"
      ? count
      : layout === "vertical"
      ? 1
      : customCols ?? Math.max(1, Math.ceil(Math.sqrt(count)));
  const rows = Math.max(1, Math.ceil(count / cols));

  const sheetWidth = cols * cellWidth + (cols - 1) * pad;
  const sheetHeight = rows * cellHeight + (rows - 1) * pad;

  const usedNames = new Set<string>();
  const rects: PackedRect[] = frames.map((f, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = col * (cellWidth + pad);
    const y = row * (cellHeight + pad);
    const srcW = Math.round(f.width);
    const srcH = Math.round(f.height);

    const hasContentBounds = align === "bottom-center" && Boolean(f.bounds && !f.bounds.empty);
    const cropX = hasContentBounds ? f.bounds!.minX : 0;
    const cropY = hasContentBounds ? f.bounds!.minY : 0;
    const cropW = hasContentBounds ? f.bounds!.width : srcW;
    const cropH = hasContentBounds ? f.bounds!.height : srcH;

    const drawX = x + Math.floor((cellWidth - cropW) / 2);
    const drawY = align === "bottom-center" ? y + (cellHeight - cropH) : y + Math.floor((cellHeight - cropH) / 2);
    const baseName = f.name || `frame_${String(index).padStart(2, "0")}.png`;
    const name = dedupeFrameName(baseName, usedNames);
    return { index, name, x, y, w: cellWidth, h: cellHeight, drawX, drawY, srcW, srcH, cropX, cropY, cropW, cropH };
  });

  return { sheetWidth, sheetHeight, cellWidth, cellHeight, cols, rows, padding: pad, align, rects };
}

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function generateAtlasMetadata(
  plan: PackPlan,
  format: AtlasFormat,
  fps: number,
  imageName = "celpix-spritesheet.png"
): { filename: string; mime: string; content: string } {
  const safeFps = Math.max(1, Math.min(60, Math.round(fps)));
  const durationMs = Math.round(1000 / safeFps);

  if (format === "css") {
    const count = plan.rects.length;
    const totalSec = count > 0 ? (count / safeFps).toFixed(2) : "0.50";
    const baseLines = [
      `/* Generated by Celpix (https://celpix.app) */`,
      `.celpix-sprite {`,
      `  width: ${plan.cellWidth}px;`,
      `  height: ${plan.cellHeight}px;`,
      `  background-image: url("${imageName}");`,
      `  background-repeat: no-repeat;`,
      `  background-position: 0px 0px;`,
      `  image-rendering: pixelated;`,
    ];

    if (count <= 1) {
      const css = [...baseLines, `}`].join("\n");
      return { filename: "celpix-sprite.css", mime: "text/css", content: css };
    }

    if (plan.rows === 1) {
      const endX = -count * (plan.cellWidth + plan.padding);
      const css = [
        ...baseLines,
        `  animation: celpix-play ${totalSec}s steps(${count}) infinite;`,
        `}`,
        `@keyframes celpix-play {`,
        `  from { background-position: 0px 0px; }`,
        `  to { background-position: ${endX}px 0px; }`,
        `}`,
      ].join("\n");
      return { filename: "celpix-sprite.css", mime: "text/css", content: css };
    }

    if (plan.cols === 1) {
      const endY = -count * (plan.cellHeight + plan.padding);
      const css = [
        ...baseLines,
        `  animation: celpix-play ${totalSec}s steps(${count}) infinite;`,
        `}`,
        `@keyframes celpix-play {`,
        `  from { background-position: 0px 0px; }`,
        `  to { background-position: 0px ${endY}px; }`,
        `}`,
      ].join("\n");
      return { filename: "celpix-sprite.css", mime: "text/css", content: css };
    }

    const formatPct = (idx: number): string => {
      const pct = (idx / count) * 100;
      return Number.isInteger(pct) ? `${pct}%` : `${Number(pct.toFixed(2))}%`;
    };
    const negPx = (v: number): string => `${v === 0 ? 0 : -v}px`;
    const keyframeLines = plan.rects.map(
      (r, idx) => `  ${formatPct(idx)} { background-position: ${negPx(r.x)} ${negPx(r.y)}; }`
    );
    const first = plan.rects[0];
    keyframeLines.push(`  100% { background-position: ${negPx(first.x)} ${negPx(first.y)}; }`);

    const css = [
      ...baseLines,
      `  animation: celpix-play ${totalSec}s steps(1, end) infinite;`,
      `}`,
      `@keyframes celpix-play {`,
      ...keyframeLines,
      `}`,
    ].join("\n");
    return { filename: "celpix-sprite.css", mime: "text/css", content: css };
  }

  if (format === "unity") {
    const pivotY = plan.align === "bottom-center" ? 0 : 0.5;
    const payload = {
      generator: "Celpix (https://celpix.app)",
      image: imageName,
      note: "For custom Unity Editor / AssetPostprocessor scripts; Unity Sprite Editor does not natively import JSON files.",
      textureImporter: {
        spriteMode: "Multiple",
        filterMode: "Point",
        pixelsPerUnit: plan.cellWidth || 32,
        sliceMode: "GridByCellSize",
        cellSize: { x: plan.cellWidth, y: plan.cellHeight },
        offset: { x: 0, y: 0 },
        padding: { x: plan.padding, y: plan.padding },
      },
      sprites: plan.rects.map((r) => ({
        name: r.name.replace(/\.[^.]+$/, ""),
        rect: {
          x: r.x,
          // Unity origin is bottom-left
          y: Math.max(0, plan.sheetHeight - r.y - r.h),
          width: r.w,
          height: r.h,
        },
        pivot: { x: 0.5, y: pivotY },
      })),
    };
    return { filename: "celpix-unity-slice.json", mime: "application/json", content: JSON.stringify(payload, null, 2) };
  }

  if (format === "godot") {
    const subLines = plan.rects.map(
      (r, idx) =>
        `[sub_resource type="AtlasTexture" id="AtlasTexture_${idx}"]\natlas = ExtResource("1_sheet")\nregion = Rect2(${r.x}, ${r.y}, ${r.w}, ${r.h})\nfilter_clip = true`
    );
    const frameEntries = plan.rects
      .map((_, idx) => `{\n"duration": 1.0,\n"texture": SubResource("AtlasTexture_${idx}")\n}`)
      .join(", ");
    const tres = [
      `[gd_resource type="SpriteFrames" load_steps=${plan.rects.length + 2} format=3]`,
      ``,
      `[ext_resource type="Texture2D" path="res://${imageName}" id="1_sheet"]`,
      ``,
      ...subLines,
      ``,
      `[resource]`,
      `animations = [{`,
      `"frames": [${frameEntries}],`,
      `"loop": true,`,
      `"name": &"default",`,
      `"speed": ${safeFps}.0`,
      `}]`,
    ].join("\n");
    return { filename: "celpix-frames.tres", mime: "text/plain", content: tres };
  }

  if (format === "sparrow") {
    const prefixCounts = new Map<string, number>();
    const lines = plan.rects.map((r) => {
      const basePrefix =
        r.name
          .replace(/\.[^.]+$/, "")
          .replace(/(?:[_-]\d+)+$/, "")
          .replace(/\d+$/, "")
          .replace(/[_-]+$/, "")
          .trim() || "sprite";
      const localIdx = prefixCounts.get(basePrefix) ?? 0;
      prefixCounts.set(basePrefix, localIdx + 1);
      const frameName = `${basePrefix}${String(localIdx).padStart(4, "0")}`;
      return `  <SubTexture name="${escapeXmlAttr(frameName)}" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" frameX="0" frameY="0" frameWidth="${r.w}" frameHeight="${r.h}" />`;
    });
    const xml = [
      `<?xml version="1.0" encoding="utf-8"?>`,
      `<!-- Generated by Celpix (https://celpix.app) -->`,
      `<TextureAtlas imagePath="${escapeXmlAttr(imageName)}">`,
      ...lines,
      `</TextureAtlas>`,
    ].join("\n");
    return { filename: "celpix-sparrow.xml", mime: "application/xml", content: xml };
  }

  if (format === "phaser") {
    const usedPhaser = new Set<string>();
    const payload = {
      textures: [
        {
          image: imageName,
          format: "RGBA8888",
          size: { w: plan.sheetWidth, h: plan.sheetHeight },
          scale: 1,
          frames: plan.rects.map((r) => ({
            filename: dedupeFrameName(r.name, usedPhaser),
            rotated: false,
            trimmed: false,
            sourceSize: { w: r.w, h: r.h },
            spriteSourceSize: { x: 0, y: 0, w: r.w, h: r.h },
            frame: { x: r.x, y: r.y, w: r.w, h: r.h },
          })),
        },
      ],
      meta: { app: "https://celpix.app", version: "1.0" },
    };
    return { filename: "celpix-phaser-atlas.json", mime: "application/json", content: JSON.stringify(payload, null, 2) };
  }

  // Default: TexturePacker / Aseprite compatible JSON Hash
  const usedHash = new Set<string>();
  const framesObj: Record<string, unknown> = {};
  for (const r of plan.rects) {
    const key = dedupeFrameName(r.name, usedHash);
    framesObj[key] = {
      frame: { x: r.x, y: r.y, w: r.w, h: r.h },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: r.w, h: r.h },
      sourceSize: { w: r.w, h: r.h },
      duration: durationMs,
    };
  }
  const payload = {
    frames: framesObj,
    meta: {
      app: "https://celpix.app",
      version: "1.0",
      image: imageName,
      format: "RGBA8888",
      size: { w: plan.sheetWidth, h: plan.sheetHeight },
      scale: "1",
    },
  };
  return { filename: "celpix-atlas.json", mime: "application/json", content: JSON.stringify(payload, null, 2) };
}

export interface SliceRect {
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export function computeGridSlices(
  sheetWidth: number,
  sheetHeight: number,
  cols: number,
  rows: number,
  startFrame = 1,
  endFrame?: number
): SliceRect[] {
  const c = Math.max(1, Math.round(cols));
  const r = Math.max(1, Math.round(rows));
  const cellW = Math.floor(sheetWidth / c);
  const cellH = Math.floor(sheetHeight / r);
  if (cellW <= 0 || cellH <= 0) return [];

  const total = c * r;
  const start = Math.max(1, Math.min(total, Math.round(startFrame)));
  const end = Math.max(start, Math.min(total, Math.round(endFrame ?? total)));

  const out: SliceRect[] = [];
  for (let i = start - 1; i < end; i++) {
    const col = i % c;
    const row = Math.floor(i / c);
    out.push({ index: i, x: col * cellW, y: row * cellH, w: cellW, h: cellH });
  }
  return out;
}

/** Guess a common uniform grid from aspect ratio (e.g. 960x240 -> 4x1). */
export function guessSpriteGrid(width: number, height: number): { cols: number; rows: number } {
  if (width <= 0 || height <= 0) return { cols: 1, rows: 1 };
  if (width > height) {
    const ratio = width / height;
    const rounded = Math.round(ratio);
    if (rounded >= 2 && rounded <= 32 && Math.abs(ratio - rounded) < 0.08) {
      return { cols: rounded, rows: 1 };
    }
  } else if (height > width) {
    const ratio = height / width;
    const rounded = Math.round(ratio);
    if (rounded >= 2 && rounded <= 32 && Math.abs(ratio - rounded) < 0.08) {
      return { cols: 1, rows: rounded };
    }
  }
  // Try clean divisors for common square sheets (e.g. 512x512 -> 4x4)
  for (const n of [4, 2, 3, 6, 8]) {
    if (width % n === 0 && height % n === 0 && width / n >= 16 && height / n >= 16) {
      return { cols: n, rows: n };
    }
  }
  return { cols: 1, rows: 1 };
}

/**
 * 4-neighbor BFS connected-component detector for transparent sprite sheets.
 * Filters noise via minPixels and returns row-major sorted bounding boxes.
 */
export function detectSpriteBounds(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  alphaThreshold = 10,
  minPixels = 16
): SliceRect[] {
  const total = width * height;
  if (total === 0 || rgba.length < total * 4) return [];

  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  const raw: { x: number; y: number; w: number; h: number; cy: number }[] = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const startIdx = y * width + x;
      if (visited[startIdx] || rgba[startIdx * 4 + 3] <= alphaThreshold) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = startIdx;
      visited[startIdx] = 1;

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let count = 0;

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % width;
        const cy = (cur - cx) / width;
        count++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        if (cx > 0) {
          const n = cur - 1;
          if (!visited[n] && rgba[n * 4 + 3] > alphaThreshold) {
            visited[n] = 1;
            queue[tail++] = n;
          }
        }
        if (cx + 1 < width) {
          const n = cur + 1;
          if (!visited[n] && rgba[n * 4 + 3] > alphaThreshold) {
            visited[n] = 1;
            queue[tail++] = n;
          }
        }
        if (cy > 0) {
          const n = cur - width;
          if (!visited[n] && rgba[n * 4 + 3] > alphaThreshold) {
            visited[n] = 1;
            queue[tail++] = n;
          }
        }
        if (cy + 1 < height) {
          const n = cur + width;
          if (!visited[n] && rgba[n * 4 + 3] > alphaThreshold) {
            visited[n] = 1;
            queue[tail++] = n;
          }
        }
      }

      if (count >= minPixels) {
        raw.push({ x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1, cy: (minY + maxY) / 2 });
      }
    }
  }

  // Row clustering with strict weak ordering (eliminates non-transitive sort comparator bugs)
  raw.sort((a, b) => a.y - b.y || a.x - b.x);
  const clusteredRows: { top: number; bottom: number; items: typeof raw }[] = [];
  for (const item of raw) {
    const itemBottom = item.y + item.h;
    const lastRow = clusteredRows[clusteredRows.length - 1];
    if (lastRow) {
      const overlap = Math.min(lastRow.bottom, itemBottom) - Math.max(lastRow.top, item.y);
      const minH = Math.min(lastRow.bottom - lastRow.top, item.h);
      if (overlap >= minH * 0.35) {
        lastRow.items.push(item);
        if (itemBottom > lastRow.bottom) lastRow.bottom = itemBottom;
        continue;
      }
    }
    clusteredRows.push({ top: item.y, bottom: itemBottom, items: [item] });
  }

  const ordered: typeof raw = [];
  for (const row of clusteredRows) {
    row.items.sort((a, b) => a.x - b.x || a.y - b.y);
    ordered.push(...row.items);
  }

  return ordered.map((r, index) => ({ index, x: r.x, y: r.y, w: r.w, h: r.h }));
}

/** Clear pixels within Euclidean RGB tolerance of keyRgb (returns a new Uint8ClampedArray). */
export function applyChromaKey(
  rgba: Uint8ClampedArray,
  keyRgb: [number, number, number],
  tolerance: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  const tolSq = Math.max(0, tolerance) * Math.max(0, tolerance) * 3;
  const [kr, kg, kb] = keyRgb;
  for (let i = 0; i < out.length; i += 4) {
    if (out[i + 3] === 0) continue;
    const dr = out[i] - kr;
    const dg = out[i + 1] - kg;
    const db = out[i + 2] - kb;
    if (dr * dr + dg * dg + db * db <= tolSq) {
      out[i] = 0;
      out[i + 1] = 0;
      out[i + 2] = 0;
      out[i + 3] = 0;
    }
  }
  return out;
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return [0, 0, 0];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  return (
    "#" +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
      .join("")
  );
}

/* ---------- Sparrow / Starling XML (FNF / HaxeFlixel) Parser ---------- */

export interface SparrowSubTexture {
  name: string;
  prefix: string;
  frameOrder?: number;
  x: number;
  y: number;
  width: number;
  height: number;
  frameX: number;
  frameY: number;
  frameWidth: number;
  frameHeight: number;
  rotated: boolean;
  flipX?: boolean;
  flipY?: boolean;
}

export interface SparrowAnimationGroup {
  prefix: string;
  frames: SparrowSubTexture[];
  canvasWidth: number;
  canvasHeight: number;
  originOffsetX?: number;
  originOffsetY?: number;
}

export interface SparrowParseResult {
  imagePath: string;
  totalSubTextures: number;
  animations: SparrowAnimationGroup[];
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function readXmlAttr(tag: string, name: string): string | undefined {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i");
  const m = tag.match(re);
  if (!m) return undefined;
  return decodeXmlEntities(m[1] ?? m[2] ?? "");
}

function extractSparrowPrefixAndOrder(name: string): { prefix: string; order: number } {
  const noExt = name.replace(/\.(?:png|webp|jpe?g)$/i, "");
  // Adobe Animate FNF convention: "BF idle dance instance 10000" -> prefix "BF idle dance instance 1", frame 0
  const instMatch = noExt.match(/^(.*?\binstance\s+\d+)(\d{4})$/i);
  if (instMatch) {
    return {
      prefix: instMatch[1].trim() || noExt,
      order: Number.parseInt(instMatch[2], 10),
    };
  }
  const numMatch = noExt.match(/^(.*?)(\d+)$/);
  if (numMatch && numMatch[1].trim().length > 0) {
    return {
      prefix: numMatch[1].trim(),
      order: Number.parseInt(numMatch[2], 10),
    };
  }
  return { prefix: noExt.trim() || name, order: 0 };
}

/** Parse Sparrow/Starling XML (DOM-free, strips comments, separates Animate instances, and sorts frames numerically). */
export function parseSparrowXml(xmlText: string): SparrowParseResult {
  const cleanXml = xmlText.replace(/<!--[\s\S]*?-->/g, "");
  const atlasMatch = cleanXml.match(/<TextureAtlas\b[^>]*>/i);
  const imagePath = atlasMatch ? readXmlAttr(atlasMatch[0], "imagePath") || "" : "";

  const subTags = cleanXml.match(/<SubTexture\b[^>]*\/?>/gi) || [];
  const groups = new Map<string, { item: SparrowSubTexture; seq: number }[]>();
  let validCount = 0;

  for (let seq = 0; seq < subTags.length; seq++) {
    const tag = subTags[seq];
    const name = readXmlAttr(tag, "name");
    if (!name) continue;
    const x = Number.parseInt(readXmlAttr(tag, "x") || "0", 10) || 0;
    const y = Number.parseInt(readXmlAttr(tag, "y") || "0", 10) || 0;
    const width = Number.parseInt(readXmlAttr(tag, "width") || "0", 10) || 0;
    const height = Number.parseInt(readXmlAttr(tag, "height") || "0", 10) || 0;
    if (width <= 0 || height <= 0) continue;

    const frameX = Number.parseInt(readXmlAttr(tag, "frameX") || "0", 10) || 0;
    const frameY = Number.parseInt(readXmlAttr(tag, "frameY") || "0", 10) || 0;
    const rotated = (readXmlAttr(tag, "rotated") || "").toLowerCase() === "true";
    const flipX = (readXmlAttr(tag, "flipX") || "").toLowerCase() === "true";
    const flipY = (readXmlAttr(tag, "flipY") || "").toLowerCase() === "true";
    const uprightW = rotated ? height : width;
    const uprightH = rotated ? width : height;
    const frameWidth = Number.parseInt(readXmlAttr(tag, "frameWidth") || String(uprightW), 10) || uprightW;
    const frameHeight = Number.parseInt(readXmlAttr(tag, "frameHeight") || String(uprightH), 10) || uprightH;

    const { prefix, order } = extractSparrowPrefixAndOrder(name);
    const item: SparrowSubTexture = {
      name,
      prefix,
      frameOrder: order,
      x,
      y,
      width,
      height,
      frameX,
      frameY,
      frameWidth,
      frameHeight,
      rotated,
      flipX,
      flipY,
    };
    const list = groups.get(prefix) || [];
    list.push({ item, seq });
    groups.set(prefix, list);
    validCount++;
  }

  const animations: SparrowAnimationGroup[] = [];
  for (const [prefix, entries] of groups.entries()) {
    // Stable numeric sort by frame index (fixes out-of-order TexturePacker Sparrow exports)
    entries.sort((a, b) => (a.item.frameOrder ?? 0) - (b.item.frameOrder ?? 0) || a.seq - b.seq);
    const frames = entries.map((e) => e.item);

    // Protect frames with positive frameX/frameY from clipping off left/top edges
    let minDrawX = 0;
    let minDrawY = 0;
    for (const f of frames) {
      if (-f.frameX < minDrawX) minDrawX = -f.frameX;
      if (-f.frameY < minDrawY) minDrawY = -f.frameY;
    }
    const originOffsetX = -minDrawX;
    const originOffsetY = -minDrawY;

    let canvasWidth = 1;
    let canvasHeight = 1;
    for (const f of frames) {
      const uprightW = f.rotated ? f.height : f.width;
      const uprightH = f.rotated ? f.width : f.height;
      const cw = Math.max(f.frameWidth + originOffsetX, -f.frameX + originOffsetX + uprightW);
      const ch = Math.max(f.frameHeight + originOffsetY, -f.frameY + originOffsetY + uprightH);
      if (cw > canvasWidth) canvasWidth = cw;
      if (ch > canvasHeight) canvasHeight = ch;
    }
    animations.push({ prefix, frames, canvasWidth, canvasHeight, originOffsetX, originOffsetY });
  }

  return { imagePath, totalSubTextures: validCount, animations };
}

export type LoopMode = "loop" | "ping-pong" | "once";

/** Build frame index sequence for loop, ping-pong, or once playback modes. */
export function buildPlaybackSequence(frameCount: number, mode: LoopMode): number[] {
  const n = Math.max(0, Math.floor(frameCount));
  if (n === 0) return [];
  if (n === 1) return [0];
  const forward = Array.from({ length: n }, (_, i) => i);
  if (mode === "ping-pong" && n >= 3) {
    const backward = Array.from({ length: n - 2 }, (_, i) => n - 2 - i);
    return [...forward, ...backward];
  }
  return forward;
}
