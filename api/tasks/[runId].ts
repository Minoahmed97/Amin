import { getRun } from "workflow/api";
import { validSession } from "../_lib/auth";

export default async function handler(request: Request): Promise<Response> {
  if (!await validSession(request)) {
    return Response.json({ error: "انتهت جلسة الدخول." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  if (request.method !== "GET") {
    return Response.json({ error: "Method not allowed" }, { status: 405, headers: { "Cache-Control": "no-store" } });
  }
  const url = new URL(request.url);
  const runId = url.pathname.split("/").filter(Boolean).at(-1);
  if (!runId) {
    return Response.json({ error: "معرّف المهمة غير موجود." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const run = getRun(runId);
    const status = await run.status;
    if (status === "completed") {
      const result = await run.returnValue;
      return Response.json({ runId, status, result }, { headers: { "Cache-Control": "no-store" } });
    }
    if (status === "failed" || status === "cancelled") {
      let error = status === "cancelled" ? "أُلغيت المهمة." : "تعذر إكمال المهمة داخل خدمة التنفيذ.";
      try { await run.returnValue; } catch (cause) {
        if (cause instanceof Error && cause.message) error = cause.message;
      }
      return Response.json({ runId, status, error }, { headers: { "Cache-Control": "no-store" } });
    }
    return Response.json({ runId, status }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "تعذر العثور على المهمة أو قراءة حالتها." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
}
