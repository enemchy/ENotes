#!/usr/bin/env python3
"""
ENotes API - Python скрипт для работы с заметками ENotes

Использование:
    python enotes_api.py list                    # Показать все заметки
    python enotes_api.py read <note_id>          # Прочитать заметку
    python enotes_api.py create "Заголовок" "Содержимое"  # Создать заметку
    python enotes_api.py edit <note_id> "Новый заголовок" "Новое содержимое"
    python enotes_api.py delete <note_id>        # Удалить заметку
    python enotes_api.py search "текст"          # Поиск заметок

ВАЖНО: Изменения автоматически синхронизируются с открытым приложением ENotes!
       Приложение отслеживает изменения файла notes.json и обновляет интерфейс в реальном времени.
"""

import json
import os
import sys
import time
import random
import string
from pathlib import Path
from datetime import datetime
from typing import Optional, Dict, List, Any
from html import escape, unescape
from html.parser import HTMLParser
import re


# Путь к файлу заметок
# Для macOS: ~/Library/Application Support/ENotes/notes.json
def get_notes_file_path() -> Path:
    """Получить путь к файлу с заметками"""
    if sys.platform == 'darwin':  # macOS
        app_support = Path.home() / 'Library' / 'Application Support' / 'ENotes'
    elif sys.platform == 'win32':  # Windows
        app_support = Path.home() / 'AppData' / 'Roaming' / 'ENotes'
    else:  # Linux
        app_support = Path.home() / '.config' / 'ENotes'
    
    app_support.mkdir(parents=True, exist_ok=True)
    return app_support / 'notes.json'


class HTMLTextExtractor(HTMLParser):
    """Извлечение текста из HTML"""
    def __init__(self):
        super().__init__()
        self.text = []
        self.skip_tags = {'script', 'style'}
        self.skip = False
    
    def handle_starttag(self, tag, attrs):
        if tag.lower() in self.skip_tags:
            self.skip = True
    
    def handle_endtag(self, tag):
        if tag.lower() in self.skip_tags:
            self.skip = False
        elif tag.lower() in ('p', 'div', 'br'):
            self.text.append('\n')
    
    def handle_data(self, data):
        if not self.skip:
            self.text.append(data)
    
    def get_text(self) -> str:
        return ''.join(self.text).strip()


class ENotesAPI:
    """API для работы с заметками ENotes"""
    
    def __init__(self, notes_file: Optional[Path] = None):
        self.notes_file = notes_file or get_notes_file_path()
        self.notes = self._load_notes()
    
    def _load_notes(self) -> Dict[str, Any]:
        """Загрузить заметки из файла"""
        if not self.notes_file.exists():
            return {"notes": []}
        
        try:
            with open(self.notes_file, 'r', encoding='utf-8') as f:
                return json.load(f)
        except (json.JSONDecodeError, IOError) as e:
            print(f"Ошибка при чтении файла: {e}", file=sys.stderr)
            return {"notes": []}
    
    def _save_notes(self):
        """Сохранить заметки в файл"""
        try:
            with open(self.notes_file, 'w', encoding='utf-8') as f:
                json.dump(self.notes, f, ensure_ascii=False, indent=2)
            return True
        except IOError as e:
            print(f"Ошибка при записи файла: {e}", file=sys.stderr)
            return False
    
    def _generate_id(self, prefix: str = 'note') -> str:
        """Генерировать ID в формате ENotes"""
        timestamp = int(time.time() * 1000)
        random_part = ''.join(random.choices(string.ascii_lowercase + string.digits, k=9))
        return f"{prefix}_{timestamp}_{random_part}"
    
    def _html_to_text(self, html: str) -> str:
        """Конвертировать HTML в обычный текст"""
        if not html:
            return ""
        parser = HTMLTextExtractor()
        parser.feed(html)
        text = parser.get_text()
        # Убираем лишние пробелы и переносы
        text = re.sub(r'\n\s*\n', '\n', text)
        return text.strip()
    
    def _text_to_html(self, text: str) -> str:
        """Конвертировать текст в HTML (для contentEditable)"""
        if not text:
            return ""
        # Разбиваем на строки и оборачиваем каждую в <div> или <p>
        lines = text.split('\n')
        html_lines = []
        for line in lines:
            if line.strip():
                html_lines.append(f"<div>{escape(line)}</div>")
            else:
                html_lines.append("<div><br></div>")
        return ''.join(html_lines)
    
    def list_notes(self, show_deleted: bool = False) -> List[Dict[str, Any]]:
        """Получить список всех заметок"""
        notes = self.notes.get("notes", [])
        if not show_deleted:
            notes = [n for n in notes if not n.get("deletedAt")]
        return notes
    
    def get_note(self, note_id: str) -> Optional[Dict[str, Any]]:
        """Получить заметку по ID"""
        notes = self.notes.get("notes", [])
        for note in notes:
            if note.get("id") == note_id:
                return note
        return None
    
    def create_note(self, title: str, content: str = "", parent_id: Optional[str] = None) -> Dict[str, Any]:
        """Создать новую заметку"""
        now = datetime.now().isoformat()
        new_note = {
            "id": self._generate_id("note"),
            "title": title,
            "content": self._text_to_html(content),
            "parentId": parent_id,
            "createdAt": now,
            "updatedAt": now,
            "deletedAt": None,
            "reminders": []
        }
        
        self.notes.setdefault("notes", []).insert(0, new_note)
        self._save_notes()
        return new_note
    
    def update_note(self, note_id: str, title: Optional[str] = None, 
                   content: Optional[str] = None) -> bool:
        """Обновить заметку"""
        note = self.get_note(note_id)
        if not note:
            return False
        
        if title is not None:
            note["title"] = title
        if content is not None:
            note["content"] = self._text_to_html(content)
        
        note["updatedAt"] = datetime.now().isoformat()
        self._save_notes()
        return True
    
    def delete_note(self, note_id: str, permanent: bool = False) -> bool:
        """Удалить заметку (в корзину или навсегда)"""
        note = self.get_note(note_id)
        if not note:
            return False
        
        if permanent:
            # Удалить навсегда
            notes = self.notes.get("notes", [])
            self.notes["notes"] = [n for n in notes if n.get("id") != note_id]
        else:
            # Переместить в корзину
            note["deletedAt"] = datetime.now().isoformat()
        
        self._save_notes()
        return True
    
    def search_notes(self, query: str, case_sensitive: bool = False) -> List[Dict[str, Any]]:
        """Поиск заметок по тексту"""
        query_lower = query if case_sensitive else query.lower()
        results = []
        
        for note in self.list_notes():
            title = note.get("title", "")
            content_text = self._html_to_text(note.get("content", ""))
            
            if not case_sensitive:
                title = title.lower()
                content_text = content_text.lower()
            
            if query_lower in title or query_lower in content_text:
                results.append(note)
        
        return results
    
    def add_reminder(self, note_id: str, line_index: int, datetime_str: str, 
                    text: str) -> Optional[str]:
        """Добавить напоминание к заметке"""
        note = self.get_note(note_id)
        if not note:
            return None
        
        reminder = {
            "id": self._generate_id("reminder"),
            "lineIndex": line_index,
            "datetime": datetime_str,  # ISO format
            "text": text
        }
        
        note.setdefault("reminders", []).append(reminder)
        note["updatedAt"] = datetime.now().isoformat()
        self._save_notes()
        return reminder["id"]


def format_note(note: Dict[str, Any], show_content: bool = False) -> str:
    """Форматировать заметку для вывода"""
    api = ENotesAPI()
    text_extractor = HTMLTextExtractor()
    
    lines = [f"ID: {note.get('id')}"]
    lines.append(f"Заголовок: {note.get('title', 'Нет заголовка')}")
    
    if note.get('parentId'):
        lines.append(f"Родитель: {note.get('parentId')}")
    
    created = note.get('createdAt', '')
    updated = note.get('updatedAt', '')
    if created:
        lines.append(f"Создано: {created}")
    if updated:
        lines.append(f"Обновлено: {updated}")
    
    if note.get('deletedAt'):
        lines.append(f"Удалено: {note.get('deletedAt')}")
    
    reminders = note.get('reminders', [])
    if reminders:
        lines.append(f"Напоминаний: {len(reminders)}")
    
    if show_content:
        content = note.get('content', '')
        text = api._html_to_text(content)
        if text:
            lines.append(f"\nСодержимое:\n{text}")
        else:
            lines.append("\n(пусто)")
    
    return '\n'.join(lines)


def main():
    """Главная функция CLI"""
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    
    api = ENotesAPI()
    command = sys.argv[1].lower()
    
    try:
        if command == 'list':
            notes = api.list_notes()
            if not notes:
                print("Заметок не найдено")
            else:
                print(f"\nНайдено заметок: {len(notes)}\n")
                for i, note in enumerate(notes, 1):
                    print(f"{i}. {note.get('title', 'Без названия')} (ID: {note.get('id')})")
        
        elif command == 'read':
            if len(sys.argv) < 3:
                print("Использование: python enotes_api.py read <note_id>")
                sys.exit(1)
            
            note_id = sys.argv[2]
            note = api.get_note(note_id)
            if not note:
                print(f"Заметка с ID '{note_id}' не найдена")
                sys.exit(1)
            
            print(format_note(note, show_content=True))
        
        elif command == 'create':
            if len(sys.argv) < 3:
                print("Использование: python enotes_api.py create \"Заголовок\" [\"Содержимое\"]")
                sys.exit(1)
            
            title = sys.argv[2]
            content = sys.argv[3] if len(sys.argv) > 3 else ""
            note = api.create_note(title, content)
            print(f"Заметка создана: {note['id']}")
            print(format_note(note, show_content=True))
        
        elif command == 'edit' or command == 'update':
            if len(sys.argv) < 3:
                print("Использование: python enotes_api.py edit <note_id> [\"Заголовок\"] [\"Содержимое\"]")
                sys.exit(1)
            
            note_id = sys.argv[2]
            title = sys.argv[3] if len(sys.argv) > 3 else None
            content = sys.argv[4] if len(sys.argv) > 4 else None
            
            if not api.update_note(note_id, title, content):
                print(f"Заметка с ID '{note_id}' не найдена")
                sys.exit(1)
            
            print(f"Заметка обновлена: {note_id}")
            note = api.get_note(note_id)
            print(format_note(note, show_content=True))
        
        elif command == 'delete':
            if len(sys.argv) < 3:
                print("Использование: python enotes_api.py delete <note_id> [--permanent]")
                sys.exit(1)
            
            note_id = sys.argv[2]
            permanent = '--permanent' in sys.argv
            
            if not api.delete_note(note_id, permanent=permanent):
                print(f"Заметка с ID '{note_id}' не найдена")
                sys.exit(1)
            
            action = "удалена навсегда" if permanent else "перемещена в корзину"
            print(f"Заметка {action}: {note_id}")
        
        elif command == 'search':
            if len(sys.argv) < 3:
                print("Использование: python enotes_api.py search \"текст\"")
                sys.exit(1)
            
            query = sys.argv[2]
            results = api.search_notes(query)
            
            if not results:
                print(f"По запросу '{query}' ничего не найдено")
            else:
                print(f"\nНайдено заметок: {len(results)}\n")
                for i, note in enumerate(results, 1):
                    print(f"{i}. {note.get('title', 'Без названия')} (ID: {note.get('id')})")
        
        elif command == 'path':
            print(f"Файл заметок: {api.notes_file}")
        
        else:
            print(f"Неизвестная команда: {command}")
            print(__doc__)
            sys.exit(1)
    
    except Exception as e:
        print(f"Ошибка: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)


if __name__ == '__main__':
    main()

