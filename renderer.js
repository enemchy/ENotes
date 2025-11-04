// Глобальные переменные
let notes = [];
let selectedNoteId = null;
let editingNoteId = null;
let isTrashMode = false;
let searchQuery = '';
let collapsedNotes = new Set();
let openNoteWindows = new Set();
let saveTimeout = null;

// Элементы DOM
const searchInput = document.getElementById('search-input');
const notesList = document.getElementById('notes-list');
const noteTitleDisplay = document.getElementById('note-title-display');
const noteUpdated = document.getElementById('note-updated');
const noteContent = document.getElementById('note-content');
const newNoteBtn = document.getElementById('new-note-btn');
const toggleTrashBtn = document.getElementById('toggle-trash-btn');
const clearTrashBtn = document.getElementById('clear-trash-btn');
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
function generateId() {
  return 'note_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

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

function formatDateShort(date) {
  if (!date) return '';
  const d = new Date(date);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = String(d.getFullYear()).slice(-2);
  return `${day}.${month}.${year}`;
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

function extractTitleFromContent(content) {
  if (!content) return 'New Note';
  const firstLine = content.trim().split('\n')[0];
  if (firstLine.length > 50) {
    return firstLine.substring(0, 50) + '...';
  }
  return firstLine || 'New Note';
}

// Работа с заметками
async function loadNotes() {
  const data = await window.electronAPI.loadNotes();
  notes = data.notes || [];
  
  // Инициализируем напоминания для всех заметок
  notes.forEach(note => {
    if (!note.reminders) {
      note.reminders = [];
    }
    // Планируем напоминания для этой заметки
    if (note.reminders.length > 0) {
      window.electronAPI.scheduleReminder(note.id, note.reminders);
    }
  });
  
  renderNotes();
  
  // Автоматически выбираем последнюю измененную заметку
  if (notes.length > 0 && !isTrashMode) {
    const activeNotes = notes.filter(n => n.deletedAt === null);
    if (activeNotes.length > 0) {
      // Находим заметку с самой поздней датой обновления
      const lastUpdatedNote = activeNotes.reduce((latest, note) => {
        const latestDate = new Date(latest.updatedAt || latest.createdAt);
        const noteDate = new Date(note.updatedAt || note.createdAt);
        return noteDate > latestDate ? note : latest;
      });
      
      // Выбираем эту заметку и устанавливаем фокус
      setTimeout(() => {
        selectNote(lastUpdatedNote.id);
        notesList.focus();
      }, 100);
    }
  }
}

async function saveNotes() {
  await window.electronAPI.saveNotes(notes);
}

function debouncedSave() {
  if (saveTimeout) clearTimeout(saveTimeout);
  saveTimeout = setTimeout(() => {
    saveNotes();
  }, 300);
}

function createNote(parentId = null) {
  const newNote = {
    id: generateId(),
    title: formatDateShort(new Date()),
    content: '',
    parentId: parentId,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    deletedAt: null,
    reminders: [] // Массив напоминаний: [{ id, lineIndex, datetime, text }]
  };
  
  if (parentId) {
    // Вставляем после родителя и всех его дочерних
    const parentIndex = notes.findIndex(n => n.id === parentId);
    if (parentIndex !== -1) {
      let insertIndex = parentIndex + 1;
      while (insertIndex < notes.length && notes[insertIndex].parentId === parentId) {
        insertIndex++;
      }
      notes.splice(insertIndex, 0, newNote);
    } else {
      notes.push(newNote);
    }
  } else {
    // Корневая заметка - в начало
    notes.unshift(newNote);
  }
  
  debouncedSave();
  renderNotes();
  selectNote(newNote.id);
  noteContent.focus();
}

async function deleteNote(noteId) {
  const deleteRecursive = (id) => {
    const note = notes.find(n => n.id === id);
    if (note) {
      note.deletedAt = new Date().toISOString();
      const children = notes.filter(n => n.parentId === id);
      children.forEach(child => deleteRecursive(child.id));
    }
  };
  
  // Закрываем отдельное окно заметки, если оно открыто
  if (openNoteWindows.has(noteId)) {
    await window.electronAPI.closeNoteWindow(noteId);
    openNoteWindows.delete(noteId);
  }
  
  // Рекурсивно закрываем окна всех дочерних заметок
  const closeChildrenWindows = async (id) => {
    const children = notes.filter(n => n.parentId === id);
    for (const child of children) {
      if (openNoteWindows.has(child.id)) {
        await window.electronAPI.closeNoteWindow(child.id);
        openNoteWindows.delete(child.id);
      }
      await closeChildrenWindows(child.id);
    }
  };
  await closeChildrenWindows(noteId);
  
  deleteRecursive(noteId);
  debouncedSave();
  renderNotes();
  if (selectedNoteId === noteId) {
    selectedNoteId = null;
    renderNoteContent();
  }
}

function restoreNote(noteId) {
  const restoreRecursive = (id) => {
    const note = notes.find(n => n.id === id);
    if (note) {
      note.deletedAt = null;
      const children = notes.filter(n => n.parentId === id);
      children.forEach(child => restoreRecursive(child.id));
    }
  };
  
  restoreRecursive(noteId);
  debouncedSave();
  renderNotes();
}

function deleteNotePermanently(noteId) {
  const deleteRecursive = (id) => {
    notes = notes.filter(n => n.id !== id);
    const children = notes.filter(n => n.parentId === id);
    children.forEach(child => deleteRecursive(child.id));
  };
  
  deleteRecursive(noteId);
  debouncedSave();
  renderNotes();
  if (selectedNoteId === noteId) {
    selectedNoteId = null;
    renderNoteContent();
  }
}

function clearAllTrash() {
  if (!confirm('Вы уверены, что хотите удалить все заметки из корзины навсегда? Это действие нельзя отменить.')) {
    return;
  }
  
  // Удаляем все заметки с deletedAt != null
  notes = notes.filter(n => n.deletedAt === null);
  
  debouncedSave();
  renderNotes();
  selectedNoteId = null;
  renderNoteContent();
}

// Фильтрация и сортировка заметок
function getFilteredNotes() {
  let filtered = notes.filter(note => {
    if (isTrashMode) {
      return note.deletedAt !== null;
    } else {
      return note.deletedAt === null;
    }
  });
  
  if (searchQuery) {
    const query = searchQuery.toLowerCase();
    filtered = filtered.filter(note => {
      const titleMatch = note.title.toLowerCase().includes(query);
      const contentMatch = note.content.toLowerCase().includes(query);
      return titleMatch || contentMatch;
    });
    // В режиме поиска показываем плоский список
    return filtered;
  }
  
  // Обычный режим - иерархическая структура
  return filtered;
}

function getSortedNotes(filtered) {
  if (searchQuery || isTrashMode) {
    // Плоский список, сортировка по дате обновления/удаления
    return filtered.sort((a, b) => {
      const dateA = isTrashMode ? new Date(a.deletedAt) : new Date(a.updatedAt);
      const dateB = isTrashMode ? new Date(b.deletedAt) : new Date(b.updatedAt);
      return dateB - dateA;
    });
  }
  
  // Иерархическая структура
  const rootNotes = filtered.filter(n => n.parentId === null);
  const result = [];
  
  const addNoteAndChildren = (note) => {
    result.push(note);
    if (!collapsedNotes.has(note.id)) {
      const children = filtered.filter(n => n.parentId === note.id);
      children.forEach(child => addNoteAndChildren(child));
    }
  };
  
  rootNotes.forEach(root => addNoteAndChildren(root));
  return result;
}

// Рендеринг
function renderNotes() {
  const filtered = getFilteredNotes();
  const sorted = getSortedNotes(filtered);
  
  notesList.innerHTML = '';
  
  if (sorted.length === 0) {
    notesList.innerHTML = '<div class="empty-state">Нет заметок</div>';
    return;
  }
  
  sorted.forEach(note => {
    const noteItem = createNoteItem(note, filtered);
    notesList.appendChild(noteItem);
  });
  
  // Устанавливаем фокус на выбранную заметку
  if (selectedNoteId) {
    const selectedItem = notesList.querySelector(`[data-note-id="${selectedNoteId}"]`);
    if (selectedItem) {
      selectedItem.classList.add('selected');
      selectedItem.scrollIntoView({ block: 'nearest' });
    }
  }
}

function createNoteItem(note, allNotes) {
  const item = document.createElement('div');
  item.className = 'note-item';
  item.dataset.noteId = note.id;
  if (note.deletedAt) item.classList.add('deleted');
  
  const level = getNoteLevel(note, allNotes);
  const hasChildren = allNotes.some(n => n.parentId === note.id);
  
  item.innerHTML = `
    <div class="note-item-content">
      ${level > 0 ? `<div class="note-item-indent" style="width: ${level * 20}px"></div>` : ''}
      ${hasChildren ? `<div class="note-item-collapse">${collapsedNotes.has(note.id) ? '▶' : '▼'}</div>` : '<div style="width: 16px"></div>'}
      <div class="note-item-title">${escapeHtml(note.title || 'New Note')}</div>
      <div class="note-item-actions">
        ${!isTrashMode ? `
          ${openNoteWindows.has(note.id) ? '<div class="note-item-action" title="Открыто в отдельном окне">🔒</div>' : ''}
          <div class="note-item-action" data-action="new-window" title="Открыть в новом окне">📄</div>
          <div class="note-item-action" data-action="add-child" title="Добавить дочернюю заметку">+</div>
          <div class="note-item-action" data-action="delete" title="Удалить">🗑</div>
        ` : `
          <div class="note-item-action" data-action="restore" title="Восстановить">↩</div>
          <div class="note-item-action" data-action="delete-permanent" title="Удалить навсегда">🗑</div>
        `}
      </div>
    </div>
  `;
  
  // Обработчики событий
  item.addEventListener('click', (e) => {
    if (e.target.closest('.note-item-action')) return;
    if (e.target.closest('.note-item-collapse')) {
      toggleCollapse(note.id);
      return;
    }
    selectNote(note.id);
  });
  
  item.querySelector('.note-item-collapse')?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleCollapse(note.id);
  });
  
  item.querySelector('[data-action="new-window"]')?.addEventListener('click', (e) => {
    e.stopPropagation();
    openNoteWindow(note.id);
  });
  
  item.querySelector('[data-action="add-child"]')?.addEventListener('click', (e) => {
    e.stopPropagation();
    createNote(note.id);
  });
  
  item.querySelector('[data-action="delete"]')?.addEventListener('click', async (e) => {
    e.stopPropagation();
    await deleteNote(note.id);
  });
  
  item.querySelector('[data-action="restore"]')?.addEventListener('click', (e) => {
    e.stopPropagation();
    restoreNote(note.id);
  });
  
  item.querySelector('[data-action="delete-permanent"]')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (confirm('Удалить заметку навсегда?')) {
      deleteNotePermanently(note.id);
    }
  });
  
  // Двойной клик для редактирования заголовка
  const titleEl = item.querySelector('.note-item-title');
  // Одиночный клик на название - выбирает заметку (клик на item обработает)
  // Двойной клик - редактирует название
  titleEl.addEventListener('dblclick', (e) => {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    startEditingTitle(note.id, titleEl);
  });
  
  // Одиночный клик на название не блокируем - пусть срабатывает клик на item
  
  // Drag and Drop (только если не в режиме поиска)
  if (!searchQuery) {
    item.draggable = true;
    item.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', note.id);
      item.classList.add('dragging');
    });
    
    item.addEventListener('dragend', (e) => {
      item.classList.remove('dragging');
    });
    
    item.addEventListener('dragover', (e) => {
      e.preventDefault();
      const rect = item.getBoundingClientRect();
      const dropY = e.clientY;
      const itemCenter = rect.top + rect.height / 2;
      
      // Визуальная индикация: верхняя половина = между, нижняя = внутрь
      item.classList.remove('drag-over', 'drag-over-between', 'drag-over-inside');
      if (dropY < itemCenter) {
        item.classList.add('drag-over', 'drag-over-between');
      } else {
        item.classList.add('drag-over', 'drag-over-inside');
      }
    });
    
    item.addEventListener('dragleave', (e) => {
      item.classList.remove('drag-over', 'drag-over-between', 'drag-over-inside');
    });
    
    item.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      item.classList.remove('drag-over', 'drag-over-between', 'drag-over-inside');
      const draggedNoteId = e.dataTransfer.getData('text/plain');
      
      // Определяем, вставляем ли после или как дочернюю
      const rect = item.getBoundingClientRect();
      const dropY = e.clientY;
      const itemCenter = rect.top + rect.height / 2;
      
      // Если drop в верхней половине - вставляем после текущей заметки
      // Если в нижней половине - делаем дочерней
      if (dropY < itemCenter) {
        // Вставляем после текущей заметки
        handleDrop(draggedNoteId, note.id, true);
      } else {
        // Делаем дочерней
        handleDrop(draggedNoteId, note.id, false);
      }
    });
  }
  
  return item;
}

function handleDrop(draggedNoteId, targetNoteId, insertAfter = false) {
  if (draggedNoteId === targetNoteId) return;
  
  const draggedNote = notes.find(n => n.id === draggedNoteId);
  if (!draggedNote) return;
  
  // Проверка на циклические зависимости
  let checkId = targetNoteId;
  while (checkId) {
    if (checkId === draggedNoteId) return; // Циклическая зависимость
    const checkNote = notes.find(n => n.id === checkId);
    checkId = checkNote?.parentId;
  }
  
  const targetNote = notes.find(n => n.id === targetNoteId);
  if (!targetNote) return;
  
  // Получаем все заметки для перемещения (сама заметка + все дочерние)
  const noteAndChildren = [draggedNote, ...getAllDescendants(draggedNoteId)];
  const allIds = new Set(noteAndChildren.map(n => n.id));
  
  // Удаляем из текущей позиции
  const noteIndex = notes.findIndex(n => n.id === draggedNoteId);
  if (noteIndex === -1) return;
  
  const toRemove = [];
  for (let i = noteIndex; i < notes.length; i++) {
    if (allIds.has(notes[i].id)) {
      toRemove.push(i);
    } else {
      break;
    }
  }
  
  const removed = toRemove.reverse().map(i => notes.splice(i, 1)[0]);
  
  // Находим целевую позицию
  const targetIndex = notes.findIndex(n => n.id === targetNoteId);
  if (targetIndex === -1) return;
  
  let insertIndex = targetIndex + 1;
  
  if (insertAfter) {
    // Вставляем после цели и всех её дочерних
    while (insertIndex < notes.length) {
      const checkNote = notes[insertIndex];
      if (checkNote.parentId === targetNoteId) {
        insertIndex++;
      } else {
        break;
      }
    }
    // Сохраняем parentId целевой заметки
    removed.forEach(n => {
      if (n.id === draggedNoteId) {
        n.parentId = targetNote.parentId;
      }
    });
  } else {
    // Вставляем как дочернюю для цели
    removed.forEach(n => {
      if (n.id === draggedNoteId) {
        n.parentId = targetNoteId;
      }
    });
  }
  
  // Вставляем все удаленные заметки
  removed.forEach(n => {
    notes.splice(insertIndex, 0, n);
    insertIndex++;
  });
  
  debouncedSave();
  renderNotes();
  selectNote(draggedNoteId);
}

function getNoteLevel(note, allNotes) {
  let level = 0;
  let current = note;
  while (current.parentId) {
    level++;
    current = allNotes.find(n => n.id === current.parentId);
    if (!current) break;
  }
  return level;
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function toggleCollapse(noteId) {
  if (collapsedNotes.has(noteId)) {
    collapsedNotes.delete(noteId);
  } else {
    collapsedNotes.add(noteId);
  }
  renderNotes();
}

function selectNote(noteId) {
  selectedNoteId = noteId;
  renderNotes();
  renderNoteContent();
}

function renderNoteContent() {
  const note = notes.find(n => n.id === selectedNoteId);
  if (note) {
    noteTitleDisplay.value = note.title || 'New Note';
    noteUpdated.textContent = formatDate(note.updatedAt);
    noteContent.value = note.content || '';
    // Обновляем индикаторы напоминаний
    updateReminderIndicators();
  } else {
    noteTitleDisplay.value = 'New Note';
    noteUpdated.textContent = '';
    noteContent.value = '';
    clearReminderIndicators();
  }
}

function startEditingTitle(noteId, titleEl) {
  editingNoteId = noteId;
  const note = notes.find(n => n.id === noteId);
  if (!note) return;
  
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'note-item-title editing';
  input.value = note.title || '';
  titleEl.replaceWith(input);
  input.focus();
  input.select();
  
  const finishEditing = () => {
    const newTitle = input.value.trim() || 'New Note';
    updateNoteTitle(noteId, newTitle);
    const newTitleEl = document.createElement('div');
    newTitleEl.className = 'note-item-title';
    newTitleEl.textContent = newTitle;
    input.replaceWith(newTitleEl);
    editingNoteId = null;
    
    // Восстанавливаем фокус на заметке
    setTimeout(() => {
      const noteItem = notesList.querySelector(`[data-note-id="${noteId}"]`);
      if (noteItem) {
        notesList.focus();
        selectNote(noteId);
      }
    }, 0);
  };
  
  input.addEventListener('blur', finishEditing);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      finishEditing();
      // Оставляем фокус на заметке в боковом меню
      setTimeout(() => {
        const noteItem = notesList.querySelector(`[data-note-id="${noteId}"]`);
        if (noteItem) {
          notesList.focus();
          selectNote(noteId);
        }
      }, 0);
    } else if (e.key === 'Escape') {
      const newTitleEl = document.createElement('div');
      newTitleEl.className = 'note-item-title';
      newTitleEl.textContent = note.title || 'New Note';
      input.replaceWith(newTitleEl);
      editingNoteId = null;
      // Оставляем фокус на заметке
      setTimeout(() => {
        notesList.focus();
        selectNote(noteId);
      }, 0);
    }
  });
}

function updateNoteTitle(noteId, title) {
  const note = notes.find(n => n.id === noteId);
  if (note) {
    note.title = title;
    note.updatedAt = new Date().toISOString();
    debouncedSave();
    renderNoteContent();
    renderNotes();
  }
}

// Обновление заголовка заметки
noteTitleDisplay.addEventListener('input', () => {
  if (!selectedNoteId) return;
  
  const note = notes.find(n => n.id === selectedNoteId);
  if (note) {
    note.title = noteTitleDisplay.value.trim() || 'New Note';
    note.updatedAt = new Date().toISOString();
    debouncedSave();
    renderNoteContent();
    renderNotes();
  }
});

noteTitleDisplay.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    // Перемещаем фокус в текст заметки
    noteContent.focus();
  }
});

// Обновление содержимого заметки
noteContent.addEventListener('input', () => {
  if (!selectedNoteId) return;
  
  const note = notes.find(n => n.id === selectedNoteId);
  if (note) {
    const newContent = noteContent.value;
    const oldContent = note.content || '';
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
        window.electronAPI.scheduleReminder(selectedNoteId, note.reminders);
      }
    }
    
    // Автоматическое извлечение заголовка
    // Если заметка называется по текущей дате, добавляем первую непустую строку
    const currentDateTitle = formatDateShort(new Date(note.createdAt));
    if (note.title === currentDateTitle || !note.title || note.title === 'New Note') {
      const firstLine = note.content.trim().split('\n').find(line => line.trim());
      if (firstLine && firstLine.trim()) {
        const extractedTitle = firstLine.trim().substring(0, 50);
        if (extractedTitle) {
          if (note.title === currentDateTitle) {
            note.title = currentDateTitle + ' ' + extractedTitle;
          } else {
            note.title = extractedTitle;
          }
        }
      }
    }
    
    debouncedSave();
    renderNoteContent();
    renderNotes();
  }
});

// Поиск
searchInput.addEventListener('input', (e) => {
  searchQuery = e.target.value.toLowerCase();
  renderNotes();
});

// Кнопки
newNoteBtn.addEventListener('click', () => {
  createNote();
});

toggleTrashBtn.addEventListener('click', () => {
  isTrashMode = !isTrashMode;
  toggleTrashBtn.textContent = isTrashMode ? 'Notes' : 'Trash';
  clearTrashBtn.style.display = isTrashMode ? 'block' : 'none';
  newNoteBtn.style.display = isTrashMode ? 'none' : 'block';
  selectedNoteId = null;
  renderNoteContent();
  renderNotes();
});

clearTrashBtn.addEventListener('click', () => {
  clearAllTrash();
});

// Открытие заметки в новом окне
async function openNoteWindow(noteId) {
  await window.electronAPI.createNoteWindow(noteId);
  openNoteWindows.add(noteId);
  renderNotes();
}

// Клавиатурные сокращения
notesList.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  
  const selectedItem = notesList.querySelector('.note-item.selected');
  if (!selectedItem && e.key !== 'n' && e.key !== 'f') return;
  
  const selectedId = selectedItem?.dataset.noteId;
  
  switch (e.key) {
    case 'ArrowUp':
      e.preventDefault();
      if (e.metaKey || e.ctrlKey) {
        moveNoteUp(selectedId);
      } else {
        navigateNotes(-1);
      }
      break;
    case 'ArrowDown':
      e.preventDefault();
      if (e.metaKey || e.ctrlKey) {
        moveNoteDown(selectedId);
      } else {
        navigateNotes(1);
      }
      break;
    case 'ArrowLeft':
      e.preventDefault();
      if (e.metaKey || e.ctrlKey) {
        decreaseLevel(selectedId);
      } else {
        if (selectedId) toggleCollapse(selectedId);
      }
      break;
    case 'ArrowRight':
      e.preventDefault();
      if (e.metaKey || e.ctrlKey) {
        increaseLevel(selectedId);
      } else {
        if (selectedId) toggleCollapse(selectedId);
      }
      break;
    case 'Enter':
      e.preventDefault();
      if (selectedId) {
        const noteItem = notesList.querySelector(`[data-note-id="${selectedId}"]`);
        const titleEl = noteItem?.querySelector('.note-item-title');
        if (titleEl) startEditingTitle(selectedId, titleEl);
      }
      break;
    case 'Tab':
      e.preventDefault();
      noteContent.focus();
      break;
    case 'Backspace':
      if (e.metaKey || e.ctrlKey) {
        e.preventDefault();
        if (selectedId && !isTrashMode) {
          deleteNote(selectedId).catch(err => console.error('Error deleting note:', err));
        }
      }
      break;
    case 't':
      if (e.metaKey || e.ctrlKey) {
        e.preventDefault();
        if (selectedId) openNoteWindow(selectedId);
      }
      break;
  }
});

// Клавиатурные сокращения для редактора
noteContent.addEventListener('keydown', (e) => {
  if (e.key === 'Tab' && !e.shiftKey) {
    e.preventDefault();
    notesList.focus();
  } else if (e.key === 'Tab' && e.shiftKey) {
    e.preventDefault();
    // Уменьшение отступа
    const textarea = e.target;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const value = textarea.value;
    
    if (start === end && start > 0 && value[start - 1] === '\n') {
      const lineStart = value.lastIndexOf('\n', start - 2) + 1;
      const line = value.substring(lineStart, start - 1);
      if (line.startsWith('  ') || line.startsWith('\t')) {
        const newValue = value.substring(0, lineStart) + line.substring(1) + '\n' + value.substring(end);
        textarea.value = newValue;
        textarea.setSelectionRange(start - 1, start - 1);
      }
    }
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
  } else if ((e.metaKey || e.ctrlKey) && e.key === 'n') {
    e.preventDefault();
    createNote();
  } else if ((e.metaKey || e.ctrlKey) && e.key === 't') {
    e.preventDefault();
    if (selectedNoteId) {
      openNoteWindow(selectedNoteId);
    }
  }
});

function moveLineUp() {
  if (!selectedNoteId) return;
  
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
  const currentLine = value.substring(lineStart, value.indexOf('\n', start) === -1 ? value.length : value.indexOf('\n', start));
  const prevLine = value.substring(prevLineStart, lineStart - 1);
  
  const newValue = value.substring(0, prevLineStart) + currentLine + '\n' + prevLine + value.substring(value.indexOf('\n', start) === -1 ? value.length : value.indexOf('\n', start));
  textarea.value = newValue;
  const newPos = prevLineStart + currentLine.length;
  textarea.setSelectionRange(newPos, newPos);
  
  // Обновляем индексы напоминаний
  const note = notes.find(n => n.id === selectedNoteId);
  if (note && note.reminders) {
    note.reminders.forEach(reminder => {
      if (reminder.lineIndex === currentLineIndex) {
        // Текущая строка переместилась вверх
        reminder.lineIndex = prevLineIndex;
      } else if (reminder.lineIndex === prevLineIndex) {
        // Предыдущая строка переместилась вниз
        reminder.lineIndex = currentLineIndex;
      }
    });
    
    note.updatedAt = new Date().toISOString();
    note.content = newValue;
    
    // Обновляем напоминания в main процессе
    window.electronAPI.scheduleReminder(selectedNoteId, note.reminders);
    debouncedSave();
  }
  
  noteContent.dispatchEvent(new Event('input'));
}

function moveLineDown() {
  if (!selectedNoteId) return;
  
  const textarea = noteContent;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const value = textarea.value;
  
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  const nextLineStart = value.indexOf('\n', start);
  if (nextLineStart === -1) return; // Последняя строка
  
  // Определяем индексы строк
  const currentLineIndex = value.substring(0, lineStart).split('\n').length - 1;
  const nextLineIndex = currentLineIndex + 1;
  
  const nextNextLineStart = value.indexOf('\n', nextLineStart + 1);
  const currentLine = value.substring(lineStart, nextLineStart);
  const nextLine = value.substring(nextLineStart + 1, nextNextLineStart === -1 ? value.length : nextNextLineStart);
  
  const newValue = value.substring(0, lineStart) + nextLine + '\n' + currentLine + value.substring(nextNextLineStart === -1 ? value.length : nextNextLineStart);
  textarea.value = newValue;
  const newPos = lineStart + nextLine.length + 1;
  textarea.setSelectionRange(newPos, newPos);
  
  // Обновляем индексы напоминаний
  const note = notes.find(n => n.id === selectedNoteId);
  if (note && note.reminders) {
    note.reminders.forEach(reminder => {
      if (reminder.lineIndex === currentLineIndex) {
        // Текущая строка переместилась вниз
        reminder.lineIndex = nextLineIndex;
      } else if (reminder.lineIndex === nextLineIndex) {
        // Следующая строка переместилась вверх
        reminder.lineIndex = currentLineIndex;
      }
    });
    
    note.updatedAt = new Date().toISOString();
    note.content = newValue;
    
    // Обновляем напоминания в main процессе
    window.electronAPI.scheduleReminder(selectedNoteId, note.reminders);
    debouncedSave();
  }
  
  noteContent.dispatchEvent(new Event('input'));
}

function navigateNotes(direction) {
  const items = Array.from(notesList.querySelectorAll('.note-item'));
  const currentIndex = items.findIndex(item => item.classList.contains('selected'));
  if (currentIndex === -1 && items.length > 0) {
    items[0].click();
    return;
  }
  const newIndex = currentIndex + direction;
  if (newIndex >= 0 && newIndex < items.length) {
    items[newIndex].click();
  }
}

function increaseLevel(noteId) {
  if (!noteId) return;
  const note = notes.find(n => n.id === noteId);
  if (!note) return;
  
  const filtered = getFilteredNotes();
  const sorted = getSortedNotes(filtered);
  const currentIndex = sorted.findIndex(n => n.id === noteId);
  
  if (currentIndex <= 0) return;
  
  // Ищем предыдущую заметку на том же или более высоком уровне
  for (let i = currentIndex - 1; i >= 0; i--) {
    const prevNote = sorted[i];
    const prevLevel = getNoteLevel(prevNote, filtered);
    const currentLevel = getNoteLevel(note, filtered);
    
    if (prevLevel <= currentLevel) {
      // Проверка на циклические зависимости
      let checkId = prevNote.id;
      while (checkId) {
        if (checkId === noteId) return; // Циклическая зависимость
        const checkNote = notes.find(n => n.id === checkId);
        checkId = checkNote?.parentId;
      }
      
      note.parentId = prevNote.id;
      debouncedSave();
      renderNotes();
      selectNote(noteId);
      break;
    }
  }
}

function decreaseLevel(noteId) {
  if (!noteId) return;
  const note = notes.find(n => n.id === noteId);
  if (!note || !note.parentId) return;
  
  const parent = notes.find(n => n.id === note.parentId);
  if (parent) {
    note.parentId = parent.parentId;
  } else {
    note.parentId = null;
  }
  
  debouncedSave();
  renderNotes();
  selectNote(noteId);
}

function moveNoteUp(noteId) {
  if (!noteId) return;
  if (searchQuery) return;
  
  const note = notes.find(n => n.id === noteId);
  if (!note) return;
  
  // Получаем все заметки для перемещения (сама заметка + все дочерние)
  const noteAndChildren = [note, ...getAllDescendants(noteId)];
  const allIds = new Set(noteAndChildren.map(n => n.id));
  
  // Находим индекс в массиве notes
  const noteIndex = notes.findIndex(n => n.id === noteId);
  if (noteIndex <= 0) return;
  
  // Находим конец блока заметки и её дочерних
  let endIndex = noteIndex;
  for (let i = noteIndex + 1; i < notes.length; i++) {
    if (allIds.has(notes[i].id)) {
      endIndex = i;
    } else {
      break;
    }
  }
  
  // Ищем предыдущую заметку того же уровня (с тем же parentId)
  // Игнорируем дочерние заметки текущей заметки
  let prevIndex = noteIndex - 1;
  while (prevIndex >= 0) {
    const prevNote = notes[prevIndex];
    // Если это дочерняя заметка текущей, пропускаем
    if (allIds.has(prevNote.id)) {
      prevIndex--;
      continue;
    }
    // Если это заметка того же уровня, нашли
    if (prevNote.parentId === note.parentId) {
      break;
    }
    prevIndex--;
  }
  
  if (prevIndex < 0) return; // Не найдена предыдущая заметка того же уровня
  
  // Сохраняем ID предыдущей заметки до удаления
  const prevNoteId = notes[prevIndex].id;
  
  // Удаляем заметку и все дочерние
  const toRemove = [];
  for (let i = noteIndex; i <= endIndex; i++) {
    toRemove.push(i);
  }
  
  const removed = toRemove.reverse().map(i => notes.splice(i, 1)[0]);
  
  // Находим позицию предыдущей заметки после удаления
  const newPrevIndex = notes.findIndex(n => n.id === prevNoteId);
  if (newPrevIndex === -1) return;
  
  // Вставляем ПЕРЕД предыдущей заметкой (чтобы переместить вверх на одну позицию)
  const insertIndex = newPrevIndex;
  
  removed.forEach(n => {
    notes.splice(insertIndex, 0, n);
  });
  
  debouncedSave();
  renderNotes();
  selectNote(noteId);
}

function moveNoteDown(noteId) {
  if (!noteId) return;
  if (searchQuery) return;
  
  const note = notes.find(n => n.id === noteId);
  if (!note) return;
  
  // Получаем все заметки для перемещения (сама заметка + все дочерние)
  const noteAndChildren = [note, ...getAllDescendants(noteId)];
  const allIds = new Set(noteAndChildren.map(n => n.id));
  
  // Находим индекс в массиве notes
  const noteIndex = notes.findIndex(n => n.id === noteId);
  if (noteIndex === -1) return;
  
  // Находим конец блока заметки и её дочерних
  let endIndex = noteIndex;
  for (let i = noteIndex + 1; i < notes.length; i++) {
    if (allIds.has(notes[i].id)) {
      endIndex = i;
    } else {
      break;
    }
  }
  
  if (endIndex >= notes.length - 1) return; // Уже в конце
  
  // Ищем следующую заметку того же уровня (с тем же parentId)
  // Просто ищем первую заметку после текущей, которая имеет тот же parentId
  let nextIndex = endIndex + 1;
  while (nextIndex < notes.length) {
    const nextNote = notes[nextIndex];
    // Если это дочерняя заметка текущей, пропускаем (хотя такого быть не должно)
    if (allIds.has(nextNote.id)) {
      nextIndex++;
      continue;
    }
    // Если это заметка того же уровня, нашли
    if (nextNote.parentId === note.parentId) {
      break;
    }
    // Если это дочерняя заметка другой заметки, пропускаем её и всех её дочерних
    const nextLevel = getNoteLevel(nextNote, notes);
    const currentLevel = getNoteLevel(note, notes);
    if (nextLevel > currentLevel) {
      // Это дочерняя заметка, пропускаем её и всех её дочерних
      const nextAllIds = new Set([nextNote.id, ...getAllDescendants(nextNote.id).map(n => n.id)]);
      while (nextIndex < notes.length && nextAllIds.has(notes[nextIndex].id)) {
        nextIndex++;
      }
      continue;
    }
    nextIndex++;
  }
  
  if (nextIndex >= notes.length) return; // Не найдена следующая заметка того же уровня
  
  // Сохраняем ID следующей заметки до удаления
  const nextNoteId = notes[nextIndex].id;
  
  // Удаляем заметку и все дочерние
  const toRemove = [];
  for (let i = noteIndex; i <= endIndex; i++) {
    toRemove.push(i);
  }
  
  const removed = toRemove.reverse().map(i => notes.splice(i, 1)[0]);
  
  // Находим позицию следующей заметки после удаления
  const newNextIndex = notes.findIndex(n => n.id === nextNoteId);
  if (newNextIndex === -1) return;
  
  // Вставляем сразу после следующей заметки (на одну позицию вниз)
  // Не пропускаем дочерние следующей заметки
  const insertIndex = newNextIndex + 1;
  
  removed.forEach(n => {
    notes.splice(insertIndex, 0, n);
  });
  
  debouncedSave();
  renderNotes();
  selectNote(noteId);
}

function getAllDescendants(noteId) {
  const result = [];
  const children = notes.filter(n => n.parentId === noteId);
  children.forEach(child => {
    result.push(child);
    result.push(...getAllDescendants(child.id));
  });
  return result;
}

// Глобальные клавиатурные сокращения
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
    if ((e.metaKey || e.ctrlKey) && e.key === 'f') {
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
    }
    return;
  }
  
  if ((e.metaKey || e.ctrlKey) && e.key === 'n') {
    e.preventDefault();
    createNote();
  } else if ((e.metaKey || e.ctrlKey) && e.key === 'f') {
    e.preventDefault();
    searchInput.focus();
    searchInput.select();
  }
});

// Синхронизация с другими окнами
window.electronAPI.onNoteUpdated((noteId, updatedNote) => {
  const index = notes.findIndex(n => n.id === noteId);
  if (index !== -1) {
    notes[index] = updatedNote;
    if (selectedNoteId === noteId) {
      renderNoteContent();
    }
    renderNotes();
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

// Получить позицию начала строки
function getLineStartPosition(textarea, lineIndex) {
  const text = textarea.value;
  const lines = text.split('\n');
  let position = 0;
  for (let i = 0; i < lineIndex && i < lines.length; i++) {
    position += lines[i].length + 1; // +1 для \n
  }
  return position;
}

// Получить длину строки
function getLineLength(textarea, lineIndex) {
  const text = textarea.value;
  const lines = text.split('\n');
  if (lineIndex >= 0 && lineIndex < lines.length) {
    return lines[lineIndex].length;
  }
  return 0;
}

// Создать или обновить напоминание
function createOrUpdateReminder(lineIndex, datetime, reminderId = null) {
  if (!selectedNoteId) return;
  
  const note = notes.find(n => n.id === selectedNoteId);
  if (!note) return;
  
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
  renderNoteContent();
  
  // Отправляем напоминание в main процесс для планирования
  window.electronAPI.scheduleReminder(selectedNoteId, note.reminders);
}

// Удалить напоминание
function deleteReminder(reminderId) {
  if (!selectedNoteId) return;
  
  const note = notes.find(n => n.id === selectedNoteId);
  if (!note || !note.reminders) return;
  
  note.reminders = note.reminders.filter(r => r.id !== reminderId);
  note.updatedAt = new Date().toISOString();
  debouncedSave();
  renderNoteContent();
  
  // Обновляем напоминания в main процессе
  window.electronAPI.scheduleReminder(selectedNoteId, note.reminders);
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
  
  if (reminderId && selectedNoteId) {
    const note = notes.find(n => n.id === selectedNoteId);
    if (note && note.reminders) {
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
  
  if (!selectedNoteId) return;
  
  const note = notes.find(n => n.id === selectedNoteId);
  if (!note || !note.reminders || note.reminders.length === 0) return;
  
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
      const textareaRect = textarea.getBoundingClientRect();
      const containerRect = container.getBoundingClientRect();
      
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

// Обновление индикаторов при изменении текста
noteContent.addEventListener('input', () => {
  // Обновляем индексы строк для напоминаний
  if (selectedNoteId) {
    const note = notes.find(n => n.id === selectedNoteId);
    if (note && note.reminders) {
      // Индикаторы обновляются при каждом изменении текста
      requestAnimationFrame(() => {
        updateReminderIndicators();
      });
    }
  }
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

// Горячая клавиша для создания напоминания (Cmd+R)
noteContent.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'r') {
    e.preventDefault();
    const lineIndex = getLineIndexFromCursor(noteContent);
    openReminderModal(lineIndex);
  }
});

window.electronAPI.onNoteWindowClosed((noteId) => {
  openNoteWindows.delete(noteId);
  renderNotes();
});

// Обработка фокуса на заметку из уведомления
window.electronAPI.onFocusNote((noteId) => {
  selectNote(noteId);
  noteContent.focus();
});

// Инициализация
loadNotes();

