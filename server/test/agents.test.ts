import { test, expect, vi } from "vitest";
import { Analyst } from "../src/agents/model";
import { tools, value } from "../src/agents/strategy";
import { createAuction, applyAction } from "../src/game-engine";
import { pool } from "../src/pool";
import { config } from "../src/config";
import { checkModel } from "../src/simulation/check";
const r = applyAction(
  createAuction(
    [{ id: "a", name: "A", ownerId: "a", squad: [], purse: 1000 }],
    pool,
  ),
  { type: "START_AUCTION", now: 0 },
);
if (!r.ok) throw Error();
const input = tools(r.state, "a"),
  signal = new AbortController().signal;
test("tool result is clamped", async () => {
  const mock = async () =>
    Response.json({
      choices: [
        {
          message: {
            tool_calls: [
              {
                function: {
                  name: "set_valuation",
                  arguments: '{"max":99999,"reason":"elite"}',
                },
              },
            ],
          },
        },
      ],
      usage: { prompt_tokens: 10, completion_tokens: 3 },
    });
  expect(
    await new Analyst(true, mock).assess(input, "Balanced", signal),
  ).toMatchObject({
    max: Math.min(500, Math.ceil(value(input, "Balanced") * 1.35)),
    tokens: 13,
    fallbackUsed: false,
  });
});
test("malformed output falls back and opens circuit", async () => {
  const mock = vi.fn(async () => Response.json({}));
  const a = new Analyst(true, mock);
  for (let i = 0; i < 4; i++)
    expect(await a.assess(input, "Balanced", signal)).toMatchObject({
      fallbackUsed: true,
      max: value(input, "Balanced"),
    });
  expect(mock).toHaveBeenCalledTimes(3);
});
test("model timeout", async () => {
  const a = new Analyst(
    true,
    (_, init) =>
      new Promise((_, reject) =>
        init!.signal!.addEventListener("abort", reject),
      ),
  );
  expect((await a.assess(input, "Moneyball", signal)).fallbackUsed).toBe(true);
});

test("Groq preflight and valuation use only the Groq endpoint and key", async () => {
  const original = config.GROQ_API_KEY;
  config.GROQ_API_KEY = "test-only";
  try {
    const model = "openai/gpt-oss-120b";
    await checkModel(async (url, init) => {
      expect(url).toBe("https://api.groq.com/openai/v1/models");
      expect(new Headers(init?.headers).get("Authorization")).toBe(
        "Bearer test-only",
      );
      return Response.json({ data: [{ id: model, active: true }] });
    });
    await expect(
      checkModel(async () => Response.json({ data: [] })),
    ).rejects.toThrow("active");
    await expect(
      checkModel(async () => new Response(null, { status: 401 })),
    ).rejects.toThrow("401");
    const request = vi.fn(
      async (_url: RequestInfo | URL, _init?: RequestInit) =>
        Response.json({
          choices: [
            {
              message: {
                tool_calls: [
                  {
                    function: {
                      name: "set_valuation",
                      arguments: JSON.stringify({
                        max: 310,
                        reason: "Good fit",
                      }),
                    },
                  },
                ],
              },
            },
          ],
          usage: {
            prompt_tokens: 100,
            prompt_tokens_details: { cached_tokens: 40 },
            completion_tokens: 20,
          },
        }),
    );
    const decision = await new Analyst(true, request).assess(
      { ...input, get_budget: { purse: 10000, ceiling: 9500, perSlot: 833 } },
      "Balanced",
      signal,
    );
    const [url, init] = request.mock.calls[0];
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer test-only",
    );
    expect(JSON.parse(String(init?.body))).toMatchObject({
      model,
      reasoning_effort: "low",
      include_reasoning: false,
      tool_choice: { function: { name: "set_valuation" } },
    });
    expect(decision).toMatchObject({
      fallbackUsed: false,
      tokens: 120,
      max: 310,
    });
    expect(decision.costUsd).toBeCloseTo(
      (60 * 0.33 + 40 * 0.17 + 20 * 0.71) / 1e6,
      10,
    );
  } finally {
    config.GROQ_API_KEY = original;
  }
});
