# Lead Section Generator

An Obsidian plugin that generates Wikipedia-style lead sections for the current note using an LLM. Trigger it with a command (assignable to any hotkey) and the generated markdown — bolded subject, `[[wikilinks]]`, encyclopedic tone — is streamed into the editor.

## How it works

1. Open a note. The note's **title** is the topic.
2. (Optional) Highlight some text describing the topic. That text becomes additional context and is replaced by the generated lead.
3. Run **Generate Wikipedia-style lead section** (command palette or hotkey).
4. The plugin streams the lead into the editor — either replacing the selection or inserting at the cursor if nothing was selected.

The model is asked to emit a single fenced markdown codeblock; the plugin strips the fence and writes only the inner content.

## Providers

Configure one in settings:

- **Anthropic (Claude)** — default. Set your API key and a model (e.g. `claude-opus-4-7`).
- **OpenAI-compatible** — any endpoint that speaks the OpenAI `/chat/completions` streaming format. Works with OpenAI, OpenRouter, Ollama (`http://localhost:11434/v1`), LM Studio, vLLM, etc.

Both providers stream Server-Sent Events directly into the editor.

## Install (development)

This plugin is not yet on the community plugin directory. To use it locally:

```bash
git clone <this repo> obsidian-lead-generator
cd obsidian-lead-generator
npm install
npm run build
```

Then symlink the folder into your vault (use the plugin's absolute path so it doesn't matter where you run this from):

```bash
ln -s ~/Documents/GitHub/obsidian-lead-generator \
      "/path/to/YourVault/.obsidian/plugins/lead-section-generator"
```

> **Note:** `$(pwd)` only works if you've `cd`'d into the plugin directory first — otherwise it expands to whatever your current shell directory is.

In Obsidian: **Settings → Community plugins → Installed plugins**, refresh, and enable **Lead Section Generator**. Open the plugin's settings tab and paste your API key.

For active development, run `npm run dev` instead of `build` — it watches for changes and rebuilds.

## Settings

- **Provider** — Anthropic or OpenAI-compatible.
- **Max output tokens** — upper bound; 1024 is plenty for a 250-word lead.
- **API key**, **Model**, **Base URL** — per-provider.
- **System prompt** — the Wikipedia-MOS-aligned instructions. Editable; a Restore Default button reverts.

## Hotkey

Assign one in **Settings → Hotkeys**, search for "Generate Wikipedia-style lead section".

## Notes

- `data.json` (where Obsidian stores your settings, including the API key) is gitignored.
- The Anthropic request sets `anthropic-dangerous-direct-browser-access: true` so the call works from Obsidian's Electron renderer without a backend proxy.
- Marked `isDesktopOnly: true` because mobile WebView SSE support varies.

## License

MIT — see [LICENSE](LICENSE).
