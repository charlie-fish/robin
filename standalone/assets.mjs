// Build the same installable editor for the local server and the hosted site.
// Only static editor files are exposed in the offline service worker's scope.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(path, import.meta.url))
export function standaloneFiles() {
  const files = new Map()
  for (const name of readdirSync(new URL('../public/', import.meta.url))) {
    if (/\.(js|svg|css|woff2)$/.test(name)) files.set(name, read('../public/' + name))
  }
  const page = read('../public/index.html').toString()
    .replace('<html ', '<html data-standalone ')
    .replace('</head>', `  <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="SuperPanel" />
    <link rel="apple-touch-icon" href="./icon-180.png" />
    <link rel="manifest" href="./app.webmanifest" />
  </head>`)
  files.set('index.html', Buffer.from(page))
  for (const name of ['app.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png']) {
    files.set(name, read(name))
  }
  const source = read('sw.js').toString()
  const hash = createHash('sha256').update(source)
  for (const [path, bytes] of files) hash.update(path).update(bytes)
  const version = hash.digest('hex').slice(0, 16)
  const paths = [...files.keys()].map((name) => name === 'index.html' ? './' : './' + name)
  const settings = `const version = '${version}'\nconst paths = ${JSON.stringify(paths)}\n`
  files.set('sw.js', Buffer.from(settings + source))
  return files
}
