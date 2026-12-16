const DB_NAME = "nava-ai";
const DB_VERSION = 1;

let dbPromise;

export function openDatabase() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("chats")) {
        const chats = db.createObjectStore("chats", { keyPath: "id" });
        chats.createIndex("updatedAt", "updatedAt");
      }
      if (!db.objectStoreNames.contains("settings")) {
        db.createObjectStore("settings", { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("خطا در باز کردن پایگاه داده."));
    request.onblocked = () => reject(new Error("پایگاه داده در تب دیگری در حال به‌روزرسانی است."));
  });
  return dbPromise;
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("خطا در ذخیره‌سازی محلی."));
  });
}

export async function getAllChats() {
  const db = await openDatabase();
  const chats = await requestResult(db.transaction("chats", "readonly").objectStore("chats").getAll());
  return chats.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export async function getChat(id) {
  const db = await openDatabase();
  return requestResult(db.transaction("chats", "readonly").objectStore("chats").get(id));
}

export async function putChat(chat) {
  const db = await openDatabase();
  return requestResult(db.transaction("chats", "readwrite").objectStore("chats").put(chat));
}

export async function removeChat(id) {
  const db = await openDatabase();
  return requestResult(db.transaction("chats", "readwrite").objectStore("chats").delete(id));
}

export async function getSettings() {
  const db = await openDatabase();
  const record = await requestResult(db.transaction("settings", "readonly").objectStore("settings").get("main"));
  return record?.value || {};
}

export async function putSettings(value) {
  const db = await openDatabase();
  return requestResult(db.transaction("settings", "readwrite").objectStore("settings").put({
    id: "main",
    value,
    updatedAt: Date.now()
  }));
}

export async function clearAllChats() {
  const db = await openDatabase();
  return requestResult(db.transaction("chats", "readwrite").objectStore("chats").clear());
}
