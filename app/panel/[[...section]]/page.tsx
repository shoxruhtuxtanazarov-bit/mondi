const SECTIONS = ['archive', 'bookings', 'customers', 'menu', 'halls', 'theme', 'stats', 'visits', 'reviews', 'users']

export const generateStaticParams = () => [{ section: [] as string[] }, ...SECTIONS.map((key) => ({ section: [key] }))]

// Здесь пусто намеренно. Панель стоит в layout: страницу Next при каждом переходе создаёт заново,
// и вместе с ней заново входил бы сотрудник, а экран мигал бы белым. Раздел панель узнаёт из адреса.
export default function PanelPage() {
  return null
}
