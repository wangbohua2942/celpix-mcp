import fs from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import {
  type AtlasFormat,
  type FrameAlign,
  type FrameSize,
  type PackLayout,
  applyChromaKey,
  computeGridSlices,
  computePackLayout,
  detectSpriteBounds,
  generateAtlasMetadata,
  guessSpriteGrid,
  hexToRgb,
  measureOpaqueBounds,
  parseSparrowXml,
} from "./sprite-engine.js";

function readPngFile(filePath: string): PNG {
  const abs = path.resolve(filePath);
  const buf = fs.readFileSync(abs);
  return PNG.sync.read(buf);
}

function writePngFile(filePath: string, png: PNG): string {
  const abs = path.resolve(filePath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, PNG.sync.write(png));
  return abs;
}

function writeTextFile(filePath: string, content: string): string {
  const abs = path.resolve(filePath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, "utf8");
  return abs;
}

function blitRegion(
  src: PNG,
  dst: PNG,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  dx: number,
  dy: number
): void {
  for (let row = 0; row < sh; row++) {
    const srcY = sy + row;
    const dstY = dy + row;
    if (srcY < 0 || srcY >= src.height || dstY < 0 || dstY >= dst.height) continue;
    for (let col = 0; col < sw; col++) {
      const srcX = sx + col;
      const dstX = dx + col;
      if (srcX < 0 || srcX >= src.width || dstX < 0 || dstX >= dst.width) continue;
      const si = (srcY * src.width + srcX) * 4;
      const di = (dstY * dst.width + dstX) * 4;
      dst.data[di] = src.data[si];
      dst.data[di + 1] = src.data[si + 1];
      dst.data[di + 2] = src.data[si + 2];
      dst.data[di + 3] = src.data[si + 3];
    }
  }
}

export function handleInspectSpriteSheet(filePath: string) {
  const abs = path.resolve(filePath);
  const png = readPngFile(abs);
  const guess = guessSpriteGrid(png.width, png.height);
  const totalPixels = png.width * png.height;
  let transparentPixels = 0;
  for (let i = 3; i < png.data.length; i += 4) {
    if (png.data[i] < 16) transparentPixels++;
  }
  const vramBytes = totalPixels * 4;
  const maxDim = Math.max(png.width, png.height);
  const webglStatus =
    maxDim <= 2048
      ? "mobile_webgl_safe (<=2048px)"
      : maxDim <= 4096
      ? "desktop_safe_mobile_caution (<=4096px)"
      : "exceeds_4096px_repack_to_grid_recommended";

  return {
    file: abs,
    width: png.width,
    height: png.height,
    guessedGrid: {
      cols: guess.cols,
      rows: guess.rows,
      cellWidth: Math.floor(png.width / guess.cols),
      cellHeight: Math.floor(png.height / guess.rows),
    },
    transparentPercent: totalPixels > 0 ? Number(((transparentPixels / totalPixels) * 100).toFixed(1)) : 0,
    estimatedRgbaVramKB: Math.round(vramBytes / 1024),
    gpuCompatibility: webglStatus,
  };
}

export interface PackInput {
  framePaths?: string[];
  frames?: FrameSize[];
  layout?: PackLayout;
  padding?: number;
  columns?: number;
  align?: FrameAlign;
  format?: AtlasFormat;
  fps?: number;
  imageName?: string;
  outputImagePath?: string;
  outputMetaPath?: string;
}

export function handlePackSpritesheet(input: PackInput) {
  const layout: PackLayout = input.layout ?? "horizontal";
  const padding = input.padding ?? 0;
  const align: FrameAlign = input.align ?? "bottom-center";
  const format: AtlasFormat = input.format ?? "phaser";
  const fps = input.fps ?? 8;

  const loadedPngs: PNG[] = [];
  let frameSizes: FrameSize[] = [];

  if (input.framePaths && input.framePaths.length > 0) {
    for (const fp of input.framePaths) {
      const png = readPngFile(fp);
      loadedPngs.push(png);
      const rgba = new Uint8ClampedArray(png.data.buffer, png.data.byteOffset, png.data.byteLength);
      frameSizes.push({
        width: png.width,
        height: png.height,
        name: path.basename(fp),
        bounds: measureOpaqueBounds(rgba, png.width, png.height),
      });
    }
  } else if (input.frames && input.frames.length > 0) {
    frameSizes = input.frames;
  } else {
    throw new Error("Provide either framePaths (local PNG files) or frames (width/height specs).");
  }

  const plan = computePackLayout(frameSizes, layout, padding, {
    align,
    columns: input.columns,
  });

  const imageName =
    input.imageName ?? (input.outputImagePath ? path.basename(input.outputImagePath) : "celpix-spritesheet.png");
  const meta = generateAtlasMetadata(plan, format, fps, imageName);

  let writtenImage: string | undefined;
  let writtenMeta: string | undefined;

  if (input.outputImagePath) {
    if (loadedPngs.length === 0) {
      throw new Error("outputImagePath requires framePaths pointing to real PNG files on disk.");
    }
    const sheet = new PNG({ width: plan.sheetWidth, height: plan.sheetHeight });
    sheet.data.fill(0);
    for (const rect of plan.rects) {
      const src = loadedPngs[rect.index];
      blitRegion(src, sheet, rect.cropX, rect.cropY, rect.cropW, rect.cropH, rect.drawX, rect.drawY);
    }
    writtenImage = writePngFile(input.outputImagePath, sheet);
  }

  if (input.outputMetaPath) {
    writtenMeta = writeTextFile(input.outputMetaPath, meta.content);
  }

  return {
    sheetWidth: plan.sheetWidth,
    sheetHeight: plan.sheetHeight,
    cellWidth: plan.cellWidth,
    cellHeight: plan.cellHeight,
    cols: plan.cols,
    rows: plan.rows,
    padding: plan.padding,
    align,
    frameCount: plan.rects.length,
    writtenImagePath: writtenImage,
    writtenMetadataPath: writtenMeta,
    metadataFilename: meta.filename,
    metadataMime: meta.mime,
    metadata: writtenMeta ? undefined : meta.content,
  };
}

export interface SliceInput {
  inputPath: string;
  mode?: "grid" | "auto";
  cols?: number;
  rows?: number;
  startFrame?: number;
  endFrame?: number;
  alphaThreshold?: number;
  minPixels?: number;
  chromaKeyHex?: string;
  tolerance?: number;
  outputDir?: string;
  prefix?: string;
}

export function handleSliceSpritesheet(input: SliceInput) {
  const png = readPngFile(input.inputPath);
  const mode = input.mode ?? "grid";

  let workingData: Uint8ClampedArray = new Uint8ClampedArray(
    png.data.buffer,
    png.data.byteOffset,
    png.data.byteLength
  );

  if (input.chromaKeyHex) {
    const rgb = hexToRgb(input.chromaKeyHex);
    workingData = applyChromaKey(workingData, rgb, input.tolerance ?? 28);
  }

  const slices =
    mode === "auto"
      ? detectSpriteBounds(workingData, png.width, png.height, input.alphaThreshold ?? 10, input.minPixels ?? 16)
      : (() => {
          const guess = guessSpriteGrid(png.width, png.height);
          const cols = input.cols ?? guess.cols;
          const rows = input.rows ?? guess.rows;
          return computeGridSlices(png.width, png.height, cols, rows, input.startFrame ?? 1, input.endFrame);
        })();

  const writtenFiles: string[] = [];
  if (input.outputDir) {
    const outDir = path.resolve(input.outputDir);
    fs.mkdirSync(outDir, { recursive: true });
    const srcWork = new PNG({ width: png.width, height: png.height });
    srcWork.data.set(workingData);

    const prefix = input.prefix ?? "frame";
    for (const s of slices) {
      const frame = new PNG({ width: s.w, height: s.h });
      frame.data.fill(0);
      blitRegion(srcWork, frame, s.x, s.y, s.w, s.h, 0, 0);
      const outPath = path.join(outDir, `${prefix}_${String(s.index).padStart(2, "0")}.png`);
      fs.writeFileSync(outPath, PNG.sync.write(frame));
      writtenFiles.push(outPath);
    }
  }

  return {
    sourceFile: path.resolve(input.inputPath),
    sourceSize: { width: png.width, height: png.height },
    mode,
    chromaKeyApplied: Boolean(input.chromaKeyHex),
    sliceCount: slices.length,
    slices,
    writtenFiles,
  };
}

export function handleParseSparrowXml(input: { xml?: string; xmlPath?: string }) {
  let xmlText = input.xml ?? "";
  if (!xmlText && input.xmlPath) {
    xmlText = fs.readFileSync(path.resolve(input.xmlPath), "utf8");
  }
  if (!xmlText.trim()) {
    throw new Error("Provide either xml (raw XML text) or xmlPath (path to Sparrow .xml file).");
  }
  const parsed = parseSparrowXml(xmlText);
  return {
    imagePath: parsed.imagePath,
    totalSubTextures: parsed.totalSubTextures,
    animationCount: parsed.animations.length,
    animations: parsed.animations.map((a) => ({
      prefix: a.prefix,
      frameCount: a.frames.length,
      canvasWidth: a.canvasWidth,
      canvasHeight: a.canvasHeight,
      hasTrimmedOffsets: a.frames.some((f) => f.frameX !== 0 || f.frameY !== 0),
      hasRotatedFrames: a.frames.some((f) => f.rotated),
      firstFrame: a.frames[0] ?? null,
    })),
  };
}

export interface ExportMetaInput {
  format: AtlasFormat;
  imageName?: string;
  fps?: number;
  // Option A: grid shorthand
  frameWidth?: number;
  frameHeight?: number;
  frameCount?: number;
  layout?: PackLayout;
  columns?: number;
  padding?: number;
  align?: FrameAlign;
  // Option B: explicit frames
  frames?: FrameSize[];
  outputPath?: string;
}

export function handleExportMetadata(input: ExportMetaInput) {
  let frames: FrameSize[] = [];
  if (input.frames && input.frames.length > 0) {
    frames = input.frames;
  } else if (input.frameWidth && input.frameHeight && input.frameCount) {
    frames = Array.from({ length: input.frameCount }, (_, i) => ({
      width: input.frameWidth!,
      height: input.frameHeight!,
      name: `frame_${String(i).padStart(2, "0")}.png`,
    }));
  } else {
    throw new Error("Provide either frames[] or (frameWidth, frameHeight, frameCount).");
  }

  const plan = computePackLayout(frames, input.layout ?? "horizontal", input.padding ?? 0, {
    align: input.align ?? "bottom-center",
    columns: input.columns,
  });

  const meta = generateAtlasMetadata(
    plan,
    input.format,
    input.fps ?? 8,
    input.imageName ?? "celpix-spritesheet.png"
  );

  const writtenPath = input.outputPath ? writeTextFile(input.outputPath, meta.content) : undefined;

  return {
    format: input.format,
    filename: meta.filename,
    mime: meta.mime,
    sheetWidth: plan.sheetWidth,
    sheetHeight: plan.sheetHeight,
    cellWidth: plan.cellWidth,
    cellHeight: plan.cellHeight,
    writtenPath,
    content: meta.content,
  };
}
