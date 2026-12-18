import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { GlassTabs } from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { SwanSelect } from '../controls/choice'
import { Icon } from '../space/controls'
import { ApiIssue, api, useData } from '../space/model'
import { State } from '../space/portal'
import { ViewLink, dateTime, type Management } from './management'
import { PageTurn } from './page-turn'
import './quality.css'

type Target = { id: string; title: string; author: string; source: string; kind: string; path: string }
type Assignee = { id: string; name: string; roles: string[]; roleLabels: string[] }
type Note = { id: number; actorId: string; actorName: string; kind: 'note' | 'event'; message: string; at: number }
type Evidence = Record<string, unknown>
type QualityItem = {
  id: string; kind: 'duplicate' | 'metadata' | 'preview' | 'accessibility' | 'report'
  kindLabel: string; subtype: string; severity: 'high' | 'medium' | 'low' | 'info'
  severityLabel: string; status: 'open' | 'assigned' | 'deferred' | 'resolved'; statusLabel: string
  active: boolean; targets: Target[]; assignee: { id: string; name: string; available: boolean } | null
  title: string; summary: string; evidence: Evidence; version: number
  created: number; updated: number; lastSeen: number; deferredUntil: number | null
  resolution: string; resolvedBy: string | null; resolvedAt: number | null; reviewAgain: boolean
  noteCount?: number; notes?: Note[]
}
type Coverage = {
  resources: number | null
  duplicates: { candidates: number | null; truncated: boolean | null; signals: number | null }
  metadataGaps: { source: number | null; author: number | null; license: number | null }
  previews: { checked: number | null; failed: number | null; byIssue: Record<string, number> | null }
  accessibility: { automatedChecks: number | null; failed: number | null; manualRequired: number | null; manualDeclared: number | null; manualReviewed: number | null; wcagCertified: boolean | null }
  reports: { complete: boolean | null; open: number | null; matched: number | null; unmatched: number | null }
}
type Self = {
  id: string; name: string; owner: boolean; staff: boolean; roles: string[]; roleLabels: string[];
  permissions: string[]; permissionLabels: string[]
}
type QualityData = {
  counts: {
    rowCount: number; total: number; active: number; pending: number; archived: number; unavailable: number; reviewAgain: number
    byStatus: Record<string, number>; byKind: Record<string, number>; bySeverity: Record<string, number>
  }
  capabilities: { read: boolean; note: boolean; manage: boolean; scan: boolean }
  self: Self
  scan: { id: number; at: number; actor: string; resources: number; added: number; updated: number; deactivated: number; summary: Evidence } | null
  coverage: Coverage
  staleScan: boolean | null
  items?: QualityItem[]
  selected?: QualityItem | null
  assignees?: Assignee[]
  total?: number; page?: number; pages?: number; size?: number
}
type ActionMode = 'assign' | 'note' | 'defer' | 'resolve'
type BatchMode = 'assign' | 'note' | 'defer' | 'resolve' | 'reopen'

const kindIcons: Record<QualityItem['kind'], 'works' | 'folder' | 'play' | 'security' | 'feedback'> = {
  duplicate: 'works', metadata: 'folder', preview: 'play', accessibility: 'security', report: 'feedback',
}
const formatter=new Intl.NumberFormat('zh-CN')
const searchOptics = { shadow: .18, shadowOffset: .2, shadowSoftness: 1.2 }
const num = (value: number | null | undefined, fallback = '—') =>
  value === null || value === undefined || !Number.isFinite(value) ? fallback : formatter.format(value)
const kindLabels = {
  duplicate: '可能重复', metadata: '资料不全', preview: '预览异常', accessibility: '无障碍检查', report: '举报与反馈',
}
const fieldLabel: Record<string, string> = {
  source: '来源链接', author: '作者署名', license: '许可信息',
}
const signalLabel: Record<string, string> = {
  source_fingerprint: '源码相同', url: '作品链接相同', title_exact: '标题相同', title_similar: '标题相似',
}
const checkLabel: Record<string, string> = {
  pass: '通过', fail: '未通过', not_tested: '未检测', unknown: '未知',
}
const targetTitle = (target: Target) => target.title && target.title !== target.id ? target.title : '未命名作品'

function itemTitle(item: QualityItem) {
  if (item.kind === 'duplicate') return item.targets.map(targetTitle).join(' / ') || '核对可能重复的作品'
  if (item.kind === 'metadata') return item.title.replace(/^缺少许可信息/, '核对许可')
    .replace(/^缺少来源链接/, '补充来源').replace(/^缺少作者署名/, '补充署名')
  if (item.kind === 'accessibility' && item.evidence.scope === 'aggregate')
    return item.title.replace(/^可访问性待复核/, '补做无障碍检查')
  if (item.targets.length === 1 && item.title.endsWith(' · ' + item.targets[0].id))
    return item.title.split(' · ')[0] + ' · 未命名作品'
  return item.title
}

function guidance(item: QualityItem) {
  const evidence = item.evidence
  const count = num(Number(evidence.total))
  switch (item.kind) {
    case 'duplicate': {
      if (item.targets.length < 2) return ['部分作品已不可见', '重新检查后再对比作品。']
      const signals = Array.isArray(evidence.signals) ? evidence.signals : [item.subtype]
      const reason = signals.map(key => signalLabel[String(key)]).filter(Boolean).join('、')
      return [reason || '作品可能重复', '打开两件作品，对比内容和来源，确认是否重复。']
    }
    case 'metadata': {
      const field = String(evidence.field)
      const next = field === 'license' ? '到作品来源核实授权范围，补充许可信息。'
        : field === 'author' ? '从原始发布页确认作者，补上署名。' : '找到原始发布页，补上来源链接。'
      return [field==='license' ? `${count} 件作品没有标明使用许可` : `${count} 件作品缺少${fieldLabel[field] || '资料'}`, next]
    }
    case 'preview':
      return ['本地预览显示' + String(evidence.label || '异常'), '打开作品重试预览。如果仍打不开，请检查示例和依赖。']
    case 'accessibility': {
      const failures = Array.isArray(evidence.failures) ? evidence.failures.map(row => row.label).join('、') : ''
      const missing = evidence.scope === 'aggregate' ? `${count} 件作品还没有人工检查记录` : '人工检查记录不完整'
      return [failures || missing, '试用键盘和读屏软件，检查文字与背景的对比度。']
    }
    case 'report':
      return [evidence.unmatched ? `${count} 条反馈对应的作品已不可见` : `收到 ${count} 条反馈`, '到审核或客服记录中查看原文，核对反馈内容。']
  }
}

function ScanOverview({data,busy,scan}:{data: QualityData;busy:boolean;scan:()=>void}) {
  const [expanded,setExpanded] = useState(false)
  const {counts, coverage, capabilities} = data
  const {duplicates, metadataGaps, previews, accessibility, reports} = coverage
  const gaps = [metadataGaps.source,metadataGaps.author,metadataGaps.license]
  const issues:Record<string,string> = {compile:'编译',runtime:'运行',blank:'空白',empty:'缺示例',utility:'无界面',values:'无效数据',other:'其他'}
  return <section className="oq-overview" aria-label="检查概况">
    <div className="oq-scan-state">
      <span>{data.scan ? `已检查 ${num(data.scan.resources)} 件作品` : '尚未检查'}，不会自动下架作品</span>
      <div className="oq-tools">
        <button type="button" aria-expanded={expanded} aria-controls="oq-coverage" onClick={()=>setExpanded(!expanded)}>
          检查详情 <Icon name="down" size={14}/>
        </button>
        {capabilities.scan?<button type="button" className="oq-secondary" disabled={busy} onClick={scan}>
          {busy?'处理中…':data.scan?'重新检查':'开始检查'}
        </button>:<span className="oq-permission"><Icon name="lock" size={14}/>{capabilities.note?'可添加备注':'只读'}</span>}
      </div>
    </div>
    {data.staleScan===true&&<p className="oq-stale" role="status">上次检查已超过 7 天，建议重新检查。</p>}
    <div id="oq-coverage" className="oq-coverage" hidden={!expanded}>
      {data.scan&&<p>{dateTime(data.scan.at)} · {data.scan.actor} 检查了 {num(data.scan.resources)} 件作品</p>}
      <dl className="oq-coverage-grid">
        <div><dt>可能重复</dt><dd>{num(duplicates.candidates)}</dd>
          <dd>{duplicates.truncated===null?'覆盖范围未知':duplicates.truncated?'已达到上限，请分批复核':'未触发数量上限'}</dd></div>
        <div><dt>资料不全</dt><dd>{gaps.every(value=>value===null)?'—':gaps.map(value=>num(value)).join(' / ')}</dd>
          <dd>来源 / 作者 / 许可</dd></div>
        <div><dt>预览异常</dt><dd>{num(previews.failed)}</dd>
          <dd>{previews.checked===null?'未检测':`已检测 ${num(previews.checked)} 条`}
            {previews.byIssue&&Object.entries(previews.byIssue).map(([key,value])=><span key={key}> · {issues[key]||key} {num(value)}</span>)}</dd></div>
        <div><dt>未结举报</dt><dd>{num(reports.open)}</dd>
          <dd>{reports.complete===null?'统计来源不可用':reports.complete?'已核对可用来源':'部分来源缺失，总数未知'}</dd></div>
        <div><dt>无障碍人工检查</dt><dd>{num(accessibility.manualReviewed)}</dd>
          <dd>{accessibility.wcagCertified===true?'已有检查声明。':''}检查结果不等同于 WCAG 认证。</dd></div>
      </dl>
      <p>当前 {num(counts.total)} 项，其中 {num(counts.reviewAgain)} 项需复查。另有 {num(counts.archived)} 项已归档，{num(counts.unavailable)} 项不可见。</p>
    </div>
  </section>
}

const DeferDate=memo(function DeferDate({label,value,change}:{label:string;value:string;change:(date:string)=>void}) {
  const today = new Date()
  const dates = Array.from({length:90},(_,index)=>{
    const day = new Date(today.getFullYear(),today.getMonth(),today.getDate()+index)
    return [day.getFullYear(),day.getMonth()+1,day.getDate()].map(n=>String(n).padStart(2,'0')).join('-')
  })
  return <SwanSelect aria-label={label} value={value} onValueChange={change} leading={<Icon name="day" size={15}/>}>
    <option value="">不设截止日期</option>
    {dates.map(date=><option key={date} value={date}>{date}</option>)}
  </SwanSelect>
})

function Works({targets}: {targets: Target[]}) {
  return <div className="oq-targets">{targets.map((target,index)=><article key={target.id}>
    <span className="oq-target-index">{index+1}</span>
    <div><strong>{targetTitle(target)}</strong>
      {target.author&&<small>{target.author}</small>}</div>
    {target.path&&<ViewLink href={target.path}>查看作品</ViewLink>}
  </article>)}</div>
}

const EvidenceView=memo(function EvidenceView({ item }: { item: QualityItem }) {
  const {evidence, targets} = item
  const checks = Array.isArray(evidence.checks) ? evidence.checks as {id:string;label:string;status:string;automated:boolean}[] : []
  const breakdown = Array.isArray(evidence.breakdown) ? evidence.breakdown as {source:string;reason:string;count:number}[] : []
  const group = item.kind==='metadata'||evidence.scope==='aggregate'
  const sample = group && Array.isArray(evidence.sample) ? evidence.sample as Target[] : targets
  return <div className="oq-evidence">
    {sample.length>0&&(group?<details className="oq-fold">
      <summary>查看作品示例（{sample.length} 件）</summary>
      <Works targets={sample}/>
    </details>:<Works targets={sample}/>)}
    {item.kind==='duplicate'&&evidence.truncated===true&&<p>本次只列出部分可能重复的作品，请分批检查。</p>}
    {(checks.length>0||breakdown.length>0)&&<details className="oq-fold">
      <summary>{checks.length?'各项检查结果':'反馈分类'}</summary>
      {checks.length>0&&<div className="oq-checks">{checks.map(check=><div key={check.id} data-status={check.status}>
        <span>{check.status==='pass'?<Icon name="check" size={15}/>:check.status==='fail'?<Icon name="close" size={15}/>:'—'}</span>
        <div><strong>{check.label}</strong><small>{check.automated?'自动检查':'人工检查'} · {checkLabel[check.status]||check.status}</small></div>
      </div>)}</div>}
      {breakdown.length>0&&<div className="oq-breakdown">{breakdown.map((row,index)=><div key={index}>
        <span>{({report:'作品举报',feedback:'使用反馈',rights:'版权申诉',other:'其他渠道'} as Record<string,string>)[row.source]||row.source}</span>
        <code>{row.reason}</code><strong>{row.count}</strong>
      </div>)}</div>}
    </details>}
  </div>
})

function Status({item}:{item:QualityItem}) {
  return <span className="oq-status" data-status={item.active?item.status:'archived'}>
    {!item.active?'已归档':item.reviewAgain?'需复查':item.severity==='info'&&item.status==='open'?'提示':item.statusLabel}
  </span>
}

const MAX_BATCH = 40
const emptyItems: QualityItem[] = []

function reconcileBatchSelection(
  selected: ReadonlySet<string>,
  items: readonly QualityItem[],
  canManage: boolean,
) {
  const selectable: QualityItem[] = []
  if (canManage) {
    const seen = new Set<string>()
    for (const item of items) {
      if (seen.has(item.id)) continue
      seen.add(item.id)
      selectable.push(item)
      if (selectable.length >= MAX_BATCH) break
    }
  }
  const chosen = selected.size && selectable.length
    ? selectable.filter(item => selected.has(item.id))
    : []
  const selectedIds = new Set(chosen.map(item => item.id))
  const allChecked = selectable.length > 0 && chosen.length === selectable.length
  return {
    selectable,
    selectedIds,
    chosen,
    allChecked,
    indeterminate: chosen.length > 0 && !allChecked,
  }
}

const QueueRow=memo(function QueueRow({ item, active, checked, canManage, disabled, select, toggle }: {
  item: QualityItem; active: boolean; checked: boolean; canManage: boolean; disabled: boolean
  select: (id:string) => void; toggle: (id:string,checked:boolean) => void
}) {
  return <article className="oq-row" data-active={active}>
    {canManage&&<label className="oq-checkbox" data-disabled={disabled||undefined}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={event=>toggle(item.id,event.target.checked)} aria-label={'选择 '+itemTitle(item)}/>
      <span><Icon name="check" size={12}/></span>
    </label>}
    <button type="button" className="oq-row-main" onClick={()=>select(item.id)} aria-current={active?'true':undefined}>
      <span className="oq-row-copy">
        <bdi className="oq-row-top">{itemTitle(item)}</bdi>
        <span className="oq-row-bottom">{guidance(item)[0]}</span>
      </span>
      <span className="oq-row-state"><Status item={item}/><Icon name="forward" size={14}/></span>
    </button>
  </article>
})

const actionLabels:Record<ActionMode,string> = {assign:'指派负责人',note:'写备注',defer:'稍后处理',resolve:'标记已解决'}
const batchModeReason:Record<Exclude<BatchMode,'note'>,string> = {
  assign:'仅未解决且信号活跃的事项可指派',
  defer:'仅待处理或已指派的活跃事项可暂缓',
  resolve:'已解决的事项不支持重复解决',
  reopen:'仅已解决事项可重新打开',
}

function batchItemAllowed(item: QualityItem, mode: BatchMode): boolean {
  if (!item.active) return mode === 'note'
  if (mode === 'assign') return item.active && item.status !== 'resolved'
  if (mode === 'defer') return item.active && (item.status === 'open' || item.status === 'assigned')
  if (mode === 'resolve') return item.status === 'open' || item.status === 'assigned' || item.status === 'deferred'
  if (mode === 'reopen') return item.status === 'resolved'
  return true
}

const narrowScreen = '(max-width: 1020px)'

function DetailSheet({children,close}:{children:React.ReactNode;close:()=>void}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const node = dialog.current!
    const trigger = document.activeElement
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    node.showModal()
    return ()=>{
      node.close()
      document.body.style.overflow = previous
      if(trigger instanceof HTMLElement) trigger.focus({preventScroll:true})
    }
  },[])
  return <dialog ref={dialog} className="oq-sheet" aria-label="质量事项详情" aria-modal="true"
    onCancel={event=>{event.preventDefault();close()}} onMouseDown={event=>{if(event.target===event.currentTarget)close()}}>
    <div className="oq-sheet-inner">
      <div className="oq-sheet-head">
        <h2>检查内容</h2>
        <button type="button" className="oq-icon-btn" onClick={close} aria-label="关闭质量事项详情"><Icon name="close" size={19}/></button>
      </div>
      {children}
    </div>
  </dialog>
}

type Request = (body:object,done:string)=>Promise<void>
function BatchActions({chosen,canNote,assignees,busy,request,cancel}:{
  chosen:QualityItem[];canNote:boolean;assignees:Assignee[];busy:boolean;request:Request;cancel:()=>void
}){
  const archived = chosen.length>0 && chosen.every(item=>!item.active)
  const [batchMode,setBatchMode] = useState<BatchMode>(archived?'note':'assign')
  const [actor,setActor] = useState('')
  const [message,setMessage] = useState('')
  const [until,setUntil] = useState('')
  const count = chosen.length
  const eligible = useMemo(
    () => chosen.filter(item => batchItemAllowed(item, batchMode)),
    [chosen, batchMode],
  )
  const eligibleCount = eligible.length
  const skippedCount = count - eligibleCount
  const missingNote = batchMode==='note' && canNote && !message.trim()
  const reason = [
    chosen.some(item=>!item.active) && '已归档的事项只能添加备注',
    batchMode!=='note' && chosen.some(item=>item.active&&!batchItemAllowed(item,batchMode)) && batchModeReason[batchMode],
  ].filter(Boolean).join('，')
  const scopeHint = skippedCount > 0 && batchMode !== 'note'
    ? eligibleCount > 0
      ? `已选 ${count} 项中有 ${skippedCount} 项不符合当前操作（${reason}），本次将仅应用到 ${eligibleCount} 项。`
      : `所选 ${count} 项均不符合当前操作（${reason}），请改选条目或切换批量动作。`
    : ''
  const submitBatch = async () => {
    if (!eligibleCount || eligibleCount>MAX_BATCH) return
    if (batchMode==='note' && (!canNote || !message.trim())) return
    const body: Record<string, unknown> = {action:'batch',op:batchMode,items:eligible.map(item=>({id:item.id,version:item.version}))}
    if (batchMode==='assign') body.assignee=actor||null
    if (batchMode==='note') body.message=message
    if (batchMode==='defer') body.until=until?new Date(until+'T23:59:59').getTime():null
    if (batchMode==='resolve') body.resolution=message.trim()||'人工确认已处理'
    await request(body,`已批量处理 ${eligibleCount} 项质量事项`)
  }
  const disabledBatch = busy || eligibleCount===0 || eligibleCount>MAX_BATCH ||
    (batchMode==='note'&&!canNote) || missingNote
  const scopeHintId = scopeHint ? 'oq-batch-scope-hint' : undefined
  const noteHintId = missingNote ? 'oq-batch-note-hint' : undefined
  const describedBy = [scopeHintId, noteHintId].filter(Boolean).join(' ') || undefined
  return <section className="oq-batch" aria-label="批量处置">
    <div className="oq-batch-count">
      <strong>已选择 {count} 项{skippedCount>0?`（可应用 ${eligibleCount} 项）`:''}</strong>
      <small>最多 {MAX_BATCH} 项，如有冲突将取消整批变更。</small>
      {scopeHint&&<small id="oq-batch-scope-hint" className="oq-batch-hint">{scopeHint}</small>}
      {missingNote&&<small id="oq-batch-note-hint" className="oq-batch-hint">请先填写批量备注内容，再应用到已选事项。</small>}
    </div>
    <div className="oq-batch-fields">
      {!archived&&<SwanSelect aria-label="批量动作" value={batchMode} onValueChange={value=>{setBatchMode(value as BatchMode);setMessage('');setActor('');setUntil('')}}>
        <option value="assign">指派负责人</option><option value="resolve">解决</option><option value="defer">暂缓</option>
        {canNote&&<option value="note">补充备注</option>}<option value="reopen">重新打开</option>
      </SwanSelect>}
      {batchMode==='assign'&&<SwanSelect aria-label="批量负责人" value={actor} onValueChange={setActor}><option value="">取消指派</option>
        {assignees.map(person=><option value={person.id} key={person.id}>{person.name}</option>)}</SwanSelect>}
      {batchMode==='defer'&&<DeferDate label="批量暂缓日期" value={until} change={setUntil}/>}
      {(batchMode==='note'||batchMode==='resolve')&&<GlassInput size="sm" maxLength={600} value={message} onValueChange={setMessage}
        aria-label={batchMode==='note'?'批量备注':'批量处理结论'} placeholder={batchMode==='note'?'批量备注内容':'处理结论'} clearLabel="清空"/>}
      <div className="oq-tools" role="group" aria-label="批量处置操作">
        <button type="button" className="oq-batch-submit" disabled={disabledBatch} aria-describedby={describedBy} onClick={()=>void submitBatch()}>{busy?'处理中…':`应用到 ${eligibleCount} 项`}</button>
        <button type="button" className="oq-batch-clear" disabled={busy} onClick={cancel}>取消选择</button>
      </div>
    </div>
  </section>
}

export function Quality(props: Management) {
  const [kind, setKind] = useState('all')
  const [status, setStatus] = useState('pending')
  const [advanced, setAdvanced] = useState(false)
  const [scanRevision,setScanRevision] = useState(0)
  const [severity, setSeverity] = useState('all')
  const [assignee, setAssignee] = useState('all')
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [action, setAction] = useState<ActionMode | null>(null)
  const [drawer,setDrawer] = useState(false)
  const [actor, setActor] = useState('')
  const [message, setMessage] = useState('')
  const [until, setUntil] = useState('')
  const [busy, setBusy] = useState(false)
  const [issue, setIssue] = useState<{message:string;scope:string}|null>(null)
  const detailRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const text=search.trim()
    if(query===text)return
    const timer = window.setTimeout(() => { setQuery(text); setPage(1) }, text?220:0)
    return () => window.clearTimeout(timer)
  },[search,query])

  const filters = new URLSearchParams({ view:'queue', page:String(page), size:'12', kind, status, severity, assignee })
  if (query) filters.set('q', query)
  const epoch = props.refresh
  const queue = useData<QualityData>('/api/admin/quality?'+filters.toString(), scanRevision ? `${epoch}-${scanRevision}` : epoch)
  const detailUrl = selectedId ? '/api/admin/quality?'+new URLSearchParams({view:'queue',id:selectedId,size:'12'}).toString() : ''
  const detail = useData<QualityData>(detailUrl, epoch)
  const data = queue.data
  const items = data?.items ?? emptyItems
  const canManage = !!data?.capabilities.manage
  const canNote = !!data?.capabilities.note
  const canBatch = canManage && (status!=='archived'||canNote)
  const batch = useMemo(
    () => reconcileBatchSelection(selected, items, canBatch),
    [selected, items, canBatch],
  )
  const selectableIds = useMemo(
    () => new Set(batch.selectable.map(item => item.id)),
    [batch.selectable],
  )

  useEffect(()=>{
    const media = window.matchMedia(narrowScreen)
    const update = () => { if(!media.matches) setDrawer(false) }
    media.addEventListener('change',update)
    return ()=>media.removeEventListener('change',update)
  },[])

  useEffect(() => {
    if (!data) return
    if (!selectedId || !items.some(item=>item.id===selectedId)) {
      const next = items[0]?.id || ''
      setSelectedId(next)
      if(selectedId) setDrawer(false)
      setAction(null)
    }
  },[data,items,selectedId])

  useEffect(() => {
    if (!data) return
    setSelected(current => {
      if (!current.size) return current
      const next = reconcileBatchSelection(current, items, canBatch).selectedIds
      return next.size === current.size ? current : next
    })
  }, [data, items, canBatch])

  useEffect(()=>{ setSelected(new Set()); setAction(null); setIssue(null) },[kind,status,severity,assignee,query,page])
  useEffect(()=>{ if(action!==null){ setActor(''); setMessage(''); setUntil('') } },[selectedId,action])

  const refresh = () => { queue.retry(); detail.retry() }
  const checkError = (reason: unknown, fallback: string,scope:string) => {
    const text = reason instanceof ApiIssue ? reason.message : fallback
    setIssue({message:text,scope})
    if (reason instanceof ApiIssue && reason.status===409) refresh()
  }
  const request = async (body: object, done: string) => {
    if (busy) return
    setBusy(true);setIssue(null)
    try {
      await api('/api/admin/quality', body, props.account)
      props.notify(done)
      if ('action' in body && body.action==='scan') {
        setDrawer(false)
        setSelectedId('')
        setScanRevision(value=>value+1)
        clearFilters()
      }
      setSelected(new Set());setAction(null);props.changed()
    } catch (reason) { checkError(reason,'质量操作未完成，请稍后重试。','id' in body?String(body.id):'queue') }
    finally { setBusy(false) }
  }
  const row = items.find(item=>item.id===selectedId)
  const target = row?(detail.data?.selected?.id===selectedId?detail.data.selected:data?.selected?.id===selectedId?data.selected:row):null
  const assignees = data?.assignees || []
  const toggle=useCallback((id:string,on:boolean)=>setSelected(current=>{
    const next=new Set<string>()
    for (const existing of current) {
      if (selectableIds.has(existing)) next.add(existing)
    }
    if (on) {
      if (selectableIds.has(id) && next.size<MAX_BATCH) next.add(id)
    } else {
      next.delete(id)
    }
    return next
  }),[selectableIds])
  const toggleAll=useCallback((on:boolean)=>{
    setSelected(on ? new Set(batch.selectable.map(item=>item.id)) : new Set())
  },[batch.selectable])
  const chooseItem = useCallback((id:string) => {
    if(id!==selectedId) {
      setAction(null)
      setSelectedId(id)
      detailRef.current?.scrollTo(0,0)
    }
    if(window.matchMedia(narrowScreen).matches) setDrawer(true)
  },[selectedId])

  if (!data && queue.failed) return <State locale="zh" failed retry={queue.retry}/>
  const counts = data?.counts
  const commonStatus = ['pending','resolved','all'].includes(status)
  const filtering = kind!=='all'||status!=='pending'||severity!=='all'||assignee!=='all'||!!search
  const clearFilters = ()=>{ setKind('all'); setStatus('pending'); setAdvanced(false); setSeverity('all'); setAssignee('all'); setSearch(''); setQuery(''); setPage(1) }
  const selectAllDisabled = busy || batch.selectable.length===0
  const actionItem = target
  const submitCurrent = async () => {
    if (!actionItem) return
    if (action==='assign') await request({action:'assign',id:actionItem.id,version:actionItem.version,assignee:actor||null},actor?'已指派负责人':'已取消指派')
    else if (action==='note') await request({action:'note',id:actionItem.id,version:actionItem.version,message},'已保存备注')
    else if (action==='defer') await request({action:'defer',id:actionItem.id,version:actionItem.version,until:until?new Date(until+'T23:59:59').getTime():null},'已暂缓处理')
    else if (action==='resolve') await request({action:'resolve',id:actionItem.id,version:actionItem.version,resolution:message||'人工确认已处理'},'已标记为已解决')
  }
  const [reason,nextStep] = target ? guidance(target) : []
  const toggleAction = (mode: ActionMode) => {
    setAction(action===mode?null:mode)
    setIssue(null)
  }
  const disabledCurrent = busy || (action==='note'&&!message.trim())
  const error = issue&&<div className="oq-inline-error" role="alert">
    {issue.message}<button type="button" onClick={()=>{setIssue(null);refresh()}}>刷新</button>
  </div>
  const details = <aside ref={detailRef} className="oq-detail" aria-label="质量事项详情">
    {!target?<div className="oq-empty"><Icon name="works" size={22}/><strong>选择一项查看详情</strong></div>:
      detail.failed?<div className="oq-inline-error" role="alert">详情读取失败。<button type="button" onClick={detail.retry}>重试</button></div>:<>
        <header className="oq-detail-head">
          <div className="oq-detail-kind">
            <Icon name={kindIcons[target.kind]} size={16}/>
            <span>{kindLabels[target.kind]}</span><Status item={target}/>
          </div>
          <h3>{itemTitle(target)}</h3>
          <dl className="oq-guide">
            <dt>原因</dt><dd>{reason}</dd>
            {!target.active?<><dt>归档</dt><dd>最近检查时已没有这个问题。</dd></>:
              target.status==='resolved'&&!target.reviewAgain?<><dt>结论</dt><dd>{target.resolution||'已解决'}</dd></>:
              <><dt>下一步</dt><dd>{nextStep}</dd></>}
          </dl>
          {target.deferredUntil&&target.active&&<p>暂缓至 {dateTime(target.deferredUntil)}</p>}
        </header>
        <div className="oq-detail-body" key={target.id}>
          <EvidenceView item={target}/>
          {(canNote||canManage)&&(!target.active?canNote:target.status!=='resolved')&&<section className="oq-action-box">
            <div className="oq-tools">
              {canManage&&target.active&&<button type="button" className="oq-primary" aria-expanded={action==='resolve'}
                disabled={busy} onClick={()=>toggleAction('resolve')}>{action==='resolve'?'取消解决':actionLabels.resolve}</button>}
              {canNote&&<button type="button" className="oq-secondary" aria-expanded={action==='note'}
                disabled={busy} onClick={()=>toggleAction('note')}>{action==='note'?'取消备注':actionLabels.note}</button>}
              {canManage&&target.active&&<details className="oq-more" onToggle={event=>{
                if(!event.currentTarget.open&&(action==='assign'||action==='defer'))setAction(null)
              }}>
                <summary>更多操作</summary>
                <div className="oq-tools">
                  <button type="button" aria-expanded={action==='assign'} disabled={busy} onClick={()=>toggleAction('assign')}>{actionLabels.assign}</button>
                  {target.status!=='deferred'&&<button type="button" aria-expanded={action==='defer'} disabled={busy} onClick={()=>toggleAction('defer')}>{actionLabels.defer}</button>}
                </div>
              </details>}
            </div>
            {canManage&&target.active&&action==='assign'&&<div className="oq-action-form" id="oq-form" role="group" aria-label={actionLabels.assign}>
              <label>负责人<SwanSelect aria-label="负责人" value={actor} onValueChange={setActor}><option value="">尚未指派</option>
                {assignees.map(person=><option value={person.id} key={person.id}>{person.name} · {person.roleLabels.join(' / ')}</option>)}
              </SwanSelect></label>
              <p>当前负责人为{target.assignee?.name||'未指派'}。</p>
              <button type="button" className="oq-primary" disabled={disabledCurrent} onClick={()=>void submitCurrent()}>保存指派</button>
            </div>}
            {canNote&&action==='note'&&<div className="oq-action-form" id="oq-form" role="group" aria-label={actionLabels.note}>
              <label>补充备注<textarea className="sn-field" rows={3} maxLength={600} value={message} onChange={event=>setMessage(event.target.value)} placeholder="写下检查结果或待办事项"/></label>
              <span className="oq-counter">{message.length} / 600</span>
              <button type="button" className="oq-primary" disabled={disabledCurrent} onClick={()=>void submitCurrent()}>保存备注</button>
            </div>}
            {canManage&&target.active&&action==='defer'&&<div className="oq-action-form" id="oq-form" role="group" aria-label={actionLabels.defer}>
              <label>暂缓至<DeferDate label="暂缓截止日期" value={until} change={setUntil}/></label>
              <p>可选择未来 90 天内的日期，暂缓不会关闭事项。</p>
              <button type="button" className="oq-primary" disabled={disabledCurrent} onClick={()=>void submitCurrent()}>确认暂缓</button>
            </div>}
            {canManage&&target.active&&action==='resolve'&&<div className="oq-action-form" id="oq-form" role="group" aria-label={actionLabels.resolve}>
              <label>处理结论（选填）<textarea className="sn-field" rows={3} maxLength={600} value={message} onChange={event=>setMessage(event.target.value)} placeholder="留空时记录为“人工确认已处理”"/></label>
              <p>只记录结果，不会改动作品。</p>
              <button type="button" className="oq-primary" disabled={disabledCurrent} onClick={()=>void submitCurrent()}>确认已解决</button>
            </div>}
          </section>}
          {canManage&&target.active&&target.status==='resolved'&&<section className="oq-resolved-actions">
            <p>仍需处理时可以重新打开。</p>
            <button type="button" className="oq-primary" disabled={busy} onClick={()=>void request({action:'reopen',id:target.id,version:target.version},'已重新打开质量事项')}>重新打开</button>
          </section>}
          {!canNote&&!canManage&&<div className="oq-readonly"><Icon name="lock" size={14}/>当前账号只能查看。</div>}
          {issue?.scope===target.id&&error}
          <details className="oq-fold">
            <summary>处理记录{target.noteCount ? ` · ${target.noteCount} 条备注` : ''}</summary>
            <div className="oq-assignment">
              <div><span>负责人</span><strong>{target.assignee?.name||'未指派'}</strong>
                {target.assignee&&!target.assignee.available&&<small>账号不可用</small>}</div>
              {target.status==='resolved'&&<div><span>处理结论</span><strong>{target.resolution}</strong>
                {target.resolvedAt&&<small>{dateTime(target.resolvedAt)}</small>}</div>}
            </div>
            <section className="oq-timeline">
            <div><h4>操作与备注</h4>
              <button type="button" onClick={refresh}>刷新</button>
            </div>
            {target.notes?.length?<ol>{[...target.notes].reverse().map(note=><li key={note.id} data-kind={note.kind}>
              <span>{note.actorName.slice(0,1).toUpperCase()}</span>
              <article><header><strong>{note.actorName}</strong><time>{dateTime(note.at)}</time></header>
                <p>{note.message}</p>{note.kind==='event'&&<em>系统事件记录</em>}</article>
            </li>)}</ol>:<p className="oq-no-notes">还没有处理记录。</p>}
            </section>
          </details>
          <details className="oq-fold">
            <summary>检查依据与编号</summary>
            <p>{target.summary}</p>
            {Array.isArray(target.evidence.signalLabels)&&<p>{target.evidence.signalLabels.join('、')}</p>}
            {target.kind==='accessibility'&&<p>检查结果不等同于 WCAG 认证。</p>}
            <div className="oq-detail-times">
              <span>{target.statusLabel} · {target.severity==='info'?'提示':target.severityLabel+'优先级'}</span>
              <span>更新 {dateTime(target.updated)}</span><span>最近发现 {dateTime(target.lastSeen)}</span>
              <span>版本 {target.version}</span><code>{target.id}</code>
            </div>
            {target.targets.map(work=><p key={work.id}>{[targetTitle(work),work.source,work.kind].filter(Boolean).join(' · ')} <code>{work.id}</code></p>)}
          </details>
        </div>
      </>}
  </aside>
  return <div className="oq-panel">
    {data?<ScanOverview data={data} busy={busy} scan={()=>void request({action:'scan'},'检查完成，已更新待检查列表')}/>:
      <div className="oq-loading" role="status">正在加载检查结果…</div>}
    {issue?.scope==='queue'&&error}
    <section className="sn-panel oq-workbench" aria-label="人工队列">
      <header className="oq-list-head">
        <div className="oq-status-tabs">
          <GlassTabs aria-label="快速状态筛选" size="sm" value={commonStatus?status:null} onValueChange={value=>{setStatus(value);setPage(1)}}
            options={[
              {value:'pending',label:`待检查 ${num(counts?.pending)}`},
              {value:'resolved',label:'已解决'},
              {value:'all',label:'全部'},
            ]}/>
        </div>
        <GlassInput className="oq-search w-full" size="sm" value={search} onValueChange={setSearch} optics={searchOptics} start={<Icon name="search" size={15}/>}
          placeholder="搜索作品或负责人" aria-label="搜索质量事项" aria-keyshortcuts="/" clearLabel="清空" maxLength={100}
          onKeyDown={event=>{if(event.key==='Escape'&&!event.nativeEvent.isComposing)setSearch('')}}/>
        <SwanSelect aria-label="事项类型" value={kind} onValueChange={value=>{setKind(value);setPage(1)}}>
          <option value="all">全部类型</option>
          {Object.entries(kindLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </SwanSelect>
        <button type="button" className="oq-filter-toggle" aria-expanded={advanced} aria-controls="oq-extra" onClick={()=>setAdvanced(!advanced)}>
          更多筛选{(!commonStatus||severity!=='all'||assignee!=='all')?' · 已选':''} <Icon name="down" size={14}/>
        </button>
        <button type="button" className="oq-icon-btn" onClick={refresh} aria-label="刷新质量队列" data-swan-hint="刷新列表">
          <Icon name="recent" size={16}/>
        </button>
        <div className="oq-filters" id="oq-extra" hidden={!advanced}>
          <SwanSelect aria-label="事项状态" value={status} onValueChange={value=>{setStatus(value);setPage(1)}}>
            <option value="pending">待检查</option><option value="all">全部状态</option>
            <option value="open">待处理</option><option value="assigned">已指派</option>
            <option value="deferred">已暂缓</option><option value="resolved">已解决</option>
            <option value="archived">已归档</option>
          </SwanSelect>
          <SwanSelect aria-label="优先级" value={severity} onValueChange={value=>{setSeverity(value);setPage(1)}}>
            <option value="all">全部优先级</option><option value="high">高</option><option value="medium">中</option>
            <option value="low">低</option><option value="info">提示</option>
          </SwanSelect>
          <SwanSelect aria-label="负责人筛选" value={assignee} onValueChange={value=>{setAssignee(value);setPage(1)}}>
            <option value="all">全部负责人</option><option value="unassigned">尚未指派</option><option value="me">指派给我</option>
            {assignees.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}
          </SwanSelect>
        </div>
      </header>
      {canBatch&&batch.chosen.length>0&&<BatchActions key={status} chosen={batch.chosen} canNote={canNote} assignees={assignees}
        busy={busy} request={request} cancel={()=>setSelected(new Set())}/>}
      <div className="oq-split">
        <div className="oq-list-panel" aria-busy={!data}>
          <div className="oq-list-summary">
            {canBatch&&<label className="oq-select-all" data-disabled={selectAllDisabled||undefined}>
              <input type="checkbox" checked={batch.allChecked} disabled={selectAllDisabled}
                ref={node=>{if(node)node.indeterminate=batch.indeterminate}}
                onChange={event=>toggleAll(event.target.checked)}/>
              <span><Icon name="check" size={12}/></span>{batch.allChecked?'取消全选':'选择本页'}
            </label>}
            <span role="status">{{open:'待处理',assigned:'已指派',deferred:'已暂缓',archived:'已归档'}[status]||'共'} {num(data?.total)} 项</span>
            {filtering&&<button type="button" onClick={clearFilters}>清除筛选</button>}
          </div>
          {data&&!items.length?<div className="oq-empty">
            <Icon name={data.scan?'check':'search'} size={23}/>
            <strong>{!data.scan?'还没有检查结果':filtering?'没有符合条件的结果':'没有待检查的内容'}</strong>
            {filtering?<button type="button" onClick={clearFilters}>清除全部筛选</button>:
              !data.scan&&<p>{data.capabilities.scan?'点击“开始检查”查看结果。':'请联系管理员开始检查。'}</p>}
          </div>:<div className="oq-rows">
            {items.map(item=><QueueRow key={item.id} item={item} active={item.id===selectedId} checked={batch.selectedIds.has(item.id)}
              canManage={canBatch} disabled={busy || !selectableIds.has(item.id)} select={chooseItem} toggle={toggle}/>)}
          </div>}
          {data&&items.length>0&&(data.pages||1)>1&&<footer className="oq-list-foot">
            <PageTurn label="质量队列分页" jump={false} page={data.page||1} pages={data.pages||1} change={setPage}/>
          </footer>}
        </div>
        {items.length>0&&(drawer?<DetailSheet close={()=>setDrawer(false)}>{details}</DetailSheet>:details)}
      </div>
    </section>
  </div>
}
