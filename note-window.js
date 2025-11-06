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
const formatBoldBtn = document.getElementById('format-bold');
const formatStrikeBtn = document.getElementById('format-strike');

let currentReminderLineIndex = null;
let currentReminderId = null;
let savedSelection = null;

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

// Получить текст из HTML строки
function getTextFromHTML(html) {
  if (!html) return '';
  const tempDiv = document.createElement('div');
  tempDiv.innerHTML = html;
  return tempDiv.textContent || tempDiv.innerText || '';
}

// Получить HTML контент по строкам
function getHTMLContentAsLines(html) {
  if (!html) return [''];
  let processed = html.replace(/<br\s*\/?>/gi, '\n');
  processed = processed.replace(/<\/div>/gi, '\n');
  processed = processed.replace(/<\/p>/gi, '\n');
  const lines = processed.split('\n');
  return lines.length > 0 ? lines : [''];
}

async function debouncedSave() {
  if (saveTimeout) clearTimeout(saveTimeout);
  saveTimeout = setTimeout(async () => {
    if (!noteId || !note) return;
    
    const updates = {
      title: noteTitleInput.value.trim() || 'New Note',
      content: noteContent.innerHTML,
      updatedAt: new Date().toISOString()
    };
    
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
    saveSelection();
    noteContent.innerHTML = note.content || '';
    setTimeout(() => {
      restoreSelection();
      updateReminderIndicators();
    }, 0);
    updateRelativeTime();
    noteContent.focus();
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
      window.electronAPI.scheduleReminder(noteId, []);
      debouncedSave();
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
      window.electronAPI.scheduleReminder(noteId, note.reminders);
    }
  }
  
  debouncedSave();
  
  // Обновляем индикаторы напоминаний
  requestAnimationFrame(() => {
    updateReminderIndicators();
  });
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


// Обновление состояния кнопок форматирования
noteContent.addEventListener('selectionchange', updateFormatButtons);
noteContent.addEventListener('keyup', updateFormatButtons);
noteContent.addEventListener('mouseup', updateFormatButtons);

// Поддержка списков и перемещения строк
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
  
  if (e.key === 'Tab' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    // Увеличение отступа для contentEditable - добавляем пробелы в начало строки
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
    
    // Если это первый элемент или currentNode === noteContent, работаем с текстом напрямую
    if (currentNode === noteContent || !currentNode.previousSibling) {
      // Это первая строка или весь текст в одном узле
      const textBefore = currentNode === noteContent ? noteContent.textContent || '' : currentNode.textContent || '';
      const listMatchBefore = textBefore.match(/^(\s*)([-*+]\s|(\d+\.\s))/);
      
      // Просто вставляем 2 пробела в начало через insertText
      const startRange = document.createRange();
      if (currentNode === noteContent) {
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
    
    // Получаем текущий lineIndex ПЕРЕД любыми изменениями DOM
    const currentLineIndexBefore = getLineIndexFromCursor(noteContent);
    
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
      if (note && note.reminders && note.reminders.length > 0) {
        // Если мы создали div для первой строки, обновляем напоминания на строке 0
        // Используем setTimeout, чтобы дать DOM время обновиться
        requestAnimationFrame(() => {
          const html = noteContent.innerHTML;
          const newLines = getHTMLContentAsLines(html);
          
          note.reminders.forEach(reminder => {
            if (reminder.lineIndex === 0 && currentLineIndexBefore === 0) {
              // Напоминание было на строке 0, которая теперь стала div
              // Проверяем, что текст совпадает
              if (newLines.length > 0) {
                const newLineText = getTextFromHTML(newLines[0]).trim();
                const reminderText = (reminder.text || '').trim();
                
                // Если тексты совпадают или похожи, оставляем на строке 0
                if (newLineText && reminderText && 
                    (newLineText === reminderText || 
                     newLineText.includes(reminderText.substring(0, Math.min(10, reminderText.length))) ||
                     reminderText.includes(newLineText.substring(0, Math.min(10, newLineText.length))))) {
                  reminder.lineIndex = 0;
                  reminder.text = newLineText; // Обновляем текст
                }
              }
            }
          });
          
          // Сохраняем обновленные индексы
          debouncedSave();
          window.electronAPI.scheduleReminder(noteId, note.reminders);
        });
      }
      
      noteContent.dispatchEvent(new Event('input'));
    } else {
      // Обычный Enter (не список) - также может изменить структуру DOM
      // Если currentNode === noteContent, браузер создаст новый div, и нужно обновить индексы
      if (note && note.reminders && currentNode === noteContent) {
        // Браузер создаст новый div для первой строки
        // Напоминания на строке 0 должны остаться на строке 0 (которая станет div)
        // Используем MutationObserver или обновим после того, как браузер создаст div
        setTimeout(() => {
          if (note && note.reminders) {
            note.reminders.forEach(reminder => {
              if (reminder.lineIndex === 0 && currentLineIndexBefore === 0) {
                // Оставляем на строке 0, так как первая строка теперь стала div
                reminder.lineIndex = 0;
              }
            });
            debouncedSave();
            window.electronAPI.scheduleReminder(noteId, note.reminders);
            updateReminderIndicators();
          }
        }, 0);
      }
    }
  } else if (e.altKey && e.key === 'ArrowUp' && !e.metaKey && !e.ctrlKey) {
    e.preventDefault();
    moveLineUp();
  } else if (e.altKey && e.key === 'ArrowDown' && !e.metaKey && !e.ctrlKey) {
    e.preventDefault();
    moveLineDown();
  }
  // Примечание: функции moveLineUp/Down пока используют старый API textarea
  // Их нужно будет обновить для работы с contentEditable
  /*
  // Старый код для textarea (удален)
  if (e.key === 'Tab' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    // Увеличение отступа текущей строки
    const textarea = e.target;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const value = textarea.value;
    
    // Находим текущую строку
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    const lineEnd = value.indexOf('\n', start);
    const actualLineEnd = lineEnd === -1 ? value.length : lineEnd;
    const currentLine = value.substring(lineStart, actualLineEnd);
    
    // Добавляем отступ (2 пробела)
    const indent = '  ';
    const newLine = indent + currentLine;
    const newValue = value.substring(0, lineStart) + newLine + value.substring(actualLineEnd);
    textarea.value = newValue;
    
    // Обновляем позицию курсора
    const newStart = start + indent.length;
    const newEnd = end + indent.length;
    textarea.setSelectionRange(newStart, newEnd);
    noteContent.dispatchEvent(new Event('input'));
  } else if (e.key === 'Tab' && e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    // Уменьшение отступа текущей строки
    const textarea = e.target;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const value = textarea.value;
    
    // Находим текущую строку
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    const lineEnd = value.indexOf('\n', start);
    const actualLineEnd = lineEnd === -1 ? value.length : lineEnd;
    const currentLine = value.substring(lineStart, actualLineEnd);
    
    // Проверяем, есть ли маркер списка
    const listMatch = currentLine.match(/^(\s*)([-*+]\s|(\d+\.\s))/);
    
    // Убираем отступ с начала строки
    let newLine = currentLine;
    let removedIndent = 0;
    
    if (newLine.startsWith('  ')) {
      // Убираем 2 пробела
      newLine = newLine.substring(2);
      removedIndent = 2;
    } else if (newLine.startsWith('\t')) {
      // Убираем табуляцию
      newLine = newLine.substring(1);
      removedIndent = 1;
    } else if (newLine.startsWith(' ')) {
      // Убираем один пробел
      newLine = newLine.substring(1);
      removedIndent = 1;
    } else if (listMatch && listMatch[1].length === 0) {
      // Маркер списка без отступа - удаляем маркер, превращаем в обычную строку
      const marker = listMatch[2];
      const textAfterMarker = currentLine.substring(listMatch[0].length);
      newLine = textAfterMarker;
      removedIndent = marker.length;
    } else {
      // Нет отступа и нет маркера списка - ничего не делаем
      return;
    }
    
    // Обновляем содержимое
    const newValue = value.substring(0, lineStart) + newLine + value.substring(actualLineEnd);
    textarea.value = newValue;
    
    // Обновляем позицию курсора
    const newStart = Math.max(lineStart, start - removedIndent);
    const newEnd = Math.max(lineStart, end - removedIndent);
    textarea.setSelectionRange(newStart, newEnd);
    noteContent.dispatchEvent(new Event('input'));
  } else if ((e.metaKey || e.ctrlKey) && e.key === 'r') {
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
    
    // Находим начало текущей строки
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    // Находим конец текущей строки
    const lineEnd = value.indexOf('\n', start);
    const actualLineEnd = lineEnd === -1 ? value.length : lineEnd;
    
    // Получаем всю текущую строку (от начала до конца строки)
    const currentLine = value.substring(lineStart, actualLineEnd);
    
    // Проверка на маркер списка в начале строки
    const listMatch = currentLine.match(/^(\s*)([-*+]\s|(\d+\.\s))/);
    if (listMatch) {
      e.preventDefault();
      const indent = listMatch[1];
      const marker = listMatch[2];
      const isNumbered = /^\d+\.\s/.test(marker);
      
      // Если строка пустая (только маркер и пробелы), создаем новый элемент
      // Если в строке есть текст, создаем новый элемент
      const textAfterMarker = currentLine.substring(listMatch[0].length).trim();
      
      // Для нумерованных списков увеличиваем номер
      let newMarker = marker;
      if (isNumbered) {
        const numberMatch = marker.match(/^(\d+)\.\s/);
        if (numberMatch) {
          const currentNumber = parseInt(numberMatch[1]);
          newMarker = `${currentNumber + 1}. `;
        }
      }
      
      // Создаем новую строку с маркером
      const newLine = '\n' + indent + newMarker;
      const newValue = value.substring(0, start) + newLine + value.substring(end);
      textarea.value = newValue;
      
      // Устанавливаем курсор после нового маркера
      const newPos = start + newLine.length;
      textarea.setSelectionRange(newPos, newPos);
      noteContent.dispatchEvent(new Event('input'));
    }
  }
  */
});

function moveLineUp() {
  if (!noteId || !note) return;
  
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
  if (note.reminders) {
    note.reminders.forEach(reminder => {
      if (reminder.lineIndex === currentLineIndex) {
        reminder.lineIndex = prevLineIndex;
      } else if (reminder.lineIndex === prevLineIndex) {
        reminder.lineIndex = currentLineIndex;
      }
    });
    
    note.updatedAt = new Date().toISOString();
    note.content = noteContent.innerHTML;
    window.electronAPI.scheduleReminder(noteId, note.reminders);
    debouncedSave();
  } else {
    // Сохраняем даже без напоминаний
    note.updatedAt = new Date().toISOString();
    note.content = noteContent.innerHTML;
    debouncedSave();
  }
  
  noteContent.dispatchEvent(new Event('input'));
}

function moveLineDown() {
  if (!noteId || !note) return;
  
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
  if (note.reminders) {
    note.reminders.forEach(reminder => {
      if (reminder.lineIndex === currentLineIndex) {
        reminder.lineIndex = nextLineIndex;
      } else if (reminder.lineIndex === nextLineIndex) {
        reminder.lineIndex = currentLineIndex;
      }
    });
    
    note.updatedAt = new Date().toISOString();
    note.content = noteContent.innerHTML;
    window.electronAPI.scheduleReminder(noteId, note.reminders);
    debouncedSave();
  } else {
    // Сохраняем даже без напоминаний
    note.updatedAt = new Date().toISOString();
    note.content = noteContent.innerHTML;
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
  
  noteTitleInput.value = note.title || 'New Note';
  saveSelection();
  noteContent.innerHTML = note.content || '';
  setTimeout(() => {
    restoreSelection();
    updateReminderIndicators();
  }, 0);
  updateRelativeTime();
  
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

// Обработка полной перезагрузки заметок (при изменении файла извне)
window.electronAPI.onNotesReloaded(async (data) => {
  // Перезагружаем текущую заметку, если она еще существует
  if (noteId) {
    const updatedNote = data.notes.find(n => n.id === noteId);
    if (updatedNote) {
      const wasFocused = document.activeElement === noteContent || document.activeElement === noteTitleInput;
      
      note = updatedNote;
      noteTitleInput.value = note.title || 'New Note';
      saveSelection();
      noteContent.innerHTML = note.content || '';
      setTimeout(() => {
        restoreSelection();
        updateReminderIndicators();
      }, 0);
      updateRelativeTime();
      
      // Восстанавливаем фокус
      if (wasFocused) {
        if (document.activeElement === noteContent) {
          noteContent.focus();
        } else if (document.activeElement === noteTitleInput) {
          noteTitleInput.focus();
        }
      }
    } else {
      // Заметка была удалена, закрываем окно
      window.close();
    }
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

// Создать или обновить напоминание
function createOrUpdateReminder(lineIndex, datetime, reminderId = null) {
  console.log(`createOrUpdateReminder CALLED (note-window): lineIndex=${lineIndex}, datetime=${datetime}, reminderId=${reminderId}`);
  
  if (!noteId || !note) {
    console.error('createOrUpdateReminder (note-window): noteId or note is null');
    return;
  }
  
  // ВАЖНО: проверяем, что lineIndex валидный
  if (lineIndex === null || lineIndex === undefined || isNaN(lineIndex)) {
    console.error(`createOrUpdateReminder (note-window): invalid lineIndex=${lineIndex}`);
    return;
  }
  
  if (!note.reminders) {
    note.reminders = [];
  }
  
  console.log(`createOrUpdateReminder (note-window): note.reminders.length BEFORE=${note.reminders.length}, reminderIds=${note.reminders.map(r => r.id).join(', ')}`);
  
  const html = noteContent.innerHTML;
  const lines = getHTMLContentAsLines(html);
  const lineText = getTextFromHTML(lines[lineIndex] || '');
  
  if (reminderId) {
    // Обновляем существующее напоминание
    console.log(`createOrUpdateReminder (note-window): Looking for reminder with id=${reminderId}`);
    const reminder = note.reminders.find(r => r.id === reminderId);
    if (reminder) {
      // Обновляем существующее напоминание, а не создаем новое
      console.log(`createOrUpdateReminder (note-window): FOUND reminder ${reminderId}, UPDATING it`);
      const oldDatetime = reminder.datetime;
      reminder.datetime = datetime;
      reminder.text = lineText;
      reminder.lineIndex = lineIndex; // ВАЖНО: сохраняем lineIndex при обновлении
      console.log(`Updated reminder ${reminderId}: lineIndex=${lineIndex}, oldDatetime=${oldDatetime}, newDatetime=${datetime}, text="${lineText.substring(0, 20)}"`);
    } else {
      // Если не нашли по ID, возможно было удалено - создаем новое
      console.warn(`createOrUpdateReminder (note-window): Reminder ${reminderId} not found, creating new one`);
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
    console.log(`createOrUpdateReminder (note-window): reminderId is null, CREATING new reminder`);
    const reminder = {
      id: generateId(),
      lineIndex: lineIndex, // ВАЖНО: сохраняем lineIndex
      datetime: datetime,
      text: lineText
    };
    note.reminders.push(reminder);
    console.log(`Created reminder ${reminder.id}: lineIndex=${lineIndex}, text="${lineText.substring(0, 20)}"`);
  }
  
  console.log(`createOrUpdateReminder (note-window): note.reminders.length AFTER=${note.reminders.length}, reminderIds=${note.reminders.map(r => r.id).join(', ')}`);
  
  note.updatedAt = new Date().toISOString();
  debouncedSave();
  
  // Обновляем индикаторы без полной перерисовки контента
  updateReminderIndicators();
  
  // Отправляем напоминание в main процесс для планирования
  window.electronAPI.scheduleReminder(noteId, note.reminders);
  
  // Восстанавливаем позицию курсора после обновления
  requestAnimationFrame(() => {
    restoreSelection();
    noteContent.focus();
  });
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
  console.log(`openReminderModal (note-window): lineIndex=${lineIndex}, reminderId=${reminderId}`);
  
  // Сохраняем позицию курсора перед открытием модального окна
  saveSelection();
  
  currentReminderLineIndex = lineIndex;
  currentReminderId = reminderId;
  
  console.log(`openReminderModal (note-window): Set currentReminderLineIndex=${currentReminderLineIndex}, currentReminderId=${currentReminderId}`);
  
  if (reminderId && note && note.reminders) {
    const reminder = note.reminders.find(r => r.id === reminderId);
    if (reminder) {
      console.log(`openReminderModal (note-window): Editing reminder ${reminderId}, datetime=${reminder.datetime}`);
      // При редактировании используем кастомную дату/время
      const datetime = new Date(reminder.datetime);
      console.log(`openReminderModal (note-window): Parsed datetime=${datetime.toISOString()}`);
      
      // ВАЖНО: сначала устанавливаем preset, затем значения, затем вызываем updateReminderFields
      reminderPreset.value = 'custom';
      reminderDateInput.value = datetime.toISOString().split('T')[0];
      reminderTimeInput.value = datetime.toTimeString().slice(0, 5);
      console.log(`openReminderModal (note-window): Set date=${reminderDateInput.value}, time=${reminderTimeInput.value}`);
      
      reminderDeleteBtn.style.display = 'block';
      reminderModal.querySelector('h3').textContent = 'Редактировать напоминание';
      updateReminderFields(); // Показываем поля даты/времени
    } else {
      console.warn(`openReminderModal (note-window): Reminder ${reminderId} not found in note.reminders`);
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
    // Устанавливаем значения по умолчанию (завтра в 9:00)
    reminderPreset.value = 'tomorrow';
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(9, 0, 0, 0);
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
  console.log(`closeReminderModal (note-window): currentReminderLineIndex=${currentReminderLineIndex}, currentReminderId=${currentReminderId}`);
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
  
  console.log(`saveReminderFromModal (note-window): lineIndex=${lineIndex}, reminderId=${reminderId}, currentReminderId=${currentReminderId}`);
  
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
  console.log(`Saving reminder (note-window): lineIndex=${lineIndex}, datetime=${datetime.toISOString()}, reminderId=${reminderId}`);
  createOrUpdateReminder(lineIndex, datetime.toISOString(), reminderId);
  
  // Закрываем модальное окно после создания/обновления
  closeReminderModal();
}

// Обновить индикаторы напоминаний в редакторе
function updateReminderIndicators() {
  clearReminderIndicators();
  
  if (!noteId || !note) return;
  
  if (!note.reminders || note.reminders.length === 0) return;
  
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
      
      // Отладочная информация
      console.log(`Reminder ${reminder.id}: lineIndex=${lineIndex}, x=${x.toFixed(2)}, y=${y.toFixed(2)}, hasElement=${!!lineElement}, lineWidth=${lineWidth.toFixed(2)}, lineElementsMap.size=${lineElementMap.size}`);
      if (lineElement) {
        const lineRect = lineElement.getBoundingClientRect();
        console.log(`  lineElement rect: top=${lineRect.top.toFixed(2)}, left=${lineRect.left.toFixed(2)}, containerRect: top=${containerRect.top.toFixed(2)}, left=${containerRect.left.toFixed(2)}`);
      }
      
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

