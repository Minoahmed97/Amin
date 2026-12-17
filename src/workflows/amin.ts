import { runGeminiTask } from "../workflow-steps/gemini";

export type AminTaskInput = { taskId: string; kind: "deconstruct" | "draft" | "extract" | "chat" | "ocr"; prompt: string; vision?: boolean };

export async function aminTaskWorkflow(input: AminTaskInput) {
  "use workflow";
  const result = await runGeminiTask(input);
  return { taskId: input.taskId, status: "completed" as const, result };
}
