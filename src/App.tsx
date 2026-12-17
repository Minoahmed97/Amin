import { useEffect, useState } from "react";
import { listRecords, saveRecord, deleteRecord, type LocalRecord } from "./lib/db";
import { ingestFiles } from "./lib/ingest";
import type { GeminiImagePart } from "./workflows/amin";

type Page = "deconstruct" | "draft" | "vault" | "editor" | "cases";
type TaskKind = "deconstruct" | "draft" | "extract" | "chat" | "ocr";
const pages: Array<{id:Page;label:string}> = [{id:"deconstruct",label:"التفنيد"},{id:"draft",label:"الصياغة القانونية"},{id:"vault",label:"خزينة النماذج السابقة"},{id:"editor",label:"محرر المستندات"},{id:"cases",label:"سجل القضايا المتداولة"}];
function uid(){return crypto.randomUUID();}

export default function App(){
 const [authenticated,setAuthenticated]=useState<boolean|null>(null); const [username,setUsername]=useState(""); const [password,setPassword]=useState(""); const [loginError,setLoginError]=useState("");
 const [page,setPage]=useState<Page>("deconstruct"); const [records,setRecords]=useState<LocalRecord[]>([]); const [busy,setBusy]=useState(false); const [status,setStatus]=useState("");
 const [facts,setFacts]=useState(""); const [requests,setRequests]=useState(""); const [freeRequest,setFreeRequest]=useState(""); const [docType,setDocType]=useState(""); const [result,setResult]=useState(""); const [runId,setRunId]=useState(""); const [caseName,setCaseName]=useState(""); const [editorText,setEditorText]=useState(""); const [fileStatus,setFileStatus]=useState(""); const [attachedImages,setAttachedImages]=useState<GeminiImagePart[]>([]);
 useEffect(()=>{ void fetch("/api/auth").then(r=>r.json()).then(d=>setAuthenticated(Boolean(d.authenticated))).catch(()=>setAuthenticated(false)); },[]);
 useEffect(()=>{ if(authenticated){ void (async()=>{ const all=await listRecords().catch(()=>[]); setRecords(all); const running=all.find(r=>r.kind==="task" && (r.data as {status?:string;runId?:string}).status==="running" && (r.data as {runId?:string}).runId); if(running){const d=running.data as {runId:string;taskId:string};setRunId(d.runId);setBusy(true);setStatus("جارٍ استعادة متابعة المهمة المحفوظة…");void poll(d.runId,d.taskId);}else{const completed=all.find(r=>r.kind==="task" && (r.data as {status?:string;result?:string}).status==="completed" && (r.data as {result?:string}).result);if(completed)setResult((completed.data as {result:string}).result);} })(); } },[authenticated]);
 async function refreshRecords(){setRecords(await listRecords().catch(()=>[]));}
 async function login(e:React.FormEvent){e.preventDefault();setLoginError("");const r=await fetch("/api/auth",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username,password})});const d=await r.json();if(!r.ok){setLoginError(d.error||"تعذر تسجيل الدخول");return;}setAuthenticated(true);}
 async function logout(){await fetch("/api/auth",{method:"DELETE"});setAuthenticated(false);setPassword("");}
 async function saveLocal(kind:LocalRecord["kind"],title:string,data:unknown){await saveRecord({id:uid(),kind,title,data,updatedAt:Date.now()});await refreshRecords();}
 async function startTask(kind:TaskKind,prompt:string,vision=false,images:GeminiImagePart[]=[]){if(!prompt.trim())return;setBusy(true);setStatus("جارٍ تسجيل المهمة وبدء التنفيذ المتسلسل…");setResult("");const taskId=uid();const base={taskId,kind,prompt,vision};await saveRecord({id:taskId,kind:"task",title:`مهمة ${kind}`,data:{...base,images,status:"queued"},updatedAt:Date.now()});await refreshRecords();try{const response=await fetch("/api/tasks",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...base,vision:vision||images.length>0,images})});const data=await response.json();if(!response.ok)throw new Error(data.error||"تعذر بدء المهمة");setRunId(data.runId);await saveRecord({id:taskId,kind:"task",title:`مهمة ${kind}`,data:{...base,images,runId:data.runId,status:"running"},updatedAt:Date.now()});await refreshRecords();setStatus("بدأت المهمة في الخلفية. يمكنك مغادرة الصفحة والعودة لمتابعة حالتها.");await poll(data.runId,taskId);}catch(e){const message=e instanceof Error?e.message:"حدث خطأ أثناء بدء المهمة";setStatus(message);await saveRecord({id:taskId,kind:"task",title:"مهمة لم تبدأ",data:{...base,images,status:"start_failed",error:message},updatedAt:Date.now()});await refreshRecords();setBusy(false);}}
 async function poll(id:string,taskId:string){
  let retryDelay=3000;
  while(true){
   await new Promise(r=>setTimeout(r,retryDelay));
   try{
    const response=await fetch(`/api/tasks/${encodeURIComponent(id)}`,{cache:"no-store",headers:{"Cache-Control":"no-cache"}});
    if(response.status===401){setStatus("انتهت جلسة الدخول. سجّل الدخول مجدداً وستُستعاد متابعة المهمة من الجهاز.");setBusy(false);return;}
    const data=await response.json().catch(()=>({}));
    if(!response.ok){
     if(response.status>=500||response.status===429){throw new Error(data.error||"الخادم غير متاح مؤقتاً");}
     throw new Error(data.error||"تعذر العثور على المهمة أو متابعة حالتها.");
    }
    retryDelay=4000;
    if(data.status==="completed"){
     const text=typeof data.result==="string"?data.result:JSON.stringify(data.result);
     setResult(text);setStatus("اكتملت المهمة.");
     await saveRecord({id:taskId,kind:"task",title:"مهمة مكتملة",data:{taskId,runId:id,status:"completed",result:text},updatedAt:Date.now()});
     await refreshRecords();
     navigator.serviceWorker?.controller?.postMessage({type:"TASK_COMPLETED",message:"اكتملت المهمة."});
     setBusy(false);return;
    }
    if(data.status==="failed"||data.status==="cancelled"){
     const message=data.error||`انتهت المهمة بالحالة: ${data.status}`;
     setStatus(message);
     await saveRecord({id:taskId,kind:"task",title:"مهمة غير مكتملة",data:{taskId,runId:id,status:data.status,error:message},updatedAt:Date.now()});
     await refreshRecords();setBusy(false);return;
    }
    setStatus("المهمة مستمرة في الخلفية؛ ستظل المتابعة قائمة حتى وصول النتيجة.");
   }catch(error){
    const message=error instanceof Error?error.message:"انقطع الاتصال مؤقتاً";
    if(message.includes("تعذر العثور على المهمة")||message.includes("غير موجود")){setStatus(message);setBusy(false);return;}
    setStatus("تعذر الاتصال مؤقتاً؛ لم تُحذف المهمة أو مدخلاتها. ستُعاد محاولة المتابعة تلقائياً.");
    retryDelay=Math.min(Math.round(retryDelay*1.6),20000);
   }
  }
 }
 async function loadCase(record:LocalRecord){const data=record.data as {facts?:string;requests?:string;result?:string};setFacts(data.facts||"");setRequests(data.requests||"");setResult(data.result||"");setPage("deconstruct");}
 async function handleDocuments(e:React.ChangeEvent<HTMLInputElement>){const files=Array.from(e.target.files||[]);if(!files.length)return;setFileStatus("جارٍ استخراج النصوص وتجهيز الصور محلياً…");try{const extracted=await ingestFiles(files);if(extracted.text)setFacts(previous=>previous?previous+"\n\n"+extracted.text:extracted.text);setAttachedImages(previous=>[...previous,...extracted.images]);setFileStatus(`تمت معالجة ${files.length} ملف/ملفات؛ أُضيفت ${extracted.images.length} صورة أو صفحة مصورة لمسار Gemini Vision.`);}catch(error){setFileStatus(error instanceof Error?error.message:"تعذر قراءة الملفات.");}finally{e.target.value="";}}
 async function addTemplate(e:React.ChangeEvent<HTMLInputElement>){const file=e.target.files?.[0];if(!file)return;const data=await file.arrayBuffer();await saveLocal("template",file.name,{name:file.name,type:file.type,size:file.size,bytes:Array.from(new Uint8Array(data))});e.target.value="";}
 async function enableNotifications(){if(!("Notification" in window)){setStatus("هذا المتصفح لا يدعم الإشعارات.");return;}const permission=await Notification.requestPermission();setStatus(permission==="granted"?"تم السماح بإشعارات المتصفح.":"لم يتم منح إذن الإشعارات.");}
 if(authenticated===null)return <main className="center"><p>جارٍ التحقق من جلسة الدخول…</p></main>;
 if(!authenticated)return <main className="login-wrap"><form className="login-card" onSubmit={login}><div className="brand-mark">أ</div><h1>أمين</h1><p>مساعد المحامي المصري</p><label>اسم المستخدم<input value={username} onChange={e=>setUsername(e.target.value)} autoComplete="username" required /></label><label>كلمة المرور<input type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" required /></label>{loginError&&<p className="error">{loginError}</p>}<button className="primary">دخول</button></form></main>;
 return <div className="app-shell"><header className="topbar"><div><strong>أمين</strong><small>مساعد المحامي المصري</small></div><div className="inline"><button className="ghost" onClick={()=>void enableNotifications()}>تفعيل الإشعارات</button><button className="ghost" onClick={logout}>تسجيل الخروج</button></div></header><nav className="nav">{pages.map(p=><button key={p.id} className={page===p.id?"active":""} onClick={()=>setPage(p.id)}>{p.label}</button>)}</nav><main className="content">
 {page==="deconstruct"&&<section><h2>واجهة التفنيد</h2><p className="muted">الأساس التحليلي للقضية</p><label className="upload">إرفاق صور أو PDF أو Word (DOCX)<input type="file" accept="image/png,image/jpeg,image/webp,.pdf,.docx" multiple onChange={e=>void handleDocuments(e)} /></label>{fileStatus&&<p className="muted">{fileStatus}</p>}<label>الوقائع<textarea rows={9} value={facts} onChange={e=>setFacts(e.target.value)} placeholder="أدخل الوقائع أو النص المستخرج من الأوراق…" /></label><label>الطلبات<textarea rows={4} value={requests} onChange={e=>setRequests(e.target.value)} placeholder="اكتب طلباتك أو اتركها فارغة…" /></label><button className="primary" disabled={busy} onClick={()=>void startTask("deconstruct",`أنت مساعد قانوني مصري دقيق. حلل الوقائع التالية دون اختلاق وقائع أو مواد أو أحكام. ميّز بين الثابت والمجهول، وحدد نوع المستند والعمل القانوني المناسب، ولا تنسب نصاً قانونياً إلا إذا كنت متأكداً منه.\nالوقائع:\n${facts}\nالطلبات التي حددها المحامي:\n${requests}\nقدّم تقرير التفنيد ورسالة تنفيذ للصياغة. إذا أُرفقت صور أو صفحات PDF مصورة فافحصها بصرياً واستخرج النصوص والأسماء والتواريخ والأرقام بدقة، وميّز غير المقروء.` ,attachedImages.length>0,attachedImages)}>بدء التفنيد</button></section>}
 {page==="draft"&&<section><h2>واجهة الصياغة القانونية</h2><div className="subtabs"><button onClick={()=>setDocType("مسار التفنيد")}>مسار التفنيد</button><button onClick={()=>setDocType("مسار الصياغة الحرة")}>مسار الصياغة الحرة</button></div><p className="muted">{docType||"اختر مسار الصياغة"}</p><label>نوع العمل القضائي<input value={freeRequest} onChange={e=>setFreeRequest(e.target.value)} placeholder="اكتب نوع المستند أو العمل القضائي بحرية…" /></label><label className="upload">إرفاق صور أو PDF أو Word (DOCX)<input type="file" accept="image/png,image/jpeg,image/webp,.pdf,.docx" multiple onChange={e=>void handleDocuments(e)} /></label>{fileStatus&&<p className="muted">{fileStatus}</p>}<label>الوقائع / حزمة التفنيد<textarea rows={8} value={facts} onChange={e=>setFacts(e.target.value)} /></label><label>الطلبات<textarea rows={3} value={requests} onChange={e=>setRequests(e.target.value)} /></label><button className="primary" disabled={busy} onClick={()=>void startTask("draft",`صغ العمل القانوني المطلوب في إطار القانون المصري فقط. لا تختلق وقائع أو مواد أو أحكاماً. نوع المسار: ${docType}. نوع العمل: ${freeRequest}. الوقائع: ${facts}. طلبات المحامي: ${requests}. اكتب المستند كاملاً.` ,attachedImages.length>0,attachedImages)}>إنشاء الصياغة</button></section>}
 {page==="vault"&&<section><h2>خزينة النماذج السابقة</h2><label className="upload">إضافة نموذج Word<input type="file" accept=".doc,.docx" onChange={e=>void addTemplate(e)} /></label>{records.filter(r=>r.kind==="template").map(r=><article className="record" key={r.id}><span>{r.title}</span><button className="danger" onClick={()=>void deleteRecord(r.id).then(refreshRecords)}>حذف</button></article>)}</section>}
 {page==="editor"&&<section><h2>محرر المستندات</h2><div className="toolbar"><select aria-label="نوع الخط"><option>Arial</option><option>Traditional Arabic</option><option>Amiri</option></select><button onClick={()=>document.execCommand("bold")}>عريض</button><button onClick={()=>document.execCommand("italic")}>مائل</button><button onClick={()=>document.execCommand("underline")}>تسطير</button><button onClick={()=>window.print()}>طباعة</button></div><textarea className="editor" value={editorText||result} onChange={e=>setEditorText(e.target.value)} placeholder="انقل الصياغة النهائية إلى المحرر هنا…" /><button className="primary" onClick={()=>void saveLocal("task","مستند محرر",{text:editorText||result})}>حفظ محلي</button></section>}
 {page==="cases"&&<section><h2>سجل القضايا المتداولة</h2><div className="inline"><input value={caseName} onChange={e=>setCaseName(e.target.value)} placeholder="اسم القضية" /><button className="primary" onClick={()=>void saveLocal("case",caseName||"قضية جديدة",{facts,requests,result})}>حفظ القضية</button></div>{records.filter(r=>r.kind==="case").map(r=><article className="record" key={r.id}><button className="link" onClick={()=>void loadCase(r)}>{r.title}</button><button className="danger" onClick={()=>void deleteRecord(r.id).then(refreshRecords)}>حذف</button></article>)}</section>}
 {status&&<div className="status" role="status">{busy&&<span className="spinner"/>}{status}{runId&&<small>معرّف التشغيل: {runId}</small>}</div>}{result&&<section className="result"><h3>النتيجة</h3><pre>{result}</pre><div className="inline"><button onClick={()=>void navigator.clipboard.writeText(result)}>نسخ النتيجة</button><button onClick={()=>{setEditorText(result);setPage("editor");}}>نقل إلى المحرر</button></div></section>}
 </main></div>;
}
