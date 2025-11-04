const { app, BrowserWindow, ipcMain, Notification } = require('electron');
const path = require('path');
const fs = require('fs').promises;

const DATA_FILE = path.join(app.getPath('userData'), 'notes.json');
const WINDOWS_FILE = path.join(app.getPath('userData'), 'windows.json');

let mainWindow = null;
const noteWindows = new Map(); // Map<noteId, BrowserWindow>
const scheduledReminders = new Map(); // Map<reminderId, timeout>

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
    const lines = note.content.split('\n');
    if (reminder.lineIndex >= 0 && reminder.lineIndex < lines.length) {
      const lineText = lines[reminder.lineIndex].trim();
      if (lineText) {
        reminderText = lineText;
      }
    }
  }
  
  // Если не удалось получить текст из строки, используем сохраненный текст как запасной вариант
  if (reminderText === 'Время напоминания' && reminder.text) {
    reminderText = reminder.text;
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
  
  await createMainWindow();
  
  // Инициализируем напоминания
  await initializeReminders();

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

