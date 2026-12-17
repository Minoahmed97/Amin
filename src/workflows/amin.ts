import { runGeminiTask } from "../workflow-steps/gemini";

export type GeminiImagePart = { mimeType: string; data: string };
export type AminTaskInput = { taskId: string; kind: "deconstruct" | "draft" | "extract" | "chat" | "ocr"; prompt: string; vision?: boolean; images?: GeminiImagePart[] };

export async function aminTaskWorkflow(input: AminTaskInput) {
  "use workflow";
  const result = await runGeminiTask(input);
  return { taskId: input.taskId, status: "completed" as const, result };
}
