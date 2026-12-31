import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import {
  handleExportMetadata,
  handleInspectSpriteSheet,
  handlePackSpritesheet,
  handleParseSparrowXml,
  handleSliceSpritesheet,
} from "./handlers.js";

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "celpix-mcp-test-"));
}

function createSolidFrame(width: number, height: number, r: number, g: number, b: number, a = 255): PNG {
  const png = new PNG({ width, height });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = r;
    png.data[i + 1] = g;
    png.data[i + 2] = b;
    png.data[i + 3] = a;
  }
  return png;
}

describe("celpix-mcp handlers", () => {
  it("packs PNG frames with foot alignment and writes PNG + Godot .tres", () => {
    const dir = makeTempDir();
    const f1 = path.join(dir, "walk_0.png");
    const f2 = path.join(dir, "walk_1.png");
    fs.writeFileSync(f1, PNG.sync.write(createSolidFrame(16, 20, 45, 212, 191)));
    fs.writeFileSync(f2, PNG.sync.write(createSolidFrame(20, 24, 245, 183, 66)));

    const outImg = path.join(dir, "sheet.png");
    const outMeta = path.join(dir, "sheet.tres");
    const res = handlePackSpritesheet({
      framePaths: [f1, f2],
      layout: "horizontal",
      padding: 2,
      align: "bottom-center",
      format: "godot",
      fps: 10,
      outputImagePath: outImg,
      outputMetaPath: outMeta,
    });

    expect(res.sheetWidth).toBe(42); // 20 + 2 + 20
    expect(res.sheetHeight).toBe(24);
    expect(fs.existsSync(outImg)).toBe(true);
    expect(fs.readFileSync(outMeta, "utf8")).toContain('type="SpriteFrames"');
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("inspects and slices a horizontal sprite strip into single PNGs", () => {
    const dir = makeTempDir();
    const strip = new PNG({ width: 64, height: 16 });
    strip.data.fill(0);
    // 4 frames 16x16 with transparent margin around colored center
    for (let f = 0; f < 4; f++) {
      for (let y = 3; y < 13; y++) {
        for (let x = f * 16 + 3; x < f * 16 + 13; x++) {
          const i = (y * 64 + x) * 4;
          strip.data[i] = 255;
          strip.data[i + 1] = 100;
          strip.data[i + 2] = 50;
          strip.data[i + 3] = 255;
        }
      }
    }
    const stripPath = path.join(dir, "hero-strip.png");
    fs.writeFileSync(stripPath, PNG.sync.write(strip));

    const info = handleInspectSpriteSheet(stripPath);
    expect(info.guessedGrid.cols).toBe(4);
    expect(info.guessedGrid.rows).toBe(1);
    expect(info.gpuCompatibility).toContain("mobile_webgl_safe");

    const slicedAuto = handleSliceSpritesheet({
      inputPath: stripPath,
      mode: "auto",
      outputDir: path.join(dir, "out_auto"),
    });
    expect(slicedAuto.sliceCount).toBe(4);
    expect(slicedAuto.writtenFiles.length).toBe(4);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("parses Sparrow XML and reports trimmed offsets", () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<TextureAtlas imagePath="bf.png">
  <SubTexture name="BF idle0000" x="0" y="0" width="80" height="90" frameX="-4" frameY="-2" frameWidth="90" frameHeight="96" />
  <SubTexture name="BF idle0001" x="80" y="0" width="80" height="90" rotated="true" />
</TextureAtlas>`;
    const res = handleParseSparrowXml({ xml });
    expect(res.imagePath).toBe("bf.png");
    expect(res.totalSubTextures).toBe(2);
    expect(res.animations[0].prefix).toBe("BF idle");
    expect(res.animations[0].hasTrimmedOffsets).toBe(true);
    expect(res.animations[0].hasRotatedFrames).toBe(true);
  });

  it("exports Unity bottom-left JSON and Phaser 3 atlas metadata", () => {
    const unity = handleExportMetadata({
      format: "unity",
      frameWidth: 32,
      frameHeight: 32,
      frameCount: 4,
      layout: "grid",
      columns: 2,
      padding: 2,
    });
    expect(unity.filename).toBe("celpix-unity-slice.json");
    const parsed = JSON.parse(unity.content);
    expect(parsed.sprites[0].rect.y).toBe(34); // bottom-left row 0 of 2 rows (height 66)

    const phaser = handleExportMetadata({
      format: "phaser",
      frameWidth: 32,
      frameHeight: 32,
      frameCount: 4,
    });
    expect(phaser.content).toContain('"textures"');
  });

  it("exports accurate CSS animations across horizontal+gap, vertical+gap, and grid layouts", () => {
    const hCss = handleExportMetadata({
      format: "css",
      frameWidth: 64,
      frameHeight: 64,
      frameCount: 4,
      layout: "horizontal",
      padding: 4,
      fps: 8,
    });
    expect(hCss.content).toContain("steps(4)");
    expect(hCss.content).toContain("to { background-position: -272px 0px; }");

    const vCss = handleExportMetadata({
      format: "css",
      frameWidth: 64,
      frameHeight: 64,
      frameCount: 4,
      layout: "vertical",
      padding: 4,
      fps: 8,
    });
    expect(vCss.content).toContain("steps(4)");
    expect(vCss.content).toContain("to { background-position: 0px -272px; }");

    const gCss = handleExportMetadata({
      format: "css",
      frameWidth: 64,
      frameHeight: 64,
      frameCount: 4,
      layout: "grid",
      columns: 2,
      padding: 4,
      fps: 8,
    });
    expect(gCss.content).toContain("steps(1, end)");
    expect(gCss.content).toContain("25% { background-position: -68px 0px; }");
    expect(gCss.content).toContain("50% { background-position: 0px -68px; }");
    expect(gCss.content).toContain("75% { background-position: -68px -68px; }");
  });
});
