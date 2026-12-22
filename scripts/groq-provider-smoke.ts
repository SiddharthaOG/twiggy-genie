import { config } from "dotenv";
config({ path: [".env.local", ".env"] });

import assert from "node:assert/strict";
import { stepCountIs, streamText, tool } from "ai";
import { z } from "zod";
import { createChatModel, resolveGroqReasoningEffort } from "../src/server/llm/provider";

async function main() {
  const { model, providerName, modelId } = createChatModel();
  if (providerName !== "groq") throw new Error("This smoke test must run with LLM_PROVIDER=groq.");

  const executionOrder: string[] = [];
  const streamedParts: string[] = [];
  const toolCallArgs: Record<string, unknown>[] = [];
  const result = streamText({
    model,
    system: [
      "You are testing a two-step restaurant discovery workflow.",
      "You MUST call search_restaurants first using the user's city and dish request.",
      "After you receive its actual tool result, you MUST call get_menu using the restaurant_id returned by search_restaurants.",
      "Do not guess or invent the restaurant_id. Do not call get_menu before search_restaurants returns.",
      "After both tools return, summarize the menu."
    ].join(" "),
    messages: [{
      role: "user",
      content: "Find a Hyderabad restaurant offering vegetarian biryani and inspect its menu."
    }],
    providerOptions: {
      groq: { reasoningEffort: resolveGroqReasoningEffort() }
    },
    tools: {
      search_restaurants: tool({
        description: "Find restaurants and return their real ids. Must be used before get_menu.",
        inputSchema: z.object({
          city: z.string(),
          query: z.string()
        }),
        execute: async ({ city, query }) => {
          executionOrder.push("search_restaurants");
          return {
            city,
            query,
            restaurants: [{ restaurant_id: "REST-42", name: "Smoke Test Kitchen" }]
          };
        }
      }),
      get_menu: tool({
        description: "Read the menu for a restaurant using the exact restaurant_id returned by search_restaurants.",
        inputSchema: z.object({ restaurant_id: z.string() }),
        execute: async ({ restaurant_id }) => {
          executionOrder.push("get_menu");
          toolCallArgs.push({ restaurant_id });
          return {
            restaurant_id,
            dishes: [{ name: "Vegetarian Biryani", allergens: ["dairy"], price: 240 }]
          };
        }
      })
    },
    stopWhen: stepCountIs(4),
    maxOutputTokens: 700,
    onStepFinish: ({ stepNumber, finishReason, toolCalls, toolResults }) => {
      streamedParts.push("step:" + stepNumber + ":" + finishReason);
      for (const call of toolCalls) streamedParts.push("call:" + call.toolName);
      for (const call of toolResults) streamedParts.push("result:" + call.toolName);
    }
  });

  for await (const part of result.fullStream) {
    streamedParts.push("stream:" + part.type);
  }
  const finalText = await result.text;
  assert.deepEqual(executionOrder, ["search_restaurants", "get_menu"], "Expected two ordered tool calls.");
  assert.equal(toolCallArgs.some(args => args.restaurant_id === "REST-42"), true, "Second tool must use the first tool's actual restaurant id.");
  assert.match(finalText, /biryani/i, "Expected a final assistant response after both tool results.");

  console.log(JSON.stringify({
    provider: providerName,
    model: modelId,
    sequentialTools: executionOrder,
    streamEventTypes: [...new Set(streamedParts.filter(value => value.startsWith("stream:")))].map(value => value.slice(7)),
    stepAndToolTrace: streamedParts.filter(value => /^(step:|call:|result:)/.test(value)),
    finalResponseReceived: Boolean(finalText.trim()),
    finalResponseMentionsDish: /biryani/i.test(finalText)
  }, null, 2));
}

main().catch(error => {
  console.error("GROQ_SDK_SMOKE_FAILED:", error instanceof Error ? error.message : "unknown");
  process.exitCode = 1;
});
