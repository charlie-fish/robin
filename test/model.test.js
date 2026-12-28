import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, commands, validate, validateCommand, used, polling, readStep } from '../public/model.js'
import { example } from '../public/example.js'
import { write, mirror, transfer, changeOutputs, shift } from '../public/edit.js'

test('layout shape and command boundaries', () => {
  const d = validate(example())
  assert.equal(d.inputs.length, 50)
  assert.equal(used(d.inputs[0].low), 6)
  assert.equal(used(blank().inputs[0].low), 0)
  for (const [id, c] of Object.entries(commands)) {
    const args = c.fields.map((f) => f.initial)
    if (id === 'output') args[0] = 42
    write(d, 11, 'low', 0, [id, ...args])
    validate(d)
    for (const [i, f] of c.fields.entries()) {
      if (f.min === undefined) continue
      for (const v of [f.min - 1, f.max + 1, 0.5, '1', null]) {
        const bad = [...args]
        bad[i] = v
        assert.throws(() => validateCommand([id, ...bad], d.config))
      }
    }
  }
  for (const n of ['0', '01', '0127', '127', '10000']) validateCommand(['loco', n])
  for (const n of ['00', '0128', '10001', '', 12]) assert.throws(() => validateCommand(['loco', n]))
  assert.throws(() => validateCommand(['speed', 29, 'Forward', 28]))
  assert.throws(() => validateCommand(['skip', 3, 1, 'Low']))
})
test('CV pairs, insertion, deletion, last-step clamp and mirroring', () => {
  const d = blank(),
    s = d.inputs[0].low.steps
  assert.equal(write(d, 1, 'low', 18, ['locoCV', 999, 231]), 19)
  assert.deepEqual(readStep(s, 19), ['locoCV', 999, 231])
  assert.throws(() => write(d, 1, 'low', 19, ['locoCV', 3, 1]))
  shift(d, 1, 'low', 2, true)
  assert.deepEqual(s[19], ['nop'])
  write(d, 1, 'low', 3, ['signalCV', 2, 4])
  shift(d, 1, 'low', 4, false)
  assert.equal(used(d.inputs[0].low), 0)
  for (const cmd of [
    ['accessory', 1, 'Normal'],
    ['function', 'F0', 'On'],
    ['macro', 2],
  ]) {
    mirror(d, { n: 1, level: 'low', i: 0, cmd })
    const mirrored = d.inputs[0].high.steps[0]
    assert.deepEqual(
      mirrored,
      cmd[0] === 'macro' ? cmd : [cmd[0], cmd[1], cmd[0] === 'function' ? 'Off' : 'Reverse'],
    )
  }
  validate(d)
})
test('copy, swap and clear handle titles, notes, modes and independent steps', () => {
  const d = example(),
    [a, b] = d.inputs
  a.mode = 2
  transfer(d, 'copy', 1, 'low', 2, 'high')
  assert.deepEqual(a.low, b.high)
  assert.notEqual(a.low.steps, b.high.steps)
  assert.equal(b.mode, 2)
  assert.throws(() => transfer(d, 'swap', 1, 'low', 1, 'low'))
  transfer(d, 'swap', 1, 'high', 2, 'low')
  assert.equal(a.high.title, 'Platform 1 departure')
  transfer(d, 'clear', 1, 'low', null, 'both')
  assert.equal(a.mode, 2)
  assert.equal(a.high.title, '')
  assert.equal(used(a.low), 0)
})
test('physical and virtual outputs, interrupts and Start of Day', () => {
  const d = blank()
  assert.throws(() => write(d, 1, 'low', 1, ['output', 42, 'Low']))
  d.startMode = 2
  changeOutputs(d, 42)
  assert.equal(d.config.unused.from, 42)
  assert.equal(d.inputs[41].start, 1)
  write(d, 3, 'high', 5, ['set', 0, 0])
  assert.equal(d.inputs[2].start, 1)
  d.inputs[41].start = 5
  validate(d)
  changeOutputs(d, 48)
  assert.equal(d.inputs[41].start, 2)
  assert.equal(polling(d.config, 42), 'Not polled')
  assert.equal(polling(d.config, 50), 'Virtual output')
  d.config.interrupt.input = 44
  assert.throws(() => validate(d))
})
