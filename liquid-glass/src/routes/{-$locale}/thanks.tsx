import { createFileRoute } from '@tanstack/react-router'
import { ThanksPage, thanksCopy } from '#/site/thanks'
import { alternateLinks, brand, localeFromParam, shareMeta } from '#/site/i18n'

export const Route = createFileRoute('/{-$locale}/thanks')({
  head: ({params}) => {
    const locale=localeFromParam(params.locale)??'zh'
    const {title,description}=thanksCopy[locale]
    return {
      meta:[{title:title+' · '+brand(locale)},{name:'description',content:description},...shareMeta('/thanks',locale)],
      links:alternateLinks('/thanks',locale),
    }
  },
  component: () => <ThanksPage locale={Route.useRouteContext().locale}/>,
})
