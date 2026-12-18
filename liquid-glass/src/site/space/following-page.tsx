import { useState } from 'react'
import { useAccount } from '../account'
import { column } from '../chrome'
import { localizedPath, type Locale } from '../i18n'
import { usePublication } from '../publication'
import { Icon } from './controls'
import { useData, type Work } from './model'
import type { Portrait } from './portal'
import { Avatar, Near, WorkPreview } from './preview'
import { words } from './words'
import './following-page.css'

const copy = {
  title: ['我的关注','Following','팔로잉','フォロー中','Takip ettiklerim'],
  authors: ['已关注的创作者','Creators you follow','팔로우한 크리에이터','フォロー中のクリエイター','Takip ettiğin içerik üreticileri'],
  search: ['搜索创作者','Search creators','크리에이터 검색','クリエイターを検索','Üretici ara'],
  feed: ['关注动态','Latest from creators','새 소식','新着作品','Son paylaşımlar'],
  explore: ['探索社区','Explore community','커뮤니티 둘러보기','コミュニティを見る','Topluluğu keşfet'],
  guest: ['登录后，查看你关注的创作者发布的新作。','Sign in to see new work from creators you follow.','로그인하고 팔로우한 크리에이터의 새 작품을 확인하세요.','ログインすると、フォロー中のクリエイターの新作が届きます。','Takip ettiğin kişilerin yeni çalışmalarını görmek için giriş yap.'],
  signIn: ['登录','Sign in','로그인','ログイン','Giriş yap'],
  empty: ['还没有关注创作者','You’re not following anyone yet','아직 팔로우한 크리에이터가 없어요','フォロー中のクリエイターはいません','Henüz kimseyi takip etmiyorsun'],
  tip: ['在作者主页点「关注」，就能在这里看到他们的新作。','Follow a creator from their profile to see their new work here.','크리에이터의 프로필에서 팔로우하면 이곳에서 새 작품을 볼 수 있어요.','プロフィールでフォローすると、新作がここに表示されます。','Yeni çalışmalarını burada görmek için üreticileri profillerinden takip et.'],
  fresh: ['社区新作','New in the community','커뮤니티 새 작품','コミュニティの新作','Toplulukta yeni'],
  profile: ['查看主页','View profile','프로필 보기','プロフィールを見る','Profili gör'],
  quiet: ['最近没有新作','No recent work','최근 작품이 없어요','最近の作品はありません','Yakın zamanda yeni çalışma yok'],
}

function labels(locale: Locale) {
  const i = { zh: 0, en: 1, ko: 2, ja: 3, tr: 4 }[locale]
  return Object.fromEntries(Object.entries(copy).map(([key, row]) => [key, row[i]])) as Record<keyof typeof copy, string>
}

type Props = { locale: Locale }
type Connections = { following: Portrait[]; feed: Work[]; profile?: Portrait | null }
const authorPath = (handle: string, locale: Locale) => localizedPath('/community?author=' + encodeURIComponent(handle), locale)

function Works({ locale, works, people }: Props & { works: Work[]; people?: Map<string, Portrait> }) {
  const date = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' })
  const t = words(locale)
  return <div className="fl-grid">
    {works.map(work => {
      const person = people?.get(work.creator)
      const name = person?.nickname || work.credit || work.creator
      return <article key={work.id}>
        <a className="fl-work" href={localizedPath('/community?item=' + encodeURIComponent(work.id), locale)}>
          <div className="fl-art">
            {work.picture || work.format === 'html'
              ? <Near><WorkPreview work={work} locale={locale} tile/></Near>
              : <span><Icon name="works" size={28}/>{t[work.kind]}</span>}
          </div>
          <h3 dir="auto">{work.title}</h3>
        </a>
        <div className="fl-meta">
          <a href={authorPath(work.creator, locale)}>
            <Avatar name={name} photo={person?.avatar || work.avatar} size={23}/>
            <bdi>{name}</bdi>
          </a>
          {work.published && <time dateTime={new Date(work.published).toISOString()}>{date.format(work.published)}</time>}
        </div>
      </article>
    })}
  </div>
}

function Discover({ locale, self }: Props & { self?: string }) {
  const { data } = useData<Work[]>('/api/community')
  const { hidden } = usePublication()
  const seen = new Set<string>()
  const recent = (data || []).filter(work => {
    if (!work.creator || !work.published || work.hidden || hidden.has(work.id) || work.creator === self || seen.has(work.creator)) return false
    seen.add(work.creator)
    return true
  }).slice(0, 3)
  if (!recent.length) return null
  return <section className="fl-discovery">
    <h2>{labels(locale).fresh}</h2>
    <Works locale={locale} works={recent}/>
  </section>
}

function Feed({ locale, account }: Props & { account: string }) {
  const { data, failed, retry, httpStatus } = useData<Connections>('/api/network', account)
  const { hidden } = usePublication()
  const [filter, select] = useState('')
  const [query, search] = useState('')
  const t = labels(locale)
  const w = words(locale)
  if (failed) return <div className="fl-empty" role="alert">
    <p>{w.failed}</p>
    <button className="fl-primary" type="button" onClick={() => httpStatus === 401 || httpStatus === 409 ? location.reload() : retry()}>{w.retry}</button>
  </div>
  if (!data) return <div className="fl-empty" role="status">{w.loading}</div>
  const people = new Map(data.following.filter(person => person.handle).map(person => [person.handle, person]))
  if (!people.size) return <>
    <div className="fl-empty">
      <span className="fl-mark"><Icon name="network" size={27}/></span>
      <h2>{t.empty}</h2>
      <p>{t.tip}</p>
      <a className="fl-primary" href={localizedPath('/community', locale)}>{t.explore}<Icon name="forward" size={15}/></a>
    </div>
    <Discover locale={locale} self={data.profile?.handle}/>
  </>
  const current = people.get(filter)
  const term = query.trim().toLocaleLowerCase(locale)
  const visible = [...people.values()].filter(person =>
    (person.nickname + ' @' + person.handle).toLocaleLowerCase(locale).includes(term))
  const works = (data.feed || []).filter(work => work.published && !work.hidden && !hidden.has(work.id)
    && people.has(work.creator) && (!current || work.creator === current.handle))
  return <>
    <section className="fl-creators">
      <div className="fl-row">
        <h2>{t.authors} <small>{people.size.toLocaleString(locale)}</small></h2>
        <label className="fl-find">
          <Icon name="search"/>
          <input type="search" value={query} aria-label={t.search} placeholder={t.search}
            onChange={event => search(event.target.value)}/>
        </label>
      </div>
      <div className="fl-list">
        <button type="button" aria-pressed={!current} onClick={() => { select(''); search('') }}>
          <span className="fl-all"><Icon name="works" size={23}/></span>{w.all}
        </button>
        {visible.map(person => <button key={person.handle} type="button" title={person.nickname + ' @' + person.handle}
          aria-pressed={current?.handle === person.handle} onClick={() => select(person.handle)}>
          <Avatar name={person.nickname || person.handle} photo={person.avatar} size={50}/>
          <bdi>{person.nickname || person.handle}</bdi>
        </button>)}
        {!visible.length && <p role="status">{w.empty}</p>}
      </div>
    </section>
    <section>
      <div className="fl-row">
        <h2 aria-live="polite">{current ? <bdi>{current.nickname || current.handle}</bdi> : t.feed}</h2>
        {current && <a className="fl-link" href={authorPath(current.handle, locale)}>{t.profile}<Icon name="out" size={15}/></a>}
      </div>
      {works.length ? <Works locale={locale} works={works} people={people}/> :
        <div className="fl-empty" role="status">
          <Icon name="works" size={28}/><p>{t.quiet}</p>
          {current && <button type="button" className="fl-link" onClick={() => { select(''); search('') }}>{w.reset}</button>}
        </div>}
    </section>
  </>
}

export function FollowingPage({ locale }: Props) {
  const { profile, enter } = useAccount()
  const t = labels(locale)
  return <main className={column + ' fl-page'}>
    <header className="fl-row">
      <h1>{t.title}</h1>
      <a className="fl-link" href={localizedPath('/community', locale)}>{t.explore}<Icon name="out" size={16}/></a>
    </header>
    {profile ? <Feed key={profile.user.id} locale={locale} account={profile.user.id}/> : <>
      <div className="fl-empty">
        <span className="fl-mark"><Icon name="network" size={27}/></span>
        <p>{t.guest}</p>
        <button type="button" className="fl-primary" onClick={() => enter(() => {})}>{t.signIn}</button>
      </div>
      <Discover locale={locale}/>
    </>}
  </main>
}
