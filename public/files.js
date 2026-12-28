import { check, validate } from './model.js'

export async function request(path, data) {
  let res
  try {
    res = await fetch(
      './' + path,
      data
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-SuperPanel': '1' },
            body: JSON.stringify(data),
          }
        : { cache: 'no-store' },
    )
  } catch {
    throw new Error('Server unavailable. Save a file to keep your changes.')
  }
  if (!(res.headers.get('content-type') || '').includes('application/json'))
    throw new Error('Account service unavailable. Run the SuperPanel server to sign in.')
  const result = await res.json()
  if (!res.ok) throw new Error(result.error || 'Could not save changes.')
  return result
}

const encode = (s) => new TextEncoder().encode(s)
function b64(bytes) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(s)
}
const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
async function fileKey(password, salt) {
  check(globalThis.crypto?.subtle, 'Password protection needs HTTPS or localhost.')
  const material = await crypto.subtle.importKey('raw', encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}
const format = 'robin-superpanel-v1'
export async function pack(data, password = '') {
  validate(data)
  if (!password) return JSON.stringify({ format, data })
  check(password.length >= 8, 'Use at least 8 characters for the file password.')
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await fileKey(password, salt)
  const raw = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encode(JSON.stringify(data)))
  return JSON.stringify({ format, salt: b64(salt), iv: b64(iv), encrypted: b64(new Uint8Array(raw)) })
}
export async function unpack(raw, password = '') {
  let file
  try {
    file = JSON.parse(raw)
  } catch {
    throw new Error('Choose a valid SuperPanel file.')
  }
  check(file?.format === format, 'Unrecognised SuperPanel file format.')
  if (!file.encrypted) return validate(file.data)
  check(password, 'Enter the file password to open this layout.')
  check(globalThis.crypto?.subtle, 'Use HTTPS or localhost to open protected files.')
  try {
    const key = await fileKey(password, bytes(file.salt))
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes(file.iv) },
      key,
      bytes(file.encrypted),
    )
    file.data = JSON.parse(new TextDecoder().decode(plain))
  } catch {
    throw new Error('Check the password. The file could also be damaged.')
  }
  return validate(file.data)
}
export function download(filename, raw) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }))
  a.download = filename
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
