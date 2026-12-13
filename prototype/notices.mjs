// The downloadable HTML travels without node_modules or a separate licence file.
import { readFileSync, writeFileSync } from 'node:fs'

const html = new URL('../artifacts/prototype/index.html', import.meta.url)
const licenses = ['vue', '@lucide/vue'].map(
  (pkg) => pkg + '\n' + readFileSync(new URL('../node_modules/' + pkg + '/LICENSE', import.meta.url), 'utf8'),
)
const notice = '<!--\n' + licenses.join('\n') + '\n-->'
writeFileSync(
  html,
  readFileSync(html, 'utf8').replace('</html>', () => notice + '\n</html>'),
)
