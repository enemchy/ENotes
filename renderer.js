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
const noteEmptyState = document.getElementById('note-empty-state');
const noteContentWrapper = document.getElementById('note-content-wrapper');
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
const formatBoldBtn = document.getElementById('format-bold');
const formatStrikeBtn = document.getElementById('format-strike');

let currentReminderLineIndex = null;
let currentReminderId = null;
let savedSelection = null;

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
  // Извлекаем текст из HTML, если это HTML
  let text = content;
  if (content.includes('<')) {
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = content;
    text = tempDiv.textContent || tempDiv.innerText || '';
  }
  const firstLine = text.trim().split('\n')[0];
  if (firstLine.length > 50) {
    return firstLine.substring(0, 50) + '...';
  }
  return firstLine || 'New Note';
}

// Функции для работы с курсором
function saveSelection() {
  const selection = window.getSelection();
  if (selection.rangeCount > 0) {
    const range = selection.getRangeAt(0);
    savedSelection = {
      range: range.cloneRange(),
      startContainer: range.startContainer,
      startOffset: range.startOffset,
      endContainer: range.endContainer,
      endOffset: range.endOffset,
      text: range.toString()
    };
  }
}

function restoreSelection() {
  if (!savedSelection) return;
  
  // Сохраняем информацию о том, где был фокус
  const wasFocusOnNotesList = document.activeElement === notesList || 
                               document.activeElement === searchInput ||
                               notesList.contains(document.activeElement);
  
  const selection = window.getSelection();
  
  // Пытаемся восстановить исходный Range
  try {
    const range = savedSelection.range;
    // Проверяем, что контейнеры все еще валидны
    if (range.startContainer && range.endContainer && 
        noteContent.contains(range.startContainer) && 
        noteContent.contains(range.endContainer)) {
      selection.removeAllRanges();
      selection.addRange(range);
      savedSelection = null;
      // Если фокус был на списке заметок, не переключаем его на редактор
      if (wasFocusOnNotesList) {
        notesList.focus();
      }
      return;
    }
  } catch (e) {
    // Range невалиден, пробуем другой способ
  }
  
  // Альтернативный способ: находим текст и выделяем его
  if (savedSelection.text) {
    try {
      const textToFind = savedSelection.text;
      const walker = document.createTreeWalker(
        noteContent,
        NodeFilter.SHOW_TEXT,
        null
      );
      
      let node;
      while (node = walker.nextNode()) {
        const text = node.textContent;
        const index = text.indexOf(textToFind);
        if (index !== -1) {
          const range = document.createRange();
          range.setStart(node, index);
          range.setEnd(node, index + textToFind.length);
          selection.removeAllRanges();
          selection.addRange(range);
          savedSelection = null;
          // Если фокус был на списке заметок, не переключаем его на редактор
          if (wasFocusOnNotesList) {
            notesList.focus();
          }
          return;
        }
      }
    } catch (e) {
      // Не удалось восстановить выделение
    }
  }
  
  savedSelection = null;
}

// Функции форматирования
function formatText(command, value = null) {
  const selection = window.getSelection();
  if (selection.rangeCount === 0) return;
  
  const range = selection.getRangeAt(0);
  
  // Сохраняем выделенный текст для восстановления
  const selectedText = range.toString();
  const isCollapsed = range.collapsed;
  
  // Сохраняем информацию о выделении ДО применения форматирования
  saveSelection();
  
  // Применяем форматирование
  document.execCommand(command, false, value);
  
  // Обновляем состояние кнопок
  updateFormatButtons();
  
  // Восстанавливаем выделение после применения форматирования
  // execCommand обычно сохраняет выделение, но может его немного изменить
  // Проверяем, осталось ли выделение
  requestAnimationFrame(() => {
    const newSelection = window.getSelection();
    
    // Если выделение отсутствует или изменилось, восстанавливаем его
    if (newSelection.rangeCount === 0 || 
        (newSelection.rangeCount > 0 && newSelection.getRangeAt(0).toString() !== selectedText && !isCollapsed)) {
      // Восстанавливаем выделение
      if (!isCollapsed && selectedText) {
        // Пытаемся найти отформатированный текст
        const allTextNodes = [];
        const walker = document.createTreeWalker(
          noteContent,
          NodeFilter.SHOW_TEXT,
          null
        );
        
        let node;
        while ((node = walker.nextNode())) {
          allTextNodes.push(node);
        }
        
        // Ищем текст, который содержит сохраненный текст
        let found = false;
        for (const textNode of allTextNodes) {
          const text = textNode.textContent;
          const index = text.indexOf(selectedText);
          if (index !== -1) {
            const newRange = document.createRange();
            newRange.setStart(textNode, index);
            newRange.setEnd(textNode, index + selectedText.length);
            newSelection.removeAllRanges();
            newSelection.addRange(newRange);
            found = true;
            break;
          }
        }
        
        // Если не нашли, пробуем восстановить по сохраненному Range
        if (!found) {
          restoreSelection();
        }
      } else {
        // Если курсор был, просто восстанавливаем позицию
        restoreSelection();
      }
    }
    
    // Фокусируем редактор только если он еще не в фокусе
    if (document.activeElement !== noteContent) {
      noteContent.focus();
    }
  });
}

function updateFormatButtons() {
  if (!formatBoldBtn || !formatStrikeBtn) return;
  
  // Проверяем активное форматирование
  if (document.queryCommandState('bold')) {
    formatBoldBtn.classList.add('active');
  } else {
    formatBoldBtn.classList.remove('active');
  }
  
  if (document.queryCommandState('strikeThrough')) {
    formatStrikeBtn.classList.add('active');
  } else {
    formatStrikeBtn.classList.remove('active');
  }
}

// Получить текст из HTML строки (для работы с напоминаниями и списками)
function getTextFromHTML(html) {
  if (!html) return '';
  const tempDiv = document.createElement('div');
  tempDiv.innerHTML = html;
  return tempDiv.textContent || tempDiv.innerText || '';
}

// Получить HTML контент по строкам (для работы с напоминаниями)
function getHTMLContentAsLines(html) {
  if (!html) return [''];
  // Разбиваем HTML на строки по <br>, </div>, </p> и переносам строк
  // Заменяем <br> на специальный маркер, затем разбиваем
  let processed = html.replace(/<br\s*\/?>/gi, '\n');
  processed = processed.replace(/<\/div>/gi, '\n');
  processed = processed.replace(/<\/p>/gi, '\n');
  
  // Разбиваем на строки
  const lines = processed.split('\n');
  
  // Очищаем пустые строки в начале и конце, но сохраняем их внутри
  return lines.length > 0 ? lines : [''];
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
  
  // Обновляем текст кнопки переключения режима
  toggleTrashBtn.textContent = isTrashMode ? 'Notes' : 'Trash';
  clearTrashBtn.style.display = isTrashMode ? 'block' : 'none';
  newNoteBtn.style.display = isTrashMode ? 'none' : 'block';
  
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
    } else {
      // Нет активных заметок - показываем пустое состояние
      renderNoteContent();
    }
  } else {
    // Нет заметок или режим корзины - показываем пустое состояние
    renderNoteContent();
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
    // Сохраняем фокус на списке заметок при клике
    // Фокус переключается на редактор только при явном действии (Tab, Option+Tab)
    if (document.activeElement === notesList || document.activeElement === searchInput || 
        notesList.contains(document.activeElement)) {
      // Если фокус был на списке заметок, оставляем его там
      setTimeout(() => {
        notesList.focus();
      }, 0);
    }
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
  
  // Сохраняем информацию о том, где был фокус перед обновлением
  const wasFocusOnNotesList = document.activeElement === notesList || 
                               document.activeElement === searchInput ||
                               notesList.contains(document.activeElement);
  
  // Проверяем, есть ли активные заметки (не в корзине)
  const activeNotes = notes.filter(n => !n.deletedAt);
  const hasNotes = activeNotes.length > 0;
  
  if (!hasNotes) {
    // Нет заметок вообще - показываем пустое состояние
    noteEmptyState.style.display = 'flex';
    noteContentWrapper.style.display = 'none';
    clearReminderIndicators();
    return;
  }
  
  // Сохраняем позицию курсора перед обновлением контента
  saveSelection();
  
  if (note && !note.deletedAt) {
    // Есть заметка - показываем содержимое
    noteEmptyState.style.display = 'none';
    noteContentWrapper.style.display = 'flex';
    noteTitleDisplay.value = note.title || 'New Note';
    noteUpdated.textContent = formatDate(note.updatedAt);
    noteContent.innerHTML = note.content || '';
    // Восстанавливаем курсор после небольшой задержки
    setTimeout(() => {
      restoreSelection();
      updateReminderIndicators();
      // Если фокус был на списке заметок, возвращаем его туда
      if (wasFocusOnNotesList) {
        notesList.focus();
      }
    }, 0);
  } else if (selectedNoteId && note && note.deletedAt) {
    // Выбрана заметка из корзины - показываем содержимое
    noteEmptyState.style.display = 'none';
    noteContentWrapper.style.display = 'flex';
    noteTitleDisplay.value = note.title || 'New Note';
    noteUpdated.textContent = formatDate(note.updatedAt);
    noteContent.innerHTML = note.content || '';
    setTimeout(() => {
      restoreSelection();
      clearReminderIndicators();
      // Если фокус был на списке заметок, возвращаем его туда
      if (wasFocusOnNotesList) {
        notesList.focus();
      }
    }, 0);
  } else {
    // Нет выбранной заметки - показываем пустое состояние
    noteEmptyState.style.display = 'flex';
    noteContentWrapper.style.display = 'none';
    noteTitleDisplay.value = 'New Note';
    noteUpdated.textContent = '';
    noteContent.innerHTML = '';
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
  } else if (e.key === 'Tab' && e.altKey && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
    // Option + Tab: переключение между заголовком и списком заметок
    e.preventDefault();
    if (selectedNoteId) {
      notesList.focus();
      const selectedItem = notesList.querySelector(`[data-note-id="${selectedNoteId}"]`);
      if (selectedItem) {
        selectedItem.scrollIntoView({ block: 'nearest' });
      }
    }
  }
});

// Обновление содержимого заметки
noteContent.addEventListener('input', () => {
  if (!selectedNoteId) return;
  
  const note = notes.find(n => n.id === selectedNoteId);
  if (note) {
    // Сохраняем старый контент ДО обновления
    const oldContent = note.content || '';
    const newContent = noteContent.innerHTML;
    note.content = newContent;
    note.updatedAt = new Date().toISOString();
    
    // Обновляем и удаляем напоминания для измененных строк
    if (note.reminders && note.reminders.length > 0) {
      const lines = getHTMLContentAsLines(newContent);
      
      // Если весь контент пустой, удаляем все напоминания
      const allText = lines.map(line => getTextFromHTML(line).trim()).join('');
      if (!allText) {
        note.reminders = [];
        window.electronAPI.scheduleReminder(selectedNoteId, []);
        debouncedSave();
        renderNotes();
        updateReminderIndicators();
        return;
      }
      
      const remindersToRemove = [];
      let remindersUpdated = false;
      
      note.reminders.forEach(reminder => {
        // Проверяем, что lineIndex существует и является числом
        if (reminder.lineIndex === null || reminder.lineIndex === undefined) {
          // Если lineIndex не установлен, пропускаем это напоминание
          console.warn(`Reminder ${reminder.id} has no lineIndex, skipping`);
          return;
        }
        
        // Проверяем, указывает ли текущий индекс на правильную строку
        let foundCorrectIndex = false;
        if (reminder.lineIndex >= 0 && reminder.lineIndex < lines.length) {
          const lineText = getTextFromHTML(lines[reminder.lineIndex]).trim();
          const reminderTextTrimmed = (reminder.text || '').trim();
          
          // Проверяем, совпадает ли текст (с некоторой толерантностью к изменениям)
          // Используем частичное совпадение, так как текст мог немного измениться
          if (lineText && reminderTextTrimmed) {
            // Если тексты совпадают или похожи, считаем индекс правильным
            // Используем более строгое сравнение: текст должен совпадать хотя бы на 50%
            const minLength = Math.min(lineText.length, reminderTextTrimmed.length);
            const maxLength = Math.max(lineText.length, reminderTextTrimmed.length);
            
            if (lineText === reminderTextTrimmed) {
              // Полное совпадение
              foundCorrectIndex = true;
              if (reminder.text !== lineText) {
                reminder.text = lineText;
                remindersUpdated = true;
              }
            } else if (minLength > 0 && maxLength > 0) {
              // Частичное совпадение - проверяем начало строки
              const checkLength = Math.min(15, minLength);
              const lineStart = lineText.substring(0, checkLength);
              const reminderStart = reminderTextTrimmed.substring(0, checkLength);
              
              if (lineStart === reminderStart || 
                  lineText.includes(reminderStart) ||
                  reminderTextTrimmed.includes(lineStart)) {
                foundCorrectIndex = true;
                // Обновляем текст напоминания на актуальный
                reminder.text = lineText;
                remindersUpdated = true;
              }
            }
          } else if (!lineText && !reminderTextTrimmed) {
            // Оба пустые - считаем совпадением (для пустых строк)
            foundCorrectIndex = true;
          }
        }
        
        // Если индекс не указывает на правильную строку, пытаемся найти строку по содержимому
        if (!foundCorrectIndex) {
          const reminderTextTrimmed = (reminder.text || '').trim();
          let foundIndex = -1;
          
          // Ищем строку с похожим содержимым
          // ВАЖНО: ищем только среди строк, которые еще не имеют напоминаний на этом индексе
          const usedIndices = new Set();
          note.reminders.forEach(r => {
            if (r.id !== reminder.id && r.lineIndex !== null && r.lineIndex !== undefined) {
              usedIndices.add(r.lineIndex);
            }
          });
          
          for (let i = 0; i < lines.length; i++) {
            // Пропускаем строки, которые уже заняты другими напоминаниями
            // НО если это текущий индекс напоминания, не пропускаем (может быть обновление)
            if (usedIndices.has(i) && i !== reminder.lineIndex) continue;
            
            const lineText = getTextFromHTML(lines[i]).trim();
            if (lineText && reminderTextTrimmed) {
              // Проверяем совпадение (с толерантностью к изменениям)
              // Используем более строгое сравнение - проверяем начало строки
              const checkLength = Math.min(20, Math.min(lineText.length, reminderTextTrimmed.length));
              if (checkLength > 0) {
                const lineStart = lineText.substring(0, checkLength);
                const reminderStart = reminderTextTrimmed.substring(0, checkLength);
                
                // Более строгое сравнение: начало должно совпадать
                if (lineText === reminderTextTrimmed || lineStart === reminderStart) {
                  foundIndex = i;
                  break;
                }
              }
            }
          }
          
          // Если не нашли по строгому совпадению, ищем более мягко
          if (foundIndex === -1) {
            for (let i = 0; i < lines.length; i++) {
              if (usedIndices.has(i) && i !== reminder.lineIndex) continue;
              
              const lineText = getTextFromHTML(lines[i]).trim();
              if (lineText && reminderTextTrimmed) {
                const checkLength = Math.min(10, Math.min(lineText.length, reminderTextTrimmed.length));
                if (checkLength > 0) {
                  const lineStart = lineText.substring(0, checkLength);
                  const reminderStart = reminderTextTrimmed.substring(0, checkLength);
                  
                  if (lineText.includes(reminderStart) || reminderTextTrimmed.includes(lineStart)) {
                    foundIndex = i;
                    break;
                  }
                }
              }
            }
          }
          
          if (foundIndex >= 0) {
            // Нашли правильную строку - обновляем индекс и текст
            reminder.lineIndex = foundIndex;
            const lineText = getTextFromHTML(lines[foundIndex]).trim();
            if (reminder.text !== lineText) {
              reminder.text = lineText;
            }
            remindersUpdated = true;
            foundCorrectIndex = true;
          }
        }
        
        // Если не удалось найти правильную строку, проверяем, нужно ли удалить напоминание
        if (!foundCorrectIndex) {
          // Проверяем, была ли строка удалена или стала пустой
          if (reminder.lineIndex >= 0 && reminder.lineIndex < lines.length) {
            const lineText = getTextFromHTML(lines[reminder.lineIndex]).trim();
            if (!lineText) {
              // Строка пустая - удаляем напоминание
              const rawLine = lines[reminder.lineIndex];
              if (rawLine && typeof rawLine === 'string') {
                const rawText = rawLine.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
                if (!rawText) {
                  remindersToRemove.push(reminder.id);
                }
              } else {
                remindersToRemove.push(reminder.id);
              }
            }
          } else if (reminder.lineIndex >= lines.length + 1) {
            // Индекс сильно выходит за пределы - строка была удалена
            remindersToRemove.push(reminder.id);
          }
          // Если индекс близок к концу (lines.length), возможно строка только что была добавлена
          // Оставляем напоминание на месте, чтобы не потерять его
        }
      });
      
      if (remindersToRemove.length > 0) {
        note.reminders = note.reminders.filter(r => !remindersToRemove.includes(r.id));
        remindersUpdated = true;
      }
      
      if (remindersUpdated) {
        // Обновляем напоминания в main процессе
        window.electronAPI.scheduleReminder(selectedNoteId, note.reminders);
      }
    }
    
    // Автоматическое извлечение заголовка
    // Если заметка называется по текущей дате, добавляем первую непустую строку
    const currentDateTitle = formatDateShort(new Date(note.createdAt));
    if (note.title === currentDateTitle || !note.title || note.title === 'New Note') {
      const lines = getHTMLContentAsLines(note.content);
      const firstLine = lines.find(line => getTextFromHTML(line).trim());
      if (firstLine) {
        const extractedTitle = getTextFromHTML(firstLine).trim().substring(0, 50);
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
    // Не вызываем renderNoteContent() здесь, чтобы не терять курсор
    renderNotes();
    updateReminderIndicators();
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
      if (e.altKey) {
        // Option + Tab: переключение между списком заметок и редактором
        e.preventDefault();
        if (selectedId) {
          // Если есть выбранная заметка, переключаем на редактор
          noteContent.focus();
        }
      } else {
        // Обычный Tab - переключаем на редактор только если пользователь явно нажал Tab
        e.preventDefault();
        if (selectedId) {
          noteContent.focus();
        }
      }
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

// Обработчики форматирования
if (formatBoldBtn) {
  formatBoldBtn.addEventListener('click', () => {
    formatText('bold');
  });
}

if (formatStrikeBtn) {
  formatStrikeBtn.addEventListener('click', () => {
    formatText('strikeThrough');
  });
}


// Обновление состояния кнопок форматирования при изменении выделения
noteContent.addEventListener('selectionchange', updateFormatButtons);
noteContent.addEventListener('keyup', updateFormatButtons);
noteContent.addEventListener('mouseup', updateFormatButtons);

// Клавиатурные сокращения для редактора
noteContent.addEventListener('keydown', (e) => {
  // Bold (Cmd+B)
  if ((e.metaKey || e.ctrlKey) && e.key === 'b' && !e.shiftKey && !e.altKey) {
    e.preventDefault();
    formatText('bold');
    return;
  }
  
  // Strike (Cmd+S)
  if ((e.metaKey || e.ctrlKey) && e.key === 's' && !e.shiftKey && !e.altKey) {
    e.preventDefault();
    formatText('strikeThrough');
    return;
  }
  
  if (e.key === 'Tab' && e.altKey && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
    // Option + Tab: переключение между редактором и списком заметок
    e.preventDefault();
    if (selectedNoteId) {
      // Переключаем фокус на список заметок
      notesList.focus();
      // Убеждаемся, что выбранная заметка видна
      const selectedItem = notesList.querySelector(`[data-note-id="${selectedNoteId}"]`);
      if (selectedItem) {
        selectedItem.scrollIntoView({ block: 'nearest' });
      }
    }
    return;
  }
  
  if (e.key === 'Tab' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    // Увеличение отступа для contentEditable - добавляем пробелы в начало строки
    const selection = window.getSelection();
    if (selection.rangeCount === 0) return;
    
    const range = selection.getRangeAt(0);
    
    // Перемещаем курсор в начало строки
    const lineStartRange = range.cloneRange();
    lineStartRange.collapse(true);
    
    // Ищем начало строки (до предыдущего div или до начала контейнера)
    let container = range.commonAncestorContainer;
    let currentNode = container.nodeType === Node.TEXT_NODE ? container.parentElement : container;
    while (currentNode && currentNode !== noteContent && !currentNode.tagName.match(/^(P|DIV|LI)$/i)) {
      currentNode = currentNode.parentElement;
    }
    
    if (!currentNode) return;
    
    // Если это первый элемент или currentNode === noteContent, работаем с текстом напрямую
    if (currentNode === noteContent || !currentNode.previousSibling) {
      // Это первая строка или весь текст в одном узле
      const textBefore = currentNode === noteContent ? noteContent.textContent || '' : currentNode.textContent || '';
      const listMatchBefore = textBefore.match(/^(\s*)([-*+]\s|(\d+\.\s))/);
      
      // Просто вставляем 2 пробела в начало через insertText
      const startRange = document.createRange();
      if (currentNode === noteContent) {
        // Если весь текст в noteContent, перемещаемся в начало
        startRange.setStart(noteContent, 0);
      } else {
        startRange.setStart(currentNode, 0);
      }
      startRange.collapse(true);
      selection.removeAllRanges();
      selection.addRange(startRange);
      document.execCommand('insertText', false, '  ');
      
      // Если это элемент списка, устанавливаем курсор после маркера
      if (listMatchBefore) {
        requestAnimationFrame(() => {
          const textAfter = currentNode === noteContent ? noteContent.textContent || '' : currentNode.textContent || '';
          const listMatchAfter = textAfter.match(/^(\s*)([-*+]\s|(\d+\.\s))/);
          if (listMatchAfter) {
            const markerLength = listMatchAfter[0].length;
            let textNode = null;
            if (currentNode === noteContent) {
              textNode = noteContent.firstChild;
            } else {
              textNode = currentNode.firstChild;
            }
            if (textNode && textNode.nodeType === Node.TEXT_NODE && textNode.textContent.length >= markerLength) {
              const newRange = document.createRange();
              newRange.setStart(textNode, markerLength);
              newRange.collapse(true);
              selection.removeAllRanges();
              selection.addRange(newRange);
            }
          }
        });
      }
      noteContent.focus();
      return;
    }
    
    // Для элементов списка добавляем пробелы в начало
    const textContent = currentNode.textContent || '';
    const listMatch = textContent.match(/^(\s*)([-*+]\s|(\d+\.\s))/);
    
    if (listMatch) {
      // Перемещаемся в начало элемента и вставляем пробелы
      const startRange = document.createRange();
      startRange.setStart(currentNode, 0);
      startRange.collapse(true);
      selection.removeAllRanges();
      selection.addRange(startRange);
      document.execCommand('insertText', false, '  ');
      
      // После вставки пробелов нужно установить курсор после маркера списка
      // Находим первый текстовый узел после вставки
      requestAnimationFrame(() => {
        const newTextContent = currentNode.textContent || '';
        const newListMatch = newTextContent.match(/^(\s*)([-*+]\s|(\d+\.\s))/);
        if (newListMatch) {
          const markerLength = newListMatch[0].length; // длина отступа + маркера + пробела
          // Находим текстовый узел с маркером
          let textNode = null;
          for (let node = currentNode.firstChild; node; node = node.nextSibling) {
            if (node.nodeType === Node.TEXT_NODE) {
              textNode = node;
              break;
            }
          }
          if (textNode && textNode.textContent.length >= markerLength) {
            const newRange = document.createRange();
            newRange.setStart(textNode, markerLength);
            newRange.collapse(true);
            selection.removeAllRanges();
            selection.addRange(newRange);
          }
        }
      });
    } else {
      // Для обычного текста тоже вставляем в начало
      const startRange = document.createRange();
      startRange.setStart(currentNode, 0);
      startRange.collapse(true);
      selection.removeAllRanges();
      selection.addRange(startRange);
      document.execCommand('insertText', false, '  ');
    }
    
    noteContent.focus();
    noteContent.dispatchEvent(new Event('input'));
    return;
  } else if (e.key === 'Tab' && e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    // Уменьшение отступа для contentEditable - убираем пробелы из начала строки
    const selection = window.getSelection();
    if (selection.rangeCount === 0) return;
    
    const range = selection.getRangeAt(0);
    
    // Ищем начало строки
    let container = range.commonAncestorContainer;
    let currentNode = container.nodeType === Node.TEXT_NODE ? container.parentElement : container;
    while (currentNode && currentNode !== noteContent && !currentNode.tagName.match(/^(P|DIV|LI)$/i)) {
      currentNode = currentNode.parentElement;
    }
    
    if (!currentNode) return;
    
    // Получаем весь текст элемента
    const textContent = currentNode === noteContent ? noteContent.textContent || '' : currentNode.textContent || '';
    const listMatch = textContent.match(/^(\s*)([-*+]\s|(\d+\.\s))/);
    
    if (listMatch) {
      const currentIndent = listMatch[1];
      const marker = listMatch[2];
      const textAfter = textContent.substring(listMatch[0].length);
      
      if (currentIndent.length >= 2) {
        // Есть отступ - убираем 2 пробела
        const newIndent = currentIndent.substring(2);
        const newText = newIndent + marker + textAfter;
        
        // Обновляем содержимое элемента
        if (currentNode === noteContent) {
          noteContent.textContent = newText;
        } else {
          currentNode.textContent = newText;
        }
        
        // Устанавливаем курсор после маркера списка (не в начале, а после маркера)
        const markerLength = marker.length; // длина маркера (например, "- " = 2)
        const cursorPosition = newIndent.length + markerLength;
        
        const newRange = document.createRange();
        const targetNode = currentNode === noteContent ? noteContent.firstChild : currentNode.firstChild;
        if (targetNode && targetNode.nodeType === Node.TEXT_NODE) {
          newRange.setStart(targetNode, cursorPosition);
        } else {
          newRange.setStart(currentNode === noteContent ? noteContent : currentNode, cursorPosition);
        }
        newRange.collapse(true);
        selection.removeAllRanges();
        selection.addRange(newRange);
      } else if (currentIndent.length === 0) {
        // Нет отступа, но есть маркер списка - удаляем маркер
        const newText = textAfter;
        
        // Обновляем содержимое элемента
        if (currentNode === noteContent) {
          noteContent.textContent = newText;
        } else {
          currentNode.textContent = newText;
        }
        
        // Устанавливаем курсор в начало
        const newRange = document.createRange();
        const targetNode = currentNode === noteContent ? noteContent.firstChild : currentNode.firstChild;
        if (targetNode && targetNode.nodeType === Node.TEXT_NODE) {
          newRange.setStart(targetNode, 0);
        } else {
          newRange.setStart(currentNode === noteContent ? noteContent : currentNode, 0);
        }
        newRange.collapse(true);
        selection.removeAllRanges();
        selection.addRange(newRange);
      }
    } else {
      // Обычный текст - убираем 2 пробела из начала, если есть
      if (textContent.startsWith('  ')) {
        const newText = textContent.substring(2);
        
        // Обновляем содержимое элемента
        if (currentNode === noteContent) {
          noteContent.textContent = newText;
        } else {
          currentNode.textContent = newText;
        }
        
        // Устанавливаем курсор в начало
        const newRange = document.createRange();
        const targetNode = currentNode === noteContent ? noteContent.firstChild : currentNode.firstChild;
        if (targetNode && targetNode.nodeType === Node.TEXT_NODE) {
          newRange.setStart(targetNode, 0);
        } else {
          newRange.setStart(currentNode === noteContent ? noteContent : currentNode, 0);
        }
        newRange.collapse(true);
        selection.removeAllRanges();
        selection.addRange(newRange);
      }
    }
    
    noteContent.focus();
    noteContent.dispatchEvent(new Event('input'));
    return;
  } else if (e.altKey && e.key === 'ArrowUp' && !e.metaKey && !e.ctrlKey) {
    e.preventDefault();
    moveLineUp();
  } else if (e.altKey && e.key === 'ArrowDown' && !e.metaKey && !e.ctrlKey) {
    e.preventDefault();
    moveLineDown();
  } else if ((e.metaKey || e.ctrlKey) && e.key === 'n') {
    e.preventDefault();
    createNote();
  } else if ((e.metaKey || e.ctrlKey) && e.key === 't') {
    e.preventDefault();
    if (selectedNoteId) {
      openNoteWindow(selectedNoteId);
    }
  } else if ((e.metaKey || e.ctrlKey) && e.key === 'r' && !e.shiftKey && !e.altKey) {
    e.preventDefault();
    const lineIndex = getLineIndexFromCursor(noteContent);
    openReminderModal(lineIndex);
    return;
  } else if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
    // Автоматическое создание элемента списка для contentEditable
    const selection = window.getSelection();
    if (selection.rangeCount === 0) return;
    
    const range = selection.getRangeAt(0);
    const container = range.commonAncestorContainer;
    
    // Получаем текущую строку
    let currentNode = container.nodeType === Node.TEXT_NODE ? container.parentElement : container;
    while (currentNode && currentNode !== noteContent && !currentNode.tagName.match(/^(P|DIV|LI)$/i)) {
      currentNode = currentNode.parentElement;
    }
    
    // Получаем текущий lineIndex ПЕРЕД любыми изменениями DOM
    const currentLineIndexBefore = getLineIndexFromCursor(noteContent);
    
    // Если currentNode === noteContent, значит весь текст в одном текстовом узле или редактор пустой
    // Проверяем весь текст noteContent
    let textContent = '';
    if (currentNode === noteContent) {
      // Весь текст в одном узле или редактор пустой
      textContent = noteContent.textContent || '';
    } else if (currentNode) {
      textContent = currentNode.textContent || '';
    } else {
      return;
    }
    
    // Проверяем начало строки на наличие маркера списка
    const listMatch = textContent.match(/^(\s*)([-*+]\s|(\d+\.\s))/);
    
    if (listMatch) {
      // Маркер найден - создаем новый элемент списка
      e.preventDefault();
      
      // Отступ определяется пробелами в тексте (Tab теперь добавляет пробелы напрямую)
      const indent = listMatch[1];
      const marker = listMatch[2];
      const isNumbered = /^\d+\.\s/.test(marker);
      
      // Для нумерованных списков увеличиваем номер
      let newMarker = marker;
      if (isNumbered) {
        const numberMatch = marker.match(/^(\d+)\.\s/);
        if (numberMatch) {
          const currentNumber = parseInt(numberMatch[1]);
          newMarker = `${currentNumber + 1}. `;
        }
      }
      
      // Если currentNode === noteContent, нужно сначала создать div для текущего содержимого
      if (currentNode === noteContent) {
        // ВАЖНО: сохраняем текущий lineIndex до изменения структуры
        const note = notes.find(n => n.id === selectedNoteId);
        const wasSingleLine = noteContent.childNodes.length === 1 && 
          (noteContent.firstChild.nodeType === Node.TEXT_NODE || 
           (noteContent.firstChild.nodeType === Node.ELEMENT_NODE && noteContent.firstChild.tagName.toLowerCase() === 'div'));
        
        // Обновляем индексы напоминаний, если они были на строке 0 в единой структуре
        if (note && note.reminders && wasSingleLine) {
          note.reminders.forEach(reminder => {
            // Если напоминание было на строке 0, оно должно остаться на строке 0 после создания div
            if (reminder.lineIndex === 0) {
              // Оставляем на строке 0, так как первый div будет иметь индекс 0
              reminder.lineIndex = 0;
            } else if (reminder.lineIndex > 0) {
              // Сдвигаем индексы на +1, так как первая строка теперь стала div
              reminder.lineIndex = reminder.lineIndex + 1;
            }
          });
        }
        
        // Создаем div для текущего содержимого (если оно есть после маркера)
        const textAfter = textContent.substring(listMatch[0].length);
        const currentDiv = document.createElement('div');
        currentDiv.textContent = indent + marker + textAfter;
        // Очищаем noteContent и добавляем текущий div
        noteContent.innerHTML = '';
        noteContent.appendChild(currentDiv);
        
        // Обновляем currentNode после создания div
        currentNode = currentDiv;
      }
      
      // Создаем новый элемент списка без пробела (пробел добавим после)
      const newElement = document.createElement('div');
      const markerText = indent + newMarker;
      // Создаем текстовый узел с маркером (без пробела в конце)
      const textNode = document.createTextNode(markerText);
      newElement.appendChild(textNode);
      
      // Вставляем после текущего элемента
      const insertAfter = currentNode === noteContent ? noteContent.firstChild : currentNode;
      if (insertAfter && insertAfter.nextSibling) {
        noteContent.insertBefore(newElement, insertAfter.nextSibling);
      } else {
        noteContent.appendChild(newElement);
      }
      
      // Устанавливаем курсор в конец маркера
      const newRange = document.createRange();
      newRange.setStart(textNode, markerText.length);
      newRange.setEnd(textNode, markerText.length);
      newRange.collapse(false);
      selection.removeAllRanges();
      selection.addRange(newRange);
      
      // Вставляем пробел через execCommand, чтобы он был частью редактируемого контента
      document.execCommand('insertText', false, ' ');
      
      noteContent.focus();
      
      // ВАЖНО: обновляем индексы напоминаний после создания нового div
      // Если создали div для первой строки (currentNode был noteContent),
      // нужно обновить индексы напоминаний
      const note = notes.find(n => n.id === selectedNoteId);
      // Сохраняем ссылку на currentNode ДО изменений для использования в requestAnimationFrame
      const wasCurrentNodeNoteContent = currentNode === noteContent;
      
      if (note && note.reminders && note.reminders.length > 0) {
        // Если мы создали div для первой строки, обновляем напоминания на строке 0
        // Используем requestAnimationFrame, чтобы дать DOM время обновиться
        requestAnimationFrame(() => {
          const html = noteContent.innerHTML;
          const newLines = getHTMLContentAsLines(html);
          
          // Если создали div для первой строки (был currentNode === noteContent)
          if (wasCurrentNodeNoteContent && currentLineIndexBefore === 0 && newLines.length > 0) {
            note.reminders.forEach(reminder => {
              // Если напоминание было на строке 0 до создания div
              if (reminder.lineIndex === 0) {
                const newLineText = getTextFromHTML(newLines[0]).trim();
                const reminderText = (reminder.text || '').trim();
                
                // Проверяем совпадение текста (более строгое сравнение)
                if (newLineText && reminderText) {
                  const checkLength = Math.min(15, Math.min(newLineText.length, reminderText.length));
                  const newLineStart = newLineText.substring(0, checkLength);
                  const reminderStart = reminderText.substring(0, checkLength);
                  
                  // Если тексты совпадают или похожи (хотя бы первые 15 символов), оставляем на строке 0
                  if (newLineText === reminderText || 
                      newLineStart === reminderStart ||
                      newLineText.includes(reminderStart) ||
                      reminderText.includes(newLineStart)) {
                    reminder.lineIndex = 0;
                    reminder.text = newLineText; // Обновляем текст
                  }
                }
              }
            });
            
            // Сохраняем обновленные индексы
            debouncedSave();
            window.electronAPI.scheduleReminder(selectedNoteId, note.reminders);
          }
        });
      }
      
      noteContent.dispatchEvent(new Event('input'));
    } else {
      // Обычный Enter (не список) - также может изменить структуру DOM
      // Если currentNode === noteContent, браузер создаст новый div, и нужно обновить индексы
      const note = notes.find(n => n.id === selectedNoteId);
      const wasCurrentNodeNoteContentForNormalEnter = currentNode === noteContent;
      
      if (note && note.reminders && wasCurrentNodeNoteContentForNormalEnter) {
        // Браузер создаст новый div для первой строки
        // Напоминания на строке 0 должны остаться на строке 0 (которая станет div)
        // Используем requestAnimationFrame для обновления после создания div
        requestAnimationFrame(() => {
          if (note && note.reminders) {
            const html = noteContent.innerHTML;
            const newLines = getHTMLContentAsLines(html);
            
            note.reminders.forEach(reminder => {
              if (reminder.lineIndex === 0 && currentLineIndexBefore === 0 && newLines.length > 0) {
                const newLineText = getTextFromHTML(newLines[0]).trim();
                const reminderText = (reminder.text || '').trim();
                
                // Проверяем совпадение текста
                if (newLineText && reminderText) {
                  const checkLength = Math.min(15, Math.min(newLineText.length, reminderText.length));
                  if (checkLength > 0) {
                    const newLineStart = newLineText.substring(0, checkLength);
                    const reminderStart = reminderText.substring(0, checkLength);
                    
                    if (newLineText === reminderText || 
                        newLineStart === reminderStart ||
                        newLineText.includes(reminderStart) ||
                        reminderText.includes(newLineStart)) {
                      reminder.lineIndex = 0;
                      reminder.text = newLineText;
                    }
                  }
                }
              }
            });
            debouncedSave();
            window.electronAPI.scheduleReminder(selectedNoteId, note.reminders);
            updateReminderIndicators();
          }
        });
      }
    }
  }
});

function moveLineUp() {
  if (!selectedNoteId) return;
  
  const selection = window.getSelection();
  if (selection.rangeCount === 0) return;
  
  const range = selection.getRangeAt(0);
  const container = range.commonAncestorContainer;
  
  // Получаем текущую строку (div элемент)
  let currentNode = container.nodeType === Node.TEXT_NODE ? container.parentElement : container;
  while (currentNode && currentNode !== noteContent && !currentNode.tagName.match(/^(P|DIV|LI)$/i)) {
    currentNode = currentNode.parentElement;
  }
  
  if (!currentNode || currentNode === noteContent) return;
  
  // Ищем предыдущий div элемент
  const prevNode = currentNode.previousSibling;
  if (!prevNode || !prevNode.tagName.match(/^(P|DIV|LI)$/i)) return; // Нет предыдущей строки
  
  // Сохраняем позицию курсора в текущей строке
  const cursorOffset = range.startOffset;
  const cursorContainer = range.startContainer;
  
  // Получаем индексы строк для обновления напоминаний
  const currentLineIndex = getLineIndexFromCursor(noteContent);
  const prevLineIndex = currentLineIndex - 1;
  
  // Перемещаем элементы местами
  noteContent.insertBefore(currentNode, prevNode);
  
  // Восстанавливаем позицию курсора в перемещенной строке
  requestAnimationFrame(() => {
    // Находим текстовый узел в перемещенной строке
    let targetNode = currentNode;
    if (cursorContainer.nodeType === Node.TEXT_NODE) {
      // Ищем соответствующий текстовый узел в перемещенной строке
      const walker = document.createTreeWalker(
        currentNode,
        NodeFilter.SHOW_TEXT,
        null
      );
      let textNode = walker.nextNode();
      let offset = 0;
      while (textNode) {
        if (offset + textNode.textContent.length >= cursorOffset) {
          const newRange = document.createRange();
          newRange.setStart(textNode, Math.min(cursorOffset - offset, textNode.textContent.length));
          newRange.collapse(true);
          selection.removeAllRanges();
          selection.addRange(newRange);
          return;
        }
        offset += textNode.textContent.length;
        textNode = walker.nextNode();
      }
    }
    // Fallback: устанавливаем курсор в начало перемещенной строки
    const newRange = document.createRange();
    if (currentNode.firstChild && currentNode.firstChild.nodeType === Node.TEXT_NODE) {
      newRange.setStart(currentNode.firstChild, Math.min(cursorOffset, currentNode.firstChild.textContent.length));
    } else {
      newRange.setStart(currentNode, 0);
    }
    newRange.collapse(true);
    selection.removeAllRanges();
    selection.addRange(newRange);
  });
  
  // Обновляем индексы напоминаний
  const note = notes.find(n => n.id === selectedNoteId);
  if (note && note.reminders) {
    note.reminders.forEach(reminder => {
      if (reminder.lineIndex === currentLineIndex) {
        reminder.lineIndex = prevLineIndex;
      } else if (reminder.lineIndex === prevLineIndex) {
        reminder.lineIndex = currentLineIndex;
      }
    });
    
    note.updatedAt = new Date().toISOString();
    note.content = noteContent.innerHTML;
    
    // Обновляем напоминания в main процессе
    window.electronAPI.scheduleReminder(selectedNoteId, note.reminders);
    debouncedSave();
  } else {
    // Сохраняем даже без напоминаний
    const note = notes.find(n => n.id === selectedNoteId);
    if (note) {
      note.updatedAt = new Date().toISOString();
      note.content = noteContent.innerHTML;
      debouncedSave();
    }
  }
  
  noteContent.dispatchEvent(new Event('input'));
}

function moveLineDown() {
  if (!selectedNoteId) return;
  
  const selection = window.getSelection();
  if (selection.rangeCount === 0) return;
  
  const range = selection.getRangeAt(0);
  const container = range.commonAncestorContainer;
  
  // Получаем текущую строку (div элемент)
  let currentNode = container.nodeType === Node.TEXT_NODE ? container.parentElement : container;
  while (currentNode && currentNode !== noteContent && !currentNode.tagName.match(/^(P|DIV|LI)$/i)) {
    currentNode = currentNode.parentElement;
  }
  
  if (!currentNode || currentNode === noteContent) return;
  
  // Ищем следующий div элемент
  const nextNode = currentNode.nextSibling;
  if (!nextNode || !nextNode.tagName.match(/^(P|DIV|LI)$/i)) return; // Нет следующей строки
  
  // Сохраняем позицию курсора в текущей строке
  const cursorOffset = range.startOffset;
  const cursorContainer = range.startContainer;
  
  // Получаем индексы строк для обновления напоминаний
  const currentLineIndex = getLineIndexFromCursor(noteContent);
  const nextLineIndex = currentLineIndex + 1;
  
  // Перемещаем элементы местами: вставляем текущий элемент после следующего
  if (nextNode.nextSibling) {
    noteContent.insertBefore(currentNode, nextNode.nextSibling);
  } else {
    noteContent.appendChild(currentNode);
  }
  
  // Восстанавливаем позицию курсора в перемещенной строке
  requestAnimationFrame(() => {
    // Находим текстовый узел в перемещенной строке
    if (cursorContainer.nodeType === Node.TEXT_NODE) {
      // Ищем соответствующий текстовый узел в перемещенной строке
      const walker = document.createTreeWalker(
        currentNode,
        NodeFilter.SHOW_TEXT,
        null
      );
      let textNode = walker.nextNode();
      let offset = 0;
      while (textNode) {
        if (offset + textNode.textContent.length >= cursorOffset) {
          const newRange = document.createRange();
          newRange.setStart(textNode, Math.min(cursorOffset - offset, textNode.textContent.length));
          newRange.collapse(true);
          selection.removeAllRanges();
          selection.addRange(newRange);
          return;
        }
        offset += textNode.textContent.length;
        textNode = walker.nextNode();
      }
    }
    // Fallback: устанавливаем курсор в начало перемещенной строки
    const newRange = document.createRange();
    if (currentNode.firstChild && currentNode.firstChild.nodeType === Node.TEXT_NODE) {
      newRange.setStart(currentNode.firstChild, Math.min(cursorOffset, currentNode.firstChild.textContent.length));
    } else {
      newRange.setStart(currentNode, 0);
    }
    newRange.collapse(true);
    selection.removeAllRanges();
    selection.addRange(newRange);
  });
  
  // Обновляем индексы напоминаний
  const note = notes.find(n => n.id === selectedNoteId);
  if (note && note.reminders) {
    note.reminders.forEach(reminder => {
      if (reminder.lineIndex === currentLineIndex) {
        reminder.lineIndex = nextLineIndex;
      } else if (reminder.lineIndex === nextLineIndex) {
        reminder.lineIndex = currentLineIndex;
      }
    });
    
    note.updatedAt = new Date().toISOString();
    note.content = noteContent.innerHTML;
    
    // Обновляем напоминания в main процессе
    window.electronAPI.scheduleReminder(selectedNoteId, note.reminders);
    debouncedSave();
  } else {
    // Сохраняем даже без напоминаний
    const note = notes.find(n => n.id === selectedNoteId);
    if (note) {
      note.updatedAt = new Date().toISOString();
      note.content = noteContent.innerHTML;
      debouncedSave();
    }
  }
  
  noteContent.dispatchEvent(new Event('input'));
}

function navigateNotes(direction) {
  const items = Array.from(notesList.querySelectorAll('.note-item'));
  const currentIndex = items.findIndex(item => item.classList.contains('selected'));
  if (currentIndex === -1 && items.length > 0) {
    // Выбираем первую заметку без переключения фокуса
    const firstItem = items[0];
    const noteId = firstItem.dataset.noteId;
    if (noteId) {
      selectNote(noteId);
      // Сохраняем фокус на списке заметок
      notesList.focus();
      // Прокручиваем выбранную заметку в видимую область
      firstItem.scrollIntoView({ block: 'nearest' });
    }
    return;
  }
  const newIndex = currentIndex + direction;
  if (newIndex >= 0 && newIndex < items.length) {
    // Выбираем заметку без переключения фокуса
    const targetItem = items[newIndex];
    const noteId = targetItem.dataset.noteId;
    if (noteId) {
      selectNote(noteId);
      // Сохраняем фокус на списке заметок
      notesList.focus();
      // Прокручиваем выбранную заметку в видимую область
      targetItem.scrollIntoView({ block: 'nearest' });
    }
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

// Обработка полной перезагрузки заметок (при изменении файла извне)
window.electronAPI.onNotesReloaded(async (data) => {
  // Сохраняем текущую выбранную заметку
  const previousSelectedId = selectedNoteId;
  
  // Обновляем список заметок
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
  
  // Обновляем отображение
  renderNotes();
  
  // Восстанавливаем выбор заметки, если она еще существует
  if (previousSelectedId) {
    const noteExists = notes.some(n => n.id === previousSelectedId);
    if (noteExists) {
      selectNote(previousSelectedId);
    } else {
      // Заметка была удалена, показываем пустое состояние
      selectedNoteId = null;
      renderNoteContent();
    }
  } else {
    renderNoteContent();
  }
});

// ==================== ФУНКЦИИ ДЛЯ РАБОТЫ С НАПОМИНАНИЯМИ ====================

// Получить номер строки из позиции курсора
function getLineIndexFromCursor(editor) {
  // Для contentEditable используем Selection API
  const selection = window.getSelection();
  if (!selection.rangeCount) return 0;
  
  const range = selection.getRangeAt(0);
  const container = range.commonAncestorContainer;
  
  // Находим родительский элемент-строку (div или p)
  let lineElement = container.nodeType === Node.TEXT_NODE ? container.parentElement : container;
  
  // Ищем ближайший div или p
  while (lineElement && lineElement !== editor) {
    const tagName = lineElement.tagName.toLowerCase();
    if (tagName === 'div' || tagName === 'p') {
      // Подсчитываем количество предыдущих div/p элементов
      let lineIndex = 0;
      let sibling = lineElement.previousSibling;
      while (sibling) {
        if (sibling.nodeType === Node.ELEMENT_NODE) {
          const sTag = sibling.tagName.toLowerCase();
          if (sTag === 'div' || sTag === 'p') {
            lineIndex++;
          }
        }
        sibling = sibling.previousSibling;
      }
      return lineIndex;
    }
    lineElement = lineElement.parentElement;
  }
  
  // Fallback: если не нашли div/p, это означает, что курсор в тексте напрямую в editor
  // В этом случае проверяем, есть ли уже div элементы
  const hasDivs = Array.from(editor.childNodes).some(child => 
    child.nodeType === Node.ELEMENT_NODE && 
    (child.tagName.toLowerCase() === 'div' || child.tagName.toLowerCase() === 'p')
  );
  
  if (!hasDivs) {
    // Если нет div элементов, значит весь текст в одной строке (индекс 0)
    return 0;
  }
  
  // Если есть div элементы, но курсор не в них, считаем по тексту
  const textContent = editor.textContent || editor.innerText || '';
  return Math.max(0, textContent.substring(0, range.startOffset).split('\n').length - 1);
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
  console.log(`createOrUpdateReminder CALLED: lineIndex=${lineIndex}, datetime=${datetime}, reminderId=${reminderId}`);
  
  if (!selectedNoteId) {
    console.error('createOrUpdateReminder: selectedNoteId is null');
    return;
  }
  
  // ВАЖНО: проверяем, что lineIndex валидный
  if (lineIndex === null || lineIndex === undefined || isNaN(lineIndex)) {
    console.error(`createOrUpdateReminder: invalid lineIndex=${lineIndex}`);
    return;
  }
  
  const note = notes.find(n => n.id === selectedNoteId);
  if (!note) {
    console.error(`createOrUpdateReminder: note not found for selectedNoteId=${selectedNoteId}`);
    return;
  }
  
  if (!note.reminders) {
    note.reminders = [];
  }
  
  console.log(`createOrUpdateReminder: note.reminders.length BEFORE=${note.reminders.length}, reminderIds=${note.reminders.map(r => r.id).join(', ')}`);
  
  const html = noteContent.innerHTML;
  const lines = getHTMLContentAsLines(html);
  const lineText = getTextFromHTML(lines[lineIndex] || '');
  
  if (reminderId) {
    // Обновляем существующее напоминание
    console.log(`createOrUpdateReminder: Looking for reminder with id=${reminderId}`);
    const reminder = note.reminders.find(r => r.id === reminderId);
    if (reminder) {
      // Обновляем существующее напоминание, а не создаем новое
      console.log(`createOrUpdateReminder: FOUND reminder ${reminderId}, UPDATING it`);
      const oldDatetime = reminder.datetime;
      reminder.datetime = datetime;
      reminder.text = lineText;
      reminder.lineIndex = lineIndex; // ВАЖНО: сохраняем lineIndex при обновлении
      console.log(`Updated reminder ${reminderId}: lineIndex=${lineIndex}, oldDatetime=${oldDatetime}, newDatetime=${datetime}, text="${lineText.substring(0, 20)}"`);
    } else {
      // Если не нашли по ID, возможно было удалено - создаем новое
      console.warn(`createOrUpdateReminder: Reminder ${reminderId} not found in note.reminders, creating new one`);
      const reminder = {
        id: generateId(),
        lineIndex: lineIndex,
        datetime: datetime,
        text: lineText
      };
      note.reminders.push(reminder);
      console.log(`Created reminder ${reminder.id}: lineIndex=${lineIndex}, text="${lineText.substring(0, 20)}"`);
    }
  } else {
    // Создаем новое напоминание
    console.log(`createOrUpdateReminder: reminderId is null, CREATING new reminder`);
    const reminder = {
      id: generateId(),
      lineIndex: lineIndex, // ВАЖНО: сохраняем lineIndex
      datetime: datetime,
      text: lineText
    };
    note.reminders.push(reminder);
    console.log(`Created reminder ${reminder.id}: lineIndex=${lineIndex}, text="${lineText.substring(0, 20)}"`);
  }
  
  console.log(`createOrUpdateReminder: note.reminders.length AFTER=${note.reminders.length}, reminderIds=${note.reminders.map(r => r.id).join(', ')}`);
  
  note.updatedAt = new Date().toISOString();
  debouncedSave();
  
  // Обновляем индикаторы без полной перерисовки контента
  updateReminderIndicators();
  
  // Отправляем напоминание в main процесс для планирования
  window.electronAPI.scheduleReminder(selectedNoteId, note.reminders);
  
  // Восстанавливаем позицию курсора после обновления
  requestAnimationFrame(() => {
    restoreSelection();
    noteContent.focus();
  });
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
  nextMonday.setHours(11, 30, 0, 0);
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
  console.log(`openReminderModal: lineIndex=${lineIndex}, reminderId=${reminderId}`);
  
  // Сохраняем позицию курсора перед открытием модального окна
  saveSelection();
  
  currentReminderLineIndex = lineIndex;
  currentReminderId = reminderId;
  
  console.log(`openReminderModal: Set currentReminderLineIndex=${currentReminderLineIndex}, currentReminderId=${currentReminderId}`);
  
  if (reminderId && selectedNoteId) {
    const note = notes.find(n => n.id === selectedNoteId);
    if (note && note.reminders) {
      const reminder = note.reminders.find(r => r.id === reminderId);
      if (reminder) {
        console.log(`openReminderModal: Editing reminder ${reminderId}, datetime=${reminder.datetime}`);
        // При редактировании используем кастомную дату/время
        const datetime = new Date(reminder.datetime);
        console.log(`openReminderModal: Parsed datetime=${datetime.toISOString()}`);
        
        // ВАЖНО: сначала устанавливаем preset, затем значения, затем вызываем updateReminderFields
        reminderPreset.value = 'custom';
        reminderDateInput.value = datetime.toISOString().split('T')[0];
        reminderTimeInput.value = datetime.toTimeString().slice(0, 5);
        console.log(`openReminderModal: Set date=${reminderDateInput.value}, time=${reminderTimeInput.value}`);
        
        reminderDeleteBtn.style.display = 'block';
        reminderModal.querySelector('h3').textContent = 'Редактировать напоминание';
        updateReminderFields(); // Показываем поля даты/времени
      } else {
        console.warn(`openReminderModal: Reminder ${reminderId} not found in note.reminders`);
        // Если не найдено, используем значения по умолчанию
        reminderPreset.value = 'tomorrow';
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        tomorrow.setHours(11, 30, 0, 0);
        reminderDateInput.value = tomorrow.toISOString().split('T')[0];
        reminderTimeInput.value = '11:30';
        reminderDaysInput.value = '1';
        reminderDeleteBtn.style.display = 'none';
        reminderModal.querySelector('h3').textContent = 'Создать напоминание';
        updateReminderFields();
      }
    } else {
      // Если заметка не найдена, используем значения по умолчанию
      reminderPreset.value = 'tomorrow';
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(11, 30, 0, 0);
      reminderDateInput.value = tomorrow.toISOString().split('T')[0];
      reminderTimeInput.value = '09:00';
      reminderDaysInput.value = '1';
      reminderDeleteBtn.style.display = 'none';
      reminderModal.querySelector('h3').textContent = 'Создать напоминание';
      updateReminderFields();
    }
  } else {
    // Устанавливаем значения по умолчанию (завтра в 9:00)
    reminderPreset.value = 'tomorrow';
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(11, 30, 0, 0);
    reminderDateInput.value = tomorrow.toISOString().split('T')[0];
    reminderTimeInput.value = '09:00';
    reminderDaysInput.value = '1';
    reminderDeleteBtn.style.display = 'none';
    reminderModal.querySelector('h3').textContent = 'Создать напоминание';
    updateReminderFields();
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
  // ВАЖНО: проверяем, что lineIndex установлен
  if (currentReminderLineIndex === null || currentReminderLineIndex === undefined) {
    console.error('Cannot save reminder: currentReminderLineIndex is null/undefined');
    alert('Ошибка: не удалось определить строку для напоминания');
    return;
  }
  
  const lineIndex = currentReminderLineIndex;
  const reminderId = currentReminderId; // ВАЖНО: сохраняем reminderId перед закрытием модального окна
  
  console.log(`saveReminderFromModal: lineIndex=${lineIndex}, reminderId=${reminderId}, currentReminderId=${currentReminderId}`);
  
  const preset = reminderPreset.value;
  let datetime;
  
  const now = new Date();
  const defaultTime = '11:30';
  
  switch (preset) {
    case 'tomorrow':
      datetime = new Date(now);
      datetime.setDate(now.getDate() + 1);
      datetime.setHours(11, 30, 0, 0);
      break;
      
    case 'day-after-tomorrow':
      datetime = new Date(now);
      datetime.setDate(now.getDate() + 2);
      datetime.setHours(11, 30, 0, 0);
      break;
      
    case 'next-monday':
      datetime = getNextMonday();
      break;
      
    case 'next-week':
      datetime = new Date(now);
      datetime.setDate(now.getDate() + 7);
      datetime.setHours(11, 30, 0, 0);
      break;
      
    case 'custom-days':
      const days = parseInt(reminderDaysInput.value) || 1;
      if (days < 1) {
        alert('Количество дней должно быть больше 0');
        return;
      }
      datetime = new Date(now);
      datetime.setDate(now.getDate() + days);
      datetime.setHours(11, 30, 0, 0);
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
  
  // ВАЖНО: НЕ закрываем модальное окно до вызова createOrUpdateReminder,
  // чтобы currentReminderId был доступен. Закрываем после.
  console.log(`Saving reminder: lineIndex=${lineIndex}, datetime=${datetime.toISOString()}, reminderId=${reminderId}`);
  createOrUpdateReminder(lineIndex, datetime.toISOString(), reminderId);
  
  // Закрываем модальное окно после создания/обновления
  closeReminderModal();
}

// Обновить индикаторы напоминаний в редакторе
function updateReminderIndicators() {
  clearReminderIndicators();
  
  if (!selectedNoteId) return;
  
  const note = notes.find(n => n.id === selectedNoteId);
  if (!note || !note.reminders || note.reminders.length === 0) return;
  
  const container = document.querySelector('.note-editor-container');
  const editor = noteContent;
  const html = editor.innerHTML;
  const lines = getHTMLContentAsLines(html);
  
  // Получаем стили editor
  const style = getComputedStyle(editor);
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
  
  // Получаем все прямые дочерние элементы редактора
  const allChildren = Array.from(editor.childNodes);
  const containerRect = container.getBoundingClientRect();
  const editorRect = editor.getBoundingClientRect();
  
  // Создаем карту индекс -> элемент строки
  // ВАЖНО: используем тот же алгоритм подсчета, что и в getLineIndexFromCursor
  const lineElementMap = new Map();
  let divIndex = 0;
  
  for (const child of allChildren) {
    if (child.nodeType === Node.ELEMENT_NODE) {
      const tagName = child.tagName.toLowerCase();
      if (tagName === 'div' || tagName === 'p') {
        lineElementMap.set(divIndex, child);
        divIndex++;
      }
    }
  }
  
  // Добавляем интерактивные элементы для клика
  note.reminders.forEach(reminder => {
    const lineIndex = reminder.lineIndex;
    
    // Проверяем, что lineIndex существует и является валидным числом
    if (lineIndex === null || lineIndex === undefined || isNaN(lineIndex)) {
      console.warn(`Reminder ${reminder.id} has invalid lineIndex: ${lineIndex}, skipping indicator`);
      return;
    }
    
    if (lineIndex >= 0 && lineIndex < lines.length) {
      const line = getTextFromHTML(lines[lineIndex]);
      
      // Находим реальный DOM элемент строки по индексу
      const lineElement = lineElementMap.get(lineIndex);
      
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
      
      // Вычисляем позицию относительно контейнера
      let x, y;
      
      if (lineElement) {
        // Используем реальные размеры элемента строки
        const lineRect = lineElement.getBoundingClientRect();
        
        // Находим последний непустой текстовый узел в строке для точного измерения
        let lastTextNode = null;
        const walker = document.createTreeWalker(
          lineElement,
          NodeFilter.SHOW_TEXT,
          null,
          false
        );
        
        let node;
        while (node = walker.nextNode()) {
          if (node.textContent.trim()) {
            lastTextNode = node;
          }
        }
        
        // Если нашли текстовый узел, используем его для измерения
        if (lastTextNode && lastTextNode.parentElement) {
          const range = document.createRange();
          range.selectNodeContents(lastTextNode);
          const rangeRect = range.getBoundingClientRect();
          
          // Позиция X = конец текста в строке + отступ
          x = rangeRect.right - containerRect.left + 4;
          // Позиция Y = верхняя граница строки относительно контейнера
          y = lineRect.top - containerRect.top;
        } else {
          // Fallback: используем измеренную ширину текста
          x = lineRect.left - containerRect.left + lineWidth + 4;
          y = lineRect.top - containerRect.top;
        }
      } else {
        // Fallback: используем расчет по индексу только если элемент не найден
        // Это может произойти, если строка еще не создана как div элемент
        // X позиция
        x = editorRect.left - containerRect.left + paddingLeft + lineWidth + 4;
        // Y позиция - рассчитываем от начала редактора
        // НЕ используем editorRect.top, так как контейнер уже имеет правильную позицию
        y = paddingTop + (lineIndex * lineHeight) + (lineHeight - fontSize) / 2 - 2;
      }
      
      // Устанавливаем позицию с минимальными значениями для безопасности
      indicator.style.left = `${Math.max(0, x)}px`;
      indicator.style.top = `${Math.max(0, y)}px`;
      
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

// Cmd+R уже обрабатывается в основном обработчике keydown выше

window.electronAPI.onNoteWindowClosed((noteId) => {
  openNoteWindows.delete(noteId);
  renderNotes();
});

// Обработка фокуса на заметку из уведомления
window.electronAPI.onFocusNote((noteId) => {
  selectNote(noteId);
  noteContent.focus();
});

// Обработка команды из меню
window.electronAPI.onMenuNewNote(() => {
  createNote();
});

// Инициализация
loadNotes();

