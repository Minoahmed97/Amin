export type LocalRecord = { id: string; kind: "case" | "template" | "task"; title: string; data: unknown; updatedAt: number };
const DB_NAME = "amin-local";
const STORE = "records";
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: "id" }); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function saveRecord(record: LocalRecord): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => { const tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).put(record); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
  db.close();
}
export async function listRecords(kind?: LocalRecord["kind"]): Promise<LocalRecord[]> {
  const db = await openDb();
  const rows = await new Promise<LocalRecord[]>((resolve, reject) => { const req = db.transaction(STORE, "readonly").objectStore(STORE).getAll(); req.onsuccess = () => resolve(req.result as LocalRecord[]); req.onerror = () => reject(req.error); });
  db.close();
  return rows.filter(row => !kind || row.kind === kind).sort((a,b) => b.updatedAt-a.updatedAt);
}
export async function deleteRecord(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve,reject) => { const tx=db.transaction(STORE,"readwrite"); tx.objectStore(STORE).delete(id); tx.oncomplete=()=>resolve(); tx.onerror=()=>reject(tx.error); });
  db.close();
}
