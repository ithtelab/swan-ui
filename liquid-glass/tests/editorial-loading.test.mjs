import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { transformWithOxc } from 'vite'

const source = path => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
const compile = async src => {
  const { code } = await transformWithOxc(src, 'picks.tsx', { jsx: { runtime: 'classic', pragma: 'element' } })
  return code.replace(/^import .*$/gm, '').replace(/^export /gm, '')
}
const element = (type, props, ...children) => ({ type, props, children })
const home = source('routes/{-$locale}/index.tsx')
const slot = await compile(home.slice(home.indexOf('function DeferredHomeEdit('), home.indexOf('const cell =')))
const tile = await compile(source('site/space/tile.tsx'))

test('首页精选提前并行加载卡片与列表，省流、2G 等待可见，空列表释放占位', () => {
  for (const [connection, margin] of [[{}, '720px 0px'], [{saveData:true}, '0px'], [{effectiveType:'slow-2g'}, '0px']]) {
    const seen = []
    let show = false, observe, wake, disconnected = 0, result = {}
    const render = runInNewContext(slot + '\nDeferredHomeEdit', {
      element, Suspense:'suspense', HomeEdit:'cards', HomeEditFallback:'pending',
      useRef: () => ({ current: {} }),
      useState: () => [show, value => { show = value }],
      useDiscovery(enabled) { seen.push(enabled); return result },
      useEffect(fn) { observe = fn },
      window: { IntersectionObserver: true },
      navigator: { connection },
      IntersectionObserver: class {
        constructor(callback, options) {
          assert.equal(options.rootMargin, margin)
          wake = callback
        }
        observe() {}
        disconnect() { disconnected++ }
      },
    })
    assert.equal(render({}).children[0].type, 'pending')
    const cleanup = observe()
    wake([{isIntersecting:false}])
    assert.equal(show, false)
    wake([{isIntersecting:true}])
    const loading = render({}).children[0]
    assert.deepEqual(seen, [false, true])
    assert.equal(loading.children[0].type, 'cards')
    assert.equal(loading.props.fallback, loading.children[0].props.pending)
    assert.equal(disconnected, 1)
    result = { data: { items: [{}, {}, {}] } }
    assert.equal(render({}).children[0].children[0].props.data, result.data)
    result = { data: { items: [{}, {}] } }
    assert.equal(render({}), null)
    result = { failed: true }
    assert.equal(render({}), null)
    cleanup()
  }
})

test('精选首行仅立即渲染本地社区样例，远程预览与后续作品继续按可见性加载', () => {
  const { ResourceCard, TileArt } = runInNewContext(tile + '\n;({ResourceCard, TileArt})', {
    element, byExample: () => null, words: () => ({}), localizedPath: path => path,
    collection: [{ id: 'sample', kind: 'community', title: { zh: '本地' }, slug: 'test' }],
    Near: 'near', AgentMenu: 'agent', SaveComponent: 'save', CommunityPreview: 'local',
    SitePreview: 'site', WorkPreview: 'work', Link: 'link', localeParam: () => undefined,
    location: { protocol: 'https:' },
  })
  for (const [item, index, expected] of [
    [{id:'sample'}, 0, true], [{id:'sample'}, 2, true],
    [{id:'sample'}, 3, false], [{id:'sample'}, undefined, false],
    [{id:'external', site:{}}, 0, false], [{id:'creator', work:{}}, 1, false],
  ]) {
    const card = ResourceCard({item, locale:'zh', editorialIndex:index})
    const cover = TileArt(card.children[0].props)
    assert.equal(cover.children[0].type, 'near')
    assert.equal(cover.children[0].props.initiallyVisible, expected)
  }
})
