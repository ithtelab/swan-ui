import test from 'node:test'
import assert from 'node:assert/strict'
import { initialSite } from '../src/initial-site.mjs'

const content = Buffer.from('<body><div id="swan-first-site"></div></body>')
const id = 'ms-' + 'a'.repeat(20)
const params = new URLSearchParams({item:id})
const row = {id, html:true, title:'Preview & <test> "$&"', prompt:'excluded-text'}
test('only one visible imported HTML item can start a sandbox early', () => {
  const motion = {get:key => key === id ? row : undefined}
  const output = initialSite(content, params, motion).toString()
  assert.ok(output.includes('data-src="/api/sites/' + id + '/html"'))
  assert.ok(output.includes('sandbox="allow-scripts" referrerpolicy="no-referrer"'))
  assert.ok(output.includes('Preview &amp; &lt;test&gt; &quot;$&amp;&quot;'))
  assert.doesNotMatch(output, /excluded-text|<test>|allow-same-origin/)
  assert.equal(output.match(/<iframe /g).length,1)
  for (const value of [undefined, {...row, html:false}, {...row,id:'different'}]) {
    assert.equal(initialSite(content, params, {get:()=>value}),content)
  }
  for (const query of ['', 'item=invalid', 'item='+id+'&item='+id, 'item='+id+'&project=demo']) {
    assert.equal(initialSite(content,new URLSearchParams(query),{get:()=>assert.fail()}),content)
  }
  const fallback = Buffer.from('<body></body>')
  assert.deepEqual(initialSite(fallback, params, motion), fallback)
})
