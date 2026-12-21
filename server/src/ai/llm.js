import { readLlmSettings } from "../config.js";

// Talks to the language model: an OpenAI-compatible chat completions API
// (LM Studio's /v1) at LLM_BASE_URL, with LLM_API_KEY as the bearer token.
// Only the server calls it, so the token never reaches the browser.

const TIMEOUT_MS = 3 * 60 * 1000;

// Sends a request to path (e.g. "/models") under LLM_BASE_URL, with the API
// key, and returns the response. Throws if no model is configured or the
// request fails.
async function send(path, { body } = {}) {
    const settings = readLlmSettings(process.env);
    if (!settings) throw new Error("LLM_BASE_URL is not set");

    const res = await fetch(`${settings.baseUrl}${path}`, {
        method: body ? "POST" : "GET",
        headers: {
            Authorization: `Bearer ${settings.apiKey}`,
            ...(body && { "Content-Type": "application/json" }),
        },
        body: body && JSON.stringify({ model: settings.model, ...body }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
        const detail = (await res.text().catch(() => "")).slice(0, 300);
        throw new Error(`LLM request failed: HTTP ${res.status} ${detail}`);
    }
    return res;
}

// The ids of the models the server offers, e.g. ["qwen/qwen4-35b-a3b"]:
// the values LLM_MODEL can have.
export async function listModels() {
    const { data } = await (await send("/models")).json();
    if (!Array.isArray(data)) throw new Error("LLM model list has no data");
    return data.map((model) => model.id);
}

// Sends messages ([{ role: "system" | "user" | "assistant", content }]) to
// the model of LLM_MODEL and returns the answer's text. With schema (a JSON
// Schema), the model must answer with JSON matching it, and the parsed JSON
// is returned instead.
export async function chat({ messages, schema, temperature, maxTokens }) {
    const res = await send("/chat/completions", {
        body: {
            messages,
            temperature,
            max_tokens: maxTokens,
            ...(schema && {
                response_format: {
                    type: "json_schema",
                    json_schema: { name: "result", strict: true, schema },
                },
            }),
        },
    });

    const choice = (await res.json()).choices?.[0];
    if (choice?.finish_reason === "length") {
        throw new Error("LLM answer was cut short (max tokens reached)");
    }
    const content = choice?.message?.content;
    if (typeof content !== "string") {
        throw new Error("LLM response has no answer");
    }
    if (!schema) return content;
    // Reasoning models may put their thinking before the answer.
    return JSON.parse(content.replace(/^\s*<think>[\s\S]*?<\/think>/, ""));
}

// Like chat, without a schema, but yields the answer while it's being
// written: { type: "text", text } for each new piece of the answer, and
// { type: "reasoning", text } for the thinking of reasoning models, which
// comes before the answer (LM Studio sends it apart from the answer).
export async function* streamChat({ messages, temperature, maxTokens }) {
    const res = await send("/chat/completions", {
        body: { messages, temperature, max_tokens: maxTokens, stream: true },
    });

    // Server-sent events: one "data: {json}" line per piece, then
    // "data: [DONE]". A network chunk can end in the middle of a line.
    let buffer = "";
    let finishReason = null;
    for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
        buffer += chunk;
        const lines = buffer.split("\n");
        buffer = lines.pop();
        for (const line of lines) {
            const data = line.match(/^data: ?(.*)$/)?.[1]?.trim();
            if (!data || data === "[DONE]") continue;
            const event = JSON.parse(data);
            if (event.error) {
                throw new Error(
                    `LLM request failed: ${event.error.message ?? JSON.stringify(event.error)}`,
                );
            }
            const choice = event.choices?.[0];
            const reasoning =
                choice?.delta?.reasoning_content ?? choice?.delta?.reasoning;
            if (reasoning) yield { type: "reasoning", text: reasoning };
            if (choice?.delta?.content) {
                yield { type: "text", text: choice.delta.content };
            }
            finishReason = choice?.finish_reason ?? finishReason;
        }
    }
    if (finishReason === "length") {
        throw new Error("LLM answer was cut short (max tokens reached)");
    }
}
