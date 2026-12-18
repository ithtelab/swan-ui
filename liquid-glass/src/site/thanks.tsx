import { column, GitHubMark } from './chrome'
import { GLASS_AUTHOR, GLASS_PROJECT, REPO_URL, type Locale } from './i18n'
import { SwanArtwork } from './swan/Artwork'
import { people } from './thanks-people'
import './thanks.css'

declare const __SWAN_PORTRAITS__: readonly string[]
const portraits = new Set(typeof __SWAN_PORTRAITS__ === 'undefined' ? [] : __SWAN_PORTRAITS__)

export const thanksCopy = {
  zh: {
    title: '致共创伙伴',
    description: '从首页的第一眼，到文档里的一句话，再到按下按钮时的手感，天鹅 UI 的每一页都藏着大家的心思。谢谢你们愿意花时间，把想法说出来，把细节试了一遍又一遍，和我们一起做出了这个网站。',
    profiles: '共创伙伴的 GitHub 主页',
    upstream: '特别感谢开源项目',
  },
  en: {
    title: 'Thank you for building Swan UI with us',
    description: 'We see your care in the first glimpse of the homepage, the wording of a guide, and the way a button feels when you press it. Thank you for sharing your ideas and coming back to try those little details again. You’ve helped shape every page of this site.',
    profiles: 'GitHub profiles of the people behind Swan UI',
    upstream: 'Special thanks to the open source project',
  },
  ja: {
    title: '一緒につくってくれた皆さんへ',
    description: 'トップページの第一印象も、ガイドの一文も、ボタンを押したときの感触も。Swan UI のどのページにも、皆さんの心配りが息づいています。アイデアを持ち寄り、細部まで何度も試しながら、このサイトを一緒につくってくれてありがとうございます。',
    profiles: '一緒につくった仲間の GitHub プロフィール',
    upstream: '特に感謝を伝えたいオープンソースプロジェクト',
  },
  ko: {
    title: '함께 만든 여러분께',
    description: '첫 화면의 인상부터 가이드의 한 문장, 버튼을 누를 때의 느낌까지 Swan UI 곳곳에 여러분의 정성이 담겨 있습니다. 기꺼이 시간을 내어 생각을 나누고 작은 부분까지 여러 번 다듬으며 이 사이트를 함께 만들어 주셔서 고맙습니다.',
    profiles: '함께 만든 분들의 GitHub 프로필',
    upstream: '특별히 감사드리는 오픈 소스 프로젝트',
  },
  tr: {
    title: 'Swan UI’ı birlikte yaptığımız herkese teşekkürler',
    description: 'Ana sayfanın ilk izleniminden rehberdeki bir cümleye, bir düğmeye basarken aldığımız hisse kadar her ayrıntıda özeninizi görüyoruz. Fikirlerinizi paylaştığınız, en küçük ayrıntıları bile defalarca denediğiniz ve bu siteyi bizimle birlikte yaptığınız için teşekkürler.',
    profiles: 'Siteyi birlikte yapanların GitHub profilleri',
    upstream: 'Özel teşekkürler',
  },
}

export function ThanksPage({ locale }: { locale: Locale }) {
  const t = thanksCopy[locale]
  return (
    <main className={column}>
      <article className="swan-thanks mx-auto px-4 py-10 text-center text-foreground sm:px-8 md:py-14">
        <header className="mx-auto max-w-[40rem]">
          <div className="relative mx-auto mb-4 w-36 select-none" aria-hidden="true"><SwanArtwork /></div>
          <h1 className="font-display text-[clamp(1.875rem,5vw,2.5rem)] leading-[1.12] tracking-[-0.01em] text-balance">{t.title}</h1>
          <p className="mt-5 text-lead text-pretty text-muted-foreground">{t.description}</p>
        </header>

        <ul className="mt-8 flex flex-wrap justify-center gap-y-3 sm:mt-10" aria-label={t.profiles}>
          {people.map(({ login, avatar, url }) => (
            <li key={login} className="min-w-0 grow-0 basis-1/2 sm:basis-1/4 lg:basis-1/6">
              <a className="thanks-profile" href={url} target="_blank" rel="noreferrer">
                <span className="thanks-portrait" aria-hidden="true">
                  {login.slice(0, 1).toUpperCase()}
                  {portraits.has(avatar) && <img src={avatar} alt="" width="80" height="80" decoding="async"
                    onError={(event) => { event.currentTarget.hidden = true }} />}
                </span>
                <span className="text-body-sm font-medium wrap-anywhere" translate="no">@{login}</span>
                <span className="sr-only"> · GitHub</span>
              </a>
            </li>
          ))}
        </ul>

        <aside className="mt-10 border-t border-rail pt-7 text-body-sm text-muted-foreground sm:mt-14">
          <p className="text-ui">{t.upstream}</p>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
            <a className="inline-flex items-center gap-1.5 font-medium text-foreground underline-offset-4 hover:underline focus-visible:underline"
              href={REPO_URL} target="_blank" rel="noreferrer" translate="no">
              <GitHubMark /> {GLASS_PROJECT} <span aria-hidden="true">↗</span>
            </a>
            <span translate="no">{GLASS_AUTHOR} · MIT</span>
          </div>
        </aside>
      </article>
    </main>
  )
}
