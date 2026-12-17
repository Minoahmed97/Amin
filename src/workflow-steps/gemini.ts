import type { AminTaskInput } from "../workflows/amin";

function readKeys(primary: string | undefined, prefix: string): string[] {
  const values = (primary || "").split(/[\n,;]+/).map(v => v.trim()).filter(Boolean);
  const numbered = Object.entries(process.env)
    .filter(([name, value]) => new RegExp(`^${prefix}_[0-9]+$`).test(name) && Boolean(value?.trim()))
    .sort(([a], [b]) => Number(a.slice(prefix.length + 1)) - Number(b.slice(prefix.length + 1)))
    .map(([, value]) => value!.trim());
  return [...new Set([...values, ...numbered])];
}

export async function runGeminiTask(input: AminTaskInput): Promise<string> {
  "use step";
  console.info("Amin workflow step started", { taskId: input.taskId, kind: input.kind });
  const vision = input.vision === true;
  const keys = vision
    ? readKeys(process.env.GEMINI_VISION_KEYS, "GEMINI_VISION_KEY")
    : readKeys(process.env.GEMINI_GENERAL_KEYS, "GEMINI_GENERAL_KEY");
  if (!keys.length) throw new Error(vision ? "لم تُضبط مفاتيح Gemini Vision على Vercel." : "لم تُضبط مفاتيح Gemini العامة على Vercel.");
  const modelSetting = vision ? process.env.GEMINI_VISION_MODELS : process.env.GEMINI_GENERAL_MODELS;
  const models = (modelSetting || process.env.GEMINI_MODELS || "gemini-2.5-flash,gemini-2.0-flash,gemini-2.5-flash-lite").split(",").map(v => v.trim()).filter(Boolean);
  const failures: string[] = [];
  for (const key of keys) {
    for (const model of models) {
      try {
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: input.prompt }, ...(input.images || []).map(image => ({ inlineData: { mimeType: image.mimeType, data: image.data } }))] }], generationConfig: { temperature: 0.2 } }),
        });
        if (!response.ok) { failures.push(`${model}:${response.status}`); continue; }
        const data = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
        const text = data.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim();
        if (text) return text;
        failures.push(`${model}:empty-response`);
      } catch (error) { failures.push(`${model}:${String(error)}`); }
    }
  }
  throw new Error(`تعذر إكمال طلب Gemini بعد تجربة المفاتيح والنماذج المتاحة. ${failures.join(" | ")}`);
}
