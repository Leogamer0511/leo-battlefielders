const { app, BrowserWindow } = require('electron');
const path = require('path');

const arquivo = process.env.BF_ARQUIVO || 'game.html';
const titulo = process.env.BF_TITULO || 'Battlefielders';

function criarJanela() {
  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 600,
    title: titulo,
    backgroundColor: '#050a19',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true }
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, arquivo));
}

app.whenReady().then(() => {
  criarJanela();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) criarJanela();
  });
});

app.on('window-all-closed', () => app.quit());
