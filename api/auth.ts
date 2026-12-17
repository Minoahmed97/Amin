import { createSession, sessionCookie, clearSessionCookie, validSession } from "./_lib/auth";
export default async function handler(request: Request): Promise<Response> {
  const secure = new URL(request.url).protocol === "https:";
  if (request.method === "GET") return Response.json({ authenticated: await validSession(request) }, { headers: { "Cache-Control": "no-store" } });
  if (request.method === "DELETE") return new Response(null, { status: 204, headers: { "Set-Cookie": clearSessionCookie(secure) } });
  if (request.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405 });
  const username = process.env.APP_USERNAME;
  const password = process.env.APP_PASSWORD;
  const secret = process.env.APP_SESSION_SECRET;
  if (!username || !password || !secret || secret.length < 32) return Response.json({ error: "إعدادات الدخول أو APP_SESSION_SECRET غير مكتملة على Vercel." }, { status: 503 });
  const body = await request.json().catch(() => ({})) as { username?: string; password?: string };
  if (body.username !== username || body.password !== password) return Response.json({ error: "اسم المستخدم أو كلمة المرور غير صحيحة." }, { status: 401 });
  const token = await createSession(secret);
  return Response.json({ authenticated: true }, { headers: { "Set-Cookie": sessionCookie(token, secure), "Cache-Control": "no-store" } });
}
