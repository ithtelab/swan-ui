import { createFileRoute } from '@tanstack/react-router'
import { brand, localeFromParam } from '@/site/i18n'
import { copyFor } from '@/site/space/lex'
import { FollowingPage } from '@/site/space/following-page'

export const Route = createFileRoute('/{-$locale}/following')({
  head: ({ params }) => {
    const locale = localeFromParam(params.locale) ?? 'zh'
    return {
      meta: [
        { title: copyFor(locale).network + ' · ' + brand(locale) },
        { name: 'robots', content: 'noindex' },
      ],
    }
  },
  component: () => <FollowingPage locale={Route.useRouteContext().locale} />,
})
