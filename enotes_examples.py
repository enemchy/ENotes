#!/usr/bin/env python3
"""
Примеры использования ENotes API
"""

from enotes_api import ENotesAPI
from datetime import datetime, timedelta


def example_basic_usage():
    """Базовые примеры работы с заметками"""
    api = ENotesAPI()
    
    # 1. Создать новую заметку
    print("=== Создание заметки ===")
    note = api.create_note(
        title="Моя первая заметка из Python",
        content="Это содержимое заметки\nС новой строкой"
    )
    print(f"Создана заметка: {note['id']}")
    print()
    
    # 2. Прочитать заметку
    print("=== Чтение заметки ===")
    note_id = note['id']
    note = api.get_note(note_id)
    if note:
        print(f"Заголовок: {note['title']}")
        print(f"Содержимое (HTML): {note['content']}")
        print(f"Содержимое (текст): {api._html_to_text(note['content'])}")
    print()
    
    # 3. Обновить заметку
    print("=== Обновление заметки ===")
    api.update_note(
        note_id,
        title="Обновленный заголовок",
        content="Новое содержимое\nЕще одна строка"
    )
    print(f"Заметка обновлена: {note_id}")
    print()
    
    # 4. Поиск заметок
    print("=== Поиск заметок ===")
    results = api.search_notes("Python")
    print(f"Найдено заметок: {len(results)}")
    for result in results:
        print(f"  - {result['title']}")
    print()
    
    # 5. Список всех заметок
    print("=== Список всех заметок ===")
    notes = api.list_notes()
    print(f"Всего заметок: {len(notes)}")
    for n in notes[:5]:  # Показать первые 5
        print(f"  - {n['title']} ({n['id']})")
    print()


def example_reminders():
    """Примеры работы с напоминаниями"""
    api = ENotesAPI()
    
    # Создать заметку
    note = api.create_note(
        title="Заметка с напоминанием",
        content="Первая строка\nВторая строка\nТретья строка"
    )
    note_id = note['id']
    
    # Добавить напоминание на вторую строку (индекс 1)
    future_date = datetime.now() + timedelta(days=1)
    reminder_id = api.add_reminder(
        note_id=note_id,
        line_index=1,
        datetime_str=future_date.isoformat(),
        text="Вторая строка"
    )
    
    print(f"Добавлено напоминание: {reminder_id}")
    
    # Проверить напоминания
    note = api.get_note(note_id)
    reminders = note.get('reminders', [])
    print(f"Напоминаний в заметке: {len(reminders)}")
    for rem in reminders:
        print(f"  - Строка {rem['lineIndex']}: {rem['text']} ({rem['datetime']})")


def example_batch_operations():
    """Примеры пакетных операций"""
    api = ENotesAPI()
    
    # Создать несколько заметок
    print("=== Создание нескольких заметок ===")
    for i in range(3):
        note = api.create_note(
            title=f"Заметка #{i+1}",
            content=f"Содержимое заметки номер {i+1}"
        )
        print(f"Создана: {note['id']}")
    print()
    
    # Найти все заметки с определенным словом
    print("=== Поиск по слову 'заметка' ===")
    results = api.search_notes("заметка")
    print(f"Найдено: {len(results)}")
    for r in results:
        print(f"  - {r['title']}")
    print()


def example_import_from_text():
    """Пример импорта заметок из текстового файла"""
    api = ENotesAPI()
    
    # Имитация текстового файла
    text_content = """
Заметка 1
Это первая заметка с несколькими строками.
Вторая строка.
Третья строка.

Заметка 2
Это вторая заметка.
Еще текст.
"""
    
    # Разбить на заметки (по пустым строкам)
    blocks = text_content.strip().split('\n\n')
    
    for block in blocks:
        lines = block.strip().split('\n')
        if len(lines) > 0:
            title = lines[0]
            content = '\n'.join(lines[1:]) if len(lines) > 1 else ""
            note = api.create_note(title, content)
            print(f"Импортирована: {note['title']}")


if __name__ == '__main__':
    print("Примеры использования ENotes API\n")
    print("=" * 50)
    
    example_basic_usage()
    
    print("=" * 50)
    example_reminders()
    
    print("=" * 50)
    example_batch_operations()
    
    print("=" * 50)
    example_import_from_text()

