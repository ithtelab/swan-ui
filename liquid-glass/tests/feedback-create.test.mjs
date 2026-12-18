import assert from 'node:assert/strict'
import { test } from 'node:test'
import { reportDraft, reportPayload } from '../src/site/space/feedback-create.ts'
import { feedbackWords } from '../src/site/space/feedback-words.ts'
import { LOCALES } from '../src/site/i18n.ts'

const draft={kind:'preview',attached:true,title:'窄屏问题',message:'切换预览后出现横向滚动条',url:'https://example.org'}

test('反馈仅提交已确认的资源，取消关联或改为推荐时移除该资源',()=>{
  const expected={action:'create',kind:'preview',title:draft.title,message:draft.message,resource:'item/42'}
  assert.deepEqual(reportPayload(draft,'item/42'),expected)
  assert.deepEqual(reportPayload({...draft,attached:false},'item/42'),{...expected,resource:''})
  assert.deepEqual(reportPayload(draft),{...expected,resource:''})
  assert.deepEqual(reportPayload({...draft,kind:'recommend'},'item/42'),{...expected,resource:'',kind:'recommend',url:draft.url})
})

test('弹窗按账号、资源恢复草稿，较早提交成功不丢失新编辑',()=>{
  const data=new Map()
  const storage=()=>({getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)})
  const first=reportDraft('one','item/42',storage)
  first.save(draft)
  assert.match([...data.keys()][0],/^swan:studio:one:feedback:/)
  assert.equal(reportDraft('two','item/42',storage).read(),undefined)
  assert.equal(reportDraft('one','item/43',storage).read(),undefined)
  const next=reportDraft('one','item/42',storage)
  assert.deepEqual(next.read(),draft)
  next.save({...draft,message:'补充说明'})
  first.clear()
  assert.equal(next.read().message,'补充说明')
  next.clear()
  assert.equal(data.size,0)
})

test('损坏或被禁用的标签页存储不阻断表单',()=>{
  for(const value of ['{',JSON.stringify({...draft,title:'x'.repeat(73)}),JSON.stringify({...draft,kind:'invalid'})]){
    assert.equal(reportDraft('one','item',()=>({getItem:()=>value})).read(),undefined)
  }
  const blocked=reportDraft('one','item',()=>{throw new Error('blocked')})
  assert.equal(blocked.read(),undefined)
  blocked.save(draft)
  blocked.clear()
})

test('五种语言均包含移除关联、提交成功及历史入口文案',()=>{
  for(const locale of LOCALES){
    const t=feedbackWords(locale)
    for(const label of ['detach','sent','thread'])assert.ok(t[label]?.trim(),locale+' '+label)
  }
})
