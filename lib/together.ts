/**
 * Together AI client. Server-side only. Raw fetch, OpenAI-compatible SSE.
 *
 * Things learned the hard way, kept on purpose:
 * 1. A named User-Agent. Together's WAF has 403'd the default undici agent.
 * 2. stream_options.include_usage, so the cost receipt is real, not a guess.
 * 3. Errors come back as JSON: surface error.message, not the raw body.
 * 4. enable_thinking:false keeps reasoners from spending the budget thinking.
 *    Verified per model on 2026-10-08 with the full sample article (11k tokens).
 */
import "server-only";

export const TOGETHER_URL = "https://api.together.xyz/v1/chat/completions";
export const APP_UA = "Gloss/0.1";

import { MODELS, costFor, type ModelEntry, type ModelKey, type StreamEvent, type Usage } from "./models";

export { MODELS, DEFAULT_MODEL, isModelKey, costFor } from "./models";
export type { ModelKey, StreamEvent, Usage } from "./models";

export type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; content: string; tool_call_id: string };

type Chunk = {
  choices?: { delta?: { content?: string; reasoning_content?: string; tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[] } }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    prompt_tokens_details?: { cached_tokens?: number };
  };
};

function errorMessage(status: number, body: string): string {
  let msg = body.slice(0, 280);
  try {
    const j = JSON.parse(body) as { error?: { message?: string } | string; message?: string };
    if (typeof j.error === "string") msg = j.error;
    else if (j.error?.message) msg = j.error.message;
    else if (j.message) msg = j.message;
  } catch {
    /* not JSON */
  }
  if (status === 401) return "Together rejected that API key. Check it and try again.";
  if (status === 429) return "Together is rate limiting this key. Wait a moment, or use your own key.";
  return `Together API ${status}: ${msg}`;
}

/** What readers see when the shared key is spent or turned away: nothing they did, and one way on. */
export const RESTING = "Free answers are resting right now. Add your Together API key to keep going.";

/** The shared key itself was turned away (revoked, or out of credit). Goes to the logs: a reader can do nothing about it. */
export function sharedKeyDown(status: number): boolean {
  if (status !== 401 && status !== 402 && status !== 403) return false;
  console.error(`Together turned away the shared key (${status}). Free reading is down until TOGETHER_API_KEY is replaced.`);
  return true;
}

type Refusal = { text: string; refused: true; busy?: true; code?: "need_key"; reason?: "everyone" };

/** Together turned a request away before reading it: what to tell the reader, and whether waiting or a key of their own helps. */
function refusal(status: number, body: string, shared: boolean): Refusal {
  if (shared && sharedKeyDown(status)) return { text: RESTING, refused: true, code: "need_key", reason: "everyone" };
  return { text: errorMessage(status, body), refused: true, ...(status === 429 || status === 503 ? { busy: true as const } : {}) };
}

export async function* streamChat(req: {
  messages: ChatMessage[];
  model: ModelKey;
  apiKey?: string;
  maxTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
  /** Tools the model may call; a call ends the stream with a "tool" event instead of an answer. */
  tools?: readonly unknown[];
  /** "none" sends the tools (a conversation that already used one needs them) but asks for an answer. */
  toolChoice?: "auto" | "none";
}): AsyncGenerator<StreamEvent> {
  const model: ModelEntry = MODELS[req.model];
  const apiKey = req.apiKey?.trim() || process.env.TOGETHER_API_KEY;
  if (!apiKey) {
    yield { type: "error", text: "No Together API key. Set TOGETHER_API_KEY, or add your own key." };
    return;
  }

  yield { type: "meta", model: model.label };

  let res: Response;
  try {
    res = await fetch(TOGETHER_URL, {
      method: "POST",
      signal: req.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "User-Agent": APP_UA,
      },
      body: JSON.stringify({
        model: model.id,
        stream: true,
        stream_options: { include_usage: true },
        temperature: req.temperature ?? 0.4,
        max_tokens: req.maxTokens ?? 900,
        chat_template_kwargs: { enable_thinking: false },
        messages: req.messages,
        ...(req.tools ? { tools: req.tools, tool_choice: req.toolChoice ?? "auto" } : {}),
      }),
    });
  } catch (e) {
    if (req.signal?.aborted) return;
    console.error("Could not reach Together:", e);
    yield { type: "error", text: "Couldn't reach Together just now. Try again in a moment.", refused: true };
    return;
  }

  if (!res.ok || !res.body) {
    yield { type: "error", ...refusal(res.status, await res.text().catch(() => ""), !req.apiKey?.trim()) };
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let sawContent = false;
  let sawReasoning = false;
  // A tool call arrives in pieces, by index: its id and name once, its arguments in fragments.
  const calls: { id: string; name: string; args: string }[] = [];

  const finish = (): StreamEvent => {
    if (calls[0]?.name) return { type: "tool", id: calls[0].id || "call_0", name: calls[0].name, args: calls[0].args };
    return !sawContent && sawReasoning ? { type: "error", text: `${model.label} answered only in its reasoning. Try again.` } : { type: "done" };
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split("\n\n");
    buffer = frames.pop() ?? "";

    for (const frame of frames) {
      const line = frame.trim();
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (payload === "[DONE]") {
        yield finish();
        return;
      }
      let chunk: Chunk;
      try {
        chunk = JSON.parse(payload);
      } catch {
        continue;
      }
      const delta = chunk.choices?.[0]?.delta;
      if (delta?.reasoning_content) sawReasoning = true;
      for (const tc of delta?.tool_calls ?? []) {
        const c = (calls[tc.index] ??= { id: "", name: "", args: "" });
        if (tc.id) c.id = tc.id;
        if (tc.function?.name) c.name += tc.function.name;
        if (tc.function?.arguments) c.args += tc.function.arguments;
      }
      if (delta?.content) {
        sawContent = true;
        yield { type: "content", text: delta.content };
      }
      if (chunk.usage && typeof chunk.usage.completion_tokens === "number") {
        const pt = chunk.usage.prompt_tokens ?? 0;
        const cached = chunk.usage.prompt_tokens_details?.cached_tokens ?? 0;
        const ct = chunk.usage.completion_tokens ?? 0;
        yield {
          type: "usage",
          usage: { promptTokens: pt, cachedTokens: cached, completionTokens: ct, costUsd: costFor(req.model, pt, cached, ct) },
        };
      }
    }
  }
  yield finish();
}

/** Non-streaming JSON completion, for structured output like the brief. */
export async function completeJSON<T>(req: {
  messages: ChatMessage[];
  model: ModelKey;
  apiKey?: string;
  maxTokens?: number;
  signal?: AbortSignal;
  /** Let the model reason before it answers, for checking a text against itself. Its thinking spends from maxTokens. */
  thinking?: boolean;
}): Promise<{ ok: true; data: T; usage: Usage } | { ok: false; error: string; busy?: boolean; refused?: boolean; code?: "need_key" }> {
  const model: ModelEntry = MODELS[req.model];
  const apiKey = req.apiKey?.trim() || process.env.TOGETHER_API_KEY;
  if (!apiKey) return { ok: false, error: "No Together API key. Set TOGETHER_API_KEY, or add your own key." };

  let res: Response;
  try {
    res = await fetch(TOGETHER_URL, {
      method: "POST",
      signal: req.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}`, "User-Agent": APP_UA },
      body: JSON.stringify({
        model: model.id,
        temperature: 0.3,
        max_tokens: req.maxTokens ?? 1400,
        chat_template_kwargs: { enable_thinking: Boolean(req.thinking) },
        response_format: { type: "json_object" },
        messages: req.messages,
      }),
    });
  } catch (e) {
    if (!req.signal?.aborted) console.error("Could not reach Together:", e);
    return { ok: false, error: "Couldn't reach Together just now. Try again in a moment.", refused: !req.signal?.aborted };
  }
  const body = await res.text();
  if (!res.ok) {
    const { text, ...why } = refusal(res.status, body, !req.apiKey?.trim());
    return { ok: false, error: text, ...why };
  }

  try {
    const j = JSON.parse(body) as {
      choices?: { message?: { content?: string } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
    };
    const raw = j.choices?.[0]?.message?.content ?? "";
    const jsonText = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
    const data = JSON.parse(jsonText) as T;
    const pt = j.usage?.prompt_tokens ?? 0;
    const cached = j.usage?.prompt_tokens_details?.cached_tokens ?? 0;
    const ct = j.usage?.completion_tokens ?? 0;
    return { ok: true, data, usage: { promptTokens: pt, cachedTokens: cached, completionTokens: ct, costUsd: costFor(req.model, pt, cached, ct) } };
  } catch {
    return { ok: false, error: "The model returned something that was not valid JSON. Try again." };
  }
}
