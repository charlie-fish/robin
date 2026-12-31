import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, clone, validate } from '../public/model.js'
import { example } from '../public/example.js'
import { clearRows, decodeRows, encodeRows, pasteRows, planPaste, rowRange, write } from '../public/edit.js'

test('range selection is inclusive in either direction and cut never shifts other steps', () => {
  const d = example()
  const { low, high } = d.inputs[0]
  const before = clone(low.steps)
  const range = rowRange(low.steps, 3, 1)
  assert.deepEqual(range, { first: 1, last: 3 })
  assert.deepEqual(rowRange(low.steps, 1, 3), range)
  assert.deepEqual(rowRange(low.steps, 1, 1), { first: 1, last: 1 })
  const text = encodeRows(low.steps, range)
  assert.ok(!text.includes(low.title))
  clearRows(d, 1, 'low', range)
  assert.deepEqual(low.steps, [before[0], ['nop'], ['nop'], ['nop'], ...before.slice(4)])
  const rows = decodeRows(text, d.config)
  assert.deepEqual(rows, before.slice(1, 4))
  const dest = clone(high.steps)
  pasteRows(d, 1, 'high', planPaste(high.steps, 18, rows))
  assert.deepEqual(high.steps, [...dest.slice(0, 18), ...rows.slice(0, 2)])
  assert.equal(rows.length, 3)
  pasteRows(d, 1, 'high', planPaste(high.steps, 2, rows))
  assert.deepEqual(high.steps.slice(2, 5), rows)
  assert.notEqual(high.steps[2], rows[0])
  validate(d)
})

test('overlapping pastes use a snapshot, preserve End and No operation, and respect Start of Day', () => {
  const d = example()
  const steps = d.inputs[0].low.steps
  const rows = decodeRows(encodeRows(steps, rowRange(steps, 0, 19)), d.config)
  pasteRows(d, 1, 'low', planPaste(steps, 1, rows))
  assert.deepEqual(steps.slice(1), rows.slice(0, 19))
  d.startMode = 2
  pasteRows(d, 20, 'high', planPaste(d.inputs[19].high.steps, 0, rows))
  assert.equal(d.inputs[19].start, 1)
  assert.deepEqual(d.inputs[19].high.steps, rows)
  validate(d)
})

test('CV boundaries are selected, overwritten and truncated as complete commands', () => {
  const d = blank()
  const steps = d.inputs[0].low.steps
  write(d, 1, 'low', 1, ['locoCV', 999, 231])
  write(d, 1, 'low', 4, ['signalCV', 23, 7])
  const range = rowRange(steps, 2, 4)
  assert.deepEqual(range, { first: 1, last: 5 })
  assert.deepEqual(rowRange(steps, 2), { first: 1, last: 2 })
  const rows = decodeRows(encodeRows(steps, range), d.config)
  const plan = planPaste(steps, 2, [['end'], ['macro', 123], ['nop']])
  assert.deepEqual(plan.cleared, [1, 5])
  pasteRows(d, 1, 'low', plan)
  assert.deepEqual(steps.slice(1, 6), [['nop'], ['end'], ['macro', 123], ['nop'], ['nop']])
  assert.deepEqual(planPaste(steps, 19, rows).rows, [])
  pasteRows(d, 1, 'low', planPaste(steps, 16, rows))
  assert.deepEqual(steps.slice(16), [['cv', 999], ['locoData', 231], ['nop'], ['nop']])
  validate(d)
})

test('invalid clipboard formats, commands, incomplete CVs and incompatible outputs are rejected', () => {
  const d = blank()
  for (const text of ['', 'plain text', 'null', '{"rows":[["end"]]}', 'x'.repeat(5000)]) {
    assert.throws(() => decodeRows(text, d.config))
  }
  for (const rows of [
    [], Array(21).fill(['end']), [null], [['cv', 1]], [['locoData', 5]],
    [['locoCV', 1, 2]], [['accessory', 2045, 'Reverse']], [['output', 50, 'High']],
  ]) {
    const text = encodeRows(rows, { first: 0, last: 20 })
    assert.throws(() => decodeRows(text, d.config))
  }
})
