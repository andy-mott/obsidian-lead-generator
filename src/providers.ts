import type { ProviderConfig } from "./settings";

export interface GenerateOptions {
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
  signal: AbortSignal;
  onChunk: (text: string) => void;
}

export interface LLMProvider {
  generate(options: GenerateOptions): Promise<void>;
}

export class AnthropicProvider implements LLMProvider {
  constructor(private config: ProviderConfig) {}

  async generate(opts: GenerateOptions): Promise<void> {
    const url = `${trimTrailingSlash(this.config.baseUrl)}/v1/messages`;
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": this.config.apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model: this.config.model,
        max_tokens: opts.maxTokens,
        system: opts.systemPrompt,
        messages: [{ role: "user", content: opts.userPrompt }],
        stream: true,
      }),
      signal: opts.signal,
    });

    if (!response.ok || !response.body) {
      const errText = await safeText(response);
      throw new Error(`Anthropic API ${response.status}: ${errText}`);
    }

    await parseSSE(response.body, (event, data) => {
      if (event !== "content_block_delta") return;
      try {
        const parsed = JSON.parse(data);
        if (parsed.delta?.type === "text_delta" && typeof parsed.delta.text === "string") {
          opts.onChunk(parsed.delta.text);
        }
      } catch {
        // ignore malformed SSE payload
      }
    });
  }
}

export class OpenAIProvider implements LLMProvider {
  constructor(private config: ProviderConfig) {}

  async generate(opts: GenerateOptions): Promise<void> {
    const url = `${trimTrailingSlash(this.config.baseUrl)}/chat/completions`;
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({
        model: this.config.model,
        max_tokens: opts.maxTokens,
        messages: [
          { role: "system", content: opts.systemPrompt },
          { role: "user", content: opts.userPrompt },
        ],
        stream: true,
      }),
      signal: opts.signal,
    });

    if (!response.ok || !response.body) {
      const errText = await safeText(response);
      throw new Error(`OpenAI API ${response.status}: ${errText}`);
    }

    await parseSSE(response.body, (_event, data) => {
      if (data === "[DONE]") return;
      try {
        const parsed = JSON.parse(data);
        const text = parsed.choices?.[0]?.delta?.content;
        if (typeof text === "string" && text.length > 0) {
          opts.onChunk(text);
        }
      } catch {
        // ignore malformed SSE payload
      }
    });
  }
}

async function parseSSE(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: string, data: string) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let sep: number;
      while ((sep = buffer.indexOf("\n\n")) !== -1) {
        const block = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);

        let event = "message";
        const dataLines: string[] = [];
        for (const rawLine of block.split("\n")) {
          const line = rawLine.replace(/\r$/, "");
          if (line.startsWith("event:")) {
            event = line.slice(6).trim();
          } else if (line.startsWith("data:")) {
            dataLines.push(line.slice(5).trimStart());
          }
        }
        if (dataLines.length > 0) {
          onEvent(event, dataLines.join("\n"));
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

async function safeText(response: Response): Promise<string> {
  try {
    return await response.text();
  } catch {
    return "(no response body)";
  }
}

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}
