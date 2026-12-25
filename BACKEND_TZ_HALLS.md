# Mondi Cafe — ТЗ для backend: залы, столы и бронь стола на плане

Frontend уже готов и ждёт эти адреса. Админ в панели строит залы кафе (комнаты) и расставляет в них столы, ограждения, ресепшн и декор. Гость при брони видит открытые залы в 3D сверху и выбирает свободный стол.

- Адрес API прежний: `https://dev.mondicafe.uz/api`.
- Формат ошибок, токены и роли — как в `FRONTEND_TZ.md`. Лишнее поле в теле запроса — 400.
- Пока этих адресов нет (`GET /halls` отвечает 404), сайт и панель работают как раньше: выбор стола просто не показывается.
- Готовый образец поведения — `scripts/mock-api.mjs` в репозитории frontend (ищите «залы и столы»). Все адреса из этого файла там уже работают.

---

## 1. Единицы и координаты

| Что | Правило |
|---|---|
| Размеры и координаты | Целые числа, **сантиметры** |
| Начало координат | Левый верхний угол зала. `x` — вправо, `y` — вниз |
| `x`, `y` предмета | **Центр** предмета. `0 ≤ x ≤ hall.width`, `0 ≤ y ≤ hall.length` |
| `width`, `depth` | Размер предмета до поворота: `width` вдоль его оси X, `depth` — вдоль Y |
| `rotation` | Градусы по часовой стрелке, целое `0…359` |

Backend ничего не рисует и геометрию не считает: он хранит числа и проверяет границы.

## 2. Данные

### Зал — `halls`

| Поле | Тип | Правило |
|---|---|---|
| `id` | int | |
| `name` | string | 1–60 символов, уникально без учёта регистра |
| `sort` | int | Порядок вкладок, `0…1000`. Новый зал — в конец |
| `width` | int | Ширина зала, `200…5000` |
| `length` | int | Длина зала, `200…5000` |
| `floor` | enum | `wood`, `parquet`, `tile`, `checker`, `stone`, `concrete`, `carpet`, `grass`. По умолчанию `wood` |
| `walls` | enum | Стены комнаты: `full` — обычные, `low` — низкий бортик (терраса), `none` — без стен. По умолчанию `full` |
| `wall_color` | string \| null | Цвет стен, см. «Вид и цвет» ниже. По умолчанию `null` |
| `is_public` | bool | `true` — гости видят зал на сайте. По умолчанию `true`. Кухню и склад админ скрывает |

Залов не больше 20.

### Предмет зала — `hall_items`

| Поле | Тип | Правило |
|---|---|---|
| `id` | int | |
| `hall_id` | int | Удаление зала удаляет его предметы |
| `kind` | enum | `table`, `chair`, `armchair`, `sofa`, `wall`, `fence`, `door`, `window`, `column`, `stairs`, `reception`, `bar`, `showcase`, `shelf`, `appliance`, `tv`, `plant`, `lamp`, `carpet`, `stage`, `kids`, `zone` |
| `x`, `y` | int | См. раздел 1 |
| `width` | int | `10…5000` |
| `depth` | int | `5…5000` |
| `rotation` | int | `0…359`, по умолчанию `0` |
| `label` | string \| null | До 30 символов. Для `table` обязателен и уникален в зале без учёта регистра («5», «VIP»). Для `zone` — название зоны. У остальных `null` |
| `seats` | int \| null | Только для `table`: `1…30`, обязательно. У остальных `null` |
| `shape` | enum \| null | Только для `table`: `round` или `rect`, обязательно. У остальных `null` |
| `is_bookable` | bool | Только для `table`: можно ли бронировать с сайта. По умолчанию `true`. У остальных `false` |
| `style` | string \| null | Вариант предмета: `marble` у стола, `palm` у растения, `glass` у стены. По умолчанию `null` — обычный вид |
| `color` | string \| null | Цвет предмета: `teal`, `orange`, `pink`… По умолчанию `null` — цвет вида |

В одном зале не больше 300 предметов.

### Вид и цвет — `style`, `color`, `wall_color`

Это только внешний вид в 3D, на брони он не влияет. Backend **не толкует** эти значения: хранит и отдаёт как есть.

- Проверка одна: `null` или строка `^[a-z0-9_]{1,20}$`. Список допустимых слов на backend держать не нужно — новые варианты и цвета появляются на сайте без правок сервера.
- Пустая строка в запросе равна `null`.
- Сейчас сайт присылает такие значения (для справки): `style` — `wood`, `dark`, `white`, `marble`, `solid`, `glass`, `brick`, `slats`, `rail`, `rope`, `planter`, `single`, `double`, `arch`, `round`, `square`, `stove`, `fridge`, `worktop`, `sink`, `coffee`, `bush`, `palm`, `flowers`, `tree`, `floor`, `pendant`, `classic`, `plain`, `stripes`; цвета — `teal`, `blue`, `green`, `olive`, `yellow`, `orange`, `red`, `pink`, `purple`, `brown`, `beige`, `gray`, `dark`, `white`.

- **Стол без стульев (25.12.2026).** Стол в конструкторе теперь может стоять один, без стульев вокруг: стулья, кресла и диваны к нему ставят отдельными предметами (`chair`, `armchair`, `sofa`). Такой стол сайт помечает хвостом `_bare` в `style`: `wood_bare`, `dark_bare`, `white_bare`, `marble_bare`. Под шаблон `^[a-z0-9_]{1,20}$` это подходит — **на backend ничего менять не нужно**, только не обрезать и не подменять `style`. `seats` у такого стола по-прежнему обязателен: это число мест для брони, его задаёт админ.

`kind` и `floor`, наоборот, проверяются по списку: неизвестное значение — 400.

### Бронь — новое поле в `reservations`

| Поле | Тип | Правило |
|---|---|---|
| `table_id` | int \| null | Ссылка на `hall_items.id` с `kind = table`. При удалении стола или зала становится `null`, а `table_label` остаётся как текст |

## 3. Адреса для сайта (без токена)

### `GET /halls`

Залы с `is_public = true` вместе с предметами, по `sort`, затем по `id`. Массив, без конверта и без страниц.

```json
[
  {
    "id": 1, "name": "Основной зал", "sort": 1, "width": 1200, "length": 800, "floor": "parquet", "walls": "full", "wall_color": null, "is_public": true,
    "items": [
      { "id": 11, "hall_id": 1, "kind": "table", "x": 170, "y": 170, "width": 90, "depth": 90, "rotation": 0, "label": "1", "seats": 2, "shape": "round", "is_bookable": true, "style": "marble", "color": "orange" },
      { "id": 12, "hall_id": 1, "kind": "bar", "x": 1010, "y": 110, "width": 320, "depth": 70, "rotation": 0, "label": null, "seats": null, "shape": null, "is_bookable": false, "style": null, "color": null },
      { "id": 13, "hall_id": 1, "kind": "zone", "x": 960, "y": 695, "width": 410, "depth": 190, "rotation": 0, "label": "VIP-зона", "seats": null, "shape": null, "is_bookable": false, "style": null, "color": "purple" }
    ]
  }
]
```

Ответ можно кешировать на 30–60 секунд.

### `GET /halls/busy?at=2026-12-25T19:00:00+05:00&except=57`

Какие столы заняты на это время.

- `at` — обязательно, ISO 8601. Нет или не дата — 400.
- `except` — необязательно, номер брони, которую не учитывать. Нужен панели, когда оператор пересаживает бронь.

```json
{ "table_ids": [13, 21] }
```

**Стол занят**, если есть бронь с этим `table_id`, статусом `pending` или `confirmed`, и её `reserved_at` отличается от `at` меньше чем на **120 минут** в любую сторону. Число минут — в настройке, например `TABLE_HOLD_MIN=120`.

## 4. Адреса для панели (`access_token`)

| Адрес | Роли |
|---|---|
| `GET /staff/halls` | SUPER_ADMIN, ADMIN, OPERATOR |
| `POST /staff/halls` | SUPER_ADMIN, ADMIN |
| `PUT /staff/halls/{id}` | SUPER_ADMIN, ADMIN |
| `DELETE /staff/halls/{id}` | SUPER_ADMIN, ADMIN |

### `GET /staff/halls`

Все залы, включая скрытые, в том же виде, что `GET /halls`.

### `POST /staff/halls`

```json
{ "name": "Терраса", "width": 900, "length": 600, "floor": "wood", "walls": "low", "wall_color": null, "is_public": true }
```

Обязательны `name`, `width`, `length`. Можно сразу передать `items` (как в `PUT`): так панель создаёт зал по готовому шаблону («Кафе», «Терраса», «Банкет», «Кухня») — одним запросом, до 30 предметов. Ответ — созданный зал с `items`.

### `PUT /staff/halls/{id}` — сохранить зал целиком

Панель присылает зал полностью: настройки и **весь** список предметов. Всё в одной транзакции.

```json
{
  "name": "Основной зал", "width": 1200, "length": 800, "floor": "parquet", "walls": "full", "wall_color": "beige", "is_public": true,
  "items": [
    { "id": 11, "kind": "table", "x": 180, "y": 170, "width": 90, "depth": 90, "rotation": 0, "label": "1", "seats": 2, "shape": "round", "is_bookable": true, "style": "marble", "color": "orange" },
    { "kind": "table", "x": 430, "y": 340, "width": 80, "depth": 80, "rotation": 0, "label": "9", "seats": 4, "shape": "rect", "is_bookable": true, "style": null, "color": null },
    { "kind": "fence", "x": 900, "y": 595, "width": 310, "depth": 8, "rotation": 0, "style": "rope", "color": null },
    { "kind": "lamp", "x": 430, "y": 340, "width": 50, "depth": 50, "rotation": 0, "style": "pendant", "color": "yellow" }
  ]
}
```

Правила:

1. Предмет **с `id`** — обновить. `id` должен принадлежать этому залу, иначе 400.
2. Предмет **без `id`** — создать.
3. Предмет, который был в зале, но в списке его нет, — удалить. У броней с таким столом `table_id` становится `null`.
4. **`id` существующих столов не меняются.** На них ссылаются брони.
5. `items` обязателен, пустой массив допустим. `sort` — необязателен.
6. Для предметов не `table` панель не присылает `seats`, `shape`, `is_bookable`; `label` присылает только для `table` и `zone`. `style` и `color` панель присылает у каждого предмета, чаще всего `null`.
7. Предметы могут стоять друг над другом (подвесная лампа над столом, ковёр под столом) и на самой границе зала (дверь и окно: `x = 0`, `x = width`, `y = 0` или `y = length`). Пересечения backend не проверяет.
8. Ответ — зал с `items` **в том же порядке, что в запросе**. По порядку панель узнаёт `id` новых предметов.

### `DELETE /staff/halls/{id}`

Удаляет зал и его предметы. У броней этих столов `table_id = null`. Ответ: `{ "message": "ok" }`.

## 5. Изменения в бронях

### `POST /reservations` (customer_token) — новое необязательное поле

```json
{ "reserved_at": "2026-12-25T19:00:00+05:00", "guests": 4, "table_id": 14 }
```

Если `table_id` передан, проверить по порядку:

| Проверка | Ответ |
|---|---|
| Стол существует и это `kind = table` | 400 «Stol topilmadi» |
| Зал `is_public` и стол `is_bookable` | 400 «Bu stolni band qilib bo‘lmaydi» |
| `seats ≥ guests` | 400 «Bu stol N kishilik» |
| Стол не занят на `reserved_at` (правило из раздела 3) | **409** «Bu stol shu vaqtga band» |

Проверку занятости и создание брони делайте в одной транзакции с блокировкой стола: два гостя не должны занять один стол на одно время. Стол проверяйте **до** создания предзаказа.

При успехе backend сам заполняет `table_label` строкой `"{название зала} · {label стола}"`, например `Основной зал · 5`.

### `PATCH /reservations/{id}` (панель) — новое необязательное поле

```json
{ "status": "confirmed", "table_id": 14 }
```

- `table_id: число` — посадить за стол. Оператору можно любой стол любого зала, даже скрытого, не бронируемого с сайта или с меньшим числом мест. Занят другой бронью — 409. `table_label` backend заполняет сам.
- `table_id: null` — снять со стола. `table_label` не трогать, если он не пришёл в том же запросе.
- Если `table_id` не пришёл, а пришёл `table_label` — как сейчас: это просто текст.

### Что добавить в ответы с бронью

Во все ответы, где есть бронь (`POST /reservations`, `GET /reservations/my`, `GET /reservations`, `PATCH /reservations/{id}`, отмена):

```json
{
  "id": 57, "status": "pending", "reserved_at": "2026-12-25T19:00:00+05:00", "guests": 4,
  "table_id": 14,
  "table": { "id": 14, "label": "5", "seats": 6, "hall_id": 1, "hall_name": "Основной зал" },
  "table_label": "Основной зал · 5"
}
```

Без стола: `"table_id": null, "table": null`.

## 6. Как проверить

1. `POST /staff/halls`, затем `PUT /staff/halls/{id}` с двумя столами: в ответе у обоих есть `id`, порядок тот же.
2. Повторный `PUT`, где первый стол с `id`, а второго нет: `id` первого не изменился, второй удалён.
3. `POST /reservations` с `table_id` на 19:00 — успех. Второй такой же запрос на 20:00 — 409. На 21:00 — успех.
4. `GET /halls/busy?at=...19:30` содержит этот стол, с `except={id брони}` — не содержит.
5. Скрытый зал (`is_public: false`) есть в `GET /staff/halls` и отсутствует в `GET /halls`.
6. Удалили стол с бронью: у брони `table_id = null`, `table_label` остался.
7. `PUT` со столом `"style": "marble", "color": "orange"` и залом `"walls": "low"`: те же значения возвращаются в `GET /halls` и `GET /staff/halls`. `"style": "Мрамор!"` — 400. `"kind": "rocket"` — 400.

## 7. Желательно, но не обязательно

Событие Socket.IO `hall:updated` с `{ "hall_id": 1 }` в комнату офиса после `POST`/`PUT`/`DELETE` зала: открытая панель у второго админа обновит план сама. Без события план обновится при следующем открытии раздела.
