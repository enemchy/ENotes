# ENotes Python API

Python скрипт для работы с заметками ENotes: чтение, создание, редактирование и удаление заметок.

## Установка

Не требует дополнительных зависимостей, использует только стандартную библиотеку Python 3.

## Расположение файла данных

Файл с заметками находится в:
- **macOS**: `~/Library/Application Support/ENotes/notes.json`
- **Windows**: `~/AppData/Roaming/ENotes/notes.json`
- **Linux**: `~/.config/ENotes/notes.json`

## Использование из командной строки

### Список всех заметок

```bash
python enotes_api.py list
```

### Прочитать заметку

```bash
python enotes_api.py read <note_id>
```

Пример:
```bash
python enotes_api.py read note_1234567890_abc123
```

### Создать заметку

```bash
python enotes_api.py create "Заголовок" "Содержимое"
```

Пример:
```bash
python enotes_api.py create "Моя заметка" "Это содержимое заметки\nС новой строкой"
```

### Редактировать заметку

```bash
python enotes_api.py edit <note_id> ["Новый заголовок"] ["Новое содержимое"]
```

Примеры:
```bash
# Изменить только заголовок
python enotes_api.py edit note_1234567890_abc123 "Новый заголовок"

# Изменить заголовок и содержимое
python enotes_api.py edit note_1234567890_abc123 "Новый заголовок" "Новое содержимое"

# Изменить только содержимое (заголовок оставить пустым)
python enotes_api.py edit note_1234567890_abc123 "" "Новое содержимое"
```

### Удалить заметку

```bash
# Переместить в корзину
python enotes_api.py delete <note_id>

# Удалить навсегда
python enotes_api.py delete <note_id> --permanent
```

### Поиск заметок

```bash
python enotes_api.py search "текст для поиска"
```

### Узнать путь к файлу данных

```bash
python enotes_api.py path
```

## Использование как библиотеки

### Базовый пример

```python
from enotes_api import ENotesAPI

# Создать экземпляр API
api = ENotesAPI()

# Создать заметку
note = api.create_note(
    title="Моя заметка",
    content="Содержимое заметки\nВторая строка"
)
print(f"Создана заметка: {note['id']}")

# Прочитать заметку
note = api.get_note(note['id'])
print(f"Заголовок: {note['title']}")

# Обновить заметку
api.update_note(
    note['id'],
    title="Обновленный заголовок",
    content="Новое содержимое"
)

# Поиск
results = api.search_notes("заметка")
for result in results:
    print(f"- {result['title']}")

# Удалить заметку
api.delete_note(note['id'])
```

### Структура заметки

```python
{
    "id": "note_1234567890_abc123",      # Уникальный ID
    "title": "Заголовок заметки",         # Заголовок
    "content": "<div>HTML содержимое</div>",  # HTML содержимое
    "parentId": None,                     # ID родительской заметки (для вложенных)
    "createdAt": "2024-01-01T12:00:00",  # Дата создания (ISO)
    "updatedAt": "2024-01-01T12:00:00",  # Дата обновления (ISO)
    "deletedAt": None,                    # Дата удаления (если в корзине)
    "reminders": [                        # Массив напоминаний
        {
            "id": "reminder_1234567890_xyz",
            "lineIndex": 0,                # Индекс строки (0-based)
            "datetime": "2024-01-02T09:00:00",  # Дата/время (ISO)
            "text": "Текст строки"         # Текст строки с напоминанием
        }
    ]
}
```

### Методы API

#### `ENotesAPI()`
Создает экземпляр API для работы с заметками.

#### `list_notes(show_deleted=False)`
Возвращает список всех заметок.
- `show_deleted`: если `True`, включает удаленные заметки

#### `get_note(note_id)`
Получает заметку по ID.
- Возвращает `None` если заметка не найдена

#### `create_note(title, content="", parent_id=None)`
Создает новую заметку.
- `title`: заголовок заметки
- `content`: текстовое содержимое (будет конвертировано в HTML)
- `parent_id`: ID родительской заметки (для создания вложенных)

#### `update_note(note_id, title=None, content=None)`
Обновляет заметку.
- `title`: новый заголовок (или `None` чтобы не менять)
- `content`: новое содержимое (или `None` чтобы не менять)

#### `delete_note(note_id, permanent=False)`
Удаляет заметку.
- `permanent`: если `True`, удаляет навсегда, иначе перемещает в корзину

#### `search_notes(query, case_sensitive=False)`
Ищет заметки по тексту.
- `query`: текст для поиска
- `case_sensitive`: учитывать регистр

#### `add_reminder(note_id, line_index, datetime_str, text)`
Добавляет напоминание к заметке.
- `note_id`: ID заметки
- `line_index`: индекс строки (0-based)
- `datetime_str`: дата/время в формате ISO
- `text`: текст строки с напоминанием

### Утилиты

#### `api._html_to_text(html)`
Конвертирует HTML в обычный текст.

#### `api._text_to_html(text)`
Конвертирует текст в HTML формат для ENotes.

#### `api._generate_id(prefix='note')`
Генерирует ID в формате ENotes.

## Примеры

Смотрите файл `enotes_examples.py` для более подробных примеров использования.

Запуск примеров:
```bash
python enotes_examples.py
```

## Важные замечания

1. **Формат содержимого**: ENotes хранит содержимое в HTML формате. API автоматически конвертирует между HTML и текстом.

2. **Автоматическая синхронизация**: 🎉 **Изменения автоматически синхронизируются с открытым приложением!** 
   - Приложение ENotes отслеживает изменения файла `notes.json` в реальном времени
   - Все изменения, сделанные через Python скрипт, сразу отображаются в приложении
   - Не нужно перезапускать или перезагружать приложение
   - Синхронизация происходит примерно через 500ms после сохранения файла

3. **Резервное копирование**: Перед массовыми операциями рекомендуется создать резервную копию файла `notes.json`.

4. **ID заметок**: ID генерируются автоматически в формате `note_<timestamp>_<random>`. Не изменяйте ID вручную.

5. **Конфликты редактирования**: Если одновременно редактировать одну заметку в приложении и через Python скрипт, последнее сохранение перезапишет предыдущее. Рекомендуется не редактировать одну заметку одновременно из разных источников.

## Обработка ошибок

```python
from enotes_api import ENotesAPI

api = ENotesAPI()

try:
    note = api.get_note("invalid_id")
    if note is None:
        print("Заметка не найдена")
except Exception as e:
    print(f"Ошибка: {e}")
```

## Лицензия

Скрипт предоставляется как есть, без гарантий.

