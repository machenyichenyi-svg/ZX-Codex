// A personal passphrase stays in the browser. A fresh IV is used on every save.
export type Key = { salt: string; key: CryptoKey }
export type Parcel = { format: "ZX-1"; salt: string; iv: string; cipher: string }
function encode(value: Uint8Array) {
  let str = ""
  for (let i = 0; i < value.length; i += 16384)
    str += String.fromCharCode(...value.subarray(i, i + 16384))
  return btoa(str)
}
function decode(str: string) {
  return Uint8Array.from(atob(str), (s) => s.charCodeAt(0))
}
const utf8 = new TextEncoder()
const aad = utf8.encode("journal:ZX-1")
export function locked(s: string) {
  return JSON.parse(s)?.format === "ZX-1"
}
export async function derive(
  password: string,
  salt = encode(crypto.getRandomValues(new Uint8Array(16))),
): Promise<Key> {
  const raw = await crypto.subtle.importKey("raw", utf8.encode(password), "PBKDF2", false, [
    "deriveKey",
  ])
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: decode(salt), iterations: 600000 },
    raw,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  )
  return { salt, key }
}
export async function seal(data: string, k: Key) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const body = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad },
    k.key,
    utf8.encode(data),
  )
  return JSON.stringify({
    format: "ZX-1",
    salt: k.salt,
    iv: encode(iv),
    cipher: encode(new Uint8Array(body)),
  })
}
export async function unlock(s: string, pw: string | Key) {
  const blob = JSON.parse(s) as Parcel
  if (blob.format !== "ZX-1") throw Error("无法识别这份备份")
  const k = typeof pw === "string" ? await derive(pw, blob.salt) : pw
  const data = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: decode(blob.iv), additionalData: aad },
    k.key,
    decode(blob.cipher),
  )
  return { data: new TextDecoder().decode(data), key: k }
}
