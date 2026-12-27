const { contextBridge } = require('electron')

contextBridge.exposeInMainWorld('khsMuseDesktop', {
  platform: process.platform,
  version: '1.1.0',
})
