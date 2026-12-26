const { _electron: electron } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve('test-results'),
  profile = path.join(root, 'e2e-profile');
fs.mkdirSync(root, { recursive: true });
fs.rmSync(profile, { recursive: true, force: true });
const checks = [];
let app, page;
const errors = [];
const args = process.env.FOCUS_LINUX_TEST_HARNESS
  ? ['--no-sandbox', '--disable-gpu', 'tests/headless-entry.cjs']
  : ['.'];
async function launch() {
  app = await electron.launch({
    args,
    env: { ...process.env, FOCUS_DATA_DIR: profile, TZ: 'Asia/Shanghai' },
    timeout: 30000,
  });
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.getByRole('heading', { name: '今日工作台', exact: true }).waitFor();
}
async function state() {
  return (await page.evaluate(() => window.focusAPI.request('state'))).state;
}
async function nav(name) {
  await page.locator('nav').getByRole('button', { name, exact: false }).click();
}
async function check(name, fn) {
  await fn();
  checks.push(name);
  console.log('PASS ' + name);
}
async function screenshot(name) {
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(root, name + '.png'), fullPage: true });
}
(async () => {
  await launch();
  await check('空白首启、无模拟任务及真实本地 IPC', async () => {
    assert.equal((await state()).tasks.length, 0);
    assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
    assert.equal(await page.evaluate(() => typeof window.focusAPI.request), 'function');
    await screenshot('01-empty-light');
  });
  await check('自定义分类创建、修改和删除', async () => {
    await nav('设置');
    await page.getByRole('button', { name: '新建分类', exact: true }).click();
    await page.getByRole('textbox', { name: '分类名称', exact: true }).fill('课程复习');
    await page.getByRole('button', { name: '保存分类', exact: true }).click();
    await page.getByRole('button', { name: '修改分类 课程复习', exact: true }).click();
    await page.getByRole('textbox', { name: '分类名称', exact: true }).fill('考试复习');
    await page.getByRole('button', { name: '保存分类', exact: true }).click();
    await page.getByRole('button', { name: '新建分类', exact: true }).click();
    await page.getByRole('textbox', { name: '分类名称', exact: true }).fill('临时分类');
    await page.getByRole('button', { name: '保存分类', exact: true }).click();
    await page.getByRole('button', { name: '删除分类 临时分类', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: '删除分类', exact: true }).click();
    assert.ok((await state()).categories.some((c) => c.name === '考试复习'));
    assert.ok(!(await state()).categories.some((c) => c.name === '临时分类'));
  });
  await check('设置保存、自定义时长', async () => {
    await page.getByLabel('专注时长（分钟）', { exact: true }).fill('1');
    await page.getByLabel('短休息（分钟）', { exact: true }).fill('1');
    await page.getByLabel('外观', { exact: true }).selectOption('light');
    await page.getByRole('button', { name: '保存设置', exact: true }).click();
    assert.equal((await state()).settings.focusMinutes, 1);
  });
  await check('新建任务进入日历、自动预览与手动模式切换', async () => {
    await page.getByRole('button', { name: '新建任务', exact: false }).first().click();
    await page.locator('.calendar-selection .primary').click();
    const d = page.getByRole('dialog');
    const total = d.getByLabel('总时间（含休息，分钟）', { exact: true });
    assert.match(await d.locator('.form-problem').innerText(), /任务名称/);
    await d.getByLabel('任务名称', { exact: true }).fill('复习概率论第三章');
    await total.fill('29');
    assert.equal(await d.getByRole('button', { name: '保存任务' }).isDisabled(), true);
    await total.fill('150');
    assert.deepEqual(await d.locator('.plan-steps span').allTextContents(), [
      '专注 47 分',
      '休息 5 分',
      '专注 47 分',
      '休息 5 分',
      '专注 46 分',
    ]);
    await screenshot('10-plan-preview');
    await d.getByRole('checkbox').uncheck();
    await d.getByLabel('任务名称', { exact: true }).fill('复习概率论第三章');
    await d.getByRole('button', { name: '更多选项' }).click();
    await d.getByLabel('备注', { exact: true }).fill('完成条件分布练习并整理错题');
    await d.getByLabel('分类', { exact: true }).selectOption({ label: '考试复习' });
    await d.getByLabel('优先级', { exact: true }).selectOption('high');
    const focus = d.getByLabel('每轮专注（分钟）', { exact: true });
    await focus.fill('45');
    await d.getByLabel('每几轮长休息', { exact: true }).fill('2');
    await screenshot('13-manual');
    await d.getByLabel('预计耗时（分钟）', { exact: true }).fill('');
    await focus.fill('1');
    await d.getByLabel('短休息（分钟）', { exact: true }).fill('7');
    await d.getByRole('button', { name: '保存任务', exact: true }).click();
    assert.equal((await state()).tasks[0].rhythm.shortMinutes, 7);
    assert.equal((await state()).tasks[0].estimateMinutes, 0);
    await page.locator('.day-cell:has(.today) .day-add').click();
    await d.getByLabel('任务名称', { exact: true }).fill('整理项目更新报告');
    assert.equal(await d.getByLabel('优先级', { exact: true }).inputValue(), '');
    await d.getByRole('button', { name: '保存任务', exact: true }).click();
    await nav('今日工作台');
    await page.getByRole('button', { name: '专注 整理项目更新报告', exact: true }).waitFor();
    assert.equal((await state()).tasks.length, 2);
  });
  await check('任务编辑、顺序、完成和重新打开', async () => {
    await page.getByRole('button', { name: '上移 整理项目更新报告', exact: true }).click();
    await page.waitForFunction(
      () => document.querySelector('.task-title')?.textContent === '整理项目更新报告',
    );
    await page.getByRole('button', { name: '编辑 整理项目更新报告', exact: true }).click();
    await page
      .getByRole('dialog')
      .getByLabel('任务名称', { exact: true })
      .fill('整理济小知更新报告');
    await page.getByRole('dialog').getByRole('button', { name: '保存任务', exact: true }).click();
    await page.getByRole('button', { name: '完成 整理济小知更新报告', exact: true }).click();
    await page.getByRole('button', { name: '重新打开 整理济小知更新报告', exact: true }).click();
    assert.equal(
      (await state()).tasks.find((t) => t.title === '整理济小知更新报告').status,
      'todo',
    );
  });
  await check('搜索、分类、状态筛选', async () => {
    await nav('全部任务');
    await page.getByRole('textbox', { name: '搜索任务' }).fill('概率');
    assert.equal(await page.locator('.task-row').count(), 1);
    await page.getByRole('button', { name: '清除筛选', exact: true }).click();
    await page.getByRole('combobox', { name: '筛选分类' }).selectOption({ label: '考试复习' });
    assert.equal(await page.locator('.task-row').count(), 1);
    await page.getByRole('combobox', { name: '筛选状态' }).selectOption('done');
    assert.equal(await page.locator('.task-row').count(), 0);
    await page.getByRole('button', { name: '清除筛选', exact: true }).click();
  });
  await check('全部任务切换排序、分组、折叠及优先级开关', async () => {
    const sort = page.getByLabel('任务排序', { exact: true });
    const names = async () => page.locator('.open-group .task-title').allTextContents();
    const first = '复习概率论第三章',
      second = '整理济小知更新报告';
    await sort.selectOption('oldest');
    await page.waitForFunction(
      () => document.querySelector('.open-group .task-title')?.textContent === '复习概率论第三章',
    );
    assert.deepEqual(await names(), [first, second]);
    await sort.selectOption('newest');
    await page.waitForFunction(
      () => document.querySelector('.open-group .task-title')?.textContent === '整理济小知更新报告',
    );
    assert.deepEqual(await names(), [second, first]);
    await sort.selectOption('priority');
    await page.getByRole('button', { name: '完成 ' + second, exact: true }).click();
    await page.locator('.done-group .task-title').waitFor();
    assert.deepEqual(await names(), [first]);
    assert.equal(await page.locator('.done-group .priority').count(), 0);
    await screenshot('v171-groups');
    await page.locator('.done-toggle').click();
    assert.equal(await page.locator('.done-group .task-title').count(), 0);
    await page.getByLabel('筛选优先级').selectOption('none');
    assert.equal(await page.locator('.done-group .task-title').textContent(), second);
    await nav('设置');
    const toggle = page.getByRole('switch', { name: '任务优先级' });
    await toggle.uncheck();
    await page.getByRole('button', { name: '保存设置' }).click();
    await nav('全部任务');
    assert.equal(await page.locator('.task-meta .priority').count(), 0);
    assert.equal(await page.getByLabel('筛选优先级').count(), 0);
    assert.equal(await sort.locator('option[value=priority]').count(), 0);
    assert.equal(await sort.inputValue(), 'plan');
    await page.getByRole('button', { name: '编辑 ' + first, exact: true }).click();
    const dlg = page.getByRole('dialog');
    assert.equal(await dlg.getByLabel('优先级').count(), 0);
    await dlg.getByRole('button', { name: '保存任务' }).click();
    await dlg.waitFor({ state: 'hidden' });
    assert.equal((await state()).tasks[0].priority, 'high');
    await nav('设置');
    await toggle.check();
    await page.getByRole('button', { name: '保存设置' }).click();
    await nav('全部任务');
    assert.equal(await page.locator('.priority').textContent(), '高优先级');
    await page.locator('.done-toggle').click();
    await page.getByRole('button', { name: '重新打开 ' + second, exact: true }).click();
    await page.locator('.done-group').waitFor({ state: 'detached' });
    await sort.selectOption('title');
    await page.waitForFunction(
      () => document.querySelector('[aria-label="任务排序"]').value === 'title',
    );
    await nav('今日工作台');
    assert.equal(await page.locator('.task-title').first().textContent(), second);
  });
  await check('番茄钟开始、暂停、恢复与提前结束', async () => {
    await nav('今日工作台');
    await page.getByRole('button', { name: '专注 复习概率论第三章', exact: true }).click();
    await page.waitForTimeout(1400);
    await page.getByRole('button', { name: '暂停计时', exact: true }).click();
    const a = (await state()).timer;
    await page.waitForTimeout(1200);
    assert.deepEqual((await state()).timer.segments, a.segments);
    await page.getByRole('button', { name: '继续计时', exact: true }).click();
    await page.waitForTimeout(1100);
    await page.getByRole('button', { name: '提前结束', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: '结束并保存', exact: true }).click();
    const s = await state();
    assert.equal(s.records.length, 1);
    assert.equal(s.records[0].completed, false);
    assert.ok(s.records[0].durationMs > 2000 && s.records[0].durationMs < 6000);
  });
  await check('真实完整周期运行：最小化后继续、记录落盘、阶段切换', async () => {
    await app.evaluate(({ Notification }) => {
      globalThis.__notices = [];
      Notification.isSupported = () => true;
      Notification.prototype.show = function () {
        globalThis.__notices.push(this.title);
      };
    });
    await page.getByRole('button', { name: '专注 复习概率论第三章', exact: true }).click();
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].minimize());
    await page.waitForTimeout(1200);
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows()[0];
      w.restore();
      w.show();
    });
    // Exercise other pages while the real one-minute focus continues in the main process.
    await nav('日历计划');
    await page.getByRole('button', { name: '周视图', exact: true }).click();
    assert.equal(await page.locator('.calendar-day').count(), 7);
    await page.getByRole('button', { name: '月视图', exact: true }).click();
    assert.equal(await page.locator('.calendar-day').count(), 42);
    await screenshot('02-calendar');
    await nav('数据统计');
    await page.getByRole('button', { name: '每月', exact: true }).click();
    await page.getByRole('button', { name: '每日', exact: true }).click();
    await page.getByRole('button', { name: '每周', exact: true }).click();
    await screenshot('03-stats-before-full-cycle');
    await nav('今日工作台');
    await screenshot('04-active-light');
    const settingsButton = page.locator('.sidebar-bottom button');
    assert.ok(
      await settingsButton.evaluate((el) => el.getBoundingClientRect().bottom > innerHeight - 50),
    );
    await settingsButton.click();
    await page.getByLabel('外观', { exact: true }).selectOption('dark');
    await page.getByRole('button', { name: '保存设置', exact: true }).click();
    await nav('今日工作台');
    await screenshot('05-active-dark');
    assert.equal(
      await page.evaluate(() => getComputedStyle(document.body).backgroundColor),
      'rgb(25, 30, 38)',
    );
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1000, 720));
    await screenshot('06-compact-dark');
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1300, 860));
    {
      const deadline = Date.now() + 70000;
      while (!(await state()).records.some((x) => x.completed)) {
        if (Date.now() > deadline) throw Error('完整周期未按时完成');
        await page.waitForTimeout(300);
      }
    }
    const s = await state();
    assert.equal(s.records.filter((r) => r.completed).length, 1);
    assert.equal(s.records.find((r) => r.completed).durationMs, 60000);
    assert.equal(s.timer.phase, 'short');
    assert.equal(s.timer.targetMs, 7 * 60000);
    const notices = await app.evaluate(() => globalThis.__notices);
    assert.equal(notices.length, 1);
    await page.getByRole('button', { name: '跳过休息', exact: true }).click();
    assert.equal((await state()).timer.status, 'ready');
    await page.getByRole('button', { name: '提前结束', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: '结束并保存', exact: true }).click();
  });
  await check('完成任务后统计与记录同步', async () => {
    await page.getByRole('button', { name: '完成 复习概率论第三章', exact: true }).click();
    await nav('专注记录');
    assert.equal(await page.locator('.record-row').count(), 2);
    const dimensions = await page
      .locator('.record-filters input, .record-filters select, .record-filters button')
      .evaluateAll((nodes) => nodes.map((n) => [n.getBoundingClientRect().top, n.offsetHeight]));
    assert.equal(dimensions.length, 4);
    assert.equal(new Set(dimensions.map(JSON.stringify)).size, 1);
    await screenshot('11-records');
    await nav('数据统计');
    await page.getByRole('button', { name: '每日', exact: true }).click();
    assert.ok((await page.locator('.metric-grid').innerText()).includes('1'));
    await screenshot('07-stats-real');
  });
  const backup = path.join(root, 'backup.json'),
    taskCSV = path.join(root, 'tasks.csv'),
    recordCSV = path.join(root, 'records.csv');
  await check('备份与 CSV 导出真实写入文件', async () => {
    await nav('设置');
    for (const [button, file] of [
      ['备份全部数据', backup],
      ['导出任务 CSV', taskCSV],
      ['导出专注记录 CSV', recordCSV],
    ]) {
      await app.evaluate(({ dialog }, file) => {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
      }, file);
      await page.getByRole('button', { name: button, exact: true }).click();
      await page.waitForTimeout(150);
      assert.ok(fs.existsSync(file));
    }
    assert.equal(JSON.parse(fs.readFileSync(backup, 'utf8')).records.length, 2);
    assert.ok(fs.readFileSync(taskCSV, 'utf8').includes('复习概率论第三章'));
    assert.ok(fs.readFileSync(recordCSV, 'utf8').includes('考试复习'));
  });
  await check('删除任务保留历史、备份恢复还原任务', async () => {
    await nav('全部任务');
    await page.getByRole('button', { name: '删除 复习概率论第三章', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: '删除任务', exact: true }).click();
    assert.equal((await state()).records.length, 2);
    await nav('设置');
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
      dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false });
    }, backup);
    await page.getByRole('button', { name: '恢复备份', exact: true }).click();
    await page.waitForTimeout(200);
    assert.equal((await state()).tasks.filter((t) => !t.deletedAt).length, 2);
    assert.ok(fs.readdirSync(profile).some((n) => n.startsWith('before-restore')));
  });
  await check('正常退出/重启保留任务、记录与暂停计时', async () => {
    await nav('今日工作台');
    await page.getByRole('button', { name: '专注 整理济小知更新报告', exact: true }).click();
    await page.waitForTimeout(1100);
    await app.close();
    await launch();
    const s = await state();
    assert.equal(s.tasks.length, 2);
    assert.equal(s.records.length, 2);
    assert.equal(s.timer.status, 'paused');
    assert.equal(s.timer.planMinutes, 60);
    assert.equal(s.timer.targetMs, 60 * 60000);
    assert.equal(s.settings.taskSort, 'title');
    await screenshot('08-restarted');
  });
  await check('悬浮时钟置顶、最小化时仍计时、浮窗暂停恢复与权限隔离', async () => {
    const openClock = async () => {
      const opening = app.waitForEvent('window');
      await page.getByRole('button', { name: '悬浮时钟', exact: true }).click();
      const clock = await opening;
      clock.on('pageerror', (e) => errors.push(e.message));
      return clock;
    };
    await page.getByRole('button', { name: '提前结束', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: '结束并保存', exact: true }).click();
    let clock = await openClock();
    await clock.getByLabel('当前时间', { exact: true }).waitFor();
    assert.equal(await clock.evaluate(() => typeof window.require), 'undefined');
    const denied = await clock.evaluate(() => window.focusAPI.request('state'));
    assert.equal(denied.state, undefined);
    assert.ok(denied.error);
    await page.getByRole('button', { name: '专注 整理济小知更新报告', exact: true }).click();
    const remaining = clock.getByLabel('剩余时间', { exact: true });
    await remaining.waitFor();
    await clock.mouse.move(1, 1);
    await clock.screenshot({ path: path.join(root, '14-digital.png') });
    const before = await remaining.textContent();
    assert.deepEqual(
      await app.evaluate(({ BrowserWindow }) => {
        const main = BrowserWindow.getAllWindows().find(
          (w) => !w.webContents.getURL().endsWith('#clock'),
        );
        const clock = BrowserWindow.getAllWindows().find((w) =>
          w.webContents.getURL().endsWith('#clock'),
        );
        main.minimize();
        return [clock.isAlwaysOnTop(), clock.isVisible(), clock.isMinimized()];
      }),
      [true, true, false],
    );
    await clock.waitForFunction(
      (value) => document.querySelector('[aria-label="剩余时间"]').textContent !== value,
      before,
    );
    await clock.getByRole('button', { name: '暂停计时', exact: true }).click();
    await clock.getByRole('button', { name: '继续计时', exact: true }).waitFor();
    assert.equal((await state()).timer.status, 'paused');
    const pausedAt = await remaining.textContent();
    await clock.getByRole('button', { name: '切换为指针表盘' }).click();
    await clock.locator('svg.clock-face').waitFor();
    await clock.waitForFunction(() => window.innerHeight >= 250);
    await clock.mouse.move(1, 1);
    await clock.screenshot({ path: path.join(root, '15-dial.png') });
    assert.equal((await state()).settings.clockStyle, 'dial');
    await clock.waitForTimeout(1200);
    assert.equal(await remaining.textContent(), pausedAt);
    await clock.screenshot({ path: path.join(root, '09-floating-clock.png') });
    await clock.getByRole('button', { name: '继续计时', exact: true }).click();
    await clock.getByRole('button', { name: '暂停计时', exact: true }).waitFor();
    await clock.getByRole('button', { name: '打开工作台', exact: true }).click();
    // The native window can be destroyed before Chromium returns the click response.
    async function closeClock(target) {
      const close = target.getByRole('button', { name: '隐藏悬浮时钟', exact: true });
      await close.waitFor();
      const closed = target.waitForEvent('close', { timeout: 5000 });
      await Promise.all([
        closed,
        close.click().catch((error) => {
          if (!/Target page, context or browser has been closed/.test(error.message)) throw error;
        }),
      ]);
      assert.equal(target.isClosed(), true);
      assert.equal(page.isClosed(), false);
    }
    await closeClock(clock);
    assert.equal((await state()).timer.status, 'running');
    clock = await openClock();
    await clock.locator('svg.clock-face').waitFor();
    await clock.getByRole('button', { name: '切换为纯数字' }).click();
    await clock.waitForFunction(() => window.innerHeight <= 120);
    assert.equal((await state()).settings.clockStyle, 'digital');
    await clock.getByLabel('剩余时间', { exact: true }).waitFor();
    await page.getByRole('button', { name: '提前结束', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: '结束并保存', exact: true }).click();
    await clock.getByLabel('当前时间', { exact: true }).waitFor();
    await closeClock(clock);
    assert.equal((await state()).timer, null);
  });
  await check('主进程拒绝非法操作，渲染器权限隔离', async () => {
    const r = await page.evaluate(() =>
      window.focusAPI.request('settings.save', { focusMinutes: -1 }),
    );
    assert.equal(r.ok, false);
    const prefs = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences(),
    );
    assert.equal(prefs.contextIsolation, true);
    assert.equal(prefs.nodeIntegration, false);
    assert.equal(prefs.sandbox, true);
    assert.equal(errors.length, 0, errors.join('\n'));
  });
  await app.close();
  fs.writeFileSync(
    path.join(root, 'e2e-report.json'),
    JSON.stringify(
      {
        checks,
        rendererErrors: errors,
        passed: checks.length,
        environment: process.platform,
        singleInstanceLock: process.env.FOCUS_LINUX_TEST_HARNESS
          ? 'bypassed in test harness only'
          : 'production',
      },
      null,
      2,
    ),
  );
  console.log(`All ${checks.length} integration groups passed.`);
})().catch(async (e) => {
  console.error(e);
  if (page)
    try {
      await screenshot('failure');
      console.error((await page.locator('body').innerText()).slice(-4000));
    } catch {}
  if (app) await app.close().catch(() => {});
  process.exit(1);
});
