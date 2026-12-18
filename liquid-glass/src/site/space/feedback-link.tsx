import { GlassButton, GlassButtonGroupItem } from '@/components/liquid-glass'
import { useAccount } from '../account'
import { dashboardPath, type Locale } from '../i18n'
import { Icon } from './controls'
import { copyFor } from './lex'

export function FeedbackLink({locale,id,grouped=false}:{locale:Locale;id?:string;grouped?:boolean}){
  const t=copyFor(locale)
  const {report}=useAccount()
  if(!id){
    const link=<a className={grouped?undefined:'sw-link'} href={dashboardPath(locale,'suggest')}><Icon name="pin" size={15}/>{t.suggest}</a>
    return grouped?<GlassButtonGroupItem asChild>{link}</GlassButtonGroupItem>:link
  }
  const button=<button type="button" data-feedback-for={id} aria-haspopup="dialog"
    data-swan-hint={t.issueLink} aria-label={t.issueLink} onClick={event=>report(id,event.currentTarget)}>
    <Icon name="feedback" size={16}/></button>
  return grouped?<GlassButtonGroupItem asChild className="size-8! p-0!">{button}</GlassButtonGroupItem>:
    <GlassButton size="sm" asChild className="size-8! p-0!">{button}</GlassButton>
}
