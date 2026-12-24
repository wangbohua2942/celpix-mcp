#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  handleExportMetadata,
  handleInspectSpriteSheet,
  handlePackSpritesheet,
  handleParseSparrowXml,
  handleSliceSpritesheet,
} from "./handlers.js";

const server = new McpServer({
  name: "celpix-mcp",
  version: "0.1.0",
});

const frameSizeSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  name: z.string().optional(),
});

const formatSchema = z.enum(["hash", "phaser", "godot", "unity", "sparrow", "css"]);
const layoutSchema = z.enum(["horizontal", "grid", "vertical"]);
const alignSchema = z.enum(["center", "bottom-center"]);

function okJson(payload: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
  };
}

function errText(err: unknown) {
  return {
    isError: true,
    content: [{ type: "text" as const, text: err instanceof Error ? err.message : String(err) }],
  };
}

server.tool(
  "inspect_sprite_sheet",
  "Inspect a local PNG sprite sheet: dimensions, guessed grid (cols x rows), transparency %, RGBA VRAM footprint, and WebGL 2048/4096 compatibility.",
  {
    filePath: z.string().describe("Path to a local PNG sprite sheet."),
  },
  async ({ filePath }) => {
    try {
      return okJson(handleInspectSpriteSheet(filePath));
    } catch (e) {
      return errText(e);
    }
  }
);

server.tool(
  "pack_spritesheet",
  "Pack PNG frames into a uniform sprite sheet with optional padding and bottom-center foot alignment, plus engine metadata (Godot 4, Unity, Phaser 3, JSON Hash, Sparrow XML, CSS). Works on real PNG files on disk or dry-run frame dimensions.",
  {
    framePaths: z.array(z.string()).optional().describe("Local PNG frame file paths in playback order."),
    frames: z.array(frameSizeSchema).optional().describe("Dry-run frame specs if not reading PNG files."),
    layout: layoutSchema.optional().default("horizontal"),
    padding: z.number().int().min(0).max(64).optional().default(0),
    columns: z.number().int().positive().optional(),
    align: alignSchema.optional().default("bottom-center"),
    format: formatSchema.optional().default("phaser"),
    fps: z.number().int().min(1).max(60).optional().default(8),
    imageName: z.string().optional(),
    outputImagePath: z.string().optional().describe("If set (with framePaths), writes packed PNG here."),
    outputMetaPath: z.string().optional().describe("If set, writes metadata file here."),
  },
  async (args) => {
    try {
      return okJson(handlePackSpritesheet(args));
    } catch (e) {
      return errText(e);
    }
  }
);

server.tool(
  "slice_spritesheet",
  "Slice a local PNG sprite sheet into individual frames using either a uniform grid (cols x rows) or 4-neighbor BFS automatic transparent bounding-box detection. Optional chroma-key removal.",
  {
    inputPath: z.string().describe("Path to input PNG sprite sheet."),
    mode: z.enum(["grid", "auto"]).optional().default("grid"),
    cols: z.number().int().positive().optional(),
    rows: z.number().int().positive().optional(),
    startFrame: z.number().int().positive().optional(),
    endFrame: z.number().int().positive().optional(),
    alphaThreshold: z.number().int().min(0).max(255).optional().default(10),
    minPixels: z.number().int().positive().optional().default(16),
    chromaKeyHex: z.string().optional().describe("Optional solid background color to remove, e.g. #00ff00."),
    tolerance: z.number().min(0).max(255).optional().default(28),
    outputDir: z.string().optional().describe("If set, saves sliced PNG frames to this directory."),
    prefix: z.string().optional().default("frame"),
  },
  async (args) => {
    try {
      return okJson(handleSliceSpritesheet(args));
    } catch (e) {
      return errText(e);
    }
  }
);

server.tool(
  "parse_sparrow_xml",
  "Parse an FNF / HaxeFlixel Sparrow or Starling TextureAtlas XML (raw string or file path). Returns animation prefixes, frame counts, canvas sizes, trim offsets (frameX/frameY), and rotation flags.",
  {
    xml: z.string().optional().describe("Raw Sparrow XML content."),
    xmlPath: z.string().optional().describe("Path to a local Sparrow .xml file."),
  },
  async (args) => {
    try {
      return okJson(handleParseSparrowXml(args));
    } catch (e) {
      return errText(e);
    }
  }
);

server.tool(
  "export_godot_tres",
  "Generate a ready-to-drop Godot 4 SpriteFrames (.tres) resource for AnimatedSprite2D.",
  {
    frameWidth: z.number().int().positive().optional(),
    frameHeight: z.number().int().positive().optional(),
    frameCount: z.number().int().positive().optional(),
    frames: z.array(frameSizeSchema).optional(),
    layout: layoutSchema.optional().default("horizontal"),
    columns: z.number().int().positive().optional(),
    padding: z.number().int().min(0).max(64).optional().default(0),
    align: alignSchema.optional().default("bottom-center"),
    fps: z.number().int().min(1).max(60).optional().default(8),
    imageName: z.string().optional().default("celpix-spritesheet.png"),
    outputPath: z.string().optional(),
  },
  async (args) => {
    try {
      return okJson(handleExportMetadata({ ...args, format: "godot" }));
    } catch (e) {
      return errText(e);
    }
  }
);

server.tool(
  "export_phaser_json",
  "Generate Phaser 3 multi-atlas JSON metadata for this.load.atlas().",
  {
    frameWidth: z.number().int().positive().optional(),
    frameHeight: z.number().int().positive().optional(),
    frameCount: z.number().int().positive().optional(),
    frames: z.array(frameSizeSchema).optional(),
    layout: layoutSchema.optional().default("horizontal"),
    columns: z.number().int().positive().optional(),
    padding: z.number().int().min(0).max(64).optional().default(0),
    align: alignSchema.optional().default("bottom-center"),
    fps: z.number().int().min(1).max(60).optional().default(8),
    imageName: z.string().optional().default("celpix-spritesheet.png"),
    outputPath: z.string().optional(),
  },
  async (args) => {
    try {
      return okJson(handleExportMetadata({ ...args, format: "phaser" }));
    } catch (e) {
      return errText(e);
    }
  }
);

server.tool(
  "export_atlas_metadata",
  "Export sprite sheet metadata in any of the 6 Celpix formats: hash (Aseprite/PixiJS), phaser, godot (.tres), unity (bottom-left JSON), sparrow (FNF XML), or css (steps()).",
  {
    format: formatSchema,
    frameWidth: z.number().int().positive().optional(),
    frameHeight: z.number().int().positive().optional(),
    frameCount: z.number().int().positive().optional(),
    frames: z.array(frameSizeSchema).optional(),
    layout: layoutSchema.optional().default("horizontal"),
    columns: z.number().int().positive().optional(),
    padding: z.number().int().min(0).max(64).optional().default(0),
    align: alignSchema.optional().default("bottom-center"),
    fps: z.number().int().min(1).max(60).optional().default(8),
    imageName: z.string().optional().default("celpix-spritesheet.png"),
    outputPath: z.string().optional(),
  },
  async (args) => {
    try {
      return okJson(handleExportMetadata(args));
    } catch (e) {
      return errText(e);
    }
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("celpix-mcp fatal:", err);
  process.exit(1);
});
