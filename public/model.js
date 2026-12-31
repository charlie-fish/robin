// Shared by the editor, backup reader and SQLite service.
export const levels = ['low', 'high']
export const opposite = (level) => (level === 'low' ? 'high' : 'low')
export const titleCase = (s) => s.charAt(0).toUpperCase() + s.slice(1)
export const pad = (n) => String(n).padStart(2, '0')
export const clone = (value) => JSON.parse(JSON.stringify(value))
export const used = (side) => side.steps.filter(([id]) => id !== 'nop' && id !== 'end').length
export const configKeys = ['cab', 'unused', 'interrupt', 'highest', 'output', 'led', 'monitor', 'delay']
export const modes = [
  'Low runs Low commands. High runs High commands.',
  'Low runs Low commands. High does nothing.',
  'Low runs High commands. High runs Low commands.',
  'Low runs High commands. High does nothing.',
]
export const startModes = ['Off', 'Run at startup', 'Add automatically', 'Run and add automatically']
export const startEntries = ['', 'Active', 'Excluded', 'Force Low', 'Output runs Low', 'Output runs High']
export function blankSide() {
  return { title: '', comments: '', steps: Array.from({ length: 20 }, (_, i) => [i === 0 ? 'end' : 'nop']) }
}
export function blank(name = 'Untitled layout') {
  const now = new Date().toISOString()
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('')
  return {
    id,
    name,
    panelVersion: '1.11',
    created: now,
    edited: now,
    saved: null,
    panelUpdated: null,
    filename: '',
    speed: 128,
    startMode: 0,
    startDelay: 3,
    config: {
      cab: 10,
      unused: { from: 0, mode: 0 },
      interrupt: { input: 0, action: 'Wait' },
      highest: 10,
      output: 0,
      led: 0,
      monitor: 0,
      delay: 2,
    },
    inputs: Array.from({ length: 50 }, () => ({ mode: 0, start: 2, low: blankSide(), high: blankSide() })),
  }
}
export const isOutput = (config, n) => config.output > 0 && n >= config.output
export function polling(c, n) {
  if (isOutput(c, n)) return n > 47 ? 'Virtual output' : 'Set as output'
  if (n > 47) return 'Virtual input'
  if (c.unused.from && n >= c.unused.from) return c.unused.mode ? 'Polled, no execution' : 'Not polled'
  return 'Normal polling'
}

// Field descriptors drive both the forms and validation.
const number = (label, min, max, initial = min) => ({ label, min, max, initial })
const options = (label, choices, initial = choices[0]) => ({ label, choices, initial })
const input = number('Input number', 1, 50)
const register = number('Register', 0, 15)
const value = number('Value', 0, 15)
const level = options('State', ['Low', 'High'])
const condition = options('Condition', ['Equals', 'Not equal'])
const cv = [number('CV number', 1, 999), number('CV value', 0, 231)]
const command = (label, icon, colour, fields, format) => ({ label, icon, colour, fields, format })
export const commands = {
  accessory: command(
    'Accessory',
    'turnout',
    'blue',
    [number('Accessory number', 1, 2044), options('Position', ['Normal', 'Reverse'])],
    (n, p) => [`Accessory ${n}`, p],
  ),
  macro: command('Macro', 'layers', 'purple', [number('Macro number', 1, 255)], (n) => [`Macro ${n}`]),
  signal: command(
    'Signal',
    'signal',
    'green',
    [number('Signal number', 1, 2044), number('Aspect', 0, 31)],
    (n, a) => [`Signal ${n}`, `Aspect ${a}`],
  ),
  loco: command(
    'Locomotive',
    'train',
    'indigo',
    [{ label: 'Locomotive address', address: true, initial: '1' }],
    (n) => [
      `Locomotive ${n}`,
      n === '0' ? 'Broadcast' : Number(n) > 127 || n.startsWith('0') ? 'Long' : 'Short',
    ],
  ),
  speed: command(
    'Speed',
    'gauge',
    'indigo',
    [
      number('Speed', 0, 128),
      options('Direction', ['Forward', 'Reverse']),
      options('Speed range', [28, 128], 128),
    ],
    (n, d, s) => [`Speed ${n} of ${s}`, d],
  ),
  function: command(
    'Function',
    'function',
    'indigo',
    [
      options(
        'Function',
        Array.from({ length: 29 }, (_, i) => 'F' + i),
      ),
      options('State', ['On', 'Off']),
    ],
    (f, v) => [`Function ${f}`, v],
  ),
  momentum: command('Momentum', 'gauge', 'indigo', [number('Momentum', 0, 9)], (n) => [`Momentum ${n}`]),
  locoCV: command('Locomotive CV', 'chip', 'indigo', cv),
  accessoryCV: command('Accessory CV', 'chip', 'blue', cv),
  signalCV: command('Signal CV', 'chip', 'green', cv),
  delay: command(
    'Delay',
    'clock',
    'orange',
    [number('Count', 1, 255), options('Time unit', ['¼ second', '4 seconds'])],
    (n, u) => {
      const s = n * (u === '¼ second' ? 0.25 : 4)
      return ['Delay', s + (s === 1 ? ' second' : ' seconds')]
    },
  ),
  wait: command(
    'Wait for input',
    'pause',
    'orange',
    [input, options('Wait until', ['Low', 'High', 'Complete'])],
    (n, s) => [`Wait for input ${n}`, s],
  ),
  link: command(
    'Link to input',
    'link',
    'teal',
    [input, level, options('Start at step', [1, 11])],
    (n, s, t) => [`Link to input ${n}`, `${s} · Step ${t}`],
  ),
  skip: command(
    'Skip steps',
    'skip',
    'teal',
    [options('Steps to skip', [1, 2, 4, 8]), input, level],
    (k, n, s) => [`Skip ${k} if input ${n}`, s],
  ),
  jump: command('Jump to step', 'jump', 'teal', [number('Step number', 1, 20)], (n) => [`Jump to step ${n}`]),
  detect: command('Detect locomotive', 'scan', 'teal', [number('Block number', 1, 50)], (n) => [
    `Detect loco in block ${n}`,
  ]),
  activate: command('Activate input', 'power', 'teal', [input, level], (n, s) => [`Activate input ${n}`, s]),
  output: command('Drive output', 'power', 'teal', [number('Output number', 1, 50), level], (n, s) => [
    `Drive output ${n}`,
    s,
  ]),
  cancel: command('Cancel input', 'ban', 'red', [input], (n) => [`Cancel input ${n}`]),
  set: command('Set register', 'register', 'purple', [register, value], (n, v) => [
    `Set register ${n}`,
    `Value ${v}`,
  ]),
  add: command('Add to register', 'register', 'purple', [register, number('Value', -15, 15, 0)], (n, v) => [
    `Add ${v} to register ${n}`,
  ]),
  skipReg: command('Skip if register', 'skip', 'purple', [register, condition, value], (n, c, v) => [
    `Skip 1 if register ${n}`,
    `${c} ${v}`,
  ]),
  waitReg: command('Wait if register', 'pause', 'purple', [register, condition, value], (n, c, v) => [
    `Wait if register ${n}`,
    `${c} ${v}`,
  ]),
  copyReg: command(
    'Copy register',
    'copy',
    'purple',
    [number('From register', 0, 15), number('To register', 0, 15)],
    (n, v) => [`Copy register ${n} to ${v}`],
  ),
  nop: command('No operation', 'minus', 'grey', [], () => ['No operation']),
  end: command('End', 'stop', 'red', [], () => ['End']),
}
export const groups = {
  Layout: ['accessory', 'macro', 'signal'],
  Locomotive: ['loco', 'speed', 'function', 'momentum'],
  'Configuration variables': ['locoCV', 'accessoryCV', 'signalCV'],
  Programme: ['delay', 'wait', 'link', 'skip', 'jump', 'detect', 'activate', 'output', 'cancel'],
  Registers: ['set', 'add', 'skipReg', 'waitReg', 'copyReg'],
  Control: ['nop', 'end'],
}
export const isData = (id) => ['locoData', 'accessoryData', 'signalData'].includes(id)
export const anchor = (steps, i) => (isData(steps[i]?.[0]) ? i - 1 : i)
export function readStep(steps, i) {
  const start = anchor(steps, i)
  const [id, n] = steps[start]
  if (id === 'cv') {
    const [data, v] = steps[start + 1]
    return [data.replace('Data', 'CV'), n, v]
  }
  return steps[start]
}
export function describe(steps, i) {
  const [id, ...args] = readStep(steps, i)
  const def = commands[id]
  const [label, detail] = def.format
    ? def.format(...args)
    : steps[i][0] === 'cv'
      ? ['Ops CV number', args[0]]
      : [def.label + ' data', args[1]]
  return { ...def, label, detail }
}

export class Invalid extends Error {}
export function check(condition, message) {
  if (!condition) throw new Invalid(message)
}
export function integer(v, lo, hi, label) {
  check(Number.isInteger(v) && v >= lo && v <= hi, `${label} must be a whole number from ${lo} to ${hi}.`)
}
export function validateCommand(command, config) {
  check(Array.isArray(command), 'Invalid command.')
  const [id, ...args] = command
  check(typeof id === 'string' && Object.prototype.hasOwnProperty.call(commands, id), 'Unknown command.')
  const { fields } = commands[id]
  check(fields.length === args.length, 'Check the number of command values.')
  fields.forEach(({ label, address, choices, min, max }, i) => {
    const v = args[i]
    if (address) {
      check(
        typeof v === 'string' &&
          /^(0|[1-9]\d{0,3}|10000|0[1-9]\d{0,2})$/.test(v) &&
          (!v.startsWith('0') || Number(v) <= 127),
        'Use 0 for broadcast, 1–10000 for a locomotive, or 01–0127 for a long address.',
      )
    } else if (choices) check(choices.includes(v), `Choose a valid ${label.toLowerCase()}.`)
    else integer(v, min, id === 'speed' ? args[2] : max, label)
  })
  if (id === 'output')
    check(isOutput(config, args[0]), `Input ${args[0]} must be configured as an output first.`)
}
function exact(obj, keys) {
  check(
    obj &&
      typeof obj === 'object' &&
      !Array.isArray(obj) &&
      Object.keys(obj).length === keys.length &&
      keys.every((k) => Object.prototype.hasOwnProperty.call(obj, k)),
    'Missing or unexpected data fields.',
  )
}
function text(v, length, label) {
  check(
    typeof v === 'string' && v.length <= length && !v.includes('\0'),
    `${label} must be text up to ${length} characters.`,
  )
}
export function validateConfig(c) {
  exact(c, configKeys)
  exact(c.unused, ['from', 'mode'])
  exact(c.interrupt, ['input', 'action'])
  integer(c.cab, 0, 63, 'CAB address')
  integer(c.unused.from, 0, 50, 'First unused input')
  integer(c.unused.mode, 0, 1, 'Polling mode')
  integer(c.interrupt.input, 0, 50, 'Interrupt input')
  check(['Wait', 'Hold'].includes(c.interrupt.action), 'Select Wait or Hold.')
  integer(c.highest, 1, 63, 'Highest CAB address')
  integer(c.output, 0, 50, 'First output')
  integer(c.led, 0, 1, 'LED mode')
  integer(c.monitor, 0, 50, 'Monitored input')
  integer(c.delay, 0, 7, 'Post-command delay')
  check(
    !c.output || c.output > 47 || (c.unused.from && c.unused.from <= c.output),
    'The unused range must include all physical outputs. Change the output range first.',
  )
  const n = c.interrupt.input
  check(
    !n || (!isOutput(c, n) && !(c.unused.from && n >= c.unused.from && n <= 47)),
    `Input ${n} cannot be both an interrupt and an unused input or output.`,
  )
}
// The editor also validates shorter sequences from the clipboard.
export function validateSteps(steps, config, prefix = '') {
  for (let j = 0; j < steps.length; j++) {
    const s = steps[j]
    try {
      if (Array.isArray(s) && s[0] === 'cv') {
        const t = steps[j + 1]
        check(
          s.length === 2 && Array.isArray(t) && t.length === 2 && isData(t[0]),
          'CVs need two adjacent steps.',
        )
        validateCommand(readStep(steps, j), config)
        j++
      } else {
        validateCommand(s, config)
        check(!s[0].endsWith('CV'), 'CVs must be stored as a pair.')
      }
    } catch (e) {
      throw new Invalid(`${prefix}step ${j + 1}. ${e.message}`)
    }
  }
}
export function validate(d) {
  exact(d, [
    'id',
    'name',
    'panelVersion',
    'created',
    'edited',
    'saved',
    'panelUpdated',
    'filename',
    'speed',
    'startMode',
    'startDelay',
    'config',
    'inputs',
  ])
  check(typeof d.id === 'string' && /^[a-f0-9]{32}$/.test(d.id), 'Invalid data set ID.')
  text(d.name, 60, 'Name')
  text(d.panelVersion, 30, 'Panel version')
  check(d.name.trim() && d.panelVersion.trim(), 'Enter a name and panel version.')
  text(d.filename, 180, 'File name')
  for (const key of ['created', 'edited', 'saved', 'panelUpdated']) {
    const t = d[key]
    if (t === null && (key === 'saved' || key === 'panelUpdated')) continue
    check(typeof t === 'string' && t.length === 24 && Number.isFinite(Date.parse(t)), `Invalid ${key} date.`)
  }
  check([28, 128].includes(d.speed), 'Choose 28 or 128 speed steps.')
  integer(d.startMode, 0, 3, 'Start of Day mode')
  integer(d.startDelay, 1, 63, 'Start of Day delay')
  validateConfig(d.config)
  check(Array.isArray(d.inputs) && d.inputs.length === 50, 'Expected 50 inputs.')
  d.inputs.forEach((row, i) => {
    exact(row, ['mode', 'start', ...levels])
    integer(row.mode, 0, 3, 'Input mode')
    integer(row.start, 1, 5, 'Start of Day entry')
    check(
      row.start <= 3 || isOutput(d.config, i + 1),
      `Input ${i + 1} needs to be an output for Start of Day modes 4 and 5.`,
    )
    for (const side of levels) {
      const data = row[side]
      exact(data, ['title', 'comments', 'steps'])
      text(data.title, 30, 'Input title')
      text(data.comments, 8192, 'Comments')
      const { steps } = data
      check(Array.isArray(steps) && steps.length === 20, 'Expected 20 steps per input state.')
      validateSteps(steps, d.config, `Input ${i + 1} ${titleCase(side)}, `)
    }
  })
  check(JSON.stringify(d).length <= 1000000, 'The data set is too large. Shorten some comments.')
  return d
}
