import { build } from 'esbuild'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const bundle = await build({
  stdin: {
    contents: `
import {Editor,Node} from '@tiptap/core'
import {StarterKit} from '@tiptap/starter-kit'
import {TableKit} from '@tiptap/extension-table'
import {TaskList,TaskItem} from '@tiptap/extension-list'
const image=Node.create({name:'media',group:'block',atom:true,addAttributes(){return {alt:{default:''}}},parseHTML(){return [{tag:'img'}]},renderHTML({HTMLAttributes}){return ['img',HTMLAttributes]}})
const extensions=[StarterKit,TableKit,TaskList,TaskItem,image]
const content='<h1>X-Men reading guide</h1>'+Array.from({length:120},(_,i)=>'<h2>Issue '+(i+1)+'</h2><p>Reading order. Example reference and review.</p>').join('')+'<img alt="Private cover"><table><tr><th>Issue</th></tr><tr><td>12</td></tr></table><pre><code>issue = 12</code></pre>'
const e=new Editor({element:document.querySelector('main'),extensions,content})
e.commands.focus('end')
e.commands.insertContent({type:'taskList',content:[{type:'taskItem',attrs:{checked:true},content:[{type:'paragraph'}]}]})
window.verify=()=>{
const json=e.getJSON()
const copy=new Editor({element:document.createElement('div'),extensions,content:json})
const types=new Set(json.content.map(a=>a.type))
return [JSON.stringify(json)===JSON.stringify(copy.getJSON()),e.getText().includes('Typed'),e.getText().includes('Issue 120'),...['table','codeBlock','taskList','media'].map(t=>types.has(t))]
}
`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
})
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--disable-gpu'],
})
for (const width of [1440, 820, 390]) {
  const p = await browser.newPage({ viewport: { width, height: 850 }, hasTouch: width < 1000 })
  p.on('pageerror', console.log)
  await p.setContent('<meta name="viewport" content="width=device-width"><main></main>')
  await p.addScriptTag({ content: bundle.outputFiles[0].text })
  await p.locator('h2').nth(11).click()
  await p.keyboard.type('Typed')
  await p.keyboard.press('Enter')
  const results = await p.evaluate(() => window.verify())
  console.log(width, results)
  assert(results.every(Boolean))
  await p.close()
}
await browser.close()
