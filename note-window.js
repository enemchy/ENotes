// Глобальные переменные
let noteId = null;
let note = null;
let saveTimeout = null;
let updateInterval = null;

// Элементы DOM
const noteTitleInput = document.getElementById('note-title-input');
const noteUpdatedRelative = document.getElementById('note-updated-relative');
const noteContent = document.getElementById('note-content');

// Элементы для напоминаний
const reminderModal = document.getElementById('reminder-modal');
const reminderPreset = document.getElementById('reminder-preset');
const reminderDaysLabel = document.getElementById('reminder-days-label');
const reminderDaysInput = document.getElementById('reminder-days');
const reminderDateLabel = document.getElementById('reminder-date-label');
const reminderDateInput = document.getElementById('reminder-date');
const reminderTimeLabel = document.getElementById('reminder-time-label');
const reminderTimeInput = document.getElementById('reminder-time');
const reminderSaveBtn = document.getElementById('reminder-save-btn');
const reminderCancelBtn = document.getElementById('reminder-cancel-btn');
const reminderDeleteBtn = document.getElementById('reminder-delete-btn');

let currentReminderLineIndex = null;
let currentReminderId = null;

// Утилиты
function formatDate(date) {
  if (!date) return '';
  const d = new Date(date);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = String(d.getFullYear()).slice(-2);
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${day}.${month}.${year} в ${hours}:${minutes}`;
}

function getRelativeTime(date) {
  if (!date) return '';
  const now = new Date();
  const then = new Date(date);
  const diffMs = now - then;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);
  
  if (diffMins < 1) return 'только что';
  if (diffMins < 60) return `${diffMins} ${diffMins === 1 ? 'минуту' : diffMins < 5 ? 'минуты' : 'минут'} назад`;
  if (diffHours < 24) return `${diffHours} ${diffHours === 1 ? 'час' : diffHours < 5 ? 'часа' : 'часов'} назад`;
  if (diffDays < 7) return `${diffDays} ${diffDays === 1 ? 'день' : diffDays < 5 ? 'дня' : 'дней'} назад`;
  return formatDate(date);
}

function updateRelativeTime() {
  if (note && note.updatedAt) {
    noteUpdatedRelative.textContent = `Updated: ${getRelativeTime(note.updatedAt)}`;
  }
}

function generateId() {
  return 'note_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

async function debouncedSave() {
  if (saveTimeout) clearTimeout(saveTimeout);
  saveTimeout = setTimeout(async () => {
    if (!noteId || !note) return;
    
    const updates = {
      title: noteTitleInput.value.trim() || 'New Note',
      content: noteContent.value,
      updatedAt: new Date().toISOString()
    };
    
    // Сохраняем напоминания, если они есть
    if (note.reminders) {
      updates.reminders = note.reminders;
    }
    
    note = await window.electronAPI.updateNote(noteId, updates);
    updateRelativeTime();
    
    // Обновляем напоминания в main процессе
    if (note.reminders && note.reminders.length > 0) {
      window.electronAPI.scheduleReminder(noteId, note.reminders);
    }
  }, 300);
}

async function loadNote() {
  // Ждем, пока noteId будет установлен
  const waitForNoteId = () => {
    return new Promise((resolve) => {
      if (window.noteId) {
        resolve(window.noteId);
      } else {
        window.addEventListener('noteIdReady', () => {
          resolve(window.noteId);
        }, { once: true });
      }
    });
  };
  
  noteId = await waitForNoteId();
  if (!noteId) {
    console.error('No note ID provided');
    return;
  }
  
  note = await window.electronAPI.getNote(noteId);
  if (note) {
    noteTitleInput.value = note.title || 'New Note';
    noteContent.value = note.content || '';
    updateRelativeTime();
    noteContent.focus();
    
    // Обновляем индикаторы напоминаний
    updateReminderIndicators();
  } else {
    console.error('Note not found:', noteId);
  }
}

// Обработчики событий
noteTitleInput.addEventListener('input', () => {
  debouncedSave();
});

noteContent.addEventListener('input', () => {
  if (!noteId || !note) return;
  
  const newContent = noteContent.value;
  note.content = newContent;
  note.updatedAt = new Date().toISOString();
  
  // Удаляем напоминания для пустых строк
  if (note.reminders && note.reminders.length > 0) {
    const lines = newContent.split('\n');
    const remindersToRemove = [];
    
    note.reminders.forEach(reminder => {
      if (reminder.lineIndex >= 0 && reminder.lineIndex < lines.length) {
        const line = lines[reminder.lineIndex].trim();
        if (!line) {
          // Строка пустая, удаляем напоминание
          remindersToRemove.push(reminder.id);
        }
      }
    });
    
    if (remindersToRemove.length > 0) {
      note.reminders = note.reminders.filter(r => !remindersToRemove.includes(r.id));
      // Обновляем напоминания в main процессе
      window.electronAPI.scheduleReminder(noteId, note.reminders);
    }
  }
  
  debouncedSave();
  
  // Обновляем индикаторы напоминаний
  requestAnimationFrame(() => {
    updateReminderIndicators();
  });
});

// Поддержка списков и перемещения строк
noteContent.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'r') {
    e.preventDefault();
    const lineIndex = getLineIndexFromCursor(noteContent);
    openReminderModal(lineIndex);
  } else if (e.altKey && e.key === 'ArrowUp' && !e.metaKey && !e.ctrlKey) {
    e.preventDefault();
    moveLineUp();
  } else if (e.altKey && e.key === 'ArrowDown' && !e.metaKey && !e.ctrlKey) {
    e.preventDefault();
    moveLineDown();
  } else if (e.key === 'Enter') {
    // Автоматическое создание элемента списка
    const textarea = e.target;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const value = textarea.value;
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    const line = value.substring(lineStart, start);
    
    // Проверка на маркер списка
    const listMatch = line.match(/^(\s*)([-*+]\s|(\d+\.\s))/);
    if (listMatch) {
      e.preventDefault();
      const indent = listMatch[1];
      const marker = listMatch[2];
      const isNumbered = /^\d+\.\s/.test(marker);
      const newMarker = isNumbered ? `${parseInt(marker) + 1}. ` : marker;
      const newLine = '\n' + indent + newMarker;
      const newValue = value.substring(0, start) + newLine + value.substring(end);
      textarea.value = newValue;
      const newPos = start + newLine.length;
      textarea.setSelectionRange(newPos, newPos);
      noteContent.dispatchEvent(new Event('input'));
    }
  }
});

function moveLineUp() {
  if (!noteId || !note) return;
  
  const textarea = noteContent;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const value = textarea.value;
  
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  if (lineStart === 0) return; // Первая строка
  
  // Определяем индексы строк
  const currentLineIndex = value.substring(0, lineStart).split('\n').length - 1;
  const prevLineIndex = currentLineIndex - 1;
  
  const prevLineStart = value.lastIndexOf('\n', lineStart - 2) + 1;
  const currentLineEnd = value.indexOf('\n', start) === -1 ? value.length : value.indexOf('\n', start);
  const currentLine = value.substring(lineStart, currentLineEnd);
  const prevLineEnd = lineStart - 1;
  const prevLine = value.substring(prevLineStart, prevLineEnd);
  
  const newValue = value.substring(0, prevLineStart) + currentLine + '\n' + prevLine + value.substring(currentLineEnd);
  textarea.value = newValue;
  const newPos = prevLineStart + currentLine.length;
  textarea.setSelectionRange(newPos, newPos);
  
  // Обновляем индексы напоминаний
  if (note.reminders) {
    note.reminders.forEach(reminder => {
      if (reminder.lineIndex === currentLineIndex) {
        reminder.lineIndex = prevLineIndex;
      } else if (reminder.lineIndex === prevLineIndex) {
        reminder.lineIndex = currentLineIndex;
      }
    });
    
    note.updatedAt = new Date().toISOString();
    note.content = newValue;
    window.electronAPI.scheduleReminder(noteId, note.reminders);
    debouncedSave();
  }
  
  noteContent.dispatchEvent(new Event('input'));
}

function moveLineDown() {
  if (!noteId || !note) return;
  
  const textarea = noteContent;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const value = textarea.value;
  
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  const currentLineEnd = value.indexOf('\n', start);
  if (currentLineEnd === -1) return; // Последняя строка
  
  // Определяем индексы строк
  const currentLineIndex = value.substring(0, lineStart).split('\n').length - 1;
  const nextLineIndex = currentLineIndex + 1;
  
  const nextLineStart = currentLineEnd + 1;
  const nextLineEnd = value.indexOf('\n', nextLineStart);
  const currentLine = value.substring(lineStart, currentLineEnd);
  const nextLine = value.substring(nextLineStart, nextLineEnd === -1 ? value.length : nextLineEnd);
  
  const newValue = value.substring(0, lineStart) + nextLine + '\n' + currentLine + value.substring(nextLineEnd === -1 ? value.length : nextLineEnd);
  textarea.value = newValue;
  const newPos = lineStart + nextLine.length + 1;
  textarea.setSelectionRange(newPos, newPos);
  
  // Обновляем индексы напоминаний
  if (note.reminders) {
    note.reminders.forEach(reminder => {
      if (reminder.lineIndex === currentLineIndex) {
        reminder.lineIndex = nextLineIndex;
      } else if (reminder.lineIndex === nextLineIndex) {
        reminder.lineIndex = currentLineIndex;
      }
    });
    
    note.updatedAt = new Date().toISOString();
    note.content = newValue;
    window.electronAPI.scheduleReminder(noteId, note.reminders);
    debouncedSave();
  }
  
  noteContent.dispatchEvent(new Event('input'));
}

// Слушаем события перемещения окна
window.electronAPI.onWindowMoved(async () => {
  if (noteId) {
    const bounds = await window.electronAPI.getWindowBounds();
    if (bounds) {
      await window.electronAPI.saveWindowPosition(noteId, bounds);
    }
  }
});

window.electronAPI.onWindowResized(async () => {
  if (noteId) {
    const bounds = await window.electronAPI.getWindowBounds();
    if (bounds) {
      await window.electronAPI.saveWindowPosition(noteId, bounds);
    }
  }
});

// Синхронизация с основным окном
window.electronAPI.onNoteUpdated((noteIdParam, updatedNote) => {
  // Проверяем, что это обновление для нашей заметки
  if (noteIdParam !== noteId && updatedNote && updatedNote.id === noteId) {
    note = updatedNote;
  } else if (noteIdParam === noteId) {
    note = updatedNote;
  } else {
    return; // Не наша заметка
  }
  
  // Предотвращаем потерю фокуса
  const wasFocused = document.activeElement === noteContent || document.activeElement === noteTitleInput;
  const cursorPos = noteContent.selectionStart;
  const titleCursorPos = noteTitleInput.selectionStart;
  
  noteTitleInput.value = note.title || 'New Note';
  noteContent.value = note.content || '';
  updateRelativeTime();
  
  // Обновляем индикаторы напоминаний
  updateReminderIndicators();
  
  // Восстанавливаем фокус и позицию курсора
  if (wasFocused) {
    if (document.activeElement === noteContent) {
      noteContent.focus();
      noteContent.setSelectionRange(Math.min(cursorPos, noteContent.value.length), Math.min(cursorPos, noteContent.value.length));
    } else if (document.activeElement === noteTitleInput) {
      noteTitleInput.focus();
      noteTitleInput.setSelectionRange(Math.min(titleCursorPos, noteTitleInput.value.length), Math.min(titleCursorPos, noteTitleInput.value.length));
    }
  }
});

// ==================== ФУНКЦИИ ДЛЯ РАБОТЫ С НАПОМИНАНИЯМИ ====================

// Получить номер строки из позиции курсора
function getLineIndexFromCursor(textarea) {
  const text = textarea.value;
  const cursorPos = textarea.selectionStart;
  const textBeforeCursor = text.substring(0, cursorPos);
  return textBeforeCursor.split('\n').length - 1;
}

// Создать или обновить напоминание
function createOrUpdateReminder(lineIndex, datetime, reminderId = null) {
  if (!noteId || !note) return;
  
  if (!note.reminders) {
    note.reminders = [];
  }
  
  const text = noteContent.value;
  const lines = text.split('\n');
  const lineText = lines[lineIndex] || '';
  
  if (reminderId) {
    // Обновляем существующее напоминание
    const reminder = note.reminders.find(r => r.id === reminderId);
    if (reminder) {
      reminder.datetime = datetime;
      reminder.text = lineText;
      reminder.lineIndex = lineIndex;
    }
  } else {
    // Создаем новое напоминание
    const reminder = {
      id: generateId(),
      lineIndex: lineIndex,
      datetime: datetime,
      text: lineText
    };
    note.reminders.push(reminder);
  }
  
  note.updatedAt = new Date().toISOString();
  debouncedSave();
  updateReminderIndicators();
  
  // Отправляем напоминание в main процесс для планирования
  window.electronAPI.scheduleReminder(noteId, note.reminders);
}

// Удалить напоминание
function deleteReminder(reminderId) {
  if (!noteId || !note || !note.reminders) return;
  
  note.reminders = note.reminders.filter(r => r.id !== reminderId);
  note.updatedAt = new Date().toISOString();
  debouncedSave();
  updateReminderIndicators();
  
  // Обновляем напоминания в main процессе
  window.electronAPI.scheduleReminder(noteId, note.reminders);
}

// Вычислить следующий понедельник
function getNextMonday() {
  const today = new Date();
  const dayOfWeek = today.getDay(); // 0 = воскресенье, 1 = понедельник, ...
  const daysUntilMonday = dayOfWeek === 0 ? 1 : (8 - dayOfWeek);
  const nextMonday = new Date(today);
  nextMonday.setDate(today.getDate() + daysUntilMonday);
  nextMonday.setHours(9, 0, 0, 0);
  return nextMonday;
}

// Обновить видимость полей в зависимости от выбранного пресета
function updateReminderFields() {
  const preset = reminderPreset.value;
  
  // Скрываем все дополнительные поля
  reminderDaysLabel.style.display = 'none';
  reminderDateLabel.style.display = 'none';
  reminderTimeLabel.style.display = 'none';
  
  // Показываем нужные поля в зависимости от выбора
  if (preset === 'custom-days') {
    reminderDaysLabel.style.display = 'flex';
  } else if (preset === 'custom') {
    reminderDateLabel.style.display = 'flex';
    reminderTimeLabel.style.display = 'flex';
  }
}

// Открыть модальное окно для создания/редактирования напоминания
function openReminderModal(lineIndex, reminderId = null) {
  currentReminderLineIndex = lineIndex;
  currentReminderId = reminderId;
  
  // Сбрасываем форму
  reminderPreset.value = 'tomorrow';
  updateReminderFields();
  
  if (reminderId && note && note.reminders) {
    const reminder = note.reminders.find(r => r.id === reminderId);
    if (reminder) {
      // При редактировании используем кастомную дату/время
      const datetime = new Date(reminder.datetime);
      reminderPreset.value = 'custom';
      reminderDateInput.value = datetime.toISOString().split('T')[0];
      reminderTimeInput.value = datetime.toTimeString().slice(0, 5);
      reminderDeleteBtn.style.display = 'block';
      reminderModal.querySelector('h3').textContent = 'Редактировать напоминание';
      updateReminderFields();
    }
  } else {
    // Устанавливаем значения по умолчанию (завтра в 9:00)
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(9, 0, 0, 0);
    reminderDateInput.value = tomorrow.toISOString().split('T')[0];
    reminderTimeInput.value = '09:00';
    reminderDaysInput.value = '1';
    reminderDeleteBtn.style.display = 'none';
    reminderModal.querySelector('h3').textContent = 'Создать напоминание';
  }
  
  reminderModal.style.display = 'flex';
  reminderPreset.focus();
}

// Закрыть модальное окно
function closeReminderModal() {
  reminderModal.style.display = 'none';
  currentReminderLineIndex = null;
  currentReminderId = null;
}

// Сохранить напоминание из модального окна
function saveReminderFromModal() {
  if (currentReminderLineIndex === null) return;
  
  const preset = reminderPreset.value;
  let datetime;
  
  const now = new Date();
  const defaultTime = '09:00';
  
  switch (preset) {
    case 'tomorrow':
      datetime = new Date(now);
      datetime.setDate(now.getDate() + 1);
      datetime.setHours(9, 0, 0, 0);
      break;
      
    case 'day-after-tomorrow':
      datetime = new Date(now);
      datetime.setDate(now.getDate() + 2);
      datetime.setHours(9, 0, 0, 0);
      break;
      
    case 'next-monday':
      datetime = getNextMonday();
      break;
      
    case 'next-week':
      datetime = new Date(now);
      datetime.setDate(now.getDate() + 7);
      datetime.setHours(9, 0, 0, 0);
      break;
      
    case 'custom-days':
      const days = parseInt(reminderDaysInput.value) || 1;
      if (days < 1) {
        alert('Количество дней должно быть больше 0');
        return;
      }
      datetime = new Date(now);
      datetime.setDate(now.getDate() + days);
      datetime.setHours(9, 0, 0, 0);
      break;
      
    case 'custom':
      const date = reminderDateInput.value;
      const time = reminderTimeInput.value || defaultTime;
      
      if (!date) {
        alert('Пожалуйста, укажите дату');
        return;
      }
      
      datetime = new Date(`${date}T${time}`);
      if (isNaN(datetime.getTime())) {
        alert('Некорректная дата или время');
        return;
      }
      break;
      
    default:
      alert('Неизвестный вариант');
      return;
  }
  
  createOrUpdateReminder(currentReminderLineIndex, datetime.toISOString(), currentReminderId);
  closeReminderModal();
}

// Обновить индикаторы напоминаний в редакторе
function updateReminderIndicators() {
  clearReminderIndicators();
  
  if (!noteId || !note) return;
  
  if (!note.reminders || note.reminders.length === 0) return;
  
  const container = document.querySelector('.note-editor-container');
  const textarea = noteContent;
  const text = textarea.value;
  const lines = text.split('\n');
  
  // Получаем стили textarea
  const style = getComputedStyle(textarea);
  const lineHeight = parseFloat(style.lineHeight) || 24;
  const paddingTop = parseFloat(style.paddingTop) || 24;
  const paddingLeft = parseFloat(style.paddingLeft) || 24;
  const fontSize = parseFloat(style.fontSize) || 15;
  const fontFamily = style.fontFamily;
  
  // Создаем временный элемент для измерения текста
  const measureDiv = document.createElement('div');
  measureDiv.style.cssText = `
    position: absolute;
    visibility: hidden;
    white-space: pre;
    font-family: ${fontFamily};
    font-size: ${fontSize}px;
    padding: 0;
    margin: 0;
  `;
  document.body.appendChild(measureDiv);
  
  // Добавляем интерактивные элементы для клика
  note.reminders.forEach(reminder => {
    const lineIndex = reminder.lineIndex;
    if (lineIndex >= 0 && lineIndex < lines.length) {
      const line = lines[lineIndex];
      
      // Измеряем ширину строки
      measureDiv.textContent = line;
      const lineWidth = measureDiv.offsetWidth;
      
      const indicator = document.createElement('span');
      indicator.className = 'reminder-indicator-clickable';
      
      const datetime = new Date(reminder.datetime);
      const dateStr = datetime.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
      const timeStr = datetime.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
      indicator.textContent = `⏰ ${dateStr} ${timeStr}`;
      
      indicator.style.cssText = `
        position: absolute;
        pointer-events: auto;
        cursor: pointer;
        background: #FFD700;
        color: #333;
        padding: 2px 6px;
        border-radius: 4px;
        font-size: 11px;
        font-weight: 500;
        margin-left: 4px;
        white-space: nowrap;
        z-index: 10;
      `;
      
      // Вычисляем позицию
      const x = paddingLeft + lineWidth + 4;
      const y = paddingTop + (lineIndex * lineHeight) + (lineHeight - fontSize) / 2 - 2;
      
      indicator.style.left = `${x}px`;
      indicator.style.top = `${y}px`;
      
      indicator.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        openReminderModal(lineIndex, reminder.id);
      });
      
      container.appendChild(indicator);
    }
  });
  
  document.body.removeChild(measureDiv);
}

// Очистить индикаторы напоминаний
function clearReminderIndicators() {
  const container = document.querySelector('.note-editor-container');
  if (container) {
    const indicators = container.querySelectorAll('.reminder-indicator-clickable');
    indicators.forEach(ind => ind.remove());
  }
}

// Обработчики событий для напоминаний
reminderPreset.addEventListener('change', updateReminderFields);
reminderSaveBtn.addEventListener('click', saveReminderFromModal);
reminderCancelBtn.addEventListener('click', closeReminderModal);
reminderDeleteBtn.addEventListener('click', () => {
  if (currentReminderId) {
    deleteReminder(currentReminderId);
    closeReminderModal();
  }
});

// Закрытие модального окна при клике вне его
reminderModal.addEventListener('click', (e) => {
  if (e.target === reminderModal) {
    closeReminderModal();
  }
});

// Обработка Escape для закрытия модального окна и Enter для сохранения
document.addEventListener('keydown', (e) => {
  if (reminderModal.style.display === 'flex') {
    if (e.key === 'Escape') {
      closeReminderModal();
    } else if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      // Сохраняем напоминание при нажатии Enter
      e.preventDefault();
      saveReminderFromModal();
    }
  }
});

// Обработка контекстного меню для создания напоминания
noteContent.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  const lineIndex = getLineIndexFromCursor(noteContent);
  openReminderModal(lineIndex);
});

// Обновление индикаторов при скролле и изменении размера
noteContent.addEventListener('scroll', () => {
  updateReminderIndicators();
});

window.addEventListener('resize', () => {
  updateReminderIndicators();
});

// Обновление индикаторов при изменении размера окна
window.electronAPI.onWindowResized(() => {
  setTimeout(() => updateReminderIndicators(), 100);
});

// Обновление относительного времени каждую минуту
updateInterval = setInterval(updateRelativeTime, 60000);

// Инициализация
loadNote();

