import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { chat, listModels, streamChat } from "../src/ai/llm.js";

// ai/llm.js, with the model's server faked: nothing is sent anywhere.

beforeEach(() => {
    process.env.LLM_BASE_URL = "https://llm.test/v1";
    process.env.LLM_API_KEY = "test-key";
    process.env.LLM_MODEL = "test-model";
});
afterEach(() => mock.restoreAll());

// The model's server answers every request with respond(url, init), which
// returns a Response, or the answer's text. Returns the fetch mock.
function fakeLlm(respond) {
    return mock.method(globalThis, "fetch", async (url, init) => {
        const result = await respond(url, init);
        if (result instanceof Response) return result;
        return Response.json({
            choices: [
                {
                    message: { role: "assistant", content: result },
                    finish_reason: "stop",
                },
            ],
        });
    });
}

test("sends the messages with the key and model, and returns the answer", async () => {
    const fetch = fakeLlm(() => "Hello world!");
    const messages = [{ role: "user", content: "Reci hello world" }];

    assert.equal(await chat({ messages }), "Hello world!");

    const [url, init] = fetch.mock.calls[0].arguments;
    assert.equal(url, "https://llm.test/v1/chat/completions");
    assert.equal(init.headers.Authorization, "Bearer test-key");
    const body = JSON.parse(init.body);
    assert.equal(body.model, "test-model");
    assert.deepEqual(body.messages, messages);
    assert.equal(body.response_format, undefined);
});

test("with a schema, asks for JSON and returns it parsed", async () => {
    const schema = {
        type: "object",
        properties: { greeting: { type: "string" } },
        required: ["greeting"],
    };
    const fetch = fakeLlm(
        () => '<think>Short.</think>\n{"greeting": "Hello world"}',
    );

    const answer = await chat({
        messages: [{ role: "user", content: "Greet me" }],
        schema,
    });
    assert.deepEqual(answer, { greeting: "Hello world" });

    const body = JSON.parse(fetch.mock.calls[0].arguments[1].body);
    assert.deepEqual(body.response_format, {
        type: "json_schema",
        json_schema: { name: "result", strict: true, schema },
    });
});

test("throws when the model's server fails or no model is set", async () => {
    const messages = [{ role: "user", content: "Hi" }];

    fakeLlm(() => new Response("model not loaded", { status: 500 }));
    await assert.rejects(chat({ messages }), /HTTP 500 model not loaded/);

    delete process.env.LLM_BASE_URL;
    await assert.rejects(chat({ messages }), /LLM_BASE_URL is not set/);
});

test("lists the ids of the models the server offers", async () => {
    const fetch = mock.method(globalThis, "fetch", async () =>
        Response.json({
            object: "list",
            data: [
                { id: "qwen/qwen4-35b-a3b", object: "model" },
                { id: "google/gemma-4-31b-qat", object: "model" },
            ],
        }),
    );

    assert.deepEqual(await listModels(), [
        "qwen/qwen4-35b-a3b",
        "google/gemma-4-31b-qat",
    ]);
    const [url, init] = fetch.mock.calls[0].arguments;
    assert.equal(url, "https://llm.test/v1/models");
    assert.equal(init.method, "GET");
    assert.equal(init.headers.Authorization, "Bearer test-key");
});

// A streamed answer as LM Studio sends it: server-sent events, cut into
// network chunks at arbitrary places.
function sseResponse(events, chunkSize = 7) {
    const text =
        events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("") +
        "data: [DONE]\n\n";
    const chunks = [];
    for (let i = 0; i < text.length; i += chunkSize) {
        chunks.push(text.slice(i, i + chunkSize));
    }
    const bytes = new TextEncoder();
    return new Response(
        new ReadableStream({
            start(controller) {
                for (const chunk of chunks) {
                    controller.enqueue(bytes.encode(chunk));
                }
                controller.close();
            },
        }),
        { headers: { "Content-Type": "text/event-stream" } },
    );
}

const delta = (fields, finishReason = null) => ({
    choices: [{ index: 0, delta: fields, finish_reason: finishReason }],
});

async function collect(pieces) {
    const all = [];
    for await (const piece of pieces) all.push(piece);
    return all;
}

test("streams the thinking and the answer, piece by piece", async () => {
    const fetch = fakeLlm(() =>
        sseResponse([
            delta({ role: "assistant" }),
            delta({ reasoning_content: "Pozdrav" }),
            delta({ reasoning_content: " na engleskom." }),
            delta({ content: "Hello" }),
            delta({ content: " world! 🌍" }),
            delta({}, "stop"),
        ]),
    );
    const messages = [{ role: "user", content: "Reci hello world" }];

    assert.deepEqual(await collect(streamChat({ messages })), [
        { type: "reasoning", text: "Pozdrav" },
        { type: "reasoning", text: " na engleskom." },
        { type: "text", text: "Hello" },
        { type: "text", text: " world! 🌍" },
    ]);
    const body = JSON.parse(fetch.mock.calls[0].arguments[1].body);
    assert.equal(body.stream, true);
    assert.deepEqual(body.messages, messages);
});

test("a streamed answer cut short or failing midway throws", async () => {
    const messages = [{ role: "user", content: "Hi" }];

    fakeLlm(() =>
        sseResponse([delta({ content: "Hel" }), delta({}, "length")]),
    );
    await assert.rejects(collect(streamChat({ messages })), /cut short/);

    fakeLlm(() =>
        sseResponse([
            delta({ content: "Hel" }),
            { error: { message: "boom" } },
        ]),
    );
    await assert.rejects(collect(streamChat({ messages })), /failed: boom/);
});
