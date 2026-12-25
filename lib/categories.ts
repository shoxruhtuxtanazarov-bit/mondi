export type GroupKey = 'kitchen' | 'sushi' | 'dessert' | 'drinks'

/** Название категории без регистра, скобок и знаков: «Мини пиццы (30)см» → «минипиццысм». */
export const nameKey = (name: string) =>
  name
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-zа-я0-9]+/g, '')

// То, чего на backend нет: адрес страницы, раздел, аккуратное название на двух языках.
// Категорию узнаём по названию, а не по номеру: номера на backend меняются при каждой перезаливке меню.
// Новая категория без записи здесь всё равно покажется: раздел подберётся по словам в названии.
export const CATEGORY_META: Array<[names: string[], slug: string, group: GroupKey, ru: string, uz: string]> = [
  [['завтраки', 'завтрак'], 'zavtraki', 'kitchen', 'Завтраки', 'Nonushtalar'],
  [['супы', 'суп'], 'supy', 'kitchen', 'Супы', 'Sho‘rvalar'],
  [['салаты', 'салат'], 'salaty', 'kitchen', 'Салаты', 'Salatlar'],
  [['закуски', 'закуска'], 'zakuski', 'kitchen', 'Закуски', 'Gazaklar'],
  [['вторыеблюда', 'горячиеблюда'], 'vtorye-blyuda', 'kitchen', 'Вторые блюда', 'Ikkinchi taomlar'],
  [['паста', 'пасты'], 'pasta', 'kitchen', 'Паста', 'Pasta'],
  [['стейки', 'стейк'], 'steyki', 'kitchen', 'Стейки', 'Steyklar'],
  [['грузинскийуголок', 'грузинскаякухня'], 'gruzinskiy-ugolok', 'kitchen', 'Грузинский уголок', 'Gruzin burchagi'],
  [['пицца', 'пиццы', 'пиццасм', 'минипиццы', 'минипиццысм', 'минипицца'], 'pizza', 'kitchen', 'Пицца 30 см', 'Pitsa 30 sm'],
  [['пиде'], 'pide', 'kitchen', 'Пиде', 'Pide'],
  [['бургеры', 'бургер'], 'burgery', 'kitchen', 'Бургеры', 'Burgerlar'],
  [['сэндвичи', 'сендвичи', 'сэндвич'], 'sendvichi', 'kitchen', 'Сэндвичи', 'Sendvichlar'],
  [['kartoshkafri', 'картошкафри', 'картофельфри', 'фри'], 'kartoshka-fri', 'kitchen', 'Картофель фри', 'Kartoshka fri'],
  [['paket', 'пакет', 'пакеты'], 'paket', 'kitchen', 'Пакет', 'Paket'],
  [['сетроллы', 'сетыроллов', 'сеты'], 'set-rolly', 'sushi', 'Сеты роллов', 'Roll setlari'],
  [['холодныероллы'], 'holodnye-rolly', 'sushi', 'Холодные роллы', 'Sovuq rollar'],
  [['запеченныероллы'], 'zapechennye-rolly', 'sushi', 'Запечённые роллы', 'Pishirilgan rollar'],
  [['жареныероллы'], 'zharenye-rolly', 'sushi', 'Жареные роллы', 'Qovurilgan rollar'],
  [['суши'], 'sushi', 'sushi', 'Суши', 'Sushi'],
  [['удон', 'удоны'], 'udon', 'sushi', 'Удон', 'Udon'],
  [['бельгийскиевафли'], 'belgiyskie-vafli', 'dessert', 'Бельгийские вафли', 'Belgiya vaflilari'],
  [['гонконгскиевафли', 'гонгконгскиевафли'], 'gonkongskie-vafli', 'dessert', 'Гонконгские вафли', 'Gonkong vaflilari'],
  [['панкейки', 'панкейк'], 'pankeyki', 'dessert', 'Панкейки', 'Pankeyklar'],
  [['десерты', 'десерт'], 'deserty', 'dessert', 'Десерты', 'Desertlar'],
  [['фондю'], 'fondyu', 'dessert', 'Фондю', 'Fondyu'],
  [['клубникавшоколаде'], 'klubnika-v-shokolade', 'dessert', 'Клубника в шоколаде', 'Shokoladdagi qulupnay'],
  [['кофе'], 'kofe', 'drinks', 'Кофе', 'Qahva'],
  [['айскофе'], 'ays-kofe', 'drinks', 'Айс-кофе', 'Ays-qahva'],
  [['чай', 'чаи'], 'chay', 'drinks', 'Чай', 'Choy'],
  [['фруктовыйчай', 'фруктовыечаи'], 'fruktovyy-chay', 'drinks', 'Фруктовый чай', 'Mevali choy'],
  [['bubbletea', 'баблти'], 'bubble-tea', 'drinks', 'Bubble tea', 'Bubble tea'],
  [['мохито'], 'mohito', 'drinks', 'Мохито', 'Moxito'],
  [['бигмохито'], 'big-mohito', 'drinks', 'Биг мохито', 'Big moxito'],
  [['молочныекоктейли'], 'molochnye-kokteyli', 'drinks', 'Молочные коктейли', 'Sutli kokteyllar'],
  [['смузи'], 'smuzi', 'drinks', 'Смузи', 'Smuzi'],
  [['фреш', 'фреши'], 'fresh', 'drinks', 'Фреш', 'Fresh'],
  [['suvlar', 'воды', 'вода', 'напитки', 'ichimliklar'], 'napitki', 'drinks', 'Газированные напитки', 'Gazli ichimliklar'],
]

// Раздел для категории, которой нет в списке выше: по словам в её названии.
const GUESS: Array<[GroupKey, RegExp]> = [
  ['sushi', /ролл|суши|удон|вок|сашими|гункан|roll|sushi/],
  ['dessert', /вафл|десерт|панкейк|фондю|торт|морожен|чизкейк|выпечк|шоколад|shirin|desert/],
  ['drinks', /чай|кофе|коктейл|смузи|фреш|мохито|лимонад|сок|напит|вод|tea|coffee|choy|qahva|suv|ichimlik/],
]
export const guessGroup = (name: string): GroupKey => GUESS.find(([, words]) => words.test(name.toLowerCase()))?.[0] ?? 'kitchen'

const LETTERS: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f',
  х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', қ: 'q', ғ: 'g', ў: 'o', ҳ: 'h',
}
/** Адрес страницы из названия: «Грузинский уголок» → «gruzinskiy-ugolok». От номера на backend не зависит. */
export const slugOf = (name: string) =>
  [...name.toLowerCase()]
    .map((ch) => LETTERS[ch] ?? ch)
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
