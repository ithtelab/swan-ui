import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { transformWithOxc } from 'vite'
import { LOCALES, brand, localeFromParam, localeParam, localizedPath } from '../src/site/i18n.ts'
import { UI, inspirationLabel, sitesLabel } from '../src/site/ui.ts'
import { copyFor } from '../src/site/space/lex.ts'

const source = readFileSync(new URL('../src/site/header.tsx', import.meta.url), 'utf8')
const { code } = await transformWithOxc(source, 'header.tsx', {
  jsx: { runtime: 'classic', pragma: 'element' },
})
const components = Object.fromEntries([...code.matchAll(/element\(([A-Z]\w*)\b/g)].map(([, key]) => [key, key]))

function renderMenus(locale, profile, pathname = '/') {
  const nodes = []
  const { SiteHeader, Dock, MobileMenu } = runInNewContext(
    code.replace(/^import .*$/gm, '').replace(/^export /gm, '') + '\n({ SiteHeader, Dock, MobileMenu })',
    {
      ...components, brand, localizedPath, localeParam, copyFor, UI, inspirationLabel, sitesLabel,
      CATALOG: [], PAGES: [], SOON: [], communityName: {}, column: '', exactActive: {}, MenuIcon: '', XIcon: '',
      useAccount: () => ({ profile }), useLocation: () => pathname, usePublication: () => ({ hidden: new Set() }),
      useState: value => [value], useRef: () => ({}), useEffect() {}, useCallback: fn => fn,
      cn: (...args) => args.filter(Boolean).join(' '), navigationMenuTriggerStyle: () => '',
      element(type, props, ...children) {
        const node = { type, props, children }
        nodes.push(node)
        return node
      },
    },
  )
  SiteHeader({ locale })
  return [Dock, MobileMenu].map(menu => {
    const props = nodes.find(n => n.type === menu).props
    const start = nodes.length
    menu(props)
    return nodes.slice(start).filter(n => n.type === 'a' || n.type === 'Link')
  })
}

test('五语桌面与手机导航只在登录后紧跟 AI 接入显示我的关注，直达独立关注页', () => {
  for (const locale of LOCALES) {
    const path = locale === 'zh' ? '/following' : '/' + locale + '/following'
    for (const profile of [null, { user: { id: 'member' } }, null]) {
      for (const links of renderMenus(locale, profile)) {
        const ai = links.findIndex(link => link.props.params?.slug === 'ai')
        assert.ok(ai >= 0)
        const following = links.filter(link => link.children.includes(copyFor(locale).network))
        assert.equal(following.length, profile ? 1 : 0)
        if (profile) {
          assert.equal(links[ai + 1], following[0])
          assert.equal(following[0].props.href, path)
          assert.equal(following[0].props['aria-current'], undefined)
        }
      }
    }
    for (const links of renderMenus(locale, { user: { id: 'member' } }, path + '/')) {
      assert.equal(links.find(link => link.props.href === path).props['aria-current'], 'page')
    }
  }
})

test('独立关注路由按语言渲染页面，设置 noindex 并从站点地图排除', async () => {
  const page = readFileSync(new URL('../src/routes/{-$locale}/following.tsx', import.meta.url), 'utf8')
  const { code } = await transformWithOxc(page, 'following.tsx', {
    jsx: { runtime: 'classic', pragma: 'element' },
  })
  for (const locale of LOCALES) {
    const route = runInNewContext(code.replace(/^import .*$/gm, '').replace(/^export /gm, '') + '\nRoute', {
      createFileRoute: path => options => ({ ...options, path, useRouteContext: () => ({ locale }) }),
      brand, copyFor, localeFromParam, FollowingPage: 'FollowingPage', element: (type, props) => ({ type, props }),
    })
    assert.equal(route.path, '/{-$locale}/following')
    const { meta } = route.head({ params: { locale: localeParam(locale) } })
    assert.ok(meta.some(tag => tag.name === 'robots' && tag.content === 'noindex'))
    assert.ok(meta.some(tag => tag.title === copyFor(locale).network + ' · ' + brand(locale)))
    assert.equal(route.component().type, 'FollowingPage')
    assert.equal(route.component().props.locale, locale)
  }
  const config = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8')
  assert.match(config, /LOCALES\.map\(locale => \(\{ path: localizedPath\('\/following', locale\), sitemap: \{ exclude: true \}/)
})
