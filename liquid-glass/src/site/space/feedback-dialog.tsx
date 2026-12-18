import { useEffect, useRef, useState } from 'react'
import { dashboardPath, type Locale } from '../i18n'
import { FeedbackCompose, type Receipt } from './feedback-compose'
import { feedbackWords } from './feedback-words'
import { Icon } from './controls'
import { copyFor } from './lex'
import { Action } from './portal'
import { Dialog } from './preview'
import { words } from './words'

type Props={
  locale:Locale;account:string;resource:string;trigger:HTMLElement
  onClose:()=>void;onExpired:()=>void
}

export default function FeedbackDialog({locale,account,resource,trigger,onClose,onExpired}:Props){
  const [receipt,setReceipt]=useState<Receipt>()
  const content=useRef<HTMLDivElement>(null)
  const t=feedbackWords(locale)
  useEffect(()=>{
    const target=content.current?.querySelector<HTMLElement>(receipt?'[role=status]':'.swan-choice')
    target?.focus({preventScroll:true})
  },[receipt])
  function close(){
    onClose()
    requestAnimationFrame(()=>{
      const button=trigger.isConnected?trigger:document.querySelector<HTMLElement>('[data-feedback-for="'+CSS.escape(resource)+'"]')
      button?.focus({preventScroll:true})
    })
  }
  return <Dialog title={receipt?t.sent:copyFor(locale).issueLink} onClose={close}>
    <div ref={content} className="fb-dialog">
      {receipt?<div className="fb-receipt">
        <p role="status" tabIndex={-1}><Icon name="check" size={18}/>#{receipt.number||receipt.id.slice(-8).toUpperCase()}</p>
        <p>{t.private}</p>
        <footer>
          <a className="sp-link" href={dashboardPath(locale,'feedback='+encodeURIComponent(receipt.id))} target="_blank" rel="noopener noreferrer">
            {t.thread}<Icon name="out" size={14}/>
          </a>
          <Action click={close}>{words(locale).close}</Action>
        </footer>
      </div>:<FeedbackCompose account={account} locale={locale} resource={encodeURIComponent(resource)}
        dialog={{onClose:close,onSent:setReceipt,onExpired}}/>}
    </div>
  </Dialog>
}
