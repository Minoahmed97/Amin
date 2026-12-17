const encoder = new TextEncoder();
const COOKIE = "amin_session";
const MAX_AGE = 60 * 60 * 24 * 7;
function toBase64Url(bytes: Uint8Array): string { let binary = ""; bytes.forEach(b => binary += String.fromCharCode(b)); return btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,""); }
async function sign(value: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value))));
}
export async function createSession(secret: string): Promise<string> {
  const payload = toBase64Url(encoder.encode(JSON.stringify({ exp: Math.floor(Date.now()/1000)+MAX_AGE })));
  return `${payload}.${await sign(payload, secret)}`;
}
export async function validSession(request: Request): Promise<boolean> {
  const secret = process.env.APP_SESSION_SECRET;
  if (!secret || secret.length < 32) return false;
  const cookie = request.headers.get("cookie") || "";
  const token = cookie.split(";").map(v=>v.trim()).find(v=>v.startsWith(`${COOKIE}=`))?.slice(COOKIE.length+1);
  if (!token) return false;
  const [payload, signature] = token.split(".");
  if (!payload || !signature || await sign(payload,secret) !== signature) return false;
  try { const decoded = atob(payload.replace(/-/g,"+").replace(/_/g,"/")); const data = JSON.parse(decoded) as {exp:number}; return data.exp > Math.floor(Date.now()/1000); } catch { return false; }
}
export function sessionCookie(token: string, secure: boolean): string { return `${COOKIE}=${token}; HttpOnly; ${secure ? "Secure; " : ""}SameSite=Lax; Path=/; Max-Age=${MAX_AGE}`; }
export function clearSessionCookie(secure: boolean): string { return `${COOKIE}=; HttpOnly; ${secure ? "Secure; " : ""}SameSite=Lax; Path=/; Max-Age=0`; }
