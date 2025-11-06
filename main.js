const { app, BrowserWindow, ipcMain, Notification, Menu, dialog } = require('electron');
const path = require('path');
const fs = require('fs').promises;
const fsSync = require('fs');

const DATA_FILE = path.join(app.getPath('userData'), 'notes.json');
const WINDOWS_FILE = path.join(app.getPath('userData'), 'windows.json');

let mainWindow = null;
const noteWindows = new Map(); // Map<noteId, BrowserWindow>
const scheduledReminders = new Map(); // Map<reminderId, timeout>
let lastModified = null; // Для отслеживания изменений файла

// Создание главного окна
async function createMainWindow() {
  // Загружаем сохраненные позиции окон
  const savedWindows = await loadWindows();
  const mainWindowBounds = savedWindows.mainWindowBounds || { width: 1200, height: 800 };
  
  mainWindow = new BrowserWindow({
    ...mainWindowBounds,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    },
    titleBarStyle: 'hidden',
    frame: false,
    backgroundColor: '#ffffff',
    titleBarOverlay: {
      color: '#f5f5f5',
      symbolColor: '#333',
      height: 40
    }
  });

  mainWindow.loadFile('index.html');

  // Сохранение позиции главного окна
  mainWindow.on('moved', async () => {
    if (!mainWindow.isDestroyed()) {
      await saveMainWindowBounds();
    }
  });

  mainWindow.on('resized', async () => {
    if (!mainWindow.isDestroyed()) {
      await saveMainWindowBounds();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Создание окна редактирования заметки
function createNoteWindow(noteId) {
  if (noteWindows.has(noteId)) {
    noteWindows.get(noteId).focus();
    return;
  }

  const noteWindow = new BrowserWindow({
    width: 800,
    height: 600,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    },
    titleBarStyle: 'hidden',
    frame: false,
    backgroundColor: '#ffffff',
    titleBarOverlay: {
      color: '#ffffff',
      symbolColor: '#333',
      height: 40
    }
  });

  noteWindow.loadFile('note-window.html');
  noteWindow.webContents.once('did-finish-load', () => {
    noteWindow.webContents.executeJavaScript(`window.noteId = "${noteId}"; window.dispatchEvent(new Event('noteIdReady'));`);
  });

  noteWindow.on('moved', async () => {
    if (!noteWindow.isDestroyed()) {
      await saveAllWindows();
      if (!noteWindow.isDestroyed()) {
        noteWindow.webContents.send('window-moved');
      }
    }
  });

  noteWindow.on('resized', async () => {
    if (!noteWindow.isDestroyed()) {
      await saveAllWindows();
      if (!noteWindow.isDestroyed()) {
        noteWindow.webContents.send('window-resized');
      }
    }
  });

  noteWindow.on('closed', () => {
    noteWindows.delete(noteId);
    if (mainWindow) {
      mainWindow.webContents.send('note-window-closed', noteId);
    }
  });

  noteWindows.set(noteId, noteWindow);
}

// Загрузка данных заметок
async function loadNotes() {
  try {
    const data = await fs.readFile(DATA_FILE, 'utf-8');
    return JSON.parse(data);
  } catch (error) {
    return { notes: [] };
  }
}

// Сохранение данных заметок
async function saveNotes(data) {
  await fs.writeFile(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
  // Обновляем время последней модификации для отслеживания
  try {
    const stats = await fs.stat(DATA_FILE);
    lastModified = stats.mtimeMs;
  } catch (error) {
    // Игнорируем ошибку
  }
}

// Загрузка сохраненных окон
async function loadWindows() {
  try {
    const data = await fs.readFile(WINDOWS_FILE, 'utf-8');
    return JSON.parse(data);
  } catch (error) {
    return { windows: [], mainWindowBounds: null };
  }
}

// Сохранение позиции главного окна
async function saveMainWindowBounds() {
  try {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    
    const bounds = mainWindow.getBounds();
    const savedWindows = await loadWindows();
    savedWindows.mainWindowBounds = bounds;
    
    await fs.writeFile(WINDOWS_FILE, JSON.stringify(savedWindows, null, 2), 'utf-8');
  } catch (error) {
    console.error('Error saving main window bounds:', error);
  }
}

// Сохранение окон
async function saveWindows() {
  const windows = [];
  noteWindows.forEach((window, noteId) => {
    const bounds = window.getBounds();
    windows.push({ noteId, bounds });
  });
  await fs.writeFile(WINDOWS_FILE, JSON.stringify({ windows }, null, 2), 'utf-8');
}

// IPC обработчики
ipcMain.handle('load-notes', async () => {
  const data = await loadNotes();
  // Автоочистка: удаление заметок, удаленных более 24 часов назад
  const now = Date.now();
  data.notes = data.notes.filter(note => {
    if (note.deletedAt) {
      const deletedTime = new Date(note.deletedAt).getTime();
      return (now - deletedTime) < 24 * 60 * 60 * 1000;
    }
    return true;
  });
  await saveNotes(data);
  return data;
});

ipcMain.handle('save-notes', async (event, notes) => {
  const data = await loadNotes();
  data.notes = notes;
  await saveNotes(data);
  return true;
});

ipcMain.handle('create-note-window', (event, noteId) => {
  createNoteWindow(noteId);
});

ipcMain.handle('close-note-window', (event, noteId) => {
  if (noteWindows.has(noteId)) {
    const window = noteWindows.get(noteId);
    if (!window.isDestroyed()) {
      window.close();
    }
  }
});

ipcMain.handle('get-note', async (event, noteId) => {
  const data = await loadNotes();
  const note = data.notes.find(n => n.id === noteId);
  if (!note) {
    return null;
  }
  // Возвращаем копию заметки, чтобы избежать проблем с синхронизацией
  return JSON.parse(JSON.stringify(note));
});

ipcMain.handle('update-note', async (event, noteId, updates) => {
  const data = await loadNotes();
  const noteIndex = data.notes.findIndex(n => n.id === noteId);
  if (noteIndex !== -1) {
    data.notes[noteIndex] = { ...data.notes[noteIndex], ...updates };
    await saveNotes(data);
    // Синхронизация с другими окнами
    if (mainWindow) {
      mainWindow.webContents.send('note-updated', noteId, data.notes[noteIndex]);
    }
    if (noteWindows.has(noteId)) {
      noteWindows.get(noteId).webContents.send('note-updated', data.notes[noteIndex]);
    }
    return data.notes[noteIndex];
  }
  return null;
});

ipcMain.handle('save-window-position', async (event, noteId, bounds) => {
  const windows = await loadWindows();
  const windowIndex = windows.windows.findIndex(w => w.noteId === noteId);
  if (windowIndex !== -1) {
    windows.windows[windowIndex].bounds = bounds;
  } else {
    windows.windows.push({ noteId, bounds });
  }
  await fs.writeFile(WINDOWS_FILE, JSON.stringify(windows, null, 2), 'utf-8');
});

ipcMain.handle('get-window-bounds', (event) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (window) {
    return window.getBounds();
  }
  return null;
});

// Планирование напоминаний
// IPC обработчик для принудительной перезагрузки заметок
ipcMain.handle('reload-notes', async () => {
  const data = await loadNotes();
  // Уведомляем все окна о необходимости перезагрузить заметки
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('notes-reloaded', data);
  }
  noteWindows.forEach((window, noteId) => {
    if (!window.isDestroyed()) {
      // Отправляем обновленную заметку, если она открыта
      const note = data.notes.find(n => n.id === noteId);
      if (note) {
        window.webContents.send('note-updated', noteId, note);
      }
    }
  });
  return data;
});

ipcMain.handle('schedule-reminder', async (event, noteId, reminders) => {
  // Очищаем старые напоминания для этой заметки
  scheduledReminders.forEach((timeout, reminderId) => {
    if (reminderId.startsWith(`${noteId}_`)) {
      clearTimeout(timeout);
      scheduledReminders.delete(reminderId);
    }
  });
  
  if (!reminders || reminders.length === 0) {
    return;
  }
  
  // Загружаем заметку для получения названия
  const data = await loadNotes();
  const note = data.notes.find(n => n.id === noteId);
  if (!note) return;
  
  const now = Date.now();
  
  reminders.forEach(reminder => {
    const reminderId = `${noteId}_${reminder.id}`;
    const reminderTime = new Date(reminder.datetime).getTime();
    
    // Пропускаем прошедшие напоминания
    if (reminderTime <= now) {
      return;
    }
    
    const delay = reminderTime - now;
    
    // Планируем уведомление (сохраняем noteId для получения актуальных данных)
    const timeout = setTimeout(async () => {
      await showReminderNotification(noteId, reminder);
      scheduledReminders.delete(reminderId);
    }, delay);
    
    scheduledReminders.set(reminderId, timeout);
  });
});

// Показать уведомление о напоминании
async function showReminderNotification(noteId, reminder) {
  if (!Notification.isSupported()) {
    console.log('Notifications are not supported');
    return;
  }
  
  // Загружаем актуальную заметку для получения текущего текста строки
  const data = await loadNotes();
  const note = data.notes.find(n => n.id === noteId);
  if (!note) return;
  
  // Получаем актуальный текст строки из текущего содержимого заметки
  let reminderText = 'Время напоминания';
  if (note.content && reminder.lineIndex !== undefined) {
    // Парсим HTML-контент для получения текста строки
    const html = note.content;
    // Разбиваем HTML на строки по </div>, </p> и <br>
    let processed = html.replace(/<br\s*\/?>/gi, '\n');
    processed = processed.replace(/<\/div>/gi, '\n');
    processed = processed.replace(/<\/p>/gi, '\n');
    const htmlLines = processed.split('\n');
    
    if (reminder.lineIndex >= 0 && reminder.lineIndex < htmlLines.length) {
      // Извлекаем текст из HTML строки
      const htmlLine = htmlLines[reminder.lineIndex];
      // Простой способ извлечения текста: удаляем HTML теги
      let text = htmlLine.replace(/<[^>]*>/g, '').trim();
      // Декодируем HTML-сущности
      text = text.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
      if (text) {
        reminderText = text;
      }
    }
  }
  
  // Если не удалось получить текст из строки, используем сохраненный текст как запасной вариант
  if (reminderText === 'Время напоминания' && reminder.text) {
    reminderText = reminder.text;
  }
  
  // Ограничиваем длину текста уведомления (macOS обычно поддерживает до ~200-250 символов)
  const maxLength = 200;
  if (reminderText.length > maxLength) {
    reminderText = reminderText.substring(0, maxLength) + '...';
  }
  
  const notification = new Notification({
    title: note.title || 'Напоминание',
    body: reminderText,
    icon: undefined, // Можно добавить иконку
    sound: true,
    urgency: 'normal'
  });
  
  notification.on('click', () => {
    // Фокусируем главное окно и открываем заметку
    if (mainWindow) {
      mainWindow.focus();
      mainWindow.webContents.send('focus-note', noteId);
    }
  });
  
  notification.show();
}

// Инициализация всех напоминаний при запуске
async function initializeReminders() {
  const data = await loadNotes();
  if (!data.notes) return;
  
  const now = Date.now();
  
  data.notes.forEach(note => {
    if (!note.reminders || note.reminders.length === 0) return;
    
    note.reminders.forEach(reminder => {
      const reminderTime = new Date(reminder.datetime).getTime();
      
      // Пропускаем прошедшие напоминания
      if (reminderTime <= now) {
        return;
      }
      
      const reminderId = `${note.id}_${reminder.id}`;
      const delay = reminderTime - now;
      
      const timeout = setTimeout(async () => {
        await showReminderNotification(note.id, reminder);
        scheduledReminders.delete(reminderId);
      }, delay);
      
      scheduledReminders.set(reminderId, timeout);
    });
  });
}

// Функция сохранения всех окон
async function saveAllWindows() {
  try {
    const windows = [];
    noteWindows.forEach((window, noteId) => {
      // Проверяем, что окно не уничтожено
      if (!window.isDestroyed()) {
        try {
          const bounds = window.getBounds();
          windows.push({ noteId, bounds });
        } catch (error) {
          // Игнорируем ошибки для уничтоженных окон
          console.error(`Error getting bounds for window ${noteId}:`, error);
        }
      }
    });
    
    // Сохраняем также позицию главного окна
    const mainWindowBounds = mainWindow && !mainWindow.isDestroyed() 
      ? mainWindow.getBounds() 
      : null;
    
    const data = {
      windows,
      mainWindowBounds
    };
    
    await fs.writeFile(WINDOWS_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (error) {
    console.error('Error saving windows:', error);
  }
}

// Обработка закрытия окна
app.on('before-quit', async () => {
  await saveAllWindows();
});

// Обработка закрытия всех окон
app.on('window-all-closed', async () => {
  await saveAllWindows();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', async () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    await createMainWindow();
  }
});

// Создание меню приложения
function createMenu() {
  const template = [
    {
      label: app.getName(),
      submenu: [
        { 
          label: 'О приложении ENotes',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'О приложении ENotes',
              message: 'ENotes',
              detail: 'Версия: 1.0.0\n\nПриложение для создания и управления заметками с поддержкой:\n• Иерархической структуры заметок\n• Поиска по заметкам\n• Напоминаний для строк\n• Редактирования в отдельных окнах\n• Автоматического сохранения',
              buttons: ['OK']
            });
          }
        },
        { type: 'separator' },
        { role: 'services', label: 'Службы' },
        { type: 'separator' },
        { role: 'hide', label: 'Скрыть ' + app.getName() },
        { role: 'hideOthers', label: 'Скрыть остальные' },
        { role: 'unhide', label: 'Показать все' },
        { type: 'separator' },
        { role: 'quit', label: 'Выход из ' + app.getName() }
      ]
    },
    {
      label: 'Файл',
      submenu: [
        { label: 'Новая заметка', accelerator: 'CmdOrCtrl+N', click: () => {
          if (mainWindow) {
            mainWindow.webContents.send('menu-new-note');
          }
        }},
        { type: 'separator' },
        { role: 'close', label: 'Закрыть окно' }
      ]
    },
    {
      label: 'Правка',
      submenu: [
        { role: 'undo', label: 'Отменить' },
        { role: 'redo', label: 'Повторить' },
        { type: 'separator' },
        { role: 'cut', label: 'Вырезать' },
        { role: 'copy', label: 'Копировать' },
        { role: 'paste', label: 'Вставить' },
        { role: 'selectAll', label: 'Выделить все' }
      ]
    },
    {
      label: 'Вид',
      submenu: [
        { role: 'reload', label: 'Перезагрузить' },
        { role: 'forceReload', label: 'Принудительно перезагрузить' },
        { role: 'toggleDevTools', label: 'Инструменты разработчика' },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Обычный размер' },
        { role: 'zoomIn', label: 'Увеличить' },
        { role: 'zoomOut', label: 'Уменьшить' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Полноэкранный режим' }
      ]
    },
    {
      label: 'Справка',
      submenu: [
        {
          label: 'О приложении',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'О приложении ENotes',
              message: 'ENotes',
              detail: 'Версия: 1.0.0\n\nПриложение для создания и управления заметками с поддержкой:\n• Иерархической структуры заметок\n• Поиска по заметкам\n• Напоминаний для строк\n• Редактирования в отдельных окнах\n• Автоматического сохранения',
              buttons: ['OK']
            });
          }
        },
        {
          label: 'Клавиатурные сокращения',
          click: () => {
            const shortcuts = `
КЛАВИАТУРНЫЕ СОКРАЩЕНИЯ

Общие:
⌘N      - Создать новую заметку
⌘F      - Поиск заметок
⌘T      - Открыть заметку в новом окне
⌘R      - Создать напоминание для строки (в редакторе)

Навигация по заметкам:
↑/↓     - Перемещение по заметкам
←/→     - Свернуть/развернуть заметку
⌘↑/⌘↓  - Переместить заметку вверх/вниз
⌘←/⌘→  - Уменьшить/увеличить уровень вложенности
Enter   - Редактировать название заметки
Tab     - Перейти к редактированию заметки
⌘⌫     - Удалить заметку

Редактирование заметки:
⌘N      - Создать новую заметку
⌘T      - Открыть в новом окне
⌘R      - Создать напоминание для строки
Option+↑/↓ - Переместить строку вверх/вниз
Tab     - Переключится на боковое меню
Enter   - Создать элемент списка (если строка начинается с маркера)

Модальные окна:
Enter   - Сохранить
Escape  - Отменить
            `.trim();
            
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'Клавиатурные сокращения',
              message: 'Клавиатурные сокращения',
              detail: shortcuts,
              buttons: ['OK']
            });
          }
        },
        {
          label: 'Функции приложения',
          click: () => {
            const features = `
ФУНКЦИИ ПРИЛОЖЕНИЯ

Основные возможности:
• Создание и редактирование заметок
• Иерархическая структура заметок (вложенность)
• Поиск по содержимому заметок
• Автоматическое сохранение изменений
• Корзина для удаленных заметок

Напоминания:
• Создание напоминаний для строк в заметках
• Системные уведомления macOS
• Быстрый выбор даты (завтра, через неделю и т.д.)
• Редактирование и удаление напоминаний

Редактирование:
• Редактирование в основном окне
• Редактирование в отдельных окнах
• Автоматическое создание списков
• Перемещение строк вверх/вниз
• Работа с отступами

Управление:
• Перетаскивание заметок для изменения структуры
• Клавиатурная навигация
• Автоматическое извлечение заголовка из содержимого
            `.trim();
            
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'Функции приложения',
              message: 'Функции ENotes',
              detail: features,
              buttons: ['OK']
            });
          }
        }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

app.whenReady().then(async () => {
  // Запрашиваем разрешение на уведомления (macOS)
  if (Notification.isSupported()) {
    // Проверяем разрешение
    if (process.platform === 'darwin') {
      const permission = Notification.permission;
      if (permission !== 'granted') {
        // На macOS разрешение обычно запрашивается автоматически при первом показе
      }
    }
  }
  
  // Создаем меню приложения
  createMenu();
  
  await createMainWindow();
  
  // Инициализируем напоминания
  await initializeReminders();

  // Отслеживание изменений файла заметок для синхронизации
  let fileWatchTimeout = null;
  
  try {
    const stats = await fs.stat(DATA_FILE);
    lastModified = stats.mtimeMs;
  } catch (error) {
    // Файл еще не существует
  }
  
  fsSync.watchFile(DATA_FILE, { interval: 1000 }, async (curr, prev) => {
    // Проверяем, что файл действительно изменился (не только mtime)
    if (curr.mtimeMs === prev.mtimeMs) return;
    
    // Игнорируем изменения, сделанные самим приложением (debounce)
    if (fileWatchTimeout) {
      clearTimeout(fileWatchTimeout);
    }
    
    fileWatchTimeout = setTimeout(async () => {
      try {
        const newStats = await fs.stat(DATA_FILE);
        // Проверяем, что изменение не от нашего приложения
        if (newStats.mtimeMs === lastModified) return;
        
        lastModified = newStats.mtimeMs;
        
        // Перезагружаем заметки
        const data = await loadNotes();
        
        // Уведомляем главное окно
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('notes-reloaded', data);
        }
        
        // Уведомляем все окна заметок об обновлении
        noteWindows.forEach((window, noteId) => {
          if (!window.isDestroyed()) {
            const note = data.notes.find(n => n.id === noteId);
            if (note) {
              window.webContents.send('note-updated', noteId, note);
            }
          }
        });
        
        // Обновляем напоминания
        await initializeReminders();
      } catch (error) {
        console.error('Error reloading notes from file:', error);
      }
    }, 500); // Задержка 500ms для debounce
  });

  // Восстановление окон при запуске
  const savedWindows = await loadWindows();
  if (savedWindows.windows && savedWindows.windows.length > 0) {
    for (const windowData of savedWindows.windows) {
      setTimeout(() => {
        const window = new BrowserWindow({
          ...windowData.bounds,
          webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false
          },
          titleBarStyle: 'hidden',
          frame: false,
          backgroundColor: '#ffffff',
          titleBarOverlay: {
            color: '#ffffff',
            symbolColor: '#333',
            height: 40
          }
        });
        window.loadFile('note-window.html');
        window.webContents.once('did-finish-load', () => {
          window.webContents.executeJavaScript(`window.noteId = "${windowData.noteId}"; window.dispatchEvent(new Event('noteIdReady'));`);
        });
        noteWindows.set(windowData.noteId, window);
      }, 100);
    }
  }
});

