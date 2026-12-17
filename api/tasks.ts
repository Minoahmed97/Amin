import { start } from "workflow/api";
import { aminTaskWorkflow, type AminTaskInput } from "../src/workflows/amin";
import { validSession } from "./_lib/auth";
export default async function handler(request: Request): Promise<Response> {
  if (!await validSession(request)) return Response.json({ error: "انتهت جلسة الدخول." }, { status: 401 });
  if (request.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405 });
  const body = await request.json().catch(() => null) as Partial<AminTaskInput> | null;
  if (!body?.taskId || !body.prompt || !body.kind || !["deconstruct","draft","extract","chat","ocr"].includes(body.kind)) return Response.json({ error: "بيانات المهمة غير مكتملة." }, { status: 400 });
  if (body.prompt.length > 180_000) return Response.json({ error: "حجم نص المهمة يتجاوز الحد المسموح." }, { status: 413 });
  if (body.images && (!Array.isArray(body.images) || body.images.length > 12 || body.images.some(image => !image || typeof image.data !== "string" || typeof image.mimeType !== "string" || image.data.length > 8_000_000 || !/^image\\/(png|jpeg|webp)$/.test(image.mimeType)))) return Response.json({ error: "ملفات الصور غير صالحة أو تتجاوز الحد المسموح." }, { status: 413 });\n  const run = await start(aminTaskWorkflow, [{ taskId: body.taskId, kind: body.kind, prompt: body.prompt, vision: body.vision === true, images: body.images }]);
  return Response.json({ runId: run.runId, status: "queued" }, { headers: { "Cache-Control": "no-store" } });
}
