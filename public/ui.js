import {
  titleCase,
  pad,
  commands,
  groups,
  used,
  describe,
  polling,
  modes,
  startModes,
  startEntries,
} from './model.js'
import { rowRange } from './edit.js'

export const esc = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const aliases = {
  function: 'zap',
  chip: 'cpu',
  skip: 'skip-forward',
  jump: 'corner-down-right',
  register: 'binary',
  stop: 'square-stop',
}
const symbols = {
  scissors:
    '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.2 8.2 21 21M8.2 15.8 21 3"/>',
  clipboard:
    '<rect x="8" y="2" width="8" height="4" rx="1.5"/><path d="M8 4H5a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-3M8 11h8M8 15h6"/>',
  turnout: '<path d="M3 19h18M6 19c8 0 6-14 15-14M16 2l5 3-4 4"/>',
  signal:
    '<rect x="7" y="2" width="10" height="16" rx="5"/><path d="M12 18v4m-4 0h8"/><circle cx="12" cy="7" r="1.4"/><circle cx="12" cy="13" r="1.4"/>',
}
export const icon = (name, size = 18) =>
  `<svg width="${size}" height="${size}" class="icon" viewBox="0 0 24 24" aria-hidden="true">${symbols[name] || `<use href="./icons.svg#${aliases[name] || name}"/>`}</svg>`
export const button = (act, content, cls = '', title = '', extra = '') =>
  `<button type="button" data-act="${act}" class="${cls}" ${title ? `aria-label="${esc(title)}" title="${esc(title)}"` : ''} ${extra}>${content}</button>`
export const tool = (act, symbol, title, cls = '', disabled = false) =>
  button(act, icon(symbol), 'tool ' + cls, title, disabled ? 'disabled' : '')
export const action = (act, symbol, label, cls = 'btn', extra = '') =>
  button(act, icon(symbol) + '<span>' + label + '</span>', cls, label, extra)
export const tag = (symbol, colour) => `<span class="tag ${colour}">${icon(symbol, 17)}</span>`
export const options = (choices, selected) =>
  choices
    .map((choice) => {
      const [key, label] = Array.isArray(choice) ? choice : [choice, choice]
      return `<option value="${esc(key)}" ${String(key) === String(selected) ? 'selected' : ''}>${esc(label)}</option>`
    })
    .join('')
export const field = (label, name, v = '', attrs = '') =>
  `<label class="field">${label}<input name="${name}" value="${esc(v)}" ${attrs}></label>`
export const select = (label, name, choices, v) =>
  `<label class="field">${label}<select name="${name}">${options(choices, v)}</select></label>`
export const comments = (v, limit = 8192) =>
  `<label class="field">Comments<textarea name="comments" maxlength="${limit}" rows="4">${esc(v)}</textarea></label>`
export const num = (label, name, v, min, max) =>
  field(label, name, v, `type="number" inputmode="numeric" step="1" min="${min}" max="${max}" required`)
export const settingsRow = (act, title, summary, value) =>
  button(
    act,
    `<span><b>${title}</b><small>${summary}</small></span><strong>${value}</strong>${icon('chevron-right', 16)}`,
    'setting',
  )

export function deviceStatus(label) {
  const symbol = label === 'Ready offline' ? 'circle-check' : label === 'Online only' ? 'triangle-alert' : 'clock'
  return button('device', icon(symbol, 16) + '<span>' + label + '</span>', 'device-status', label + ' · Installation and backups')
}
export function top(view, user, device) {
  const nav = [
    ['edit', 'list-tree', 'Programme'],
    ['config', 'sliders-horizontal', 'Configuration'],
    ['start', 'sunrise', 'Start of Day'],
  ]
  return `<div class="brand"><img alt="" width="37" height="37" src="./mark.svg">SuperPanel</div>
    <nav aria-label="Main">${nav.map(([id, s, label]) => action('nav:' + id, s, label, 'nav', view.page === id ? 'aria-current="page"' : '')).join('')}</nav>
    <div class="tools">${tool('help', 'circle-question-mark', 'Help')}<i></i>
    ${device ? deviceStatus(device) : button('account', icon('user-round') + '<span>' + esc(user?.login || 'Sign in') + '</span>' + icon('chevron-down', 15), 'account', (user?.login || 'Sign in') + ' · Account')}</div>`
}
export function toolbar(d, undo, redo) {
  return `<h1 class="file-name">${button('file', `<span>${esc(d.name)}</span>${icon('chevron-down', 19)}`, 'layout-title', d.name + ' · Layout menu')}
    <span id="status" role="status"></span></h1>
    <div class="tools files">
      ${tool('undo', 'undo-2', 'Undo', '', !undo)}${tool('redo', 'redo-2', 'Redo', '', !redo)}<i></i>
      ${action('open', 'folder-open', 'Open file', 'btn open-file')}
      ${action('save', 'download', 'Save file', 'btn navy save-file')}
      ${tool('file', 'ellipsis', 'More file actions', 'narrow')}
    </div>`
}

export function indexList(d, v) {
  return `<aside class="card index">
    <div class="section-heading">${icon('list', 20)}<h2>Input index</h2><span class="pill">50</span></div>
    <label class="search">${icon('search', 17)}<input type="search" placeholder="Search inputs" aria-label="Search inputs" value="${esc(v.search)}"></label>
    <div class="index-row labels"><span>#</span><span>Title</span><span>Low</span><span>High</span></div>
    <div class="scroller index-body" id="index-scroll" tabindex="0">${indexRows(d, v)}</div></aside>`
}
export function indexRows(d, v) {
  const pane = v.panes[v.active]
  const q = v.search.trim().toLowerCase()
  return (
    d.inputs
      .map((row, i) => {
        const n = i + 1
        const t = row[pane.level].title || row.low.title || row.high.title
        if (q && ![pad(n), row.low.title, row.high.title].some((x) => x.toLowerCase().includes(q))) return ''
        const count = (level) =>
          button(
            `load:${n}:${level}`,
            String(used(row[level])),
            used(row[level]) ? 'total' : 'empty',
            `Input ${n} ${titleCase(level)}, ${used(row[level])} used steps`,
          )
        return `<div class="index-row ${pane.n === n ? 'selected' : ''}">
      ${button('load:' + n, pad(n), 'num', `Load input ${pad(n)}`)}
      <div class="index-name">${button(pane.n === n ? 'notes:' + n : 'load:' + n, esc(t) || 'Untitled', t ? '' : 'empty', `${n} · ${t || 'Untitled'}`)}
      ${tool('notes:' + n, 'pencil', 'Edit title and comments for input ' + n, 'row-edit')}</div>
      ${count('low')}${count('high')}</div>`
      })
      .join('') || '<p class="no-results">No matching inputs</p>'
  )
}

export function panel(d, v, k) {
  const { n, level } = v.panes[k],
    row = d.inputs[n - 1],
    side = row[level],
    active = k === v.active
  const poll = polling(d.config, n)
  const tabs = ['low', 'high']
    .map((l) => button(`level:${k}:${l}`, titleCase(l), '', '', `aria-pressed="${l === level}"`))
    .join('')
  const head = `<div class="panel-head">
    <div class="panel-top">
      ${button('choose:' + k, `Input ${pad(n)} ${icon('chevron-down', 17)}`, 'input-id', 'Input ' + pad(n) + ' · Choose input')}
      <div class="levels" role="group" aria-label="Input state">${tabs}</div>
      ${tool('actions:' + k, 'ellipsis', 'Input actions')}
    </div>
    <div class="title-line">${button(`notes:${n}:${k}`, `<span>${esc(side.title) || 'Add a title'}</span>${icon('pencil', 15)}`, 'input-title', (side.title || 'Add a title') + ' · Edit title and comments')}</div>
    <div class="meta">
      ${button('mode:' + k, `Mode ${row.mode} ${icon('chevron-down', 13)}`, 'mode', 'Mode ' + row.mode + ' · ' + modes[row.mode])}
      <span class="poll" title="${poll}"><b class="${poll === 'Normal polling' ? 'ok' : ''}"></b>${poll === 'Polled, no execution' ? 'Polled only' : poll}</span>
      <span class="use-count" title="Steps used">${used(side)} / 20<span> used</span></span>
    </div></div>`
  const range = active && rowRange(side.steps, v.step, v.rangeAnchor)
  const selecting = active && v.rangeAnchor !== undefined
  const heading = selecting
    ? `<span class="range-label">${pad(range.first + 1)}${range.last === range.first ? '' : '–' + pad(range.last + 1)}</span>
      <div class="tools">${tool('cutRows', 'scissors', 'Cut rows (Ctrl+X)')}
      ${tool('copyRows', 'copy', 'Copy rows (Ctrl+C)')}
      ${tool('pasteRows', 'clipboard', 'Paste rows (Ctrl+V)')}</div>`
    : `<span>Step</span><span>Command</span>
      <div class="tools">${tool('insert:' + k, 'plus', 'Insert above selected step', '', !active)}
      ${tool('duplicate:' + k, 'copy', 'Duplicate selected step', '', !active)}
      ${tool('delete:' + k, 'trash-2', 'Delete selected step', '', !active)}</div>`
  const list = side.steps
    .map(([id], i) => {
      const cmd = describe(side.steps, i)
      const isActive = active && v.step === i
      const selected = active && i >= range.first && i <= range.last
      const detail = cmd.detail !== undefined ? `<span class="detail">${esc(cmd.detail)}</span>` : ''
      return button(
        `step:${k}:${i}`,
        `<span class="num">${pad(i + 1)}</span>${tag(cmd.icon, cmd.colour)}
      <span class="command-name">${esc(cmd.label)}</span> ${detail}${isActive ? icon('pencil', 15) : ''}`,
        `step ${detail ? 'with-detail' : ''} ${id === 'nop' ? 'no-op' : ''} ${selected ? 'selected' : ''} ${isActive ? 'current' : ''}`,
        `Step ${pad(i + 1)} ${cmd.label} ${cmd.detail ?? ''}`,
        `aria-pressed="${selected}" tabindex="${isActive || (!active && i === 0) ? 0 : -1}"`,
      )
    })
    .join('')
  return `<section class="card pane ${active ? 'active' : ''}" aria-label="Input ${n} ${level}">
    ${head}<div class="step-head labels${selecting ? ' selecting' : ''}">${heading}</div>
    <div class="scroller steps" id="steps-${k}">${list}</div></section>`
}

function turnoutDiagram(reverse) {
  const straight = 'M6 31H112',
    branch = 'M6 31H35C62 31 67 8 92 8H112'
  const track = (
    path,
    style,
  ) => `<g class="${style}"><path d="${path}" stroke-width="13" stroke-dasharray="2.2 5.2"/>
    <path d="${path}" stroke-width="8.5"/><path d="${path}" stroke-width="4.5" class="track-gap"/></g>`
  return `<svg class="diagram" viewBox="0 0 118 41" aria-hidden="true" fill="none">
    ${track(reverse ? straight : branch, 'other-track')}${track(reverse ? branch : straight, 'route-track')}</svg>`
}
export function commandFields([id, ...args], d) {
  const def = commands[id]
  const fields = def.fields
    .map(({ label, choices, min, max, address }, i) => {
      const name = 'v' + i,
        v = args[i]
      if (choices && choices.length > 4) return select(label, name, choices, v)
      if (choices) {
        const track = id === 'accessory'
        return `<fieldset><legend>${label}</legend><div class="choices ${track ? 'turnouts' : ''}">${choices
          .map(
            (c) => `<label>
        <input type="radio" name="${name}" value="${esc(c)}" ${String(v) === String(c) ? 'checked' : ''}>
        <span>${track ? turnoutDiagram(c === 'Reverse') : ''}${esc(c)}</span></label>`,
          )
          .join('')}</div></fieldset>`
      }
      if (address)
        return (
          field(label, name, v, 'required inputmode="numeric" maxlength="5"') +
          '<small>0 broadcasts. Use 01–0127 for long addresses below 128.</small>'
        )
      if (id === 'speed' && i === 0) max = args[2]
      const hint = `<small class="range" aria-hidden="true">${min}–${max}</small>`
      return `<div class="field"><label for="${name}">${label}${hint}</label><div class="spinner">
      ${tool('adjust:' + name + ':-1', 'minus', 'Decrease ' + label)}
      <input name="${name}" id="${name}" aria-label="${label}" inputmode="${min < 0 ? 'text' : 'numeric'}" value="${esc(v)}" data-min="${min}" data-max="${max}" autocomplete="off">
      ${tool('adjust:' + name + ':1', 'plus', 'Increase ' + label)}</div></div>`
    })
    .join('')
  const hints = {
    nop: 'Leave this step unused and continue to the next step.',
    end: 'Stop the command sequence at this step.',
    output: d.config.output
      ? `Outputs ${d.config.output}–50 are available.`
      : 'Set an output range in Configuration first.',
    skip: 'Skip the specified number of commands when the input matches.',
    cancel: 'Stop the selected input’s current actions.',
  }
  const hint = id.endsWith('CV') ? 'A CV uses this step and the following step.' : hints[id]
  return fields + (hint ? `<small class="hint">${hint}</small>` : '')
}
export function editor(d, v, draft, last, mobile = false) {
  const id = draft[0],
    def = commands[id]
  const cmds = Object.entries(groups)
    .map(
      ([group, ids]) =>
        `<optgroup label="${group}">${options(
          ids.map((x) => [x, commands[x].label]),
          id,
        )}</optgroup>`,
    )
    .join('')
  return `<section class="card editor">
    <div class="section-heading">${icon('sliders-horizontal', 19)}<h2 ${mobile ? 'id="modal-title"' : ''}>Step editor</h2>
    <span class="step-id">Step ${pad(v.step + 1)}</span>${mobile ? tool('close', 'x', 'Close') : ''}</div>
    <form id="editor-form" novalidate>
    <label class="field">Command type<div class="command-select">${tag(def.icon, def.colour)}
      <select name="command" aria-label="Command type">${cmds}</select>${icon('chevron-down', 17)}</div></label>
    <div class="fields">${commandFields(draft, d)}</div>
    <div class="error" role="alert"></div>
    <button class="btn accent wide" type="submit">${icon('check')}Apply command</button>
    ${action('mirror', 'arrow-left-right', last ? `Mirror step ${last.i + 1} to ${last.level === 'low' ? 'High' : 'Low'}` : 'Mirror last command', 'wide mirror', last ? '' : 'disabled')}
    </form></section>`
}
export function notes(d, { n, level }) {
  return `<section class="card notes"><div class="section-heading">${icon('notebook-text', 19)}<h2>Input notes</h2>
    ${tool('notes:' + n, 'pencil', 'Edit input notes')}</div>
    <p>${esc(d.inputs[n - 1][level].comments) || 'No comments for this input.'}</p></section>`
}
export function renderConfig(d) {
  const c = d.config
  const items = [
    ['cab', 'SuperPanel CAB address', 'Address used on the command bus', c.cab],
    [
      'unused',
      'Unused inputs',
      'First unused input and polling mode',
      c.unused.from ? `From ${c.unused.from} · Mode ${c.unused.mode}` : 'Off',
    ],
    [
      'interrupt',
      'Wait or hold interrupt',
      'Interrupt waits or suspend processing',
      c.interrupt.input ? c.interrupt.action + ' · ' + c.interrupt.input : 'Off',
    ],
    ['highest', 'Highest programming CAB', 'Upper limit for the startup search', c.highest],
    [
      'output',
      'Output range',
      'Use unused inputs to drive LEDs or set flags',
      c.output ? c.output + '–50' : 'Off',
    ],
    ['led', 'Panel LED', 'Show a heartbeat or command activity', c.led ? 'Activity' : 'Heartbeat'],
    ['monitor', 'Monitor an input', 'Override the panel LED to show an input state', c.monitor || 'Off'],
    ['delay', 'Post-command delay', 'Delay after function and CV commands', c.delay / 4 + ' s'],
    ['speed', 'Speed range', 'Default range for new locomotive speed commands', d.speed + ' steps'],
  ]
  return `<div class="settings"><section class="card"><div class="section-heading">${icon('settings')}<h2>Configuration</h2></div>
    ${items.map(([id, ...item]) => settingsRow('config:' + id, ...item)).join('')}</section>
    <section class="card"><div class="section-heading">${icon('cable')}<h2>Input assignments</h2></div>
    <div class="assignments" tabindex="0" aria-label="Input assignments" role="region">${d.inputs.map((_, i) => `<div><b>Input ${pad(i + 1)}</b><span>${polling(c, i + 1)}</span></div>`).join('')}</div></section></div>`
}
export function renderStart(d) {
  return `<div class="settings start"><section class="card">
    <div class="section-heading">${icon('sunrise')}<h2>Start of Day</h2></div>
    ${settingsRow('config:startMode', 'Startup mode', startModes[d.startMode], 'Mode ' + d.startMode)}
    ${settingsRow('config:startDelay', 'Initialisation delay', 'Wait before issuing commands', d.startDelay + ' s')}
    <div class="info"><p>Run at startup <b>${d.startMode % 2 ? 'On' : 'Off'}</b></p>
    <p>Add entries automatically <b>${d.startMode >= 2 ? 'On' : 'Off'}</b></p>
    <p>${d.startMode ? 'Choose an entry to edit its startup action.' : 'Select mode 1, 2 or 3 to edit the table. Entries are retained while switched off.'}</p></div></section>
    <section class="card"><div class="section-heading">${icon('list')}<h2>Startup table</h2><span class="pill">50</span></div>
    <div class="entries" tabindex="0" aria-label="Startup actions" role="region">${d.inputs
      .map((r, i) =>
        button(
          'entry:' + (i + 1),
          `<span class="num">${pad(i + 1)}</span>
      <span>${esc(r.low.title || r.high.title || 'Untitled')}</span><b>${startEntries[r.start]}</b>${icon('chevron-right', 15)}`,
          'entry',
          '',
          d.startMode ? '' : 'disabled',
        ),
      )
      .join('')}</div></section></div>`
}
