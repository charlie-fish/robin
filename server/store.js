import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { configKeys, levels, used, validate } from '../public/model.js'

export class Conflict extends Error {}
export function openStore(path) {
  const db = new DatabaseSync(path)
  db.exec(readFileSync(new URL('schema.sql', import.meta.url), 'utf8'))
  const getHeader = db.prepare('SELECT * FROM datasets WHERE owner_id=?')
  const getInputs = db.prepare('SELECT * FROM inputs WHERE owner_id=?')
  const getSteps = db.prepare('SELECT * FROM steps WHERE owner_id=?')
  const getConfig = db.prepare('SELECT * FROM configuration WHERE owner_id=?')
  const header = db.prepare(`INSERT INTO datasets VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(owner_id) DO UPDATE SET name=excluded.name,panel_version=excluded.panel_version,
    created=excluded.created,edited=excluded.edited,saved=excluded.saved,panel_updated=excluded.panel_updated,
    filename=excluded.filename,speed=excluded.speed,start_mode=excluded.start_mode,
    start_delay=excluded.start_delay, revision=excluded.revision`)
  const input = db.prepare(`INSERT INTO inputs VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET
    title=excluded.title,comments=excluded.comments,mode=excluded.mode,start_entry=excluded.start_entry,
    used_steps=excluded.used_steps`)
  const step = db.prepare(`INSERT INTO steps VALUES(?,?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET
    command=excluded.command,operator1=excluded.operator1,operator2=excluded.operator2`)
  const config = db.prepare('INSERT OR REPLACE INTO configuration VALUES(?,?,?,?)')
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  function read(owner) {
    const h = getHeader.get(owner)
    if (!h) return null
    const data = {
      id: h.dataset_id,
      name: h.name,
      panelVersion: h.panel_version,
      created: h.created,
      edited: h.edited,
      saved: h.saved,
      panelUpdated: h.panel_updated,
      filename: h.filename,
      speed: h.speed,
      startMode: h.start_mode,
      startDelay: h.start_delay,
      config: {},
      inputs: Array.from({ length: 50 }, () => ({})),
    }
    for (const r of getConfig.all(owner)) data.config[configKeys[r.item - 1]] = JSON.parse(r.value)
    for (const r of getInputs.all(owner)) {
      const row = data.inputs[r.number - 1]
      row.mode = r.mode
      row.start = r.start_entry
      row[r.level] = { title: r.title, comments: r.comments, steps: [] }
    }
    for (const s of getSteps.all(owner)) {
      const cmd = [s.command]
      if (s.operator1 !== null) cmd.push(JSON.parse(s.operator1))
      if (s.operator2 !== null) cmd.push(...JSON.parse(s.operator2))
      data.inputs[s.number - 1][s.level].steps[s.step - 1] = cmd
    }
    return { data: validate(data), revision: h.revision }
  }
  // Called within a transaction. A layout change cascades to the old child records.
  // Normal edits only write the changed sides and their 20 steps.
  function write(owner, d, expected) {
    const old = getHeader.get(owner)
    if ((old?.revision ?? 0) !== expected)
      throw new Conflict('Another session changed the layout. Save a file before reloading.')
    validate(d)
    const revision = expected + 1
    if (old && old.dataset_id !== d.id) db.prepare('DELETE FROM datasets WHERE owner_id=?').run(owner)
    const prev = old?.dataset_id === d.id ? read(owner).data : null
    header.run(
      owner,
      d.id,
      d.name,
      d.panelVersion,
      d.created,
      d.edited,
      d.saved,
      d.panelUpdated,
      d.filename,
      d.speed,
      d.startMode,
      d.startDelay,
      revision,
    )
    configKeys.forEach((key, i) => {
      const v = JSON.stringify(d.config[key])
      if (!prev || v !== JSON.stringify(prev.config[key])) config.run(owner, d.id, i + 1, v)
    })
    d.inputs.forEach((row, i) => {
      for (const level of levels) {
        const prior = prev?.inputs[i],
          data = row[level]
        if (
          prior &&
          row.mode === prior.mode &&
          row.start === prior.start &&
          JSON.stringify(data) === JSON.stringify(prior[level])
        )
          continue
        input.run(owner, d.id, i + 1, level, data.title, data.comments, row.mode, row.start, used(data))
        data.steps.forEach(([id, first, ...rest], j) => {
          step.run(
            owner,
            d.id,
            i + 1,
            level,
            j + 1,
            id,
            first === undefined ? null : JSON.stringify(first),
            rest.length ? JSON.stringify(rest) : null,
          )
        })
      }
    })
    return revision
  }
  return { db, read, write, transaction }
}
