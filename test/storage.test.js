import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { openStore, Conflict } from '../server/store.js'
import { application } from '../server/index.js'
import { example } from '../public/example.js'
import { blank, clone } from '../public/model.js'
import { pack, unpack } from '../public/files.js'

test('relational round trip, dependent rows and transaction rollback', () => {
  const { db, write, read, transaction } = openStore(':memory:')
  const owner = 'test'
  db.prepare(`INSERT INTO users VALUES (?,?,?,'','','','','','',0,'','','','',NULL,'Active')`).run(
    owner,
    'tester',
    'test',
  )
  const d = example()
  d.inputs[0].low.steps[0] = ['loco', '0127']
  d.inputs[0].low.steps[1] = ['link', 50, 'High', 11]
  d.inputs[0].high.steps[3] = ['add', 0, -15]
  const save = (data, rev) => transaction(() => write(owner, data, rev))
  assert.equal(save(d, 0), 1)
  assert.deepEqual(read(owner), { data: d, revision: 1 })
  const count = (table) => db.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n
  for (const [table, n] of [
    ['datasets', 1],
    ['inputs', 100],
    ['steps', 2000],
    ['configuration', 8],
  ])
    assert.equal(count(table), n)
  assert.throws(() => save(blank(), 0), Conflict)
  const damaged = clone(d)
  damaged.inputs[49].high.steps.pop()
  assert.throws(() => save(damaged, 1))
  assert.deepEqual(read(owner).data, d)
  const next = blank()
  save(next, 1)
  assert.deepEqual(read(owner), { data: next, revision: 2 })
  assert.equal(count('steps'), 2000)
  db.exec('DELETE FROM users')
  for (const name of ['datasets', 'inputs', 'steps', 'configuration']) assert.equal(count(name), 0)
  db.close()
})

test('files retain all layout fields, reject extra fields and verify passwords', async () => {
  const d = example()
  const plain = await pack(d)
  assert.deepEqual(await unpack(plain), d)
  const data = JSON.parse(plain)
  data.data.owner = 'someone'
  await assert.rejects(unpack(JSON.stringify(data)), /unexpected/)
  const protectedFile = await pack(d, 'a long test password')
  assert.ok(!protectedFile.includes('Station approach'))
  await assert.rejects(unpack(protectedFile, 'wrong password'))
  assert.deepEqual(await unpack(protectedFile, 'a long test password'), d)
})

test('account sign-in, ownership, concurrent edits, updates and deletion', async (t) => {
  const server = application(':memory:').listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  function client() {
    let cookie = ''
    return async (url, body, expected = 200) => {
      const res = await fetch(`http://127.0.0.1:${server.address().port}/${url}`, {
        method: body ? 'POST' : 'GET',
        headers: { cookie, 'x-superpanel': '1', 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      })
      if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0]
      const result = await res.json()
      assert.equal(res.status, expected, result.error)
      assert.ok(!JSON.stringify(result).includes('password_hash'))
      return result
    }
  }
  const alice = client(),
    bob = client(),
    other = client()
  const credentials = { login: 'Alice', password: 'only-for-testing' }
  assert.equal((await alice('session')).user, null)
  const a = await alice('signup', { ...credentials, data: example() })
  const owner = a.user.owner_id
  const b = await bob('signup', { ...credentials, login: 'Bob' })
  assert.notEqual(owner, b.user.owner_id)
  await other('signup', { ...credentials, login: 'alice' }, 400)
  await other('login', { ...credentials, password: 'badpassword' }, 400)
  await other('login', credentials)
  const saved = { owner, data: a.data, revision: a.revision }
  saved.data.inputs[3].low.title = 'New title'
  await bob('save', saved, 401)
  await alice('save', saved)
  await other('save', saved, 409)
  assert.equal((await alice('session')).data.inputs[3].low.title, 'New title')
  assert.equal((await bob('session')).data.inputs[3].low.title, '')
  await alice('profile', {
    owner,
    forum: true,
    name: 'Alice',
    password: credentials.password,
    newPassword: 'renewed-password',
  })
  assert.equal((await other('session')).user, null)
  await alice('logout', {})
  assert.equal((await alice('session')).user, null)
  await alice('login', credentials, 400)
  credentials.password = 'renewed-password'
  assert.equal((await alice('login', credentials)).user.forum, 1)
  await alice('remove', { owner, password: 'wrong-password' }, 400)
  await alice('remove', { owner, password: credentials.password })
  await alice('login', credentials, 400)
  assert.deepEqual((await bob('session')).data, b.data)
})
