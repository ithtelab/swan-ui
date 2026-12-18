import {AgentMenu} from '../ai-handoff'
import { type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { PreviewDemo } from '../collection/preview-demo'
import { localeParam, localizedPath, type Locale } from '../i18n'
import { SaveComponent } from '../account'
import { collection } from '../collection/catalog'
import { CommunityPreview } from '../collection/community-preview'
import { ScenePreview } from '../collection/scene-preview'
import { SnapshotPreview, coverBlob } from '../collection/snapshot-preview'
import { SitePreview } from '../collection/site-preview'
import { ProjectPreview } from '../collection/site-projects'
import { byExample } from '../collection/showcase/manifest'
import { categories } from '../collection/classify'
import { Badge, money } from './portal'
import { copyFor } from './lex'
import { words } from './words'
import { type Resource } from './model'
import { Near, WorkPreview } from './preview'
import '../collection/collection.css'
import '../collection/motion-sites.css'

const entries=new Map(collection.map(entry=>[entry.id,entry]))
export function titleFor(item:Resource,locale:Locale) {
  return byExample(item.id)?.title[locale]||entries.get(item.id)?.title[locale]||item.title
}
export function TileArt({item,locale,immediateSample}:{item:Resource;locale:Locale;immediateSample?:boolean}) {
  const entry=entries.get(item.id)
  const project=byExample(item.id)
  return <div className={'sw-cover'+(item.snapshot||item.site?' sw-archive':'')} data-kind={entry?.kind||item.source}
    data-category={item.snapshot?.category||item.site?.type}>
    {/* Paint the first local samples immediately, then release them offscreen.
        Media and sandboxed previews still wait for the observer. */}
    <Near initiallyVisible={immediateSample && entry?.kind==='community'}>
      {project&&<ProjectPreview id={project.id} locale={locale}/>}
      {entry?.kind==='glass'&&<PreviewDemo name={entry.doc.hero!} locale={locale} title={entry.title[locale]} />}
      {entry?.kind==='community'&&<CommunityPreview slug={entry.slug} locale={locale} compact/>}
      {entry?.kind==='scene'&&<ScenePreview slug={entry.slug} locale={locale}/>}
      {item.snapshot&&<SnapshotPreview tile item={item.snapshot} locale={locale}/>}
      {item.site&&<SitePreview tile item={item.site} locale={locale}/>}
      {item.work&&<WorkPreview tile work={item.work} locale={locale}/>}
    </Near>
  </div>
}
export function ResourceCard({item,locale,controls,meta,rank,editorialIndex}:{item:Resource;locale:Locale;controls?:ReactNode;meta?:ReactNode;rank?:number;editorialIndex?:number}) {
  const t=words(locale)
  const title=titleFor(item,locale)
  const entry=entries.get(item.id)
  const canShare=!item.work||item.work.ai&&!item.work.price&&item.work.license!=='reference'&&item.work.origin!=='find'
  const author=item.work?item.author+' · '+t[item.work.origin]:item.source==='glass'?'Liquid Glass UI':item.snapshot?
    item.author+' · '+categories[item.snapshot.category][locale]:item.author||t[item.kind]
  return <article className={'sw-card uc-card'+(item.site?' ms-view':'')} data-id={item.id}>
    <TileArt locale={locale} item={item} immediateSample={editorialIndex!==undefined&&editorialIndex<3}/>
    {!!item.work?.price&&<span className="sp-tag">{money(item.work.price)}{item.work.included&&' · '+copyFor(locale).included}</span>}
    {rank&&<span className="uc-rank" data-place={rank}>#{String(rank).padStart(2,'0')}</span>}
    <div className="sw-caption">
      <div><h3>{editorialIndex!==undefined && entry?.kind==='community' && typeof location!=='undefined' && location.protocol!=='file:' && item.path==='/components/'+entry.slug
        ? <Link to="/{-$locale}/components/$slug" params={{locale:localeParam(locale),slug:entry.slug}} preload={false} data-swan-hint={title}><bdi>{title}</bdi></Link>
        : <a href={localizedPath(item.path,locale)} data-swan-hint={title}><bdi>{title}</bdi></a>}</h3>
        <span>{meta??author}{item.work?.certified&&item.work.origin!=='find'&&<Badge locale={locale}/>}</span>
      </div>
      {controls!==false&&canShare&&<AgentMenu compact id={item.id} locale={locale} title={title}
        image={item.snapshot?coverBlob(item.id,undefined,item.snapshot.image):item.site?.localImage||
          (item.work?.picture?'/api/showcase/'+item.id+'/cover?v='+item.work.published:undefined)}/>}
      {controls??<SaveComponent slug={item.id} locale={locale} title={title} recordVisit={false}/>}
    </div>
  </article>
}
