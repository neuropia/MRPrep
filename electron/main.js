// MRPrep — 데스크톱(Windows/macOS/Linux) 껍데기. 화면은 app/ 폴더의 웹앱을 그대로 씁니다.
const { app, BrowserWindow, protocol, net, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..', 'app');

// app:// 로 띄워야 워커(병렬 인코딩)가 동작함
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

function createWindow() {
  const win = new BrowserWindow({
    width: 1240,
    height: 860,
    minWidth: 380,
    minHeight: 500,
    title: 'MRPrep',
    backgroundColor: '#14171f',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  win.loadURL('app://local/index.html');
  // 외부 링크는 기본 브라우저로
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

// 파일 이름은 NFC로 (macOS에서 저장해도 윈도우에서 깨지지 않게)
const clean = (name) => path.basename(String(name)).normalize('NFC');

ipcMain.handle('pick-folder', async (e) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
    title: '저장할 폴더 고르기', properties: ['openDirectory', 'createDirectory'],
  });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('write-file', async (_e, dir, name, data) => {
  await fs.writeFile(path.join(dir, clean(name)), Buffer.from(data));
});

ipcMain.handle('save-file', async (e, name, data) => {
  const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
    defaultPath: path.join(app.getPath('downloads'), clean(name)),
  });
  if (r.canceled || !r.filePath) return false;
  await fs.writeFile(r.filePath.normalize('NFC'), Buffer.from(data));
  shell.showItemInFolder(r.filePath);
  return true;
});

ipcMain.handle('open-folder', (_e, dir) => shell.openPath(dir));

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const { pathname } = new URL(req.url);
    const file = path.normalize(path.join(ROOT, decodeURIComponent(pathname)));
    if (!file.startsWith(ROOT)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
