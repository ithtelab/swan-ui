import { categories } from './feedback-words.ts'

export type ReportDraft = {
  kind: typeof categories[number]
  attached: boolean
  title: string
  message: string
  url: string
}

// Keep the workspace prefix so signing out clears unsent reports too.
export function reportDraft(account:string, resource:string, storage=()=>sessionStorage) {
  const key='swan:studio:'+account+':feedback:create:'+encodeURIComponent(resource)
  let snapshot:string|null=null
  return {
    read():ReportDraft|undefined {
      try {
        snapshot=storage().getItem(key)
        if(!snapshot)return
        const draft=JSON.parse(snapshot)
        if(categories.includes(draft?.kind)&&typeof draft.attached==='boolean'
          &&typeof draft.title==='string'&&draft.title.length<=72
          &&typeof draft.url==='string'&&draft.url.length<=650
          &&typeof draft.message==='string'&&draft.message.length<=1200)return draft
      } catch { /* Storage can be disabled. */ }
    },
    save(draft:ReportDraft) {
      try {
        snapshot=JSON.stringify(draft)
        storage().setItem(key,snapshot)
      } catch { /* The form still holds the current values. */ }
    },
    clear() {
      try {
        if(storage().getItem(key)===snapshot)storage().removeItem(key)
      } catch { /* Storage can be disabled. */ }
    },
  }
}

export function reportPayload(draft:ReportDraft,resource?:string) {
  const {kind,title,message,attached,url}=draft
  return {action:'create',kind,title,message,resource:attached&&kind!=='recommend'&&resource||'',
    ...(kind==='recommend'?{url}:{})}
}
