import { contextBridge, ipcRenderer } from 'electron';
const actions = new Set([
  'state',
  'clock.open',
  'clock.toggle',
  'banner.dismiss',
  'data.open',
  'backup',
  'restore',
  'export',
  'task.save',
  'task.toggle',
  'task.delete',
  'task.deleteFuture',
  'task.reorder',
  'tasks.sort',
  'category.save',
  'category.delete',
  'settings.save',
  'timer.start',
  'timer.pause',
  'timer.resume',
  'timer.stop',
  'timer.skip',
]);
contextBridge.exposeInMainWorld('focusAPI', {
  request: (action: string, payload: unknown) => {
    if (!actions.has(action)) return Promise.reject(Error('不支持的操作'));
    return ipcRenderer.invoke('focus:request', action, payload);
  },
  subscribe: (callback: (value: unknown) => void) => {
    const handler = (_event: unknown, value: unknown) => callback(value);
    ipcRenderer.on('focus:state', handler);
    return () => ipcRenderer.removeListener('focus:state', handler);
  },
});
contextBridge.exposeInMainWorld('clockAPI', {
  request: (action: string, size?: unknown) => {
    if (
      ![
        'clock.state',
        'clock.resize',
        'clock.larger',
        'clock.smaller',
        'clock.switchStyle',
        'clock.hide',
        'clock.showMain',
        'timer.pause',
        'timer.resume',
      ].includes(action)
    )
      return Promise.reject(Error('不支持的操作'));
    return ipcRenderer.invoke(
      'focus:request',
      action,
      action === 'clock.resize' ? size : undefined,
    );
  },
  subscribe: (callback: (value: unknown) => void) => {
    const handler = (_event: unknown, value: unknown) => callback(value);
    ipcRenderer.on('focus:clock', handler);
    return () => ipcRenderer.removeListener('focus:clock', handler);
  },
});
