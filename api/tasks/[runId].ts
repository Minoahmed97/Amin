import { getRun } from "workflow/api";
import { validSession } from "../_lib/auth";
export default async function handler(request: Request): Promise<Response> {
  if (!await validSession(request)) return Response.json({ error: "انتهت جلسة الدخول." }, { status: 401 });
  const url = new URL(request.url);
  const runId = url.pathname.split("/").filter(Boolean).at(-1);
  if (!runId) return Response.json({ error: "معرّف المهمة غير موجود." }, { status: 400 });
  try {
    const run = getRun(runId);
    const status = await run.status;
    if (status === "completed") return Response.json({ runId, status, result: await run.returnValue }, { headers: { "Cache-Control": "no-store" } });
    return Response.json({ runId, status }, { headers: { "Cache-Control": "no-store" } });
  } catch { return Response.json({ error: "تعذر العثور على المهمة." }, { status: 404 }); }
}
