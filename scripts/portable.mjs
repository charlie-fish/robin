// Input is the browser bundle from esbuild. Embed the existing assets and
// licences so the exported document can also run from a local file URL.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const read = (name) => readFileSync(new URL('../' + name, import.meta.url))
const data = (type, name) => 'data:' + type + ';base64,' + read('public/' + name).toString('base64')
const mark = data('image/svg+xml', 'mark.svg')
const font = data('font/woff2', 'inter.woff2')
const css = read('public/style.css').toString().replaceAll('./inter.woff2', font)
const icons = read('public/icons.svg').toString().replace('<svg ', '<svg aria-hidden="true" style="position:absolute;width:0;height:0" ')
const notices = ['Inter', 'Lucide'].map((name) => read('licenses/' + name + '.txt').toString())
  .join('\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
const js = readFileSync(process.argv[2], 'utf8')
  .replaceAll('./icons.svg#', '#')
  .replaceAll('./mark.svg', mark)
  .replaceAll('\r\n', '\n')
if (/<\/script/i.test(js)) throw Error('Unsafe end tag in script bundle')
const hash = createHash('sha256').update(js).digest('base64')
const policy = `default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; font-src data:; img-src data:; base-uri 'none'; form-action 'none'`
const html = read('public/index.html').toString()
  .replace('<html ', '<html data-standalone ')
  .replace('<title>', `<meta http-equiv="Content-Security-Policy" content="${policy}" />\n    <title>`)
  .replace('./mark.svg', mark)
  .replace(/    <link rel="preload".*\n/, '')
  .replace(/<link rel="stylesheet".*\/>/, () => '<style>' + css + '</style>')
  .replace(/    <script type="module".*\n/, '')
  .replace('</body>', () => icons + '<template id="licences">' + notices + '</template>\n<script>' + js + '</script>\n</body>')
writeFileSync(process.argv[3], html)
