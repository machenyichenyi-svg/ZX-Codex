import { browserSlot, browserStore, conflict, openArchive, readArchiveFile, safeMessage } from "./storage.ts"
import { derive, seal } from "./vault.ts"
import { migrate } from "./schema.ts"

function account(name: string) {
  const id = name.trim().normalize("NFKC").toLowerCase()
  if (!/^[\p{L}\p{N}_.@-]{1,48}$/u.test(id))
    throw Error("账号可用中英文、数字或 _ . @ -，最多 48 个字符。")
  return browserSlot("account:" + id, id)
}

type Source = { password: string; file?: File }

export async function register(name: string, password: string, source?: Source) {
  const store = account(name)
  if (password.length < 10 || !password.trim()) throw Error("密码至少需要 10 个字符。")
  const taken = "此账号已注册，请登录或换一个账号。"
  if (await store.read()) throw Error(taken)
  let book = { schema: 1, profile: {}, rows: [] } as import("./model.ts").Book
  if (source) {
    const raw = source.file ? await readArchiveFile(source.file) : await browserStore.read()
    if (!raw) throw Error("未找到旧档案，请选择加密备份。")
    book = (await openArchive(raw, source.password, true)).book
    delete book.sync
  }
  const raw = await seal(JSON.stringify(migrate(book)), await derive(password))
  try {
    // 空值比较和写入在同一事务内完成，避免两个窗口同时注册时覆盖。
    await store.write(raw, "")
  } catch (e) {
    if (e instanceof Error && e.message === conflict) throw Error(taken)
    throw e
  }
}

export async function login(name: string, password: string) {
  const store = account(name)
  const raw = await store.read()
  const invalid = "账号或密码不正确，请确认使用的是注册时的设备和浏览器。"
  if (!raw) throw Error(invalid)
  const opened = await openArchive(raw, password, true).catch(e => {
    const message = safeMessage(e, invalid)
    throw Error(message.startsWith("无法解密") ? invalid : message)
  })
  if (opened.book.schema === 1) {
    const book = migrate(opened.book)
    const next = await seal(JSON.stringify(book), opened.key)
    await store.write(next, raw, true)
    return { store, raw: next, book, key: opened.key }
  }
  return { store, raw, ...opened }
}
