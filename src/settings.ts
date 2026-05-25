import { App, PluginSettingTab, Setting } from "obsidian";
import type LeadGeneratorPlugin from "../main";
import { DEFAULT_SYSTEM_PROMPT } from "./prompt";

export type ProviderId = "anthropic" | "openai";

export interface ProviderConfig {
  apiKey: string;
  model: string;
  baseUrl: string;
}

export interface LeadGeneratorSettings {
  provider: ProviderId;
  systemPrompt: string;
  maxTokens: number;
  appendModelTag: boolean;
  modelTagPrefix: string;
  anthropic: ProviderConfig;
  openai: ProviderConfig;
}

export const DEFAULT_SETTINGS: LeadGeneratorSettings = {
  provider: "anthropic",
  systemPrompt: DEFAULT_SYSTEM_PROMPT,
  maxTokens: 1024,
  appendModelTag: true,
  modelTagPrefix: "",
  anthropic: {
    apiKey: "",
    model: "claude-opus-4-7",
    baseUrl: "https://api.anthropic.com",
  },
  openai: {
    apiKey: "",
    model: "gpt-4o",
    baseUrl: "https://api.openai.com/v1",
  },
};

export class LeadGeneratorSettingTab extends PluginSettingTab {
  plugin: LeadGeneratorPlugin;

  constructor(app: App, plugin: LeadGeneratorPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl)
      .setName("Provider")
      .setDesc("Which LLM provider to call when generating a lead.")
      .addDropdown((dd) =>
        dd
          .addOption("anthropic", "Anthropic (Claude)")
          .addOption("openai", "OpenAI-compatible")
          .setValue(this.plugin.settings.provider)
          .onChange(async (value) => {
            this.plugin.settings.provider = value as ProviderId;
            await this.plugin.saveSettings();
            this.display();
          }),
      );

    new Setting(containerEl)
      .setName("Max output tokens")
      .setDesc("Upper bound on generated tokens. A full lead is typically under 600.")
      .addText((t) =>
        t
          .setValue(String(this.plugin.settings.maxTokens))
          .onChange(async (value) => {
            const n = parseInt(value, 10);
            if (!isNaN(n) && n > 0) {
              this.plugin.settings.maxTokens = n;
              await this.plugin.saveSettings();
            }
          }),
      );

    if (this.plugin.settings.provider === "anthropic") {
      this.renderProviderSection(
        containerEl,
        "Anthropic",
        this.plugin.settings.anthropic,
        "https://api.anthropic.com",
      );
    } else {
      this.renderProviderSection(
        containerEl,
        "OpenAI-compatible",
        this.plugin.settings.openai,
        "https://api.openai.com/v1",
        "Works with OpenAI, OpenRouter, Ollama (http://localhost:11434/v1), LM Studio, etc.",
      );
    }

    new Setting(containerEl).setName("Model tag").setHeading();

    new Setting(containerEl)
      .setName("Append model tag")
      .setDesc(
        "Insert a hashtag with the model name after the generated lead " +
          "(e.g. #claude-haiku-4-5).",
      )
      .addToggle((tg) =>
        tg.setValue(this.plugin.settings.appendModelTag).onChange(async (value) => {
          this.plugin.settings.appendModelTag = value;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName("Tag prefix")
      .setDesc(
        "Optional. Prepended to the model name to form the tag. " +
          "Use 'ai/' to nest all generations under one parent tag " +
          "(e.g. #ai/claude-haiku-4-5).",
      )
      .addText((t) =>
        t
          .setPlaceholder("(none)")
          .setValue(this.plugin.settings.modelTagPrefix)
          .onChange(async (value) => {
            this.plugin.settings.modelTagPrefix = value;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl).setName("System prompt").setHeading();

    new Setting(containerEl)
      .setDesc(
        "Instructions sent as the system message. Edit to tune output style. " +
          "A 'Restore default' button is below.",
      )
      .addTextArea((ta) => {
        ta.setValue(this.plugin.settings.systemPrompt).onChange(async (value) => {
          this.plugin.settings.systemPrompt = value;
          await this.plugin.saveSettings();
        });
        ta.inputEl.rows = 20;
        ta.inputEl.style.width = "100%";
        ta.inputEl.style.fontFamily = "var(--font-monospace)";
      });

    new Setting(containerEl).addButton((b) =>
      b
        .setButtonText("Restore default system prompt")
        .setWarning()
        .onClick(async () => {
          this.plugin.settings.systemPrompt = DEFAULT_SYSTEM_PROMPT;
          await this.plugin.saveSettings();
          this.display();
        }),
    );
  }

  private renderProviderSection(
    containerEl: HTMLElement,
    label: string,
    config: ProviderConfig,
    defaultBaseUrl: string,
    extraDesc?: string,
  ): void {
    new Setting(containerEl).setName(`${label} settings`).setHeading();

    new Setting(containerEl)
      .setName("API key")
      .setDesc("Stored locally in plugin data.json — gitignored by default.")
      .addText((t) => {
        t.inputEl.type = "password";
        t.setValue(config.apiKey).onChange(async (value) => {
          config.apiKey = value;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("Model")
      .setDesc(
        label === "Anthropic"
          ? "e.g. claude-opus-4-7, claude-sonnet-4-6, claude-haiku-4-5"
          : "e.g. gpt-4o, gpt-4o-mini, or a model name your endpoint exposes",
      )
      .addText((t) =>
        t.setValue(config.model).onChange(async (value) => {
          config.model = value;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName("Base URL")
      .setDesc(extraDesc ?? `Default: ${defaultBaseUrl}`)
      .addText((t) =>
        t
          .setPlaceholder(defaultBaseUrl)
          .setValue(config.baseUrl)
          .onChange(async (value) => {
            config.baseUrl = value || defaultBaseUrl;
            await this.plugin.saveSettings();
          }),
      );
  }
}
