import {
  blank,
  pad,
  clone,
  opposite,
  titleCase,
  readStep,
  anchor,
  commands,
  validate,
  check,
  isOutput,
  modes,
  startEntries,
} from './model.js'
import {
  write,
  mirror,
  shift,
  transfer,
  changeOutputs,
  rowRange,
  encodeRows,
  decodeRows,
  clearRows,
  planPaste,
  pasteRows,
} from './edit.js'
import { forgetRows, readClipboard, writeClipboard } from './clipboard.js'
import { example } from './example.js'
import { pack, unpack, download, request } from './files.js'
import {
  icon,
  esc,
  button,
  action,
  tool,
  field,
  num,
  comments,
  select,
  deviceStatus,
  top,
  toolbar,
  indexList,
  indexRows,
  panel,
  editor,
  notes,
  renderConfig,
  renderStart,
} from './ui.js'

const $ = (s) => document.querySelector(s)
const modal = $('#modal'),
  workspace = $('#workspace')
const phone = matchMedia('(max-width: 760px)')
const compact = matchMedia('(max-width: 975px)')
const standalone = document.documentElement.hasAttribute('data-standalone')
const guestKey = standalone ? 'robin.v1.standalone' : 'robin.v1.guest'
let device = standalone ? 'Preparing…' : ''
const defaultView = () => ({
  page: 'edit',
  panes: [
    { n: 1, level: 'low' },
    { n: 1, level: 'high' },
  ],
  active: 0,
  step: 0,
  search: '',
})
let d,
  v,
  user,
  revision,
  undo = [],
  redo = [],
  last = null,
  drafts = {},
  draft
let pending = false,
  queued = false,
  saveError = '',
  guestVersion = null,
  submitDialog,
  toastTimer
const pane = () => v.panes[v.active]
const steps = () => d.inputs[pane().n - 1][pane().level].steps
const pasteStart = () => Math.min(v.step, v.rangeAnchor ?? v.step)
const viewKey = () => 'robin.v1.view.' + (standalone ? 'standalone' : user?.owner_id || 'guest')
function remember() {
  try {
    localStorage.setItem(viewKey(), JSON.stringify({ ...v, id: d.id }))
  } catch {}
}
function resume() {
  let state
  try {
    state = JSON.parse(localStorage.getItem(viewKey()))
  } catch {}
  if (
    state?.id !== d.id ||
    !Array.isArray(state.panes) ||
    state.panes.length !== 2 ||
    !state.panes.every(
      (p) => p && Number.isInteger(p.n) && p.n >= 1 && p.n <= 50 && ['low', 'high'].includes(p.level),
    ) ||
    ![0, 1].includes(state.active) ||
    typeof state.search !== 'string' ||
    !Number.isInteger(state.step) ||
    state.step < 0 ||
    state.step > 19
  )
    return defaultView()
  const { page, panes, active, step, search } = state
  return { page, panes, active, step, search }
}
function status() {
  const box = $('#status')
  if (!box) return
  box.innerHTML = saveError
    ? button('retry', icon('triangle-alert', 15) + 'Unsaved · Retry', 'danger', saveError)
    : pending || queued
      ? icon('clock', 15) + 'Saving…'
      : icon('circle-check', 16) + (user ? 'Saved to account' : 'Saved locally')
}
function toast(message, error = false) {
  clearTimeout(toastTimer)
  const el = $('#toast')
  el.className = error ? 'show failure' : 'show'
  el.textContent = message
  toastTimer = setTimeout(() => (el.className = ''), error ? 6500 : 3100)
}
async function persist() {
  if (pending) {
    queued = true
    return
  }
  saveError = ''
  pending = true
  status()
  try {
    do {
      queued = false
      if (user) {
        const res = await request('save', { owner: user.owner_id, data: d, revision })
        revision = res.revision
      } else {
        const current = localStorage.getItem(guestKey)
        check(current === guestVersion, 'Another tab changed the guest layout. Save a file before reloading.')
        const raw = JSON.stringify(d)
        localStorage.setItem(guestKey, raw)
        guestVersion = raw
      }
    } while (queued)
  } catch (e) {
    saveError = e.message
    toast(e.message, true)
  } finally {
    pending = false
    queued = false
    status()
  }
}
function settled() {
  check(!pending, 'Wait for the current save to finish.')
  check(!saveError, 'There are unsaved edits. Save a file and reload before switching accounts.')
}
window.addEventListener('beforeunload', (e) => {
  if (pending || saveError) {
    e.preventDefault()
    e.returnValue = ''
  }
})
function readGuest() {
  try {
    guestVersion = localStorage.getItem(guestKey)
    if (guestVersion) return validate(JSON.parse(guestVersion))
  } catch {
    saveError = 'Local storage is unavailable or damaged. Use Save file to keep changes.'
    guestVersion = null
    toast(saveError, true)
  }
  return example()
}
function loadSession(session) {
  forgetRows()
  user = session.user
  revision = session.revision
  saveError = ''
  d = user ? validate(session.data) : readGuest()
  v = resume()
  last = null
  undo = []
  redo = []
  drafts = {}
  loadDraft()
  render(true)
  if (!user && !guestVersion && !saveError) persist()
}
function loadDraft() {
  draft = clone(readStep(steps(), v.step))
}
function snapshot() {
  return { d, v: clone(v) }
}
function change(fn, after, keepLast = false, reset = false) {
  const next = clone(d)
  fn(next)
  next.edited = new Date().toISOString()
  validate(next)
  undo.push(snapshot())
  if (undo.length > 35) undo.shift()
  redo = []
  d = next
  v.rangeAnchor = undefined
  if (!keepLast) last = null
  if (drafts.speed) drafts.speed[3] = d.speed
  if (after) after()
  loadDraft()
  render(reset)
  persist()
}
function historyChange(from, to) {
  if (!from.length) return
  to.push(snapshot())
  const previous = from.pop()
  d = { ...previous.d, edited: new Date().toISOString() }
  v = previous.v
  last = null
  loadDraft()
  render(true)
  persist()
}
function replaceLayout(data) {
  change(
    (next) => Object.assign(next, data),
    () => {
      v = defaultView()
      drafts = {}
    },
    false,
    true,
  )
}
function scrollInto(parent, child) {
  if (!child) return
  const p = parent.getBoundingClientRect(),
    c = child.getBoundingClientRect()
  if (c.top < p.top) parent.scrollTop -= p.top - c.top
  if (c.bottom > p.bottom) parent.scrollTop += c.bottom - p.bottom
}
function render(reset = false, revealInput = reset) {
  const scrolls = {}
  if (!reset) for (const el of workspace.querySelectorAll('.scroller')) scrolls[el.id] = el.scrollTop
  $('#top').innerHTML = top(v, user, device)
  $('#toolbar').innerHTML = toolbar(d, undo.length, redo.length)
  status()
  if (v.page === 'edit') {
    const indexButton = action('index', 'list', 'Input index', 'btn index-toggle')
    workspace.innerHTML = `${compact.matches ? `<div class="quick">${indexButton}</div>` : ''}
      <div class="desk">${compact.matches ? '' : indexList(d, v)}
      ${panel(d, v, 0)}${panel(d, v, 1)}
      ${phone.matches ? '' : `<div class="side">${editor(d, v, draft, last)}${notes(d, pane())}</div>`}</div>`
    for (const el of workspace.querySelectorAll('.scroller')) {
      el.scrollTop = scrolls[el.id] || 0
      if (el.id !== 'index-scroll') scrollInto(el, el.querySelector('.current'))
      else if (revealInput) scrollInto(el, el.querySelector('.selected'))
    }
  } else workspace.innerHTML = v.page === 'config' ? renderConfig(d) : renderStart(d)
  document.title = d.name + ' · SuperPanel'
  remember()
}
function refreshEditor() {
  const mobile = modal.classList.contains('mobile-editor') && modal.open
  const el = mobile ? modal : $('.side')
  el.querySelector('.editor').outerHTML = editor(d, v, draft, last, mobile)
}
function activate(k, step = 0, from) {
  const switched = k !== v.active
  if (switched) last = null
  v.active = k
  v.step = step
  v.rangeAnchor = from
  loadDraft()
  render(false, switched)
}
function focusStep() {
  $('.step.current')?.focus({ preventScroll: true })
}
function selectStep(k, step, extend) {
  const from = extend && k === v.active ? v.rangeAnchor ?? v.step : undefined
  activate(k, step, from)
  focusStep()
}
function loadInput(n, level = 'low') {
  const k = v.active
  v.panes[k] = { n, level }
  v.step = 0
  v.rangeAnchor = undefined
  last = null
  close()
  loadDraft()
  render(false, true)
}
function show(html, cls = '') {
  modal.className = cls
  modal.innerHTML = html
  if (!modal.open) {
    if (modal.showModal) modal.showModal()
    else modal.setAttribute('open', '')
  }
  modal.scrollTop = 0
  document.body.classList.add('modal-open')
}
function close() {
  if (modal.close) modal.close()
  else modal.removeAttribute('open')
  modal.className = ''
  modal.innerHTML = ''
  submitDialog = null
  document.body.classList.remove('modal-open')
}
modal.addEventListener('cancel', (e) => {
  e.preventDefault()
  close()
})
function modalHead(title) {
  return `<div class="modal-head"><h2 id="modal-title">${esc(title)}</h2>${tool('close', 'x', 'Close')}</div>`
}
function dialog(title, body, submit, onSubmit, danger = false) {
  submitDialog = onSubmit
  show(
    modalHead(title) +
      `<form id="modal-form">
    <div class="modal-content">${body}</div>
    <div class="error" role="alert"></div>
    ${submit ? `<div class="modal-actions">${button('close', 'Cancel', 'btn')}<button type="submit" class="btn ${danger ? 'destructive' : 'accent'}">${submit}</button></div>` : ''}
    </form>`,
  )
}
function confirmAction(title, explanation, label, fn) {
  dialog(title, `<p>${esc(explanation)}</p>`, label, fn, true)
}
function menu(title, items, help = '') {
  dialog(
    title,
    `<div class="menu">${items.map(([id, s, label, red]) => action(id, s, label, red ? 'danger' : '')).join('')}</div>${help}`,
  )
}
function mobileEditor() {
  show(editor(d, v, draft, last, true), 'mobile-editor')
}
function readDraft(form) {
  const data = new FormData(form)
  const id = data.get('command')
  return [
    id,
    ...commands[id].fields.map((f, i) => {
      const raw = data.get('v' + i)
      if (f.address || typeof f.choices?.[0] === 'string') return raw
      return /^-?\d+$/.test(raw?.trim()) ? Number(raw) : NaN
    }),
  ]
}
function apply(form) {
  const cmd = readDraft(form)
  const { n, level } = pane()
  const i = anchor(steps(), v.step)
  let next
  change(
    (data) => {
      next = write(data, n, level, i, cmd)
    },
    () => {
      drafts[cmd[0]] = cmd
      last = { n, level, i, cmd }
      v.step = next
    },
  )
  if (phone.matches) close()
  else $('#editor-form select').focus({ preventScroll: true })
  toast(`Step ${pad(i + 1)} updated`)
}
function duplicate() {
  const { n, level } = pane()
  const i = anchor(steps(), v.step)
  const cmd = readStep(steps(), i)
  const count = cmd[0].endsWith('CV') ? 2 : 1
  check(i + count * 2 <= 20, 'There is no space below this command.')
  change(
    (data) => {
      for (let j = 0; j < count; j++) shift(data, n, level, i, true)
      write(data, n, level, i, cmd)
    },
    () => (v.step = i + count),
  )
}
function selectRows() {
  const { first, last } = rowRange(steps(), v.step, v.rangeAnchor)
  dialog(
    'Select rows',
    num('First row', 'first', first + 1, 1, 20) +
      num('Last row', 'last', last + 1, 1, 20) +
      '<p>Choose the same number twice for one row. Use the highlighted toolbar to cut, copy or paste.</p>',
    'Select rows',
    (fd) => {
      close()
      activate(v.active, Number(fd.get('last')) - 1, Number(fd.get('first')) - 1)
      focusStep()
    },
  )
}
function rowCount(count) {
  return count === 1 ? '1 row' : `${count} rows`
}
async function copySelection(cut) {
  const { n, level } = pane()
  const range = rowRange(steps(), v.step, v.rangeAnchor)
  const count = range.last - range.first + 1
  const text = encodeRows(steps(), range)
  const message = `${count} ${count === 1 ? 'Row' : 'Rows'} copied to the Clipboard`
  if (!cut) {
    await writeClipboard(text)
    toast(message)
    return
  }
  confirmAction(
    `Cut ${rowCount(count)}?`,
    'The selected rows will be moved to the Clipboard and replaced with "No Operation"',
    'Proceed',
    async () => {
      const form = $('#modal-form')
      // Never clear the source if writing fails or the user has cancelled.
      await writeClipboard(text)
      if (!form.isConnected) return
      change((data) => clearRows(data, n, level, range), () => (v.step = range.first))
      close()
      focusStep()
      toast(message)
    },
  )
}
async function pasteSelection(text) {
  const { n, level } = pane()
  const target = steps()
  const start = pasteStart()
  const contents = text ?? (await readClipboard())
  if (modal.open || v.page !== 'edit' || steps() !== target || start !== pasteStart()) return
  const rows = decodeRows(contents, d.config)
  const plan = planPaste(target, start, rows)
  const count = plan.rows.length
  let message = `This will overwrite ${rowCount(rows.length)} of data. If there are not enough rows the data will be truncated.`
  if (count < rows.length) {
    message += ` Only ${count} of ${rows.length} rows can be pasted here.`
    if (rows[count][0] === 'cv') message += ' A CV needs two adjacent rows.'
  }
  if (plan.cleared.length) {
    const affected = plan.cleared.map((i) => pad(i + 1)).join(' and ')
    message += ` To avoid splitting a CV, step${plan.cleared.length > 1 ? 's' : ''} ${affected} will also be set to No Operation.`
  }
  confirmAction(
    `Paste into Input ${pad(n)} ${titleCase(level)}, step ${pad(start + 1)}?`,
    message,
    'Proceed',
    () => {
      if (count) change((data) => pasteRows(data, n, level, plan), () => (v.step = start))
      close()
      focusStep()
      toast(count ? `${rowCount(count)} pasted` : 'No rows changed. The CV needs two rows.')
    },
  )
}
function chooseInput(k) {
  const p = v.panes[k]
  dialog(
    'Choose input',
    num('Input number', 'n', p.n, 1, 50) + select('State', 'level', ['Low', 'High'], 'Low'),
    'Load input',
    (fd) => {
      v.active = k
      loadInput(Number(fd.get('n')), fd.get('level').toLowerCase())
    },
  )
  $('#modal [name=n]').select()
}
function editNotes(n, k = v.active) {
  const level = v.panes[k].level
  const side = d.inputs[n - 1][level]
  dialog(
    `Input ${pad(n)} · ${titleCase(level)}`,
    field('Title', 'title', side.title, 'maxlength="30"') +
      comments(side.comments) +
      `<label class="checkbox"><input type="checkbox" name="both">Use these notes for both Low and High</label>`,
    'Save changes',
    (fd) =>
      change(
        (data) => {
          for (const l of fd.has('both') ? ['low', 'high'] : [level]) {
            Object.assign(data.inputs[n - 1][l], { title: fd.get('title'), comments: fd.get('comments') })
          }
        },
        null,
        true,
      ),
  )
}
function editMode(k) {
  const { n } = v.panes[k],
    row = d.inputs[n - 1]
  dialog(
    `Input ${pad(n)} mode`,
    `<p>The mode applies to both states of this input.</p>` +
      modes
        .map(
          (m, i) =>
            `<label class="radio-row"><input name="mode" type="radio" value="${i}" ${row.mode === i ? 'checked' : ''}><span><b>Mode ${i}</b>${m}</span></label>`,
        )
        .join(''),
    'Update mode',
    (fd) => change((data) => (data.inputs[n - 1].mode = Number(fd.get('mode')))),
  )
}
function inputAction(kind) {
  const { n, level } = pane()
  const clear = kind === 'clear',
    label = titleCase(kind)
  const source = `input ${n} ${titleCase(level)}`
  const fields = clear
    ? select(
        'Clear',
        'level',
        [
          [level, titleCase(level) + ' only'],
          ['both', 'Both Low and High'],
        ],
        level,
      )
    : num('Target input', 'target', n, 1, 50) +
      select(
        'Target state',
        'level',
        [
          ['low', 'Low'],
          ['high', 'High'],
        ],
        opposite(level),
      )
  dialog(label + ' ' + source, fields, 'Continue', (fd) => {
    const target = Number(fd.get('target')),
      side = fd.get('level')
    check(clear || target !== n || side !== level, 'Choose a different input or the opposite state.')
    const destination = `input ${target} ${titleCase(side)}`
    const message = clear
      ? `Clear the 20 steps, title and comments for ${side === 'both' ? 'both states of input ' + n : source}? The mode and polling settings will stay the same.`
      : `${label} all 20 steps, title, comments and input mode ${kind === 'copy' ? 'from' : 'of'} ${source} ${kind === 'copy' ? 'to' : 'with'} ${destination}? This will replace the target data. Polling stays with each input.`
    confirmAction(label + ' input?', message, label + ' input', () =>
      change((data) => transfer(data, kind, n, level, target, side)),
    )
  })
}

function configure(key) {
  const c = d.config
  const fields = {
    cab: [
      'SuperPanel CAB address',
      'The default address is 10. A CAB address of 0 would reset a physical SuperPanel on its next startup. It does not reset this layout.',
      num('CAB address', 'value', c.cab, 0, 63),
    ],
    unused: [
      'Unused inputs',
      '0 restores normal polling. From the chosen input through 47, physical changes will not execute commands. Links and activation still work.',
      num('First unused input', 'from', c.unused.from, 0, 50) +
        select(
          'Polling mode',
          'mode',
          [
            [0, '0 · Do not poll'],
            [1, '1 · Poll without executing'],
          ],
          c.unused.mode,
        ),
    ],
    interrupt: [
      'Wait or hold interrupt',
      'Wait releases pending waits. Hold suspends processing. Choose an active input or enter 0 to disable.',
      num('Interrupt input', 'input', c.interrupt.input, 0, 50) +
        select('Action', 'action', ['Wait', 'Hold'], c.interrupt.action),
    ],
    highest: [
      'Highest programming CAB',
      'Limit the startup search to speed up detection. The default is 10.',
      num('Highest CAB address', 'value', c.highest, 1, 63),
    ],
    output: [
      'Output range',
      'Use 0 for none or 48 for virtual outputs only. Physical outputs through 47 are also marked unused. Raising this limit keeps that reservation. Removing outputs clears their output-only startup modes. Remove any affected Drive commands first.',
      num('First output', 'value', c.output, 0, 50),
    ],
    led: [
      'Panel LED',
      'Heartbeat flashes once per second. Activity flashes on command transmission.',
      select(
        'LED mode',
        'value',
        [
          [0, '0 · Heartbeat'],
          [1, '1 · Activity'],
        ],
        c.led,
      ),
    ],
    monitor: [
      'Monitor an input',
      'The LED lights when the monitored input is Low. Enter 0 to return to the panel LED mode.',
      num('Input to monitor', 'value', c.monitor, 0, 50),
    ],
    delay: [
      'Post-command delay',
      'Allow time between function and CV commands. Two or three quarter-seconds are recommended. Zero disables the delay.',
      num('Quarter-seconds', 'value', c.delay, 0, 7),
    ],
    speed: [
      'Speed range',
      'New speed commands use this range. Existing commands keep their original range.',
      select('Speed steps', 'value', [28, 128], d.speed),
    ],
    startMode: [
      'Startup mode',
      'Automatic entry adds inputs when you programme them and outputs when you assign them. You can edit the table afterwards.',
      select(
        'Start of Day mode',
        'value',
        [
          [0, '0 · Off'],
          [1, '1 · Run at startup'],
          [2, '2 · Add automatically only'],
          [3, '3 · Run and add automatically'],
        ],
        d.startMode,
      ),
    ],
    startDelay: [
      'Initialisation delay',
      'Allow time for the command station to start. The default is 3 seconds.',
      num('Seconds', 'value', d.startDelay, 1, 63),
    ],
  }
  const [title, help, controls] = fields[key]
  dialog(title, `<p>${help}</p>` + controls, 'Update', (fd) =>
    change((data) => {
      const value = Number(fd.get('value'))
      if (key === 'unused')
        data.config.unused = { from: Number(fd.get('from')), mode: Number(fd.get('mode')) }
      else if (key === 'interrupt')
        data.config.interrupt = { input: Number(fd.get('input')), action: fd.get('action') }
      else if (key === 'output') changeOutputs(data, value)
      else if (['startMode', 'startDelay', 'speed'].includes(key)) data[key] = value
      else data.config[key] = value
    }),
  )
}
function editEntry(n) {
  if (!d.startMode) return
  const choices = startEntries.map((e, i) => [i, i + ' · ' + e]).slice(1, isOutput(d.config, n) ? 6 : 4)
  dialog(
    'Startup action',
    select(
      'Input',
      'entryInput',
      d.inputs.map((r, i) => [i + 1, pad(i + 1) + ' · ' + (r.low.title || r.high.title || 'Untitled')]),
      n,
    ) +
      select('Start of Day entry', 'entry', choices, d.inputs[n - 1].start) +
      '<small>Active follows the switch state. Force Low runs Low regardless of the switch. Modes 4 and 5 run commands on outputs only.</small>',
    'Update entry',
    (fd) => change((data) => (data.inputs[n - 1].start = Number(fd.get('entry')))),
  )
}

function fileMenu() {
  menu(
    d.name,
    [
      ['details', 'pencil', 'Layout details'],
      ['new', 'file-plus', 'New layout'],
      ['open', 'folder-open', 'Open file'],
      ['save', 'download', 'Save file'],
      ['example', 'train', 'Load example layout'],
      ['reset', 'rotate-ccw', 'Reset current layout', true],
    ],
    `<small>${user ? 'One working layout is saved to your account.' : 'Guest changes are saved in this browser.'} Save a file to keep another copy.</small>`,
  )
}
function details() {
  const fmt = (t) => (t ? new Date(t).toLocaleString() : 'Never')
  dialog(
    'Layout details',
    field('Layout name', 'name', d.name, 'required maxlength="60"') +
      field('SuperPanel version', 'version', d.panelVersion, 'required maxlength="30"') +
      `<div class="info"><p>Created <b>${esc(fmt(d.created))}</b></p><p>Last edit <b>${esc(fmt(d.edited))}</b></p>
    <p>Last export <b>${esc(fmt(d.saved))}</b></p>${d.filename ? `<p>File <b>${esc(d.filename)}</b></p>` : ''}</div>`,
    'Save changes',
    (fd) =>
      change(
        (data) => {
          data.name = fd.get('name').trim()
          data.panelVersion = fd.get('version').trim()
        },
        null,
        true,
      ),
  )
}
function saveFile() {
  const fallback = d.name.replace(/[<>:"/\\|?*]/g, '-')
  dialog(
    'Save file',
    field('File name', 'filename', d.filename || fallback + '.superpanel.json', 'required maxlength="140"') +
      field(
        'File password (optional)',
        'password',
        '',
        'type="password" autocomplete="new-password" minlength="8" maxlength="256"',
      ) +
      (typeof window.showSaveFilePicker === 'function'
        ? '<label class="checkbox"><input name="pick" type="checkbox">Choose save location</label>'
        : '') +
      '<small>Includes all inputs, configuration and notes. Account details are excluded. Keep the password safe if you set one.</small>',
    'Download file',
    async (fd) => {
      let filename = fd.get('filename').trim()
      check(filename && !/[<>:"/\\|?*]/.test(filename), 'Use a file name without special path characters.')
      if (!filename.toLowerCase().endsWith('.json')) filename += '.superpanel.json'
      const current = d
      const exported = { ...d, saved: new Date().toISOString(), filename }
      const handle = fd.has('pick') ? await window.showSaveFilePicker({ suggestedName: filename }) : null
      if (handle) exported.filename = handle.name
      const raw = await pack(exported, fd.get('password'))
      if (handle) {
        const writer = await handle.createWritable()
        await writer.write(raw)
        await writer.close()
      } else download(filename, raw)
      if (d === current) {
        d = exported
        persist()
      }
      toast(handle ? 'File saved' : 'File prepared for download')
    },
  )
}
function openFile() {
  dialog(
    'Open file',
    `<label class="field">SuperPanel file<input type="file" name="file" required></label>` +
      field(
        'File password (if protected)',
        'password',
        '',
        'type="password" autocomplete="off" maxlength="256"',
      ),
    'Review file',
    async (fd) => {
      const file = fd.get('file')
      check(file.size > 0 && file.size < 6000000, 'Select a non-empty file smaller than 6 MB.')
      const data = await unpack(await file.text(), fd.get('password'))
      confirmAction(
        'Replace current layout?',
        `Open “${data.name}” and replace all inputs, notes and settings in “${d.name}”? Save the current layout to a file first if you want to keep it.`,
        'Open file',
        () => replaceLayout(data),
      )
    },
  )
}
function signIn(signup = false) {
  const switcher = signup
    ? button('login', 'Already registered? Sign in', 'text-btn')
    : button('signup', 'Create an account', 'text-btn')
  dialog(
    signup ? 'Create account' : 'Sign in',
    `<p>${signup ? 'Create a private working layout on this server.' : 'Sign in to load your saved layout. Your guest layout stays in this browser.'}</p>` +
      field('Login', 'login', '', 'required autocomplete="username" minlength="3" maxlength="80"') +
      field(
        'Password',
        'password',
        '',
        `type="password" required minlength="8" maxlength="256" autocomplete="${signup ? 'new' : 'current'}-password"`,
      ) +
      (signup
        ? `<small>Use at least 8 characters for your password.</small><label class="checkbox"><input type="checkbox" name="copy">Copy the current guest layout into my account</label>`
        : '') +
      switcher,
    signup ? 'Create account' : 'Sign in',
    async (fd) => {
      settled()
      const res = await request(signup ? 'signup' : 'login', {
        login: fd.get('login').trim(),
        password: fd.get('password'),
        data: fd.has('copy') ? d : undefined,
      })
      loadSession(res)
    },
  )
}
function account() {
  if (!user) return signIn()
  menu(
    user.login,
    [
      ['profile', 'user-round', 'Edit profile'],
      ['logout', 'log-out', 'Sign out'],
      ['remove', 'trash-2', 'Delete account', true],
    ],
    `<small>${esc(user.validity)} account · Signed in ${esc(new Date(user.last_used).toLocaleString())}</small>`,
  )
}
function profileForm() {
  const fields = [
    ['Name', 'name'],
    ['Address', 'address'],
    ['Primary email', 'email1', 'email'],
    ['Other email', 'email2', 'email'],
    ['Telephone', 'phone1', 'tel'],
    ['Other telephone', 'phone2', 'tel'],
    ['SuperPanel details and address', 'panel'],
  ]
  dialog(
    'Edit profile',
    fields
      .map(([label, name, type = 'text']) =>
        field(label, name, user[name], `type="${type}" maxlength="2048"`),
      )
      .join('') +
      `<label class="checkbox"><input type="checkbox" name="forum" ${user.forum ? 'checked' : ''}>Forum member</label>` +
      comments(user.comments, 2048) +
      '<details><summary>Change password</summary>' +
      field('Current password', 'password', '', 'autocomplete="current-password" type="password"') +
      field(
        'New password',
        'newPassword',
        '',
        'type="password" autocomplete="new-password" minlength="8" maxlength="256"',
      ) +
      '</details>',
    'Save profile',
    async (fd) => {
      const res = await request('profile', {
        ...Object.fromEntries(fd),
        owner: user.owner_id,
        forum: fd.has('forum'),
      })
      user = res.user
      toast('Profile saved')
    },
  )
}
function deviceInfo() {
  const ready = device === 'Ready offline'
  const status = ready
    ? 'The editor is available without an internet connection.'
    : device === 'Online only'
      ? 'Offline installation did not complete. Open this page in Safari, Edge or Chrome with an internet connection and reload. Allow site storage.'
      : 'Stay online until the top bar says Ready offline.'
  dialog(
    device,
    `<p>${status}</p>
    ${location.protocol === 'file:' ? '' : '<h3>Install on iPhone or iPad</h3><p>Open this link in Safari. Tap Share, then Add to Home Screen. Leave Open as Web App on if offered. Launch the new icon while online and wait for Ready offline before editing.</p>'}
    <h3>Keep your work</h3><p>The current layout is saved on this device. The Home Screen app can have separate storage from Safari. Clearing site data or removing the app may erase the layout.</p>
    <p>Use Save file to keep a backup in Files. Use Open file to restore it or bring in a layout from another device.</p>`,
  )
}
function help() {
  dialog(
    'Using SuperPanel',
    `<h3>Working layouts</h3>
    <p>Riverside Junction is an editable example. Choose the layout name, then New layout to start blank. ${standalone ? 'Edits stay on this device. Use Open file to bring in a layout.' : 'Sign in to save to a private account on this server.'} Save file makes a portable backup.</p>
    <h3>Programme an input</h3><p>Choose an input, Low or High, and a step. Apply a command to overwrite that step and advance. A CV uses two adjacent steps. The used count excludes End and No operation.</p>
    <p>Mirror copies your last command to the same step on the other side. It reverses accessory positions and function states. Use the three dots beside Low and High to copy, swap or clear a whole programme.</p>
    <h3>Copy and paste rows</h3>
    <p>Click a step, then Shift-click the last step in the same panel. Use Ctrl+C to copy or Ctrl+X to cut. Select a destination step in either panel and use Ctrl+V to paste. On Apple keyboards use ⌘. Press Escape to return to one step.</p>
    <p>On touchscreens, open the three dots and choose Select rows. Use the highlighted toolbar to cut, copy or paste. Cut replaces rows with No operation. Paste stops at step 20. CV pairs stay together. You can undo a cut or paste in one action.</p>
    <h3>Navigation</h3><p>Choose each input number independently. Select a step to edit that panel. The index loads into the highlighted panel. The pencil edits the title and comments. With a step focused, use the arrow keys to move and Enter to edit. Use Ctrl or ⌘ with Z to undo, Shift + Z to redo and S to save a file.</p>
    <h3>Panel settings</h3><p>Configuration controls polling, outputs, LED behaviour and defaults. Start of Day defines startup actions. This editor stores programmes only. It does not connect to a SuperPanel.</p>`,
  )
}

async function act(el, shiftKey) {
  const [id, a, b] = el.dataset.act.split(':')
  const k = Number(a)
  switch (id) {
    case 'nav':
      v.rangeAnchor = undefined
      v.page = a
      render(true)
      break
    case 'undo':
      historyChange(undo, redo)
      break
    case 'redo':
      historyChange(redo, undo)
      break
    case 'retry':
      await persist()
      break
    case 'help':
      help()
      break
    case 'device':
      deviceInfo()
      break
    case 'close':
      close()
      break
    case 'file':
      fileMenu()
      break
    case 'details':
      details()
      break
    case 'new':
      dialog(
        'New layout',
        field('Layout name', 'name', '', 'maxlength="60" required') +
          '<p>This replaces your working layout. Save a file first if you want to keep it.</p>',
        'Create layout',
        (fd) => {
          const name = fd.get('name').trim()
          check(name, 'Enter a layout name.')
          replaceLayout(blank(name))
        },
      )
      break
    case 'example':
      confirmAction(
        'Load example layout?',
        'Replace the current layout with Riverside Junction and its example programmes?',
        'Load example',
        () => replaceLayout(example()),
      )
      break
    case 'reset':
      confirmAction(
        'Reset this layout?',
        'This clears all steps, titles and comments and restores default settings for all 50 inputs.',
        'Reset layout',
        () => {
          const data = blank(d.name)
          replaceLayout({ ...data, id: d.id, created: d.created, panelVersion: d.panelVersion })
        },
      )
      break
    case 'save':
      saveFile()
      break
    case 'open':
      openFile()
      break
    case 'account':
      account()
      break
    case 'signup':
      signIn(true)
      break
    case 'login':
      signIn()
      break
    case 'profile':
      profileForm()
      break
    case 'logout':
      settled()
      await request('logout', {})
      close()
      loadSession({ user: null })
      break
    case 'remove':
      dialog(
        'Delete your account?',
        `<p>This permanently removes your profile and working layout from this server. Local backup files stay on your device.</p>` +
          field(
            'Confirm password',
            'password',
            '',
            'type="password" required autocomplete="current-password"',
          ),
        'Delete account',
        async (fd) => {
          settled()
          await request('remove', { owner: user.owner_id, password: fd.get('password') })
          loadSession({ user: null })
        },
        true,
      )
      break
    case 'index':
      show(modalHead('Choose input') + indexList(d, v), 'index-dialog')
      scrollInto(modal.querySelector('.index-body'), modal.querySelector('.index-row.selected'))
      break
    case 'load':
      loadInput(k, b || 'low')
      break
    case 'choose':
      chooseInput(k)
      break
    case 'level':
      if (pane().level !== b || k !== v.active) {
        v.panes[k].level = b
        last = null
        activate(k)
      }
      break
    case 'notes':
      editNotes(k, b === undefined ? v.active : Number(b))
      break
    case 'mode':
      editMode(k)
      break
    case 'actions':
      if (v.active !== k) activate(k)
      menu(`Input ${pad(pane().n)} · ${titleCase(pane().level)}`, [
        ['selectRows', 'list-checks', 'Select rows'],
        ['pasteRows', 'clipboard', 'Paste at step ' + pad(pasteStart() + 1)],
        ['notes:' + pane().n, 'pencil', 'Title and comments'],
        ['mode:' + k, 'toggle-right', 'Input mode'],
        ['copy', 'copy', 'Copy to input'],
        ['swap', 'arrow-left-right', 'Swap with input'],
        ['clear', 'trash-2', 'Clear input', true],
      ])
      break
    case 'selectRows':
      selectRows()
      break
    case 'copyRows':
    case 'cutRows':
      await copySelection(id === 'cutRows')
      break
    case 'pasteRows':
      if (modal.open) close()
      await pasteSelection()
      break
    case 'copy':
    case 'swap':
    case 'clear':
      inputAction(id)
      break
    case 'step':
      selectStep(k, Number(b), shiftKey)
      if (phone.matches && !shiftKey) mobileEditor()
      break
    case 'adjust': {
      const field = el.form.elements[a]
      const val = Number(field.value)
      field.value = Math.min(
        Number(field.dataset.max),
        Math.max(Number(field.dataset.min), (Number.isFinite(val) ? val : 0) + Number(b)),
      )
      field.dispatchEvent(new Event('input', { bubbles: true }))
      break
    }
    case 'insert':
    case 'delete': {
      const { n, level } = pane()
      let next
      change(
        (data) => {
          next = shift(data, n, level, v.step, id === 'insert')
        },
        () => (v.step = next),
      )
      break
    }
    case 'duplicate':
      duplicate()
      break
    case 'mirror': {
      if (!last) break
      const { level, i } = last
      change((data) => mirror(data, last))
      close()
      toast(`Step ${i + 1} mirrored to ${titleCase(opposite(level))}`)
      break
    }
    case 'config':
      configure(a)
      break
    case 'entry':
      editEntry(k)
      break
  }
}
function report(error, form) {
  const box = form?.querySelector('.error')
  if (box) box.textContent = error.message
  else toast(error.message, true)
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('button[data-act]')
  if (el) act(el, e.shiftKey).catch((err) => report(err, el.form))
})
document.addEventListener('submit', async (e) => {
  e.preventDefault()
  const form = e.target
  if (form.dataset.busy) return
  if (form.id === 'editor-form') {
    try {
      apply(form)
    } catch (err) {
      report(err, form)
    }
  } else if (submitDialog) {
    try {
      form.dataset.busy = '1'
      const fd = new FormData(form)
      form.querySelector('[type=submit]').disabled = true
      await submitDialog(fd)
      if (form.isConnected) close()
    } catch (err) {
      if (err.name !== 'AbortError') report(err, form)
      form.querySelector('[type=submit]').disabled = false
    } finally {
      delete form.dataset.busy
    }
  }
})
document.addEventListener('input', (e) => {
  const el = e.target
  if (el.type === 'search') {
    v.search = el.value
    for (const body of document.querySelectorAll('.index-body')) body.innerHTML = indexRows(d, v)
    remember()
  }
  if (el.form?.id === 'editor-form' && el.name !== 'command') {
    const cmd = readDraft(el.form)
    if (!cmd.some(Number.isNaN)) drafts[cmd[0]] = draft = cmd
    el.form.querySelector('.error').textContent = ''
    if (cmd[0] === 'speed' && el.name === 'v2') {
      el.form.querySelector('.range').textContent = '0–' + cmd[3]
      el.form.elements.v0.dataset.max = cmd[3]
    }
  }
})
document.addEventListener('change', (e) => {
  const el = e.target
  if (el.name === 'command') {
    const id = el.value
    draft = drafts[id] || [id, ...commands[id].fields.map((f) => f.initial)]
    if (id === 'speed' && !drafts.speed) draft[3] = d.speed
    if (id === 'output' && !drafts.output) draft[1] = d.config.output || 1
    refreshEditor()
    if (!phone.matches) $('#editor-form select').focus({ preventScroll: true })
  } else if (el.name === 'entryInput') editEntry(Number(el.value))
})
// A native paste event is preferable to asking for clipboard read permission.
// Some WebKit versions send only key events when focus is on a step button.
let awaitingPaste = false
function canUseRows(target) {
  return v?.page === 'edit' && !modal.open && !target.closest('input,textarea,select,[contenteditable]')
}
document.addEventListener('paste', (e) => {
  awaitingPaste = false
  if (!canUseRows(e.target)) return
  e.preventDefault()
  pasteSelection(e.clipboardData?.getData('text/plain')).catch((error) => report(error))
})
document.addEventListener('keyup', (e) => {
  if (awaitingPaste && e.key.toLowerCase() === 'v') {
    awaitingPaste = false
    if (canUseRows(e.target)) pasteSelection().catch((error) => report(error))
  }
})
document.addEventListener('keydown', (e) => {
  awaitingPaste = false
  if (e.target.type === 'search' && e.key === 'Enter') {
    const first = e.target.closest('.index').querySelector('.index-body .num')
    if (first) first.click()
    return
  }
  if (modal.open || !v) return
  if (e.key === 'Escape' && v.rangeAnchor !== undefined && canUseRows(e.target)) {
    selectStep(v.active, v.step, false)
    return
  }
  if (e.target.classList.contains('step') && !e.altKey && !e.metaKey && !e.ctrlKey) {
    const [, which, current] = e.target.dataset.act.split(':')
    const pos = Number(current)
    const move = { ArrowDown: Math.min(pos + 1, 19), ArrowUp: Math.max(pos - 1, 0), Home: 0, End: 19 }
    if (Object.hasOwnProperty.call(move, e.key)) {
      e.preventDefault()
      selectStep(Number(which), move[e.key], e.shiftKey)
    } else if (e.key === 'Enter' && !phone.matches) {
      e.preventDefault()
      activate(Number(which), pos)
      $('#editor-form select').focus()
    }
    return
  }
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return
  const key = e.key.toLowerCase()
  if (key === 's') {
    e.preventDefault()
    saveFile()
  }
  if (e.target.closest('input,textarea,select,[contenteditable]')) return
  if (!e.shiftKey && canUseRows(e.target)) {
    if (key === 'c' || key === 'x') {
      if (window.getSelection()?.isCollapsed === false) return
      e.preventDefault()
      if (!e.repeat) copySelection(key === 'x').catch((error) => report(error))
      return
    }
    if (key === 'v') {
      awaitingPaste = true
      return
    }
  }
  if (key === 'z' || key === 'y') {
    e.preventDefault()
    if (key === 'y' || e.shiftKey) historyChange(redo, undo)
    else historyChange(undo, redo)
  }
})
function adaptScreen() {
  if (!v || v.page !== 'edit') return
  if (!phone.matches && modal.classList.contains('mobile-editor')) close()
  render()
}
for (const query of [phone, compact]) {
  if (query.addEventListener) query.addEventListener('change', adaptScreen)
  else query.addListener(adaptScreen)
}
async function prepareOffline() {
  if (location.protocol === 'file:') return
  const registration = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
  const installing = registration.installing
  if (!registration.active && installing) {
    await new Promise((resolve, reject) => {
      function checkState() {
        if (installing.state === 'activated') resolve()
        else if (installing.state === 'redundant') reject(new Error('Offline installation failed.'))
        else return
        installing.removeEventListener('statechange', checkState)
      }
      installing.addEventListener('statechange', checkState)
      checkState()
    })
  }
  await navigator.serviceWorker.ready
}
if (standalone) {
  // No session request or account writes in the on-device editor.
  loadSession({ user: null })
  prepareOffline()
    .then(() => 'Ready offline', () => 'Online only')
    .then((label) => {
      device = label
      $('.device-status').outerHTML = deviceStatus(device)
    })
} else {
  request('session')
    .catch(() => ({ user: null }))
    .then(loadSession)
    .catch((error) => toast(error.message, true))
}
