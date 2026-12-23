import { shouldStopAfterServerGuardrail } from "./server-guardrails";

type ExecutableTool = {
  execute?: (args: Record<string, unknown>, options?: unknown) => unknown;
  [key: string]: unknown;
};

export type ToolExecutionTiming = {
  toolName: string;
  executionMs: number;
  guardrailProcessingMs: number;
  handled: boolean;
};

export function wrapToolExecutors<T extends Record<string, unknown>>(
  source: T,
  onExecuted: (toolName: string, args: Record<string, unknown>, result: unknown) => Promise<boolean>,
  onToolTiming?: (timing: ToolExecutionTiming) => void
): {
  tools: T;
  isHandled: () => boolean;
  shouldStop: (steps: readonly unknown[]) => boolean;
} {
  let handled = false;
  let executionTail = Promise.resolve();

  const tools = Object.fromEntries(Object.entries(source).map(([name, definition]) => {
    if (!definition || typeof definition !== "object") return [name, definition];
    const tool = definition as ExecutableTool;
    if (typeof tool.execute !== "function") return [name, definition];

    const originalExecute = tool.execute as (args: Record<string, unknown>, options?: unknown) => unknown;
    return [name, {
      ...tool,
      execute: async (args: Record<string, unknown>, options?: unknown) => {
        let release: () => void = () => undefined;
        const previous = executionTail;
        executionTail = new Promise<void>((resolve) => { release = resolve; });
        await previous;
        try {
          if (handled) {
            return {
              isError: true,
              content: [{
                type: "text",
                text: JSON.stringify({
                  error: {
                    code: "SERVER_GUARDRAIL_HANDLED",
                    message: "This turn was handled by the server."
                  }
                })
              }]
            };
          }

          const executionStartedAt = performance.now();
          const result = await originalExecute(args, options);
          const executionMs = performance.now() - executionStartedAt;
          const guardrailStartedAt = performance.now();
          const wasHandled = await onExecuted(name, args, result);
          const guardrailProcessingMs = performance.now() - guardrailStartedAt;
          if (wasHandled) handled = true;
          onToolTiming?.({
            toolName: name,
            executionMs: Math.round(executionMs * 10) / 10,
            guardrailProcessingMs: Math.round(guardrailProcessingMs * 10) / 10,
            handled: wasHandled
          });
          return result;
        } finally {
          release();
        }
      }
    }];
  })) as T;

  return {
    tools,
    isHandled: () => handled,
    shouldStop: (steps) => shouldStopAfterServerGuardrail(handled, steps)
  };
}
