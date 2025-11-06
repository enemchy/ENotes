const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Загрузка и сохранение заметок
  loadNotes: () => ipcRenderer.invoke('load-notes'),
  saveNotes: (notes) => ipcRenderer.invoke('save-notes', notes),
  
  // Управление окнами заметок
  createNoteWindow: (noteId) => ipcRenderer.invoke('create-note-window', noteId),
  closeNoteWindow: (noteId) => ipcRenderer.invoke('close-note-window', noteId),
  getNote: (noteId) => ipcRenderer.invoke('get-note', noteId),
  updateNote: (noteId, updates) => ipcRenderer.invoke('update-note', noteId, updates),
  saveWindowPosition: (noteId, bounds) => ipcRenderer.invoke('save-window-position', noteId, bounds),
  getWindowBounds: () => ipcRenderer.invoke('get-window-bounds'),
  
  // Перезагрузка заметок
  reloadNotes: () => ipcRenderer.invoke('reload-notes'),
  
  // События
  onNoteUpdated: (callback) => {
    ipcRenderer.on('note-updated', (event, ...args) => callback(...args));
  },
  onNotesReloaded: (callback) => {
    ipcRenderer.on('notes-reloaded', (event, ...args) => callback(...args));
  },
  onNoteWindowClosed: (callback) => {
    ipcRenderer.on('note-window-closed', (event, ...args) => callback(...args));
  },
  onWindowMoved: (callback) => {
    ipcRenderer.on('window-moved', (event, ...args) => callback(...args));
  },
  onWindowResized: (callback) => {
    ipcRenderer.on('window-resized', (event, ...args) => callback(...args));
  },
  onFocusNote: (callback) => {
    ipcRenderer.on('focus-note', (event, ...args) => callback(...args));
  },
  
  // Получение noteId для окна заметки
  getNoteId: () => window.noteId || null,
  
  // Управление напоминаниями
  scheduleReminder: (noteId, reminders) => ipcRenderer.invoke('schedule-reminder', noteId, reminders),
  
  // События из меню
  onMenuNewNote: (callback) => {
    ipcRenderer.on('menu-new-note', (event) => callback());
  }
});

