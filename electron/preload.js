// 웹앱에 "폴더에 바로 저장" 기능만 열어 줌
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mrprep', {
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  writeFile: (dir, name, data) => ipcRenderer.invoke('write-file', dir, name, data),
  saveFile: (name, data) => ipcRenderer.invoke('save-file', name, data),
  openFolder: (dir) => ipcRenderer.invoke('open-folder', dir),
});
