import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { Link, useHydrated, useLocation, useNavigate } from '@tanstack/react-router'
import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowUpRight01Icon } from '@hugeicons/core-free-icons'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassTabs } from '@/components/liquid-glass'
import { SwanSelect } from '@/site/controls/choice'
import { FeedbackLink } from '../space/feedback-link'
import { measure, useSearchMeasure } from '../activity'
import { column } from '../chrome'
import { usePublication } from '../publication'
import { localizedPath, localeParam, type Locale } from '../i18n'
import { UI } from '../ui'
import { community } from './community'
import { labels } from './labels'
import { CatalogPager, FacetTabs, useCompactFilters } from './catalog-controls'
import { ItemActions } from './item-actions'
import { PreviewStage } from './preview-stage'
import { Related } from './related'
import { SearchField } from './search-field'
import { createSearchQuery } from './search'
import { useLocalSearch } from './search-local'
import { SiteCard } from './site-card'
import {
  filterSites, groupOf, groups, indexCreator, indexImported, indexProject, indexSample, isSite, matchSites,
  modes, parseCreators, parseSites, siteFilters, sitePage, sources, topics, validId, visibleSites, type Site,
} from './site-catalog'
import { SitePreview } from './site-preview'
import { siteCopyImage, siteCovers } from './site-cover'
import { ProjectDetail, projects } from './site-projects'
import { SitesReturn } from './site-return'
import {
  armSiteReturn,
  canRestoreSiteFocus,
  clearSiteReturn,
  disarmSiteReturn,
  isSiteReturnArmed,
  peekSiteReturn,
  rememberSiteReturn,
  resolveSiteReturnTarget,
} from './site-focus'
import { siteIndexes } from './site-index-memory'
import { availableSeries } from './site-series'
import { siteWords } from './site-words'
import './collection.css'
import './motion-sites.css'

export type { Site } from './site-catalog'
type Base = { locale: Locale }
type Search = Record<string, unknown>
type Detail = Site & { prompt: string; url: string }

function dictionary(locale: Locale) {
  return { ...labels(locale), ...siteWords(locale) }
}

function originalUrl(value: string) {
  if (!value || !URL.canParse(value)) return
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return
  if (!/(^|\.)motionsites\.ai$/.test(url.hostname)) return
  return url.href
}

type Failure = 'missing' | 'unavailable'
type Resource<T> = { request: string; data?: T; error?: Failure }

// Detail and source requests stay uncached. Lists can be shown while revalidating.
function useLocal<T>(endpoint: string, read: (response: Response) => Promise<T>) {
  const { generation, revision } = usePublication()
  const [result, setResult] = useState<Resource<T>>()
  const [attempt, setAttempt] = useState(0)
  const request = [endpoint, generation, attempt].join(':')
  const cached = useMemo(() => siteIndexes.read<T>(endpoint, revision), [endpoint, revision, attempt])
  // The initial publication reply may arrive just after the indexes.
  useEffect(() => {
    if (result?.request === request && result.data !== undefined)
      siteIndexes.save(endpoint, revision, result.data)
  }, [result, request, endpoint, revision])
  useEffect(() => {
    if (!endpoint || (attempt === 0 && cached?.fresh)) return
    if (location.protocol === 'file:') {
      setResult({ request, error: 'unavailable' })
      return
    }
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      controller.abort()
      setResult({ request, error: 'unavailable' })
    }, 18000)
    void fetch(endpoint, { cache: 'no-store', referrerPolicy: 'no-referrer', signal: controller.signal })
      .then(async response => {
        if (!response.ok) {
          if (controller.signal.aborted) return
          const gone = [401,403,404,410].includes(response.status)
          if (gone) siteIndexes.clear(endpoint)
          setResult({ request, error: gone ? 'missing' : 'unavailable' })
          return
        }
        const data = await read(response)
        if (!controller.signal.aborted) setResult({ request, data })
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ request, error: 'unavailable' })
      })
      .finally(() => window.clearTimeout(timer))
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [endpoint, read, request, attempt, cached?.fresh])
  const current = result?.request === request ? result : undefined
  const data = current?.data ?? (current?.error === 'missing' ? undefined : cached?.data)
  return { data, error: current?.error, pending: !!endpoint && !current && data === undefined, retry: () => setAttempt(v => v + 1) }
}

const indexed = new WeakMap<Site[], ReturnType<typeof indexImported>[]>()
function catalogRows(items: Site[]) {
  const existing = indexed.get(items)
  if (existing) return existing
  const rows = items.map(indexImported)
  indexed.set(items, rows)
  return rows
}
const readIndex = async (r: Response) => parseSites(await r.json())
const readPosts = async (r: Response) => parseCreators(await r.json())
const readText = (r: Response) => r.text()
async function readDetail(r: Response): Promise<Detail> {
  const data: Detail = await r.json()
  if (!isSite(data) || typeof data.prompt !== 'string' || typeof data.url !== 'string') throw new Error('site detail')
  return data
}

function Feedback({ locale, error, retry }: { locale: Locale; error?: Failure; retry: () => void }) {
  const t = dictionary(locale)
  return (
    <div role="status" className="sw-none">
      {t[error ?? 'loading']}
      {error && (
        <GlassButton size="sm" onClick={retry}>
          {t.retry}
        </GlassButton>
      )}
    </div>
  )
}

function Copy({ locale, content, prompt = false }: Base & { content: string; prompt?: boolean }) {
  const [status, setStatus] = useState<'done' | 'failed' | 'idle'>('idle')
  const t = dictionary(locale)
  const c = UI[locale].code
  useEffect(() => {
    if (status === 'idle') return
    const timer = setTimeout(() => setStatus('idle'), 1900)
    return () => clearTimeout(timer)
  }, [status])
  return (
    <GlassButton
      size="sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(content)
          measure(prompt?'prompt':'copy')
          setStatus('done')
        } catch {
          setStatus('failed')
        }
      }}
    >
      <span aria-live="polite">
        {status === 'done' ? c.copied : status === 'failed' ? t.copyFailed : prompt ? t.prompt : c.copy + ' HTML'}
      </span>
    </GlassButton>
  )
}
function Source({ id, locale }: Base & { id: string }) {
  const { data, error, retry } = useLocal('/api/sites/' + id + '/source', readText)
  if (!data) return <Feedback locale={locale} error={data === '' ? 'missing' : error} retry={retry} />
  return (
    <div className="ms-code">
      <div>
        <Copy locale={locale} content={data} />
      </div>
      <pre dir="ltr">
        <code>{data}</code>
      </pre>
    </div>
  )
}
function SiteDetail({ id, locale, initial }: Base & { id: string; initial?: Site }) {
  const { data, error: itemError, retry } = useLocal('/api/sites/' + id, readDetail)
  const [view, setView] = useState<'live' | 'sourceCode'>('live')
  const t = dictionary(locale)
  // The visible list already has everything needed for the sandbox request.
  // Fetch source attribution and the prompt in parallel with the live document.
  const entry = data ?? initial
  useLayoutEffect(() => {
    if (!itemError && (!entry || (entry.html && entry.id === id))) return
    const shell = document.getElementById('swan-first-site') as (HTMLElement & { release?: () => void }) | null
    shell?.release?.()
  }, [itemError, entry, id])
  if (itemError || !entry || entry.id !== id) return <Feedback locale={locale} error={data ? 'missing' : itemError} retry={retry} />
  const original = data && originalUrl(data.url)
  const reference = siteCovers(entry)[0]
  const previewLabel = entry.concept ? t.concept : !reference ? t.noImage : reference.video ? t.referenceVideo : t.referenceImage
  const options = [{value: 'live', label: UI[locale].code.preview}, {value: 'sourceCode', label: t.sourceCode}] as const
  return (
    <>
      <header>
        <div className="sw-heading">
          <div className="sw-item-label">
            <h1 dir="auto" className="font-display">{entry.title}</h1>
            <p className="sw-author">
              <span>{[t.motionsites, t[groupOf(entry)], entry.category, t[entry.html ? 'html' : 'promptOnly']].filter(Boolean).join(' · ')}</span>
              {original && <a href={original} target="_blank" rel="noopener noreferrer">MotionSites<HugeiconsIcon icon={ArrowUpRight01Icon} size={13} aria-hidden/></a>}
            </p>
          </div>
          <ItemActions locale={locale} id={id} title={entry.title} image={siteCopyImage(entry)} />
        </div>
      </header>
      <PreviewStage locale={locale} preview={view === 'live'} resize={entry.html || !!entry.concept} tabs={
        entry.html ? <GlassTabs size="sm" aria-label={UI[locale].code.example} value={view} onValueChange={setView} options={[...options]} />
          : <span className="ms-mode">{previewLabel}</span>
      }>
        {fit => view === 'sourceCode' ? <Source locale={locale} id={id} />
          : <SitePreview fit={fit} item={entry} locale={locale} />}
      </PreviewStage>
      <section className="ms-prompt">
        <div>
          <h2>{t.promptTitle}</h2>
          {data?.prompt && <Copy locale={locale} content={data.prompt} prompt />}
        </div>
        <pre dir="auto">{data ? data.prompt || t.noPrompt : t.loading}</pre>
      </section>
      <Related id={id} key={id} locale={locale}/>
    </>
  )
}


const projectIndex = projects.map(indexProject)
const samples = community.map(indexSample)

function ShareSeries({ id, locale }: Base & { id: string }) {
  const [status, setStatus] = useState<'done' | 'failed'>()
  const t = dictionary(locale)
  useEffect(() => {
    if (!status) return
    const timer = setTimeout(() => setStatus(undefined), 2200)
    return () => clearTimeout(timer)
  }, [status])
  return (
    <GlassButton size="sm" tempo="quick" material="tinted" className="ms-share bg-surface text-foreground" aria-live="polite" onClick={async () => {
      const url = new URL(localizedPath('/sites', locale), location.origin)
      url.searchParams.set('series', id)
      try {
        await navigator.clipboard.writeText(url.href)
        setStatus('done')
      } catch {
        setStatus('failed')
      }
    }}>
      {status === 'done' ? UI[locale].code.copied : status === 'failed' ? t.copyFailed : t.shareSeries}
    </GlassButton>
  )
}

type FacetKey = 'source' | 'group' | 'topic' | 'mode'
type Facet = {
  key: FacetKey
  label: string
  value: string
  options: { value: string; label: string; count: number | string }[]
}

type SiteSelection = { revision: number; item?: Site; id: string; top: number; filter: string; page: number; keyboard: boolean }
function Gallery({ locale, search, selection }: Base & { search: Search; selection: { current: SiteSelection | undefined } }) {
  const t = dictionary(locale)
  const compact = useCompactFilters()
  const navigate = useNavigate()
  const hydrated = useHydrated()
  const offline = hydrated && location.protocol === 'file:'
  const { hidden, revision } = usePublication()
  const { query, setQuery, state } = useLocalSearch({ section: 'sites', search })
  const requestedSeries = typeof search.series === 'string' ? search.series : ''
  const collections = useMemo(() => availableSeries(visibleSites([...projectIndex, ...samples], hidden)), [hidden])
  const series = collections.find(item => item.id === requestedSeries)
  const imported = useLocal(!hydrated || offline || requestedSeries ? '' : '/api/sites', readIndex)
  const creators = useLocal(!hydrated || offline || requestedSeries ? '' : '/api/community', readPosts)
  const { source, group, topic, mode, page: requested } = siteFilters(search)
  const deferred = useDeferredValue(query.trim())
  const posts = useMemo(() => creators.data?.map(indexCreator) ?? [], [creators.data])
  const archive = useMemo(() => imported.data ? catalogRows(imported.data) : [], [imported.data])
  const rows = useMemo(() => requestedSeries ? series?.cards ?? [] :
    visibleSites([...projectIndex, ...posts, ...archive, ...samples], hidden), [requestedSeries, series, posts, archive, hidden])
  const matches = useMemo(() => matchSites(rows, deferred), [rows, deferred])
  const result = useMemo(() => filterSites(matches, { source, group, topic, mode }), [matches, source, group, topic, mode])
  const { hits, bySource, byGroup, byTopic, byMode } = result
  const { page, pages, cards } = sitePage(hits, requested)
  const wantsArchive = source === 'allSources' || source === 'motionsites'
  const wantsPosts = source === 'allSources' || source === 'creator'
  const settling = !hydrated || (wantsArchive && imported.pending) || (wantsPosts && creators.pending)
  const pending = settling || deferred !== query.trim()
  const failed = (wantsArchive && imported.error) || (wantsPosts && creators.error)
  const filtered = group !== 'allSites' || topic !== 'allTopics' || mode !== 'all' || source !== 'allSources'
  const active = !!query.trim() || filtered
  const resetLabel = filtered ? t.reset : t.clear
  const missingSeries = !!requestedSeries && !series
  const suggestions = useMemo(() => {
    const scoped = filterSites(rows, { source, group, topic, mode }).hits
    return t.suggestions.split('|').filter(term => {
      const score = createSearchQuery(term)
      return scoped.some(row => score(row.document) > 0)
    }).slice(0, 6)
  }, [t.suggestions, rows, source, group, topic, mode])
  useSearchMeasure(query, hits.length, !pending && !failed && !missingSeries)

  // Keep the requested page until every relevant source has settled. A slow
  // index can add many pages after the built-in results are already visible.
  useEffect(() => {
    if (pending || failed || search.q !== undefined || search.page === undefined || search.page === page) return
    const next: Search = { ...search, page: page === 1 ? undefined : page }
    void navigate({ to: '.', search: next, state: { localSearch: state.localSearch }, replace: true, resetScroll: false })
  }, [search, navigate, page, pending, failed, state.localSearch])

  function update(values: Search, replace = true) {
    const next: Search = { ...search, q: undefined, page: undefined, ...values }
    void navigate({ to: '.', search: next, state, replace })
  }
  function reset() {
    if (!filtered && !missingSeries) return setQuery('')
    const next: Search = series ? { series: series.id } : {}
    void navigate({ to: '.', search: next, state, replace: true })
  }
  function select(facet: Facet, value: string) {
    const first = facet.options[0].value
    update({ [facet.key]: value === first || value === facet.value ? undefined : value })
  }
  function options<K extends keyof typeof t>(keys: readonly K[], counts: Record<K, number>) {
    return keys.map(value => ({ value, label: t[value], count: settling ? '…' : counts[value] }))
  }
  const facets: Facet[] = [
    { key: 'source', label: t.sources, value: source, options: options(sources, bySource) },
    { key: 'group', label: t.categories, value: group, options: options(groups, byGroup) },
    { key: 'topic', label: t.topics, value: topic, options: options(topics, byTopic) },
    { key: 'mode', label: t.format, value: mode, options: options(modes, byMode) },
  ]
  const showPosts = wantsPosts && bySource.creator > 0
  const cardState = useMemo(() => ({
    localSearch: state.localSearch, fromSites: true, sitesSearch: { ...search, q: undefined, page: page > 1 ? page : undefined },
  }), [state.localSearch, search, page])
  // Keep the fixed-size placeholder until every initial source has settled.
  // Painting the built-in rows first made imported cards swap places later.
  const showPage = !settling
  const gridRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const historyKey = typeof window !== 'undefined' && typeof window.history?.state?.key === 'string'
    ? window.history.state.key
    : undefined
  // Exclude page from filterBaseKey so automatic page clamping (e.g. 60 -> 8 items)
  // still restores focus, while manual filter/series/search changes cancel restoration.
  const filterBaseKey = [requestedSeries, source, group, topic, mode, state.localSearch || ''].join('|')

  const [returnTo] = useState(() => selection.current)
  const restored = useRef(false)
  useLayoutEffect(() => {
    if (!showPage || restored.current || !returnTo) return
    if (returnTo.keyboard) armSiteReturn()
    restored.current = true
    if (returnTo.filter !== filterBaseKey || returnTo.page !== page) return
    const el = Array.from(gridRef.current?.querySelectorAll<HTMLElement>('.sw-card[data-id]') ?? [])
      .find(card => card.dataset.id === returnTo.id)
    if (!el) return
    const restore = () => {
      const delta = el.getBoundingClientRect().top - returnTo.top
      if (el.isConnected && Math.abs(delta) > 1) window.scrollBy({top: delta, behavior:'instant'})
    }
    restore()
    const frame = requestAnimationFrame(restore)
    return () => cancelAnimationFrame(frame)
  }, [showPage, returnTo, filterBaseKey, page])

  useLayoutEffect(() => {
    if (!showPage || !isSiteReturnArmed()) return
    const pending = peekSiteReturn(historyKey)
    disarmSiteReturn()
    if (!pending || !pending.keyboard) return
    if (pending.filterBaseKey && pending.filterBaseKey !== filterBaseKey) {
      clearSiteReturn(historyKey)
      return
    }
    if (typeof document !== 'undefined' && !canRestoreSiteFocus(document.activeElement, document.body, document.documentElement)) {
      return
    }
    const viewportHeight = typeof window !== 'undefined' ? window.innerHeight || 800 : 800
    const resolved = resolveSiteReturnTarget({
      id: pending.id,
      neighborIds: pending.neighborIds,
      viewportHeight,
      findCardLink: targetId => {
        const cardsInDom = gridRef.current?.querySelectorAll<HTMLElement>('.sw-card[data-id]')
        if (!cardsInDom) return null
        for (const card of cardsInDom) {
          if (card.dataset.id === targetId) return card.querySelector<HTMLElement>('h3 a')
        }
        return null
      },
      findAllCardLinks: () => Array.from(gridRef.current?.querySelectorAll<HTMLElement>('.sw-card h3 a') ?? []),
      findFallbackNodes: () => {
        const root = bodyRef.current
        if (!root) return []
        const ordered = [
          root.querySelector<HTMLElement>('.sw-none button'),
          root.querySelector<HTMLElement>('.ms-reset'),
          root.querySelector<HTMLElement>('.sw-heading input'),
          root.querySelector<HTMLElement>('h1'),
        ]
        return ordered.filter((node): node is HTMLElement => !!node)
      },
    })
    if (resolved.node) {
      if (resolved.needsScroll) {
        resolved.node.scrollIntoView?.({ block: 'nearest', behavior: 'instant' })
      }
      resolved.node.focus({ preventScroll: true })
    }
  }, [showPage, filterBaseKey, historyKey, cards])

  function rememberOpenedCard(event: MouseEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement | null
    const link = target?.closest?.('.sw-card h3 a')
    const card = link?.closest?.('.sw-card[data-id]') as HTMLElement | null
    const cardId = card?.dataset?.id
    if (!cardId || !card || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return
    if (revision !== undefined) selection.current = {
      revision, id:cardId, item:imported.data?.find(site => site.id === cardId), top:card.getBoundingClientRect().top,
      filter:filterBaseKey, page, keyboard:event.detail === 0,
    }
    // Only restore keyboard focus when the card was opened via keyboard (detail === 0).
    // Pure mouse clicks (detail >= 1) should not force focus rings on return.
    if (event.detail !== 0) {
      clearSiteReturn(historyKey)
      return
    }
    const idx = cards.findIndex(row => row.id === cardId)
    const neighborIds: string[] = []
    if (idx >= 0 && cards[idx + 1]) neighborIds.push(cards[idx + 1].id)
    if (idx > 0 && cards[idx - 1]) neighborIds.push(cards[idx - 1].id)
    rememberSiteReturn({ id: cardId, filterBaseKey, neighborIds, historyKey, keyboard: true })
  }

  return (
    <main className={column + ' sw-gallery ms-view'} data-view="sites">
      {compact !== true && <aside className="sw-filters" aria-label={t.filter} aria-busy={settling || undefined}>
        <div className="sw-filter-panel">
          {facets.map(facet => (
            <div key={facet.key} data-filter={facet.key}>
              <p>{facet.label}</p>
              <FacetTabs label={facet.label} value={facet.value} onValueChange={value => select(facet, value)}
                options={facet.options.map(option => ({ ...option, count: option.count.toLocaleString(locale) }))} />
            </div>
          ))}
        </div>
      </aside>}
      <div className="sw-body" ref={bodyRef}>
        <div className="sw-heading">
          <h1 className="font-display" tabIndex={-1}>{t.sites}</h1>
          <SearchField section="sites" locale={locale} value={query} onValueChange={setQuery}
            placeholder={t.searchHint} suggestions={suggestions} clearLabel={t.clear} />
        </div>
        {(collections.length > 0 || requestedSeries) && (
          <nav className="ms-series" aria-label={t.series}>
            <span>{t.series}</span>
            <div className="sn-toolbar-rail">
              <GlassButtonGroup size="sm" tempo="quick" aria-label={t.series} className="bg-surface text-foreground">
                {requestedSeries && <GlassButtonGroupItem asChild>
                  <Link to="/{-$locale}/sites" activeOptions={{ exact: true }} params={{ locale: localeParam(locale) }}>{t.allSites}</Link>
                </GlassButtonGroupItem>}
                {collections.map(item => (
                  <GlassButtonGroupItem key={item.id} asChild>
                    <Link to="/{-$locale}/sites" params={{ locale: localeParam(locale) }}
                      aria-current={series === item ? 'page' : undefined} search={{ series: item.id }}>
                      {item.title[locale]}
                    </Link>
                  </GlassButtonGroupItem>
                ))}
              </GlassButtonGroup>
            </div>
          </nav>
        )}
        {series && (
          <div className="ms-guide">
            <p>{series.guide[locale]}</p>
            {!offline && <ShareSeries key={series.id} id={series.id} locale={locale} />}
          </div>
        )}
        <div className="sw-toolbar">
          {compact !== false && <div className="sw-mobile-filters">
            {facets.map(facet => (
              <SwanSelect key={facet.key} className="sw-picker" aria-label={facet.label} value={facet.value}
                caption={facet.value === facet.options[0].value ? facet.label : facet.options.find(option => option.value === facet.value)?.label}
                onValueChange={value => select(facet, value)}>
                {facet.options.map(({ value, label, count }) => (
                  <option key={value} value={value}>{facet.key === 'mode' && value === 'all' ? t.allFormats : label} ({count})</option>
                ))}
              </SwanSelect>
            ))}
          </div>}
          <span className="sw-current" role="status">
            {pending ? t.loading : [failed ? t.partial : query.trim() ? t.results : series ? series.title[locale] : source === 'allSources' ? t.allSites : t[source],
              hits.length.toLocaleString(locale)].join(' · ')}
          </span>
          {!settling && ((wantsArchive && imported.error && imported.data) || (wantsPosts && creators.error && creators.data)) &&
            <button type="button" className="ms-reset" onClick={() => {
              if (wantsArchive && imported.error) imported.retry()
              if (wantsPosts && creators.error) creators.retry()
            }}>{t.retry}</button>}
          {active && (hits.length > 0 || failed || pending) && <GlassButton size="sm" className="ms-reset" onClick={reset}>{resetLabel}</GlassButton>}
          <div className={'ms-links' + (settling ? ' ms-links-settling' : '')}>
            {/* Keep the creator-link slot in the first layout so an index that
                resolves with no posts cannot shift the Components link. */}
            <Link className={'sw-link ms-posts' + (showPosts ? '' : ' ms-slot-empty')}
              to="/{-$locale}/community" params={{ locale: localeParam(locale) }}
              search={{ kind: 'site' }} state={state} aria-hidden={!showPosts || undefined} tabIndex={showPosts ? undefined : -1}>
              {t.allPosts} <span aria-hidden>→</span>
            </Link>
            <Link className="sw-link" to="/{-$locale}/components" params={{ locale: localeParam(locale) }}>
              {t.components} <span aria-hidden>→</span>
            </Link>
          </div>
        </div>
        {offline && <p className="sw-note">{t.offline}</p>}
        {/* Failures are committed with the settled result. Showing an error
            while the other source is pending used to move the skeleton, then
            move the final grid again. */}
        {!settling && wantsArchive && imported.error && !imported.data && <p className="sw-note" role="alert">{t.indexFailed} <button type="button" className="ms-reset" onClick={imported.retry}>{t.retry}</button></p>}
        {!settling && wantsPosts && creators.error && !creators.data && <p className="sw-note" role="alert">{t.creatorFailed} <button type="button" className="ms-reset" onClick={creators.retry}>{t.retry}</button></p>}
        {showPage && cards.length > 0 ? (
          <div className="sw-grid" ref={gridRef} onClickCapture={rememberOpenedCard} aria-busy={pending || undefined}>
            {cards.map(row => <SiteCard key={row.id} row={row} locale={locale} state={cardState} />)}
          </div>
        ) : pending ? (
          <div className="sw-grid sw-loading" aria-hidden aria-busy>
            {Array.from({ length: 24 }, (_, index) => <div key={index}>
              <div className="sw-cover" />
              <div className="sw-caption ms-loading-caption"><div><i /><i /></div><span /></div>
            </div>)}
          </div>
        ) : !failed && (
          <div className="sw-none" role="status">
            {missingSeries ? t.unavailableSeries : active ? t.empty : t.noExamples}
            {(active || missingSeries) && <GlassButton size="sm" onClick={reset}>{missingSeries ? t.allSites : resetLabel}</GlassButton>}
            {!offline && <FeedbackLink locale={locale} />}
          </div>
        )}
        {!pending && pages > 1 && <CatalogPager locale={locale} label={t.sites} page={page} pages={pages}
          go={value => { if (value !== page) { clearSiteReturn(historyKey); update({ page: value <= 1 ? undefined : value }, false) } }} />}
      </div>
    </main>
  )
}

export function MotionSites({ locale }: Base) {
  const hydrated = useHydrated()
  const { hidden, revision } = usePublication()
  const search = useLocation({ select: l => l.search }) as Search
  const item = hydrated && typeof search.item === 'string' && validId.test(search.item) ? search.item : ''
  const project = hydrated && typeof search.project === 'string' ? search.project : ''
  const detail = !!(item || project)
  const selection = useRef<SiteSelection | undefined>(undefined)
  const initial = selection.current

  const [initiallyFiltered] = useState(() => Object.values(search).some(value => value !== undefined))
  const [fileMode, setFileMode] = useState(false)
  useEffect(() => {
    if (location.protocol === 'file:') setFileMode(true)
  }, [])
  // Imported sites are visibility-checked on both /api/sites/:id and /html.
  // Built-in projects still need the publication list before rendering.
  const checking = detail && !item && !fileMode && revision === undefined
  useEffect(() => {
    if (!hydrated) return
    const shell = document.getElementById('swan-first-site') as (HTMLElement & { release?: () => void }) | null
    if (shell && (!item || hidden.has(item) || shell.querySelector('iframe')?.dataset.src !== '/api/sites/' + item + '/html')) shell.release?.()
  }, [hydrated, item, hidden])
  const [slow, setSlow] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!checking) {
      setSlow(false)
      return
    }
    const timer = window.setTimeout(() => setSlow(true), 6000)
    return () => window.clearTimeout(timer)
  }, [checking, attempt])
  // Replace the static shell once for a bookmarked query. Keep it mounted
  // on later filter changes so keyboard focus and the loaded indexes survive.
  if (!detail) return <Gallery key={hydrated && initiallyFiltered ? 'routed' : 'base'} locale={locale} selection={selection} search={hydrated ? search : {}} />
  const unlisted = !checking && (hidden.has(item || project) || (!item && !projects.some(row => row.id === project)))
  const t = dictionary(locale)
  return (
    <main className={column + ' sw-detail ms-view'} data-unlisted={unlisted || undefined} aria-busy={checking || undefined}>
      {unlisted && <meta name="robots" content="noindex, nofollow" />}
      <div className="sw-content">
        <SitesReturn locale={locale} search={{ ...search, item: undefined, project: undefined }} />
        {checking && !slow ? <p className="sw-none" role="status">{t.loading}</p> :
          checking ? <div className="sw-none" role="status">
            {t.unavailable}
            <GlassButton size="sm" onClick={() => {
              setSlow(false)
              retry(value => value + 1)
              window.dispatchEvent(new Event('swan-refresh-publication'))
            }}>{t.retry}</GlassButton>
          </div> :
          unlisted ? <p className="sw-none" role="status">{labels(locale).unlisted}</p> :
          item ? <SiteDetail key={item} id={item} locale={locale} initial={initial && initial.revision === revision && initial.item?.id === item ? initial.item : undefined} /> : <ProjectDetail key={project} id={project} locale={locale} />}
      </div>
    </main>
  )
}
