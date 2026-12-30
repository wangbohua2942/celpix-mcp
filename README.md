# celpix-mcp

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-wangbohua2942-celpix-mcp-e93e03db/badge.svg)](https://www.tensorblock.co/mcp/servers/github-wangbohua2942-celpix-mcp-e93e03db)

Local, zero-API-cost **Model Context Protocol (MCP)** server for 2D game sprite sheets — powered by [`celpix-engine`](https://github.com/wangbohua2942/celpix-engine) and built by [Celpix](https://celpix.app/).

No GPU, no cloud uploads, no API keys required. Give Claude Code, Cursor, Claude Desktop, or Antigravity direct tools to inspect, pack, slice, parse Sparrow XML, and export engine-ready sprite sheet metadata locally.

## Tools Included (7)

| Tool | Description |
| :--- | :--- |
| `inspect_sprite_sheet` | Read PNG dimensions, guessed grid (`cols × rows`), transparency %, RGBA VRAM footprint, and WebGL `2048`/`4096` safety status. |
| `pack_spritesheet` | Pack PNG frames from disk (or dry-run dimensions) with `0–64 px` padding, `center` or `bottom-center` foot alignment, and metadata output. |
| `slice_spritesheet` | Split a PNG sheet into individual frames by uniform grid OR 4-neighbor BFS automatic transparent bounds detection. Optional chroma-key removal. |
| `parse_sparrow_xml` | Parse FNF / HaxeFlixel Sparrow / Starling XML atlases (string or file path), returning prefixes, trim offsets (`frameX`/`frameY`), and rotation flags. |
| `export_godot_tres` | Generate ready-to-drop Godot 4 `SpriteFrames (.tres)` resources for `AnimatedSprite2D`. |
| `export_phaser_json` | Generate Phaser 3 multi-atlas JSON metadata for `this.load.atlas()`. |
| `export_atlas_metadata` | Export any of the 6 Celpix formats: `hash` (Aseprite/PixiJS), `phaser`, `godot`, `unity` (bottom-left origin JSON), `sparrow` (XML), or `css` (`steps()`). |

## Quick Start

### Install / Build locally

```bash
npm install
npm run build
npm test
```

### Add to Claude Desktop / Cursor / MCP client

```json
{
  "mcpServers": {
    "celpix": {
      "command": "npx",
      "args": ["-y", "celpix-mcp"]
    }
  }
}
```

Or point directly to a local clone:

```json
{
  "mcpServers": {
    "celpix": {
      "command": "node",
      "args": ["/path/to/celpix-mcp/dist/index.js"]
    }
  }
}
```

### Claude Code

```bash
claude mcp add celpix -- npx -y celpix-mcp
```

## Example Prompts

- *"Inspect `./assets/knight-walk-strip.png`, slice it into individual PNG frames, and repack it with 2 px padding and bottom-center alignment plus a Godot 4 `.tres` file."*
- *"Parse `./assets/bf.xml` and list every animation prefix and whether frames use trimmed offsets."*
- *"Generate a Unity 6 bottom-left slice JSON for a 4-column, 12-frame 64×64 sprite sheet."*

## Online Browser Toolkit

Prefer a visual canvas with onion skin, live 2D testbed, and GIF export? All 6 tools run free in your browser with zero uploads at **[celpix.app](https://celpix.app/)**:

- [Sprite Sheet Maker](https://celpix.app/)
- [Sprite Animator](https://celpix.app/tools/sprite-animator/)
- [Spritesheet to GIF](https://celpix.app/tools/spritesheet-to-gif/)
- [GIF to Sprite Sheet](https://celpix.app/tools/gif-to-spritesheet/)
- [Sprite Sheet Slicer](https://celpix.app/tools/sprite-sheet-slicer/)
- [FNF Spritesheet to GIF](https://celpix.app/tools/fnf-spritesheet-to-gif/)

## Glama

`celpix-mcp` is listed on [Glama](https://glama.ai/mcp/servers/wangbohua2942/celpix-mcp). On the listing page, you can:

- browse the server's tools and check its quality score
- test the server online using [MCP Inspector](https://glama.ai/mcp/inspector)

## License

MIT © 2026 [Bohua Wang / Celpix](https://celpix.app/)
