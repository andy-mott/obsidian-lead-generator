import { Editor, MarkdownView, Notice, Plugin } from "obsidian";
import {
  DEFAULT_SETTINGS,
  LeadGeneratorSettings,
  LeadGeneratorSettingTab,
  ProviderConfig,
} from "./src/settings";
import {
  AnthropicProvider,
  LLMProvider,
  OpenAIProvider,
} from "./src/providers";

export default class LeadGeneratorPlugin extends Plugin {
  settings!: LeadGeneratorSettings;
  private generating = false;

  async onload(): Promise<void> {
    await this.loadSettings();

    this.addCommand({
      id: "generate-lead-section",
      name: "Generate Wikipedia-style lead section",
      editorCallback: (editor, view) => {
        if (view instanceof MarkdownView) {
          void this.generateLead(editor, view);
        }
      },
    });

    this.addSettingTab(new LeadGeneratorSettingTab(this.app, this));
  }

  async loadSettings(): Promise<void> {
    const stored = (await this.loadData()) ?? {};
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...stored,
      anthropic: { ...DEFAULT_SETTINGS.anthropic, ...(stored.anthropic ?? {}) },
      openai: { ...DEFAULT_SETTINGS.openai, ...(stored.openai ?? {}) },
    };
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  private activeProviderConfig(): ProviderConfig {
    return this.settings.provider === "anthropic"
      ? this.settings.anthropic
      : this.settings.openai;
  }

  private buildProvider(): LLMProvider {
    const cfg = this.activeProviderConfig();
    return this.settings.provider === "anthropic"
      ? new AnthropicProvider(cfg)
      : new OpenAIProvider(cfg);
  }

  private async generateLead(editor: Editor, view: MarkdownView): Promise<void> {
    if (this.generating) {
      new Notice("Lead generator: already running.");
      return;
    }

    const cfg = this.activeProviderConfig();
    if (!cfg.apiKey) {
      new Notice(
        `Lead generator: no ${this.settings.provider} API key set. Open the plugin settings.`,
      );
      return;
    }
    if (!cfg.model) {
      new Notice(`Lead generator: no model name set for ${this.settings.provider}.`);
      return;
    }

    const title = view.file?.basename ?? "Untitled";
    const selection = editor.getSelection();
    const userPrompt = buildUserPrompt(title, selection);

    // Replace selection (if any) with empty string, then take that as insertion anchor.
    if (selection.length > 0) {
      editor.replaceSelection("");
    }
    let anchor = editor.getCursor();
    let anchorOffset = editor.posToOffset(anchor);

    const stripper = new FenceStripper();
    const statusBar = this.addStatusBarItem();
    statusBar.setText("Lead: generating…");

    const controller = new AbortController();
    this.generating = true;
    let emittedAny = false;

    try {
      await this.buildProvider().generate({
        systemPrompt: this.settings.systemPrompt,
        userPrompt,
        maxTokens: this.settings.maxTokens,
        signal: controller.signal,
        onChunk: (text) => {
          const emit = stripper.process(text);
          if (!emit) return;
          editor.replaceRange(emit, anchor);
          anchorOffset += emit.length;
          anchor = editor.offsetToPos(anchorOffset);
          emittedAny = true;
        },
      });

      let trailer = stripper.flush();
      if (trailer) emittedAny = true;
      if (emittedAny && this.settings.appendModelTag) {
        trailer = `${trailer}\n\n${formatModelTag(cfg.model, this.settings.modelTagPrefix)}`;
      }
      if (trailer) {
        editor.replaceRange(trailer, anchor);
      }

      statusBar.setText("Lead: done");
      window.setTimeout(() => statusBar.remove(), 1500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      new Notice(`Lead generator failed: ${msg}`, 8000);
      statusBar.remove();
    } finally {
      this.generating = false;
    }
  }
}

function buildUserPrompt(title: string, selection: string): string {
  const trimmed = selection.trim();
  if (trimmed.length === 0) {
    return `Title: ${title}`;
  }
  return `Title: ${title}\n\nExisting note content (to be replaced by the lead):\n${trimmed}`;
}

/**
 * Formats `model` as an Obsidian tag, applying `prefix` and sanitizing any
 * characters that aren't valid inside a tag (Obsidian allows letters, digits,
 * `_`, `-`, `/`). Returns e.g. "#claude-haiku-4-5" or "#ai/gpt-4o-mini".
 */
function formatModelTag(model: string, prefix: string): string {
  const sanitize = (s: string) => s.replace(/[^A-Za-z0-9_\-/]/g, "-");
  const cleanModel = sanitize(model).replace(/^-+|-+$/g, "");
  const cleanPrefix = sanitize(prefix).replace(/^\/+/, "");
  return `#${cleanPrefix}${cleanModel}`;
}

/**
 * Strips a single fenced markdown codeblock wrapper from a stream.
 * The model is instructed to wrap output in ```markdown ... ``` — we want
 * to insert only the inner content. Falls back to plain passthrough if no
 * fence opener appears in the first ~30 characters.
 */
class FenceStripper {
  private buffer = "";
  private state: "seek_open" | "stream" | "plain" | "done" = "seek_open";

  process(chunk: string): string {
    if (this.state === "done") return "";
    this.buffer += chunk;

    if (this.state === "seek_open") {
      const m = this.buffer.match(/^\s*```[A-Za-z0-9_-]*\r?\n/);
      if (m) {
        this.buffer = this.buffer.slice(m[0].length);
        this.state = "stream";
      } else if (this.buffer.trimStart().length >= 30) {
        this.state = "plain";
      } else {
        return "";
      }
    }

    if (this.state === "plain") {
      const out = this.buffer;
      this.buffer = "";
      return out;
    }

    // state === "stream": look for closing fence "\n```"
    const closeIdx = this.buffer.search(/\r?\n```/);
    if (closeIdx !== -1) {
      const out = this.buffer.slice(0, closeIdx);
      this.buffer = "";
      this.state = "done";
      return out;
    }

    // Hold back tail in case it's forming a closing fence ("\n```" = 4 chars)
    const HOLD = 5;
    if (this.buffer.length <= HOLD) return "";
    const out = this.buffer.slice(0, this.buffer.length - HOLD);
    this.buffer = this.buffer.slice(this.buffer.length - HOLD);
    return out;
  }

  flush(): string {
    if (this.state === "done") return "";
    if (this.state === "seek_open") {
      const out = this.buffer;
      this.buffer = "";
      return out;
    }
    let out = this.buffer;
    this.buffer = "";
    if (this.state === "stream") {
      out = out.replace(/\r?\n?```[\s\S]*$/, "");
    }
    return out.replace(/\s+$/, "");
  }
}
