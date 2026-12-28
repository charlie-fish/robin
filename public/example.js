import { blank, clone } from './model.js'

// An editable example for first use. Blank layouts have no example records.
export function example() {
  const d = blank('Riverside Junction')
  d.config.output = 42
  d.config.unused.from = 42
  const normal = (n) => ['accessory', n, 'Normal']
  const reverse = (n) => ['accessory', n, 'Reverse']
  const delay = (n) => ['delay', n, '¼ second']
  const signal = (n, a) => ['signal', n, a]
  const output = (n, s) => ['output', n, s]
  const macro = (n) => ['macro', n]
  function route(n, title, low, high, notes = '') {
    const input = d.inputs[n - 1]
    for (const [level, commands] of [
      ['low', low],
      ['high', high],
    ]) {
      input[level].title = title
      input[level].comments = notes
      input[level].steps.splice(0, commands.length + 1, ...clone(commands), ['end'])
    }
  }
  route(
    1,
    'Station approach',
    [normal(101), reverse(102), delay(4), signal(12, 2), output(42, 'Low'), ['set', 1, 1]],
    [signal(12, 0), delay(2), normal(102), output(42, 'High'), ['set', 1, 0]],
    'Sets the approach route into platform 1 and clears the home signal. The panel LED shows when the route is set.',
  )
  route(
    2,
    'Platform 1 departure',
    [reverse(104), delay(2), signal(14, 2), output(43, 'Low')],
    [signal(14, 0), output(43, 'High')],
  )
  route(
    3,
    'Platform 2 arrival',
    [reverse(101), normal(102), delay(4), signal(12, 1), output(44, 'Low')],
    [signal(12, 0), normal(101), output(44, 'High')],
  )
  route(4, 'Goods yard', [macro(3), delay(4), reverse(106)], [normal(106), macro(4)])
  route(5, 'Main line crossover', [reverse(107), reverse(108)], [normal(107), normal(108)])
  route(6, 'Engine shed', [normal(109), normal(110), delay(6), signal(18, 1)], [signal(18, 0), reverse(110)])
  route(7, 'North siding', [reverse(112)], [normal(112)])
  route(8, 'South siding', [reverse(113)], [normal(113)])
  route(9, 'Level crossing', [macro(8), delay(8), normal(120)], [reverse(120), delay(8), macro(9)])
  route(10, 'Home signal', [signal(12, 2)], [signal(12, 0)])
  route(
    11,
    'Shunting loco',
    [
      ['loco', '012'],
      ['function', 'F0', 'On'],
      ['speed', 12, 'Forward', 128],
    ],
    [
      ['loco', '012'],
      ['speed', 0, 'Forward', 128],
    ],
  )
  route(12, 'Station lighting', [output(47, 'High')], [output(47, 'Low')])
  route(
    13,
    'Passing loop',
    [reverse(114), reverse(115), signal(20, 2)],
    [signal(20, 0), normal(114), normal(115)],
  )
  return d
}
