// 两种持久化方式共用同一个加密格式。Store 只写密文。
import { migrate } from "./schema.ts"
import type { Book } from "./model"
import { parseBook } from "./model.ts"
import { type Key, derive, seal, unlock } from "./vault.ts"

export type Snapshot = { id: string; time: number; original: boolean }
export interface Store {
  type: "file" | "browser"
  name: string
  read(): Promise<string>
  erase?(expected:string): Promise<void>
  permit?(): Promise<boolean>
  write(next: string, expected: string, original?: boolean): Promise<void>
  history?(): Promise<Snapshot[]>
  snapshot?(item: Snapshot): Promise<string>
}
export type Session = {
  link?: import("./sync.ts").Link
  store: Store | null
  key: Key | null
  raw: string
  book: Book
}
export const LIMIT = 48000000
const writeDenied = "本次未保存。请重试并允许编辑文件。若无法授权，请先复制未保存的内容，再用独立的 Edge 或 Chrome 窗口打开可写的档案副本。"
export const conflict = "档案已被别处修改，本次未覆盖。请先复制未保存的内容，锁定后重新打开。"
export const sizeError = "档案超过 48 MB，请先导出备份、精简记录后再试。"

export function checkParcel(raw: string) {
  if (raw.length > LIMIT) throw Error(sizeError)
  const x = JSON.parse(raw)
  if (
    !x ||
    x.format !== "ZX-1" ||
    typeof x.salt !== "string" ||
    x.salt.length !== 24 ||
    typeof x.iv !== "string" ||
    x.iv.length !== 16 ||
    typeof x.cipher !== "string" ||
    x.cipher.length < 24 ||
    Object.keys(x).length !== 4
  )
    throw Error("无法识别知行档案。")
}
class ArchiveError extends Error {}
export async function readArchiveFile(file: File) {
  if (file.size > LIMIT) throw Error(sizeError)
  const bytes = new Uint8Array(await file.arrayBuffer())
  const [a, b] = bytes
  const encoding = a === 0xff && b === 0xfe ? "utf-16le"
    : a === 0xfe && b === 0xff ? "utf-16be" : "utf-8"
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes)
  } catch {
    throw new ArchiveError("无法识别文件编码或文件已损坏。请保留原件，使用原网站直接导出的 JSON。")
  }
}
export function safeMessage(e: unknown, otherwise: string) {
  if (e instanceof ArchiveError) return e.message
  if (
    e instanceof Error &&
    [
      conflict,
      writeDenied,
      sizeError,
      "所选文件已有内容，请换一个新文件名。",
      "这个浏览器已建档，请直接解锁。",
    ].includes(e.message)
  )
    return e.message
  if (e instanceof Error && e.name === "QuotaExceededError")
    return "本次未保存：本机存储空间不足。请释放磁盘空间后重试，不要清除本站数据。"
  return otherwise
}
export async function newVault(
  store: Store,
  password: string,
  profile: Book["profile"] = {},
): Promise<Session> {
  if (password.length < 10 || !password.trim()) throw Error("密码至少需要 10 个字符。")
  if (await store.read())
    throw Error(
      store.type === "file"
        ? "所选文件已有内容，请换一个新文件名。"
        : "这个浏览器已建档，请直接解锁。",
    )
  const book: Book = { schema: 1, profile, rows: [] }
  const key = await derive(password)
  const raw = await seal(JSON.stringify(book), key)
  await store.write(raw, "")
  return { store, key, raw, book }
}
export async function readVault(store: Store, password: string): Promise<Session> {
  const raw = await store.read().catch(e => {
    throw new ArchiveError(safeMessage(e, "未能读取档案。请重新选择文件或检查浏览器存储权限。"))
  })
  return { store, raw, ...(await openArchive(raw, password)) }
}

export async function openArchive(raw: string, password: string, fillMissingText = false) {
  try {
    checkParcel(raw)
  } catch (e) {
    if (raw.length > LIMIT) throw new ArchiveError(sizeError)
    if (e instanceof SyntaxError) {
      const text = raw.trim()
      if (!text) throw new ArchiveError("这是空文件或只有空白。请检查下载是否完成，另存一份新备份。")
      if (/^<(?:!doctype\s+html|html|head|body)\b/i.test(text))
        throw new ArchiveError("选中的是网页，不是 JSON 备份。请登录原网站，在设置与备份中重新导出。")
      if (text.startsWith("{") && !text.endsWith("}"))
        throw new ArchiveError("JSON 可能被截断。请保留原件，检查下载是否完成，或重新导出到新文件。")
      throw new ArchiveError("文件内容不是有效的 JSON。请确认选择的是网站直接导出的备份，不要只改扩展名。")
    }
    throw new ArchiveError("未识别为知行 ZX-1 加密档案。请核对导出类型和版本，保留原文件。")
  }
  const opened = await unlock(raw, password).catch(() => {
    throw new ArchiveError("无法解密：密码不匹配或文件内容受损。网站备份请用导出时设置的备份密码。")
  })
  try {
    let data = opened.data
    if (fillMissingText) {
      const source = JSON.parse(data)
      if (source?.schema === 1 && Array.isArray(source.rows)) {
        for (const row of source.rows) {
          if (!Object.hasOwn(row, "text")) row.text = ""
        }
        data = JSON.stringify(source)
      }
    }
    return { book: parseBook(data), key: opened.key }
  } catch {
    throw new ArchiveError("已解密，但档案版本或记录格式与本地版不兼容。请保留原件，无需重试密码。")
  }
}

// 只从用户选择的文件读取。写入时再次要求目标为空，防止另一窗口刚刚建档。
export async function importBackup(file: File, password: string, target: Store = browserStore): Promise<Session> {
  if (file.size > LIMIT) throw Error(sizeError)
  if (await target.read()) throw Error("这个浏览器已建档，请直接解锁。")
  const { book, key } = await openArchive(await readArchiveFile(file), password, true)
  const raw = await seal(JSON.stringify(book), key)
  checkParcel(raw)
  await target.write(raw, "")
  return { store: target, book, key, raw }
}
export async function persist(session: Session, book: Book, key = session.key): Promise<Session> {
  // 在用户点击保存时申请写权限，不让加密等待消耗浏览器的用户操作时限。
  if (session.store?.permit && !(await session.store.permit().catch(() => false)))
    throw Error(writeDenied)
  try {
    if (session.book.schema === 2 && book.schema === 1)
      book = migrate(book, session.book.archiveId)
    else {
      if (session.book.schema === 2) book = { ...book, archiveId: session.book.archiveId }
      parseBook(JSON.stringify(book))
    }
  } catch {
    throw new ArchiveError("档案完整性检查失败，本次未保存。")
  }
  if (!session.store) return { ...session, book }
  if (!key) throw Error("请先解锁")
  const raw = await seal(JSON.stringify(book), key)
  checkParcel(raw)
  try {
    await session.store.write(raw, session.raw)
  } catch (e) {
    if (session.store.type === "file" && e instanceof Error && e.name === "NotAllowedError")
      throw Error(writeDenied)
    throw e
  }
  return { ...session, book, key, raw }
}

// Chromium 的用户授权文件接口。保存前先锁定写入，再与打开时的密文进行比较。
type Writer = {
  write: (v: string) => Promise<void>
  close: () => Promise<void>
  abort: () => Promise<void>
}
export type Handle = {
  name: string
  getFile(): Promise<File>
  createWritable(options?: { mode: "exclusive" }): Promise<Writer>
  requestPermission?(options: { mode: "readwrite" }): Promise<PermissionState>
}
type PickerOptions = {
  types: { description: string; accept: Record<string, string[]> }[]
  suggestedName?: string
}
type Pickers = {
  showSaveFilePicker?: (opts: PickerOptions) => Promise<Handle>
  showOpenFilePicker?: (opts: PickerOptions) => Promise<Handle[]>
}
const pick = globalThis as unknown as Pickers
export function canPick() {
  return !!(pick.showOpenFilePicker && pick.showSaveFilePicker)
}
const types = [{ description: "知行加密档案", accept: { "application/json": [".json"] } }]
export async function pickNew() {
  const handle = await pick.showSaveFilePicker!({ types, suggestedName: "我的知行档案.zx.json" })
  return fileStore(handle)
}
export async function pickExisting() {
  const [handle] = await pick.showOpenFilePicker!({ types })
  return fileStore(handle)
}
export function fileStore(handle: Handle) {
  const read = async () => {
    const file = await handle.getFile()
    return readArchiveFile(file)
  }
  return {
    type: "file" as const,
    name: handle.name,
    read,
    async permit() {
      return (
        !handle.requestPermission ||
        (await handle.requestPermission({ mode: "readwrite" })) === "granted"
      )
    },
    async write(next: string, expected: string) {
      checkParcel(next)
      const out = await handle.createWritable({ mode: "exclusive" })
      try {
        if ((await read()) !== expected) throw Error(conflict)
        await out.write(next)
        await out.close()
      } catch (e) {
        await out.abort().catch(() => {})
        throw e
      }
    },
  }
}

// 可选的单浏览器档案。在一个 IndexedDB 读写事务中检查版本并写入。
function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("zhixing.personal.local.v1", 1)
    req.onupgradeneeded = () => req.result.createObjectStore("book")
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(Error("数据库忙"))
  })
}
// 数组键与原有字符串账号键隔离，只列索引，不加载整批密文。
function range(key: string) {
  return IDBKeyRange.bound([key], [key, []])
}
async function history(key: string): Promise<Snapshot[]> {
  const db = await database()
  try {
    return await new Promise<Snapshot[]>((resolve,reject) => {
      const req = db.transaction("book").objectStore("book").getAllKeys(range(key))
      req.onsuccess = () => resolve(req.result.reverse().map(k => {
        const [,time,id,flag] = k as [string,number,string,number]
        return { time, id, original: flag === 1 }
      }))
      req.onerror = () => reject(req.error)
    })
  } finally { db.close() }
}
async function access(key: string | IDBValidKey[], change?: { next: string; expected: string; original?: boolean }): Promise<string> {
  const db = await database()
  try {
    return await new Promise<string>((resolve, reject) => {
      const tx = db.transaction("book", change ? "readwrite" : "readonly")
      const obj = tx.objectStore("book")
      const get = obj.get(key)
      let raw = "",
        stale = false
      let failure: unknown
      get.onsuccess = () => {
        raw = get.result ?? ""
        if (!change) return
        if (raw !== change.expected) {
          stale = true
          tx.abort()
          return
        }
        const commit = (keys: IDBValidKey[]) => {
          try {
            if (raw) {
              const recent = keys.filter(k => (k as IDBValidKey[])[3] === 0)
              if (!change.original)
                for (const old of recent.slice(0, Math.max(0,recent.length-4))) obj.delete(old)
              const last = keys.at(-1) as IDBValidKey[] | undefined
              const time = Math.max(Date.now(), Number(last?.[1] ?? 0)+1)
              obj.add(raw, [key,time,crypto.randomUUID(),change.original ? 1 : 0])
            }
            obj.put(change.next, key)
          } catch (e) {
            failure = e
            tx.abort()
          }
        }
        if (raw && typeof key === "string") {
          const keys = obj.getAllKeys(range(key))
          keys.onsuccess = () => commit(keys.result)
        } else commit([])
      }
      tx.onabort = () => reject(stale ? Error(conflict) : failure ?? tx.error)
      tx.oncomplete = () => resolve(raw)
    })
  } finally {
    db.close()
  }
}
export function browserSlot(key: string, name: string): Store {
  return {
    type: "browser",
    name,
    read: () => access(key),
    async erase(expected) {
      const db=await database()
      try {
        await new Promise<void>((resolve,reject)=>{
          const tx=db.transaction("book","readwrite")
          const obj=tx.objectStore("book")
          const read=obj.get(key)
          read.onsuccess=()=>{
            if (!expected || read.result!==expected) return tx.abort()
            obj.delete(key)
            obj.delete(range(key))
          }
          tx.oncomplete=()=>resolve()
          tx.onabort=()=>reject(Error(conflict))
        })
      } finally { db.close() }
    },
    history: () => history(key),
    snapshot: item => access([key,item.time,item.id,item.original ? 1 : 0]),
    async write(next, expected, original) {
      checkParcel(next)
      await access(key, { next, expected, original })
    },
  }
}
export const browserStore = browserSlot("single", "此浏览器的本地档案")
