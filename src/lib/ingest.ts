import * as pdfjs from "pdfjs-dist";
import mammoth from "mammoth/mammoth.browser";
import type { GeminiImagePart } from "../workflows/amin";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary);
}

async function imageFromFile(file: File): Promise<GeminiImagePart> {
  if (file.size > 6 * 1024 * 1024) throw new Error("حجم الصورة يتجاوز 6 ميجابايت. قلّل حجمها ثم أعد رفعها.");
  const mimeType = file.type === "image/jpg" ? "image/jpeg" : file.type;
  if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) throw new Error("صيغة الصورة غير مدعومة؛ استخدم JPG أو PNG أو WEBP.");
  return { mimeType, data: toBase64(await file.arrayBuffer()) };
}

export async function ingestFiles(files: File[]): Promise<{ text: string; images: GeminiImagePart[] }> {
  const texts: string[] = [];
  const images: GeminiImagePart[] = [];
  for (const file of files) {
    const name = file.name;
    const lower = name.toLowerCase();
    if (file.type.startsWith("image/")) {
      images.push(await imageFromFile(file));
      texts.push(`[صورة مرفقة: ${name} — ستُرسل إلى Gemini Vision لفحص محتواها]`);
      continue;
    }
    if (lower.endsWith(".docx")) {
      if (file.size > 15 * 1024 * 1024) throw new Error(`ملف Word ${name} يتجاوز 15 ميجابايت.`);
      const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      texts.push(`[محتوى ملف Word: ${name}]\n${result.value}`);
      continue;
    }
    if (lower.endsWith(".pdf") || file.type === "application/pdf") {
      if (file.size > 20 * 1024 * 1024) throw new Error(`ملف PDF ${name} يتجاوز 20 ميجابايت.`);
      const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
      const pages: string[] = [];
      let scannedPages = 0;
      for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
        const page = await pdf.getPage(pageNo);
        const content = await page.getTextContent();
        const pageText = content.items.map(item => "str" in item ? item.str : "").join(" ").trim();
        if (pageText.length > 30) { pages.push(`[صفحة ${pageNo}]\n${pageText}`); continue; }
        scannedPages++;
        if (scannedPages > 6) throw new Error(`ملف PDF ${name} يحتوي على صفحات مصورة كثيرة. قسّمه إلى ملفات لا يتجاوز كل منها 6 صفحات مصورة.`);
        const viewport = page.getViewport({ scale: 1.35 });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext("2d");
        if (!context) throw new Error("تعذر تجهيز صفحة PDF المصورة للقراءة.");
        await page.render({ canvasContext: context, viewport }).promise;
        const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("تعذر تحويل صفحة PDF إلى صورة.")), "image/jpeg", 0.82));
        const data = toBase64(await blob.arrayBuffer());
        if (data.length > 6 * 1024 * 1024) throw new Error(`الصفحة المصورة ${pageNo} من ${name} كبيرة جداً.`);
        images.push({ mimeType: "image/jpeg", data });
        pages.push(`[الصفحة ${pageNo} من PDF مصور — أُرفقت صورتها لـ Gemini Vision]`);
        canvas.width = 0; canvas.height = 0;
      }
      texts.push(`[محتوى PDF: ${name}]\n${pages.join("\n\n")}`);
      continue;
    }
    if (lower.endsWith(".doc")) throw new Error("ملفات DOC القديمة غير مدعومة مباشرة. احفظها بصيغة DOCX ثم أعد رفعها.");
    throw new Error(`نوع الملف غير مدعوم: ${name}. استخدم صورة أو PDF أو DOCX.`);
  }
  return { text: texts.join("\n\n"), images };
}
