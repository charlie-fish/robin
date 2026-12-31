import {
  anchor,
  blankSide,
  check,
  clone,
  integer,
  isData,
  isOutput,
  levels,
  opposite,
  used,
  validateCommand,
  validateSteps,
} from './model.js'

function autoAdd(d, n) {
  const row = d.inputs[n - 1]
  if (d.startMode >= 2 && row.start === 2 && (used(row.low) || used(row.high))) row.start = 1
}
function checkPosition(n, level, i) {
  integer(n, 1, 50, 'Input')
  check(levels.includes(level), 'Select Low or High.')
  integer(i, 0, 19, 'Step index')
}
export function write(d, n, level, i, cmd) {
  checkPosition(n, level, i)
  validateCommand(cmd, d.config)
  const steps = d.inputs[n - 1][level].steps
  const [id, a, b] = cmd
  const pair = id.endsWith('CV')
  check(!pair || i < 19, 'A CV needs two steps. Choose a step from 1 to 19.')
  // Replacing either half of a CV clears the other half, without shifting later steps.
  if (isData(steps[i][0])) steps[i - 1] = ['nop']
  if (steps[i][0] === 'cv') steps[i + 1] = ['nop']
  if (pair) {
    if (steps[i + 1][0] === 'cv') steps[i + 2] = ['nop']
    steps[i] = ['cv', a]
    steps[i + 1] = [id.replace('CV', 'Data'), b]
  } else steps[i] = clone(cmd)
  if (id === 'speed') d.speed = cmd[3]
  autoAdd(d, n)
  return Math.min(19, i + (pair ? 2 : 1))
}
export function mirror(d, { n, level, i, cmd }) {
  const copy = clone(cmd)
  if (copy[0] === 'accessory') copy[2] = copy[2] === 'Normal' ? 'Reverse' : 'Normal'
  if (copy[0] === 'function') copy[2] = copy[2] === 'On' ? 'Off' : 'On'
  write(d, n, opposite(level), i, copy)
}
export function shift(d, n, level, i, insert) {
  checkPosition(n, level, i)
  const steps = d.inputs[n - 1][level].steps
  i = anchor(steps, i)
  if (insert) {
    steps.splice(i, 0, ['nop'])
    steps.pop()
    if (steps[19][0] === 'cv') steps[19] = ['nop']
  } else {
    const count = steps[i][0] === 'cv' ? 2 : 1
    steps.splice(i, count)
    while (steps.length < 20) steps.push(['nop'])
  }
  return i
}

// Use inclusive endpoints. Either half of a CV selects the complete command.
export function rowRange(steps, focus, from = focus) {
  const first = anchor(steps, Math.min(focus, from))
  const end = Math.max(focus, from)
  return { first, last: steps[end][0] === 'cv' ? end + 1 : end }
}

const clipboardFormat = 'SuperPanel rows v1'
export function encodeRows(steps, { first, last }) {
  return JSON.stringify({ format: clipboardFormat, rows: steps.slice(first, last + 1) })
}
export function decodeRows(text, config) {
  const message = 'Copy one or more SuperPanel rows before pasting.'
  check(typeof text === 'string' && text.length <= 4096, message)
  let data
  try {
    data = JSON.parse(text)
  } catch {
    check(false, message)
  }
  check(data?.format === clipboardFormat && Array.isArray(data.rows), message)
  integer(data.rows.length, 1, 20, 'Row count')
  validateSteps(data.rows, config, 'Clipboard ')
  return data.rows
}
export function clearRows(d, n, level, { first, last }) {
  const steps = d.inputs[n - 1][level].steps
  for (let i = first; i <= last; i++) steps[i] = ['nop']
}
export function planPaste(steps, start, rows) {
  integer(start, 0, 19, 'Step index')
  let count = Math.min(steps.length - start, rows.length)
  // A CV number without its following data row cannot be stored.
  if (rows[count - 1][0] === 'cv') count--
  const cleared = []
  if (count && isData(steps[start][0])) cleared.push(start - 1)
  if (count && steps[start + count - 1][0] === 'cv') cleared.push(start + count)
  return { start, rows: rows.slice(0, count), cleared }
}
export function pasteRows(d, n, level, { start, rows, cleared }) {
  const steps = d.inputs[n - 1][level].steps
  for (const i of cleared) steps[i] = ['nop']
  steps.splice(start, rows.length, ...clone(rows))
  autoAdd(d, n)
}

export function transfer(d, action, n, level, target, side) {
  checkPosition(n, level, 0)
  const source = d.inputs[n - 1]
  if (action === 'clear') {
    source[level] = blankSide()
    if (side === 'both') source[opposite(level)] = blankSide()
    return
  }
  checkPosition(target, side, 0)
  check(n !== target || level !== side, 'Choose a different input or the opposite state.')
  check(['copy', 'swap'].includes(action), 'Choose Copy or Swap.')
  const dest = d.inputs[target - 1]
  const previous = dest[side],
    oldMode = dest.mode
  dest[side] = clone(source[level])
  dest.mode = source.mode
  if (action === 'swap') {
    source[level] = previous
    source.mode = oldMode
    autoAdd(d, n)
  }
  autoAdd(d, target)
}
export function changeOutputs(d, from) {
  const c = d.config
  if (from && from <= 47 && (!c.unused.from || c.unused.from > from)) c.unused.from = from
  const previous = c.output
  c.output = from
  d.inputs.forEach((row, i) => {
    const n = i + 1
    if (isOutput(c, n) && (!previous || n < previous) && d.startMode >= 2) row.start = 1
    if (!isOutput(c, n) && row.start >= 4) row.start = 2
  })
}
