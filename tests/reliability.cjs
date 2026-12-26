const { _electron: electron } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve('test-results'),
  profile = path.join(root, 'reliability-profile');
fs.rmSync(profile, { recursive: true, force: true });
const checks = [];
let app, page;
async function launch() {
  app = await electron.launch({
    args: process.env.FOCUS_LINUX_TEST_HARNESS
      ? ['--no-sandbox', '--disable-gpu', 'tests/headless-entry.cjs']
      : ['.'],
    env: { ...process.env, FOCUS_DATA_DIR: profile, TZ: 'Asia/Shanghai' },
  });
  page = await app.firstWindow();
  await page.getByRole('heading', { name: '今日工作台', exact: true }).waitFor();
}
async function request(action, payload) {
  return page.evaluate(([a, p]) => window.focusAPI.request(a, p), [action, payload]);
}
async function check(name, fn) {
  await fn();
  checks.push(name);
  console.log('PASS ' + name);
}
(async () => {
  await launch();
  await check('字号保存并应用特大字体', async () => {
    await page.locator('nav').getByRole('button', { name: '设置' }).click();
    await page.getByLabel('字体大小', { exact: true }).selectOption('20');
    await page.getByLabel('悬浮时钟样式', { exact: true }).selectOption('dial');
    await page.getByRole('button', { name: '保存设置', exact: true }).click();
    await page.waitForFunction(
      () => getComputedStyle(document.documentElement).fontSize === '20px',
    );
    assert.equal((await request('state')).state.settings.fontSize, 20);
  });
  await check('日历翻页、过去禁用、明天建任务不混入今天', async () => {
    await page.locator('nav').getByRole('button', { name: '日历计划' }).click();
    await page.getByRole('button', { name: '下一周期', exact: true }).click();
    await page.getByRole('button', { name: '上一周期', exact: true }).click();
    assert.equal(
      await page
        .locator('.calendar-toolbar')
        .getByRole('button', { name: /^(今天|明天)$/ })
        .count(),
      0,
    );
    await page.getByRole('button', { name: '回到今天', exact: true }).click();
    const today = (await page.locator('.calendar-day.chosen').getAttribute('aria-label')).slice(3);
    const disabled = await page
      .locator('.day-cell')
      .evaluateAll((cells) =>
        cells.map((c) => [
          c.querySelector('.calendar-day').disabled,
          !!c.querySelector('.day-add'),
          c.querySelector('.calendar-day').getAttribute('aria-label').slice(3),
        ]),
      );
    for (const [blocked, add, day] of disabled) {
      assert.equal(blocked, day < today);
      assert.equal(add, day >= today);
    }
    const tomorrow = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10);
    const button = page.getByRole('button', { name: '选择 ' + tomorrow, exact: true });
    if (!(await button.count()))
      await page.getByRole('button', { name: '下一周期', exact: true }).click();
    await button.click();
    const chosen = await page.locator('.calendar-day.chosen').getAttribute('aria-label');
    const date = chosen.replace('选择 ', '');
    await page
      .locator('.calendar-selection')
      .getByRole('button', { name: '添加任务', exact: true })
      .first()
      .click();
    await page.getByRole('dialog').getByLabel('任务名称', { exact: true }).fill('日历计划验收任务');
    await page.getByRole('dialog').getByRole('button', { name: '保存任务', exact: true }).click();
    const r = await request('state');
    assert.equal(r.state.tasks[0].planDate, date);
    assert.equal(Date.parse(date) - Date.parse(today), 86400000);
    assert.equal(r.state.tasks[0].autoPlan, true);
    await page.locator('nav').getByRole('button', { name: '今日工作台' }).click();
    assert.equal(await page.locator('.task-row').count(), 0);
  });
  await check('保存失败保持旧文件和旧内存状态', async () => {
    const before = (await request('state')).state;
    const file = path.join(profile, 'focus-data.json');
    const content = fs.readFileSync(file, 'utf8');
    const block = file + '.tmp';
    fs.mkdirSync(block);
    try {
      const r = await request('task.toggle', before.tasks[0].id);
      assert.equal(r.ok, false);
      assert.equal(r.state.tasks[0].status, 'todo');
      assert.equal(fs.readFileSync(file, 'utf8'), content);
    } finally {
      fs.rmSync(block, { recursive: true, force: true });
    }
    const ok = await request('task.toggle', before.tasks[0].id);
    assert.equal(ok.ok, true);
    await request('task.toggle', before.tasks[0].id);
  });
  await check('损坏备份不能替换现有数据', async () => {
    const invalid = path.join(root, 'invalid-backup.json');
    fs.writeFileSync(invalid, '{"schemaVersion":99}');
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
    }, invalid);
    const before = (await request('state')).state;
    const r = await request('restore');
    assert.equal(r.ok, false);
    assert.deepEqual(r.state, before);
  });
  await check('取消导出不创建文件，取消恢复不修改数据', async () => {
    await app.evaluate(({ dialog }) => {
      dialog.showSaveDialog = async () => ({ canceled: true, filePath: undefined });
      dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
    });
    const before = (await request('state')).state;
    assert.equal((await request('export', 'tasks')).message, '已取消');
    assert.equal((await request('restore')).message, '已取消');
    assert.deepEqual((await request('state')).state, before);
  });
  await check('意外进程终止后恢复检查点，离线期间不计入', async () => {
    const id = (await request('state')).state.tasks[0].id;
    await request('timer.start', id);
    await page.waitForTimeout(11800);
    const saved = JSON.parse(fs.readFileSync(path.join(profile, 'focus-data.json'), 'utf8'));
    assert.ok(saved.timer.checkpoint > saved.timer.startedAt);
    const expected = saved.timer.checkpoint - saved.timer.anchor;
    const closed = app.waitForEvent('close');
    app.process().kill('SIGKILL');
    await closed;
    await new Promise((r) => setTimeout(r, 1200));
    await launch();
    const t = (await request('state')).state.timer;
    assert.equal(t.status, 'paused');
    assert.equal(t.planMinutes, 60);
    assert.equal((await request('state')).state.settings.clockStyle, 'dial');
    assert.equal((await request('state')).state.settings.fontSize, 20);
    assert.equal(
      t.segments.reduce((n, s) => n + s.end - s.start, 0),
      expected,
    );
    await request('timer.stop');
    await page.locator('nav').getByRole('button', { name: '专注记录' }).click();
    await page.locator('.record-row').waitFor();
    const heights = await page
      .locator('.record-filters input, .record-filters select, .record-filters button')
      .evaluateAll((list) => list.map((node) => node.offsetHeight));
    assert.deepEqual(heights, [56, 56, 56, 56]);
    await page.screenshot({ path: path.join(root, '12-xl-records.png') });
  });
  await check('清除完成提醒与所有设置开关可保存', async () => {
    const before = (await request('state')).state.settings;
    const r = await request('settings.save', {
      ...before,
      notifyFocus: false,
      notifyBreak: false,
      autoFocus: true,
      closeToTray: false,
      theme: 'system',
      longMinutes: 20,
      longEvery: 3,
      dailyGoalMinutes: 180,
    });
    assert.equal(r.ok, true);
    assert.equal(r.state.settings.longEvery, 3);
    assert.equal((await request('banner.dismiss')).banner, '');
  });
  await app.close();
  fs.writeFileSync(
    path.join(root, 'reliability-report.json'),
    JSON.stringify({ passed: checks.length, checks }, null, 2),
  );
  console.log(`All ${checks.length} reliability groups passed.`);
})().catch(async (e) => {
  console.error(e);
  if (app) await app.close().catch(() => {});
  process.exit(1);
});
