/** Структурированные данные для поисковиков. «<» экранируем, чтобы текст из меню не мог закрыть тег. */
export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />
}
