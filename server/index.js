import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, extname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto'
import { promisify } from 'node:util'
import { gzipSync } from 'node:zlib'
import { check, Invalid, blank } from '../public/model.js'
import { openStore, Conflict } from './store.js'
import { standaloneFiles } from '../standalone/assets.mjs'

const derive = promisify(scrypt)
const random = () => randomBytes(32).toString('hex')
const hash = (t) => createHash('sha256').update(t).digest('hex')
const now = () => new Date().toISOString()
const lifetime = 7 * 24 * 60 * 60
async function hashPassword(password, salt = random()) {
  check(
    typeof password === 'string' && password.length >= 8 && password.length <= 256,
    'Use a password of 8 to 256 characters.',
  )
  const key = await derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 })
  return salt + ':' + key.toString('hex')
}
async function verify(password, row) {
  const expected = row?.password_hash ?? '0'.repeat(193)
  const actual = await hashPassword(password, row?.password_hash.split(':')[0])
  check(
    timingSafeEqual(Buffer.from(expected), Buffer.from(actual)) && valid(row),
    'Check your login and password or contact the server owner.',
  )
}
function valid(row) {
  return row?.validity === 'Active' && (!row.expires || row.expires > now())
}
class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
const profileFields = [
  'name',
  'address',
  'email1',
  'email2',
  'phone1',
  'phone2',
  'forum',
  'panel',
  'comments',
]
function profile(data) {
  return profileFields.map((key) => {
    if (key === 'forum') return data.forum === true ? 1 : 0
    const s = data[key] ?? ''
    check(
      typeof s === 'string' && s.length <= 2048 && !s.includes('\0'),
      'Profile fields allow up to 2048 characters.',
    )
    return s.trim()
  })
}
async function body(req) {
  // Cross-origin forms cannot set this header. No cross-origin requests are allowed.
  if (
    req.headers['x-superpanel'] !== '1' ||
    req.headers['sec-fetch-site'] === 'cross-site' ||
    !req.headers['content-type']?.startsWith('application/json')
  )
    throw new HttpError(403, 'Invalid request origin.')
  const parts = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 4_100_000) throw new HttpError(413, 'File is too large.')
    parts.push(chunk)
  }
  try {
    const data = JSON.parse(Buffer.concat(parts).toString())
    if (data && typeof data === 'object' && !Array.isArray(data)) return data
  } catch {}
  throw new Invalid('Expected a JSON object.')
}
const dir = new URL('../public/', import.meta.url)
const mime = {
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
}
function staticFiles() {
  const files = new Map()
  function add(name, bytes) {
    const type = mime[extname(name)]
    files.set('/' + name, { type, bytes, compressed: gzipSync(bytes), etag: '"' + hash(bytes) + '"' })
  }
  for (const name of readdirSync(dir)) {
    if (mime[extname(name)]) add(name, readFileSync(new URL(name, dir)))
  }
  for (const [name, bytes] of standaloneFiles()) {
    const shared = files.get('/' + name)
    if (shared && shared.bytes.equals(bytes)) files.set('/standalone/' + name, shared)
    else add('standalone/' + name, bytes)
  }
  return files
}
export function application(path) {
  const { db, read, write, transaction } = openStore(path)
  const files = staticFiles()
  const limits = new Map()
  let busy = 0
  async function handle(req, res, url) {
    const token = hash(req.headers.cookie?.match(/(?:^|; *)robin=([a-f0-9]{64})(?:;|$)/)?.[1] || '')
    const cookie = (value, age) => {
      const secure =
        req.socket.encrypted ||
        req.headers['x-forwarded-proto'] === 'https' ||
        process.env.SECURE_COOKIE === '1'
      res.setHeader(
        'Set-Cookie',
        `robin=${value}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`,
      )
    }
    function issue(owner) {
      const value = random()
      db.prepare('DELETE FROM sessions WHERE expires<=? OR token_hash=?').run(Date.now(), token)
      db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(hash(value), owner, Date.now() + lifetime * 1000)
      cookie(value, lifetime)
    }
    function user() {
      const u = db
        .prepare(
          `SELECT u.* FROM users u JOIN sessions s USING(owner_id)
        WHERE s.token_hash=? AND s.expires>?`,
        )
        .get(token, Date.now())
      return valid(u) ? u : null
    }
    function session(owner) {
      const u = db.prepare('SELECT * FROM users WHERE owner_id=?').get(owner)
      delete u.password_hash
      return { user: u, ...read(owner) }
    }
    if (req.method === 'GET' && url === '/session') {
      const u = user()
      return u ? session(u.owner_id) : { user: null }
    }
    if (req.method !== 'POST') throw new HttpError(404, 'Unknown request.')
    const data = await body(req)
    if (url === '/signup' || url === '/login') {
      const ip = req.socket.remoteAddress
      const t = Date.now()
      for (const [key, v] of limits) if (v.until < t) limits.delete(key)
      if (!limits.has(ip)) limits.set(ip, { until: t + 60000, count: 0 })
      if (++limits.get(ip).count > 24 || busy >= 4)
        throw new HttpError(429, 'Too many attempts. Try again in a minute.')
      check(
        typeof data.login === 'string' && /^[A-Za-z0-9@._+-]{3,80}$/.test(data.login),
        'Use 3–80 letters, digits or @ . _ + - for your login.',
      )
      busy++
      try {
        const find = db.prepare('SELECT * FROM users WHERE login=?')
        let owner
        if (url === '/signup') {
          const digest = await hashPassword(data.password)
          owner = random()
          transaction(() => {
            check(!find.get(data.login), 'This login is in use.')
            db.prepare(
              `INSERT INTO users (owner_id,login,password_hash,${profileFields.join(',')},entered,last_used)
              VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            ).run(owner, data.login, digest, ...profile(data), now(), now())
            write(owner, data.data ?? blank(), 0)
            issue(owner)
          })
        } else {
          const u = find.get(data.login)
          await verify(data.password, u)
          check(find.get(data.login)?.password_hash === u.password_hash, 'Sign in again.')
          owner = u.owner_id
          db.prepare('UPDATE users SET last_used=? WHERE owner_id=?').run(now(), owner)
          issue(owner)
        }
        return session(owner)
      } finally {
        busy--
      }
    }
    if (url === '/logout') {
      db.prepare('DELETE FROM sessions WHERE token_hash=?').run(token)
      cookie('', 0)
      return {}
    }
    const u = user()
    if (!u || u.owner_id !== data.owner)
      throw new HttpError(401, 'Session changed. Save a local file, then sign in again.')
    if (url === '/save') {
      const revision = transaction(() => write(u.owner_id, data.data, data.revision))
      return { revision }
    }
    if (url === '/profile' || url === '/remove') {
      const sensitive = url === '/remove' || data.newPassword
      let digest
      if (sensitive) {
        await verify(data.password, u)
        if (data.newPassword) digest = await hashPassword(data.newPassword)
        check(user()?.password_hash === u.password_hash, 'Sign in again.')
      }
      if (url === '/remove') {
        db.prepare('DELETE FROM users WHERE owner_id=?').run(u.owner_id)
        cookie('', 0)
        return {}
      }
      transaction(() => {
        db.prepare(`UPDATE users SET ${profileFields.map((k) => k + '=?').join(',')} WHERE owner_id=?`).run(
          ...profile(data),
          u.owner_id,
        )
        if (digest) {
          db.prepare('UPDATE users SET password_hash=? WHERE owner_id=?').run(digest, u.owner_id)
          db.prepare('DELETE FROM sessions WHERE owner_id=?').run(u.owner_id)
          issue(u.owner_id)
        }
      })
      return { user: session(u.owner_id).user }
    }
    throw new HttpError(404, 'Unknown request.')
  }
  const server = createServer(async (req, res) => {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'",
    )
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const url = req.url.split('?')[0]
    if (url === '/standalone') return res.writeHead(308, { Location: '/standalone/' }).end()
    const file = files.get(url === '/' || url === '/standalone/' ? url + 'index.html' : url)
    if (file && ['GET', 'HEAD'].includes(req.method)) {
      res.setHeader('Content-Type', file.type)
      res.setHeader('ETag', file.etag)
      res.setHeader('Cache-Control', 'no-cache')
      res.setHeader('Vary', 'Accept-Encoding')
      if (req.headers['if-none-match'] === file.etag) return res.writeHead(304).end()
      const zip = req.headers['accept-encoding']?.includes('gzip')
      if (zip) res.setHeader('Content-Encoding', 'gzip')
      return res.end(zip ? file.compressed : file.bytes)
    }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/json')
    try {
      res.end(JSON.stringify(await handle(req, res, url)))
    } catch (e) {
      const status =
        e instanceof Invalid ? 400 : e instanceof Conflict ? 409 : e instanceof HttpError ? e.status : 500
      if (status === 500) console.error(e)
      res
        .writeHead(status)
        .end(JSON.stringify({ error: status === 500 ? 'Could not complete the request.' : e.message }))
    }
  })
  server.on('close', () => db.close())
  return server
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const path = resolve(process.env.ROBIN_DB || 'data/robin.sqlite')
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const port = Number(process.env.PORT || 3000)
  const host = process.env.HOST || '127.0.0.1'
  const server = application(path)
  server.listen(port, host, () => {
    const url = `http://${host}:${server.address().port}`
    console.log('SuperPanel listening on ' + url)
    if (process.platform === 'win32' && host === '127.0.0.1' && process.argv.includes('--open')) {
      execFile('rundll32.exe', ['url.dll,FileProtocolHandler', url], (err) => {
        if (err) console.log('Open the address above in your browser.')
      })
    }
  })
}
