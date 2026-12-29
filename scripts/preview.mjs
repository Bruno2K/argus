// Inline the separate fixture-only build for offline prototype review.
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
const base = 'apps/web/dist-preview'
const read = (file) => readFileSync(base + file, 'utf8')
const html = read('/index.html')
  .replace(
    /<script type="module" crossorigin src="([^"]+)"><\/script>/,
    (_, file) => '<script type="module">' + read(file).replaceAll('</script', '<\\/script') + '</script>'
  )
  .replace(
    /<link rel="stylesheet" crossorigin href="([^"]+)">/,
    (_, file) => '<style>' + read(file) + '</style>'
  )
if (html.includes('src="/assets/') || html.includes('href="/assets/'))
  throw Error('Preview contains external assets.')
const target = resolve(process.argv[2] ?? base + '/Argus-M1-Preview.html')
writeFileSync(target, html)
console.log(target)
