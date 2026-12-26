import {
  original,
  scaleClock,
  edges,
  resizeClock,
  type Anchor,
  type Resize,
  type Style,
  type Size,
} from '../core/clock-size';
import { tasksOn } from '../core/repeat';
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
let resizeAnchor: Anchor | undefined;
let clockStyle: Style = 'digital';
const sizes: Record<Style, Size> = { ...original };
function fit(
  position: { x: number; y: number },
  style: Style,
  requestedWidth = sizes[style].width,
) {
  const { workArea: r } = screen.getDisplayNearestPoint(position);
  const { width, height } = scaleClock(style, requestedWidth, r);
  return {
    x: Math.max(r.x, Math.min(position.x, r.x + r.width - width)),
    y: Math.max(r.y, Math.min(position.y, r.y + r.height - height)),
    width,
    height,
  };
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
          { label: '显示 / 隐藏悬浮时钟', click: toggleClock },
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
          if (action === 'clock.resize' && floating) {
            const move = payload as Resize;
            if (
              (move?.edge !== 'move' && !edges.includes(move?.edge)) ||
              !Number.isFinite(move.dx) ||
              !Number.isFinite(move.dy) ||
              Math.abs(move.dx) > 100000 ||
              Math.abs(move.dy) > 100000
            )
              throw Error('无效缩放');
            if (move.begin) {
              const bounds = floating.getBounds();
              resizeAnchor = {
                style: clockStyle,
                bounds,
                area: screen.getDisplayMatching(bounds).workArea,
              };
            }
            if (resizeAnchor && resizeAnchor.style === clockStyle) {
              const next = resizeClock(resizeAnchor, move);
              const old = floating.getBounds();
              if (move.edge === 'move') {
                const r = screen.getDisplayMatching(next).workArea;
                const x = Math.max(r.x, Math.min(next.x, r.x + r.width - next.width));
                const y = Math.max(r.y, Math.min(next.y, r.y + r.height - next.height));
                if (old.x !== x || old.y !== y) floating.setPosition(x, y);
                return clockResult();
              }
              if (
                next.width !== old.width ||
                next.height !== old.height ||
                next.x !== old.x ||
                next.y !== old.y
              )
                floating.setBounds(next);
            }
            return clockResult();
          }
          if (action === 'clock.switchStyle') {
            switchClock();
          } else if (action === 'clock.larger' || action === 'clock.smaller') {
            zoomClock(action === 'clock.larger' ? 1 : -1);
          } else if (action === 'clock.hide') {
            hideClock();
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
        if (action === 'clock.toggle') {
          toggleClock();
          return result();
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
                    '任务类型',
                    '重复至',
                    '截止日期',
                    '预计分钟',
                    '计时方式',
                    '实际分钟',
                    '完成时间',
                  ],
                  ...tasksOn(s, [localDate()]).map((t) => [
                    t.id,
                    t.title,
                    t.notes,
                    s.categories.find((c) => c.id === t.categoryId)?.name ?? '未分类',
                    t.priority ? { low: '低', medium: '中', high: '高' }[t.priority] : '',
                    { todo: '待开始', doing: '进行中', done: '已完成' }[t.status],
                    dt(t.createdAt),
                    t.planDate,
                    t.daily ? '每天' : '一次性',
                    t.repeatUntil ?? '',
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
          clockOpen: !!floating,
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
function rememberClock() {
  if (!floating || floating.isDestroyed()) return;
  const { x, y, width, height } = floating.getBounds();
  sizes[clockStyle] = { width, height };
  try {
    atomicWrite(path.join(store.dir, 'floating-clock.json'), JSON.stringify({ x, y, sizes }));
  } catch {
    /* optional window preferences */
  }
}
function keepClockOnScreen() {
  if (!floating) return;
  resizeAnchor = undefined;
  rememberClock();
  clockStyle = engine.state.settings.clockStyle;
  const next = fit(floating.getBounds(), clockStyle);

  floating.setBounds(next);
  rememberClock();
}
function switchClock() {
  transact(() => {
    engine.state.settings.clockStyle =
      engine.state.settings.clockStyle === 'digital' ? 'dial' : 'digital';
  });
}

function hideClock() {
  const clock = floating;
  if (!clock) return;
  rememberClock();
  clock.hide();
  // Let the sender finish its current IPC call. Hiding never ends a timer.
  setImmediate(() => {
    if (!clock.isDestroyed()) clock.close();
  });
}
function toggleClock() {
  if (floating) hideClock();
  else showClock();
}
function zoomClock(step: -1 | 0 | 1) {
  if (!floating) return;
  resizeAnchor = undefined;
  const b = floating.getBounds();
  const width = step === 0 ? original[clockStyle].width : b.width * Math.pow(1.15, step);
  const next = fit(b, clockStyle, width);
  floating.setBounds(next);
}
function clockMenu(clock: BrowserWindow) {
  Menu.buildFromTemplate([
    {
      label: clockStyle === 'digital' ? '切换为指针表盘' : '切换为纯数字',
      click: () => {
        try {
          switchClock();
        } catch (e) {
          dialog.showErrorBox('切换失败', String(e));
        }
      },
    },
    { label: '放大', click: () => zoomClock(1) },
    { label: '缩小', click: () => zoomClock(-1) },
    { label: '恢复默认大小', click: () => zoomClock(0) },
    { type: 'separator' },
    { label: '打开工作台', click: showMain },
    { label: '隐藏悬浮时钟', click: hideClock },
  ]).popup({ window: clock });
}
function showClock() {
  if (!win || quitting) return;
  if (floating) {
    if (!floating.isVisible()) floating.showInactive();
    return;
  }
  clockStyle = engine.state.settings.clockStyle;
  const { workArea: r } = screen.getDisplayMatching(win.getBounds());
  let position = { x: r.x + r.width - sizes[clockStyle].width - 20, y: r.y + 20 };
  try {
    const saved = JSON.parse(fs.readFileSync(path.join(store.dir, 'floating-clock.json'), 'utf8'));
    const valid = (v: number) => Number.isSafeInteger(v) && Math.abs(v) < 100000;
    if (valid(saved?.x) && valid(saved?.y)) position = { x: saved.x, y: saved.y };
    for (const style of ['dial', 'digital'] as const) {
      const size = saved?.sizes?.[style];
      if (valid(size?.width) && valid(size?.height))
        sizes[style] = { width: size.width, height: size.height };
    }
  } catch {
    /* defaults include compatibility with v1.4 */
  }
  const clock = new BrowserWindow({
    ...fit(position, clockStyle),

    title: 'Focus 悬浮时钟',
    frame: false,
    // Permit programmatic resizing on Windows without native resize borders.
    resizable: true,
    thickFrame: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    backgroundColor: engine.state.settings.clockBackground ?? '#101115',
    webPreferences: windowPreferences,
  });
  floating = clock;
  protectWindow(clock);
  clock.once('ready-to-show', () => clock.showInactive());
  clock.webContents.on('context-menu', () => clockMenu(clock));
  clock.on('show', () => win?.webContents.send('focus:state', result()));
  // Only the fixed-ratio handles set bounds; never resize inside WM_SIZING.
  clock.on('will-resize', (e) => e.preventDefault());
  let saveHandle: ReturnType<typeof setTimeout>;
  const saveSoon = () => {
    clearTimeout(saveHandle);
    saveHandle = setTimeout(rememberClock, 180);
  };
  clock.on('move', saveSoon);
  clock.on('resize', saveSoon);
  clock.on('close', rememberClock);
  clock.on('closed', () => {
    clearTimeout(saveHandle);
    resizeAnchor = undefined;
    floating = null;
    if (!quitting) win?.webContents.send('focus:state', result());
  });
  void clock.loadURL(rendererUrl + '#clock').catch(() => {
    if (!clock.isDestroyed()) clock.destroy();
  });
}
function clockResult() {
  return {
    timer: engine.state.timer,
    theme: engine.state.settings.theme,
    backgroundColor: engine.state.settings.clockBackground,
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
  return {
    ok: true,
    clockOpen: !!floating,
    state: engine.state,
    banner,
    dataPath: store.dir,
    message,
  };
}
function broadcast() {
  if (floating && clockStyle !== engine.state.settings.clockStyle) keepClockOnScreen();
  win?.webContents.send('focus:state', result());
  const bg = engine.state.settings.clockBackground ?? '#101115';
  if (floating && floating.getBackgroundColor().toLowerCase() !== bg.toLowerCase())
    floating.setBackgroundColor(bg);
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
