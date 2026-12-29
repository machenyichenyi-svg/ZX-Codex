import { parseBook, type Book } from "./model.ts"

// 数据版本与应用发布版本、ZX-1 加密封装版本各自独立。
export const CURRENT_SCHEMA = 2

export function migrate(input: Book, archiveId?: string): Book {
  const book = input.schema === 1
    ? { ...input, schema: 2, archiveId: archiveId ?? crypto.randomUUID() }
    : input
  if (book.schema !== CURRENT_SCHEMA) throw Error("不支持的档案版本")
  return parseBook(JSON.stringify(book))
}
