import {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  Notification,
  Tray,
  Menu,
  nativeImage,
  powerMonitor,
  shell,
  session,
  screen,
} from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Engine, Effect } from '../core/engine';
import { Store, parseState, csv, atomicWrite } from '../core/store';
import { State, localDate } from '../core/model';
import { actualMs } from '../core/stats';
let win: BrowserWindow | null = null,
  floating: BrowserWindow | null = null,
  tray: Tray | null = null,
  quitting = false,
  store: Store,
  engine: Engine;
let banner = '',
  lastSave = 0;
const dev = !app.isPackaged && process.env.FOCUS_DEV_URL === 'http://127.0.0.1:5173';
if (!app.isPackaged && process.env.FOCUS_DATA_DIR)
  app.setPath('userData', process.env.FOCUS_DATA_DIR);
const entry = pathToFileURL(path.join(__dirname, '../dist/index.html')).href;
const rendererUrl = dev ? 'http://127.0.0.1:5173/' : entry;
const windowPreferences = {
  preload: path.join(__dirname, 'preload.cjs'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  backgroundThrottling: false,
  webSecurity: true,
};
function clockSize() {
  return engine.state.settings.clockStyle === 'dial'
    ? { width: 224, height: 260 }
    : { width: 222, height: 112 };
}
app.setAppUserModelId('com.focus.workbench');
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    win?.show();
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.whenReady().then(() => {
    store = new Store(app.getPath('userData'));
    try {
      engine = new Engine(store.load());
      banner = store.warning;
      if (engine.recover()) {
        banner = '已恢复上次专注并暂停。离线时间未计入；点击继续即可恢复。';
        store.save(engine.state);
      }
    } catch (error) {
      dialog.showErrorBox('Focus 数据保护', String(error));
      app.quit();
      return;
    }
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) =>
      callback(false),
    );
    win = new BrowserWindow({
      width: 1300,
      height: 860,
      minWidth: 980,
      minHeight: 680,
      title: 'Focus 工作台',
      backgroundColor: '#f6f7f9',
      autoHideMenuBar: true,
      icon: path.join(__dirname, '../build/icon.png'),
      webPreferences: windowPreferences,
    });
    protectWindow(win);
    screen.on('display-removed', keepClockOnScreen);
    screen.on('display-metrics-changed', keepClockOnScreen);
    win.on('close', (event) => {
      if (!quitting && engine.state.settings.closeToTray && tray) {
        event.preventDefault();
        win?.hide();
        return;
      }
      try {
        transact(() => engine.pause());
      } catch (e) {
        event.preventDefault();
        dialog.showErrorBox('无法保存，请勿退出', String(e));
      }
    });
    win.on('closed', () => {
      win = null;
      floating?.destroy();
    });
    try {
      tray = new Tray(
        nativeImage
          .createFromPath(path.join(__dirname, '../build/icon.png'))
          .resize({ width: 32, height: 32 }),
      );
      tray.setToolTip('Focus 工作台');
      tray.setContextMenu(
        Menu.buildFromTemplate([
          { label: '打开 Focus 工作台', click: showMain },
          { label: '显示悬浮时钟', click: showClock },
          {
            label: '暂停计时',
            click: () => {
              try {
                transact(() => engine.pause());
              } catch (e) {
                dialog.showErrorBox('保存失败', String(e));
              }
            },
          },
          { type: 'separator' },
          { label: '退出（保存并暂停）', click: () => app.quit() },
        ]),
      );
      tray.on('double-click', () => win?.show());
      tray.on('click', () => win?.show());
    } catch {
      tray = null;
    }
    ipcMain.handle('focus:request', async (event, action: unknown, payload: unknown) => {
      const fromClock = event.sender === floating?.webContents;
      if (
        (!fromClock && event.sender !== win?.webContents) ||
        event.senderFrame !== event.sender.mainFrame ||
        event.senderFrame?.url !== (fromClock ? rendererUrl + '#clock' : rendererUrl)
      )
        throw Error('拒绝访问');
      try {
        if (typeof action !== 'string') throw Error('无效操作');
        if (fromClock) {
          if (action === 'clock.state') return clockResult();
          if (action === 'clock.switchStyle') {
            transact(() => {
              engine.state.settings.clockStyle =
                engine.state.settings.clockStyle === 'digital' ? 'dial' : 'digital';
            });
          } else if (action === 'clock.hide') {
            // Let the IPC response finish before tearing down the sender.
            const clock = floating;
            setImmediate(() => clock?.close());
          } else if (action === 'clock.showMain') showMain();
          else if (action === 'timer.pause' || action === 'timer.resume') {
            let effects: Effect[] = [];
            transact(() => {
              effects = engine.advance();
              engine.act(action, undefined);
            });
            notify(effects);
          } else throw Error('悬浮时钟不支持此操作');
          return clockResult();
        }
        if (action === 'clock.open') {
          showClock();
          return result();
        }
        if (action === 'state') return result();
        if (action === 'banner.dismiss') {
          banner = '';
          return result();
        }
        if (action === 'data.open') {
          const error = await shell.openPath(store.dir);
          if (error) throw Error(error);
          return result();
        }
        if (action === 'backup') {
          transact(() => engine.pause());
          const pick = await dialog.showSaveDialog(win!, {
            title: '备份全部数据',
            defaultPath: `Focus-备份-${localDate()}.json`,
            filters: [{ name: 'Focus 备份', extensions: ['json'] }],
          });
          if (pick.canceled || !pick.filePath) return result('已取消');
          guardPath(pick.filePath);
          store.backup(engine.state, pick.filePath);
          return result('备份已保存；计时已暂停');
        }
        if (action === 'restore') {
          if (engine.state.timer) throw Error('请先结束当前计时，再恢复备份');
          const pick = await dialog.showOpenDialog(win!, {
            title: '选择 Focus 备份',
            properties: ['openFile'],
            filters: [{ name: 'Focus 备份', extensions: ['json'] }],
          });
          if (pick.canceled) return result('已取消');
          if (fs.statSync(pick.filePaths[0]).size > 50 * 1024 * 1024) throw Error('备份超过 50 MB');
          const candidate = parseState(fs.readFileSync(pick.filePaths[0], 'utf8'));
          const confirm = await dialog.showMessageBox(win!, {
            type: 'warning',
            title: '恢复备份',
            message: `将替换当前数据：${candidate.tasks.filter((t) => !t.deletedAt).length} 个任务，${candidate.records.length} 条记录。恢复前会自动保留当前数据副本。`,
            buttons: ['取消', '恢复'],
            defaultId: 0,
            cancelId: 0,
          });
          if (confirm.response !== 1) return result('已取消');
          if (engine.state.timer) throw Error('当前已有计时，请结束后重试');
          store.backup(engine.state, path.join(store.dir, `before-restore-${Date.now()}.json`));
          transact(() => {
            engine.state = candidate;
            engine.recover();
          });
          return result('数据已恢复，旧数据副本已保留');
        }
        if (action === 'export') {
          const type = payload;
          if (type !== 'tasks' && type !== 'records') throw Error('无效导出类型');
          const pick = await dialog.showSaveDialog(win!, {
            defaultPath: `Focus-${type === 'tasks' ? '任务' : '专注记录'}-${localDate()}.csv`,
            filters: [{ name: 'CSV', extensions: ['csv'] }],
          });
          if (pick.canceled || !pick.filePath) return result('已取消');
          guardPath(pick.filePath);
          const s = engine.state,
            dt = (v: number | null) =>
              v === null ? '' : new Date(v).toLocaleString('zh-CN', { hour12: false });
          const rows =
            type === 'tasks'
              ? [
                  [
                    '任务ID',
                    '任务名称',
                    '备注',
                    '分类',
                    '优先级',
                    '状态',
                    '创建时间',
                    '计划日期',
                    '截止日期',
                    '预计分钟',
                    '计时方式',
                    '实际分钟',
                    '完成时间',
                  ],
                  ...s.tasks
                    .filter((t) => !t.deletedAt)
                    .map((t) => [
                      t.id,
                      t.title,
                      t.notes,
                      s.categories.find((c) => c.id === t.categoryId)?.name ?? '未分类',
                      { low: '低', medium: '中', high: '高' }[t.priority],
                      { todo: '待开始', doing: '进行中', done: '已完成' }[t.status],
                      dt(t.createdAt),
                      t.planDate,
                      t.dueDate,
                      t.estimateMinutes,
                      t.autoPlan ? '自动安排（含休息）' : '手动循环',
                      (actualMs(s, t.id) / 60000).toFixed(2),
                      dt(t.completedAt),
                    ]),
                ]
              : [
                  [
                    '记录ID',
                    '任务ID',
                    '任务名称',
                    '分类（专注时）',
                    '开始时间',
                    '结束时间',
                    '实际分钟',
                    '结果',
                  ],
                  ...s.records.map((r) => [
                    r.id,
                    r.taskId,
                    r.taskTitle,
                    r.categoryName,
                    dt(r.startedAt),
                    dt(r.endedAt),
                    (r.durationMs / 60000).toFixed(2),
                    r.completed ? '完成' : '中断',
                  ]),
                ];
          atomicWrite(pick.filePath, csv(rows));
          return result('已导出 CSV');
        }
        let effects: Effect[] = [];
        transact(() => {
          effects = engine.advance();
          engine.act(action, payload);
        });
        notify(effects);
        return result();
      } catch (error) {
        const message = error instanceof Error ? error.message : '操作失败';
        if (fromClock) return { ...clockResult(), error: message };
        return {
          ok: false,
          error: message,
          state: engine.state,
          banner,
          dataPath: store.dir,
        };
      }
    });
    if (dev) win.loadURL('http://127.0.0.1:5173/');
    else win.loadFile(path.join(__dirname, '../dist/index.html'));
    setInterval(() => {
      try {
        const before = JSON.stringify(engine.state.timer);
        const saved = structuredClone(engine.state);
        const effects = engine.advance();
        const due = Date.now() - lastSave >= 10000 && engine.state.timer?.status === 'running';
        if (before !== JSON.stringify(engine.state.timer) || due) {
          try {
            engine.checkpoint();
            persist();
          } catch (e) {
            engine.state = saved;
            throw e;
          }
          notify(effects);
        }
      } catch (e) {
        engine.pause();
        banner = '本地保存失败，计时已暂停。请检查磁盘空间和目录权限，再重试。';
        broadcast();
      }
    }, 500);
    powerMonitor.on('suspend', () => {
      try {
        transact(() => engine.pause());
        banner = '电脑进入睡眠，专注已暂停。';
        broadcast();
      } catch (e) {
        dialog.showErrorBox('保存失败', String(e));
      }
    });
    app.on('before-quit', (event) => {
      try {
        transact(() => engine.pause());
        quitting = true;
      } catch (e) {
        event.preventDefault();
        dialog.showErrorBox('无法保存，请勿退出', String(e));
      }
    });
  });
  app.on('window-all-closed', () => app.quit());
}
function protectWindow(window: BrowserWindow) {
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.on('will-attach-webview', (event) => event.preventDefault());
}
function showMain() {
  if (win?.isMinimized()) win.restore();
  win?.show();
  win?.focus();
}
function clockPosition(position: { x: number; y: number }) {
  const { width: clockWidth, height: clockHeight } = clockSize();
  const { workArea } = screen.getDisplayMatching({
    ...position,
    width: clockWidth,
    height: clockHeight,
  });
  return {
    x: Math.max(workArea.x, Math.min(position.x, workArea.x + workArea.width - clockWidth)),
    y: Math.max(workArea.y, Math.min(position.y, workArea.y + workArea.height - clockHeight)),
  };
}
function keepClockOnScreen() {
  if (!floating) return;
  const { x, y } = clockPosition(floating.getBounds());
  floating.setBounds({ x, y, ...clockSize() });
}
function showClock() {
  if (!win || quitting) return;
  if (floating) {
    if (!floating.isVisible()) floating.showInactive();
    return;
  }
  const { width: clockWidth, height: clockHeight } = clockSize();
  const file = path.join(store.dir, 'floating-clock.json');
  const { workArea } = screen.getDisplayMatching(win.getBounds());
  let position = {
    x: workArea.x + workArea.width - clockWidth - 20,
    y: workArea.y + 20,
  };
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Number.isSafeInteger(saved?.x) && Number.isSafeInteger(saved?.y))
      position = { x: saved.x, y: saved.y };
  } catch {
    // Missing or invalid preferences fall back to the upper right corner.
  }
  const clock = new BrowserWindow({
    ...clockPosition(position),
    width: clockWidth,
    height: clockHeight,
    title: 'Focus 悬浮时钟',
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    backgroundColor: '#1d334e',
    webPreferences: windowPreferences,
  });
  floating = clock;
  protectWindow(clock);
  clock.once('ready-to-show', () => clock.showInactive());
  clock.on('moved', () => {
    const { x, y } = clock.getBounds();
    try {
      atomicWrite(file, JSON.stringify({ x, y }));
    } catch {
      // Placement is optional and must not interrupt the focus timer.
    }
  });
  clock.on('closed', () => (floating = null));
  void clock.loadURL(rendererUrl + '#clock').catch(() => {
    if (!clock.isDestroyed()) clock.destroy();
  });
}
function clockResult() {
  return {
    timer: engine.state.timer,
    theme: engine.state.settings.theme,
    fontSize: engine.state.settings.fontSize,
    clockStyle: engine.state.settings.clockStyle,
  };
}
function guardPath(file: string) {
  const target = path.resolve(file),
    base = path.resolve(store.file);
  if (target.toLowerCase().startsWith(base.toLowerCase()))
    throw Error('请选择数据目录以外的备份/导出文件，不能覆盖运行数据');
}
function result(message?: string) {
  return { ok: true, state: engine.state, banner, dataPath: store.dir, message };
}
function broadcast() {
  if (floating && floating.getBounds().height !== clockSize().height) keepClockOnScreen();
  win?.webContents.send('focus:state', result());
  floating?.webContents.send('focus:clock', clockResult());
}
function persist() {
  engine.state.revision++;
  store.save(engine.state);
  lastSave = Date.now();
  broadcast();
}
function transact(fn: () => void) {
  const previous = structuredClone(engine.state);
  try {
    fn();
    persist();
  } catch (e) {
    engine.state = previous;
    throw e;
  }
}
function notify(effects: Effect[]) {
  for (const effect of effects) {
    const enabled =
      effect.type === 'focus-end'
        ? engine.state.settings.notifyFocus
        : engine.state.settings.notifyBreak;
    banner = effect.message;
    if (enabled && Notification.isSupported()) {
      const n = new Notification({
        title: effect.type === 'focus-end' ? '专注完成 · Focus' : '休息结束 · Focus',
        body: effect.message,
      });
      n.on('click', () => win?.show());
      try {
        n.show();
      } catch {
        banner = effect.message + '（桌面通知不可用，请检查系统通知设置）';
      }
    }
  }
  if (effects.length) broadcast();
}
