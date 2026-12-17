import * as pdfjs from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import mammoth from "mammoth/mammoth.browser";
import type { GeminiImagePart } from "../workflows/amin";

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker;

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

async function imageFromFile(file: File): Promise<GeminiImagePart> {
  if (file.size > 20 * 1024 * 1024) throw new Error("حجم الصورة الأصلية يتجاوز 20 ميجابايت.");
  if (!["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(file.type)) throw new Error("استخدم صورة JPG أو PNG أو WEBP.");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("تعذر تجهيز الصورة.");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("تعذر ضغط الصورة.")), "image/jpeg", 0.68));
  canvas.width = 0; canvas.height = 0;
  if (blob.size > 850 * 1024) throw new Error("الصورة كبيرة بعد الضغط؛ قصّها أو قلّل دقتها ثم أعد رفعها.");
  return { mimeType: "image/jpeg", data: toBase64(await blob.arrayBuffer()) };
}

export async function ingestFiles(files: File[]): Promise<{ text: string; images: GeminiImagePart[] }> {
  const texts: string[] = [];
  const images: GeminiImagePart[] = [];
  for (const file of files) {
    const name = file.name;
    const lower = name.toLowerCase();
    if (file.type.startsWith("image/")) {
      images.push(await imageFromFile(file));
      texts.push(`[صورة مرفقة: ${name} — ستُفحص بصرياً]`);
    } else if (lower.endsWith(".docx")) {
      if (file.size > 15 * 1024 * 1024) throw new Error(`ملف Word ${name} يتجاوز 15 ميجابايت.`);
      const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      texts.push(`[محتوى ملف Word: ${name}]\n${result.value}`);
    } else if (lower.endsWith(".pdf") || file.type === "application/pdf") {
      if (file.size > 20 * 1024 * 1024) throw new Error(`ملف PDF ${name} يتجاوز 20 ميجابايت.`);
      const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
      const pages: string[] = [];
      let scannedPages = 0;
      for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
        const page = await pdf.getPage(pageNo);
        const content = await page.getTextContent();
        const pageText = content.items.map(item => "str" in item ? item.str : "").join(" ").trim();
        if (pageText.length > 30) { pages.push(`[صفحة ${pageNo}]\n${pageText}`); continue; }
        if (++scannedPages > 3) throw new Error(`ملف PDF ${name} به أكثر من 3 صفحات مصورة؛ قسّمه إلى أجزاء أصغر.`);
        const viewport = page.getViewport({ scale: 1.0 });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext("2d");
        if (!context) throw new Error("تعذر تجهيز صفحة PDF المصورة.");
        await page.render({ canvasContext: context, viewport }).promise;
        const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("تعذر تحويل صفحة PDF إلى صورة.")), "image/jpeg", 0.68));
        if (blob.size > 850 * 1024) throw new Error(`الصفحة المصورة ${pageNo} كبيرة جداً؛ قسّم الملف أو قلّل دقته.`);
        images.push({ mimeType: "image/jpeg", data: toBase64(await blob.arrayBuffer()) });
        pages.push(`[الصفحة ${pageNo} مصورة ومرفقة لـ Gemini Vision]`);
        canvas.width = 0;
        canvas.height = 0;
      }
      texts.push(`[محتوى PDF: ${name}]\n${pages.join("\n\n")}`);
    } else if (lower.endsWith(".doc")) {
      throw new Error("ملفات DOC القديمة غير مدعومة؛ احفظها بصيغة DOCX.");
    } else {
      throw new Error(`نوع الملف غير مدعوم: ${name}. استخدم صورة أو PDF أو DOCX.`);
    }
  }
  if (images.length > 3) throw new Error("الحد الأقصى 3 صور أو صفحات PDF مصورة في المهمة الواحدة.");
  return { text: texts.join("\n\n"), images };
}
