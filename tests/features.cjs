const { _electron: electron } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
const root = path.resolve('test-results'),
  profile = path.join(root, 'features-profile');
fs.mkdirSync(root, { recursive: true });
fs.rmSync(profile, { recursive: true, force: true });
let app, page, clock;
const errors = [];
const shot = async (w, name) => {
  if (w === clock) await w.mouse.move(-30, -30);
  await w.waitForTimeout(350);
  await w.screenshot({ path: path.join(root, 'v171-' + name + '.png') });
};
const click = async (w, name) =>
  w.getByRole('button', { name, exact: true }).click({ timeout: 5000 });
const nav = async (name) => page.locator('nav').getByRole('button', { name }).click();
const state = async () => page.evaluate(async () => (await window.focusAPI.request('state')).state);
const size = async (width, height) => {
  await clock.evaluate(
    async (width) =>
      window.clockAPI.request('clock.resize', {
        begin: true,
        edge: 'w',
        dx: innerWidth - width,
        dy: 0,
      }),
    width,
  );
  await clock.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height]);
};
async function closeClock() {
  const closed = clock.waitForEvent('close');
  await click(clock, '隐藏悬浮时钟').catch((e) => {
    if (!clock.isClosed() || !e.message.includes('closed')) throw e;
  });
  await closed;
}
async function launch() {
  app = await electron.launch({
    args: process.env.FOCUS_LINUX_TEST_HARNESS
      ? ['--no-sandbox', '--disable-gpu', 'tests/headless-entry.cjs']
      : ['.'],
    env: { ...process.env, FOCUS_DATA_DIR: profile, TZ: 'Asia/Shanghai' },
  });
  page = await app.firstWindow();
  page.setDefaultTimeout(7500);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.locator('.today-layout').waitFor();
}
async function open() {
  const pending = app.waitForEvent('window');
  await click(page, '悬浮时钟');
  clock = await pending;
  clock.setDefaultTimeout(6500);
  clock.on('pageerror', (e) => errors.push(e.message));
  await clock.locator('.floating-clock').waitFor();
  await clock.mouse.move(1, 1);
}
(async () => {
  await launch();
  await nav('日历计划');
  await page.locator('.calendar-selection .primary').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('任务名称', { exact: true }).fill('英语听力训练');
  await shot(page, 'once');
  await click(dlg, '长期任务');
  await dlg.getByLabel('总时间（含休息，分钟）', { exact: true }).fill('35');
  await click(dlg, '工作日');
  await click(dlg, '每天');
  const date = new Date();
  const day = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][date.getDay()];
  await dlg.getByLabel(day + '时长', { exact: true }).fill('65');
  await click(dlg, '指定日期与时长');
  const iso = (d) =>
    [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, '0'),
      String(d.getDate()).padStart(2, '0'),
    ].join('-');
  const tomorrow = new Date(date);
  tomorrow.setDate(date.getDate() + 1);
  const selectTomorrow = async () => {
    const button = page.getByRole('button', { name: '选择 ' + iso(tomorrow), exact: true });
    if (!(await button.count())) await click(page, '下一周期');
    await button.click();
  };
  await click(dlg, iso(date));
  await click(dlg, '分日时长');
  await dlg.getByLabel('指定日期 1 时长', { exact: true }).fill('35');
  await dlg.getByLabel('总时间（含休息，分钟）', { exact: true }).fill('45');
  await shot(page, 'new');
  await click(dlg, '保存任务');
  await selectTomorrow();
  const details = page.locator('.calendar-details');
  await details.getByText('英语听力训练', { exact: true }).waitFor();
  await details.getByText(/共 45 分钟/).waitFor();
  await click(details, '英语听力训练');
  if (await dlg.isVisible()) {
    await click(dlg, '编辑整个系列');
    await dlg.getByLabel(day + '时长', { exact: true }).waitFor();
    await click(dlg, '取消');
  }
  await click(page, '回到今天');
  await click(details, '完成 英语听力训练');
  await selectTomorrow();
  await details.getByRole('button', { name: '完成 英语听力训练', exact: true }).waitFor();
  await shot(page, 'calendar');
  await click(details, '删除 英语听力训练');
  await click(page, '仅删除当天');
  await details.locator('.empty').waitFor();
  await click(page, '回到今天');
  await click(details, '重新打开 英语听力训练');
  console.log('PASS daily calendar, completion and single-date deletion');
  await page.locator('.calendar-selection .primary').click();
  await dlg.getByLabel('任务名称', { exact: true }).fill('精读论文');
  await click(dlg, '长期任务');
  await click(dlg, '仅指定日期');
  assert.ok(await dlg.getByRole('button', { name: '保存任务' }).isDisabled());
  await click(dlg, iso(date));
  await click(dlg, '下个月');
  const future = (i) => iso(new Date(date.getFullYear(), date.getMonth() + 1, i));
  for (const n of [2, 5, 7, 10, 13, 10]) await click(dlg, future(n));
  await shot(page, 'multi');
  await click(dlg, '上个月');
  assert.equal(
    await dlg.getByRole('button', { name: iso(date) }).getAttribute('aria-pressed'),
    'true',
  );
  await click(dlg, iso(date));
  await click(dlg, '分日时长');
  await dlg.getByLabel('指定日期 2 时长', { exact: true }).fill('90');
  await click(dlg, '保存任务');
  await dlg.waitFor({ state: 'hidden' });
  const special = (await state()).tasks.find((t) => t.title === '精读论文');
  assert.deepEqual(
    special.schedule.dates,
    [2, 5, 7, 13].map((n) => ({ day: future(n), minutes: n === 5 ? 90 : null })),
  );
  assert.ok(special.schedule.week.every((n) => n === 0));
  console.log('PASS month navigation, multiple selection, deselection & overrides');
  await nav('设置');
  await page.getByLabel('悬浮时钟样式').selectOption('dial');
  await click(page, '保存设置');
  await open();
  await clock.locator('svg.analog').waitFor();
  await shot(clock, 'idle');
  await nav('今日工作台');
  await click(page, '专注 英语听力训练');
  await clock.getByLabel('本轮总时长').waitFor();
  await clock.mouse.move(1, 1);
  await shot(clock, 'focus');
  assert.match(await clock.locator('.total').textContent(), /35 分钟/);
  assert.match(await clock.locator('.finish').textContent(), /\d\d:\d\d/);
  await click(clock, '暂停计时');
  await clock.getByText('已暂停').waitFor();
  await click(clock, '继续计时');
  assert.deepEqual(await clock.evaluate(() => [innerWidth, innerHeight]), [224, 260]);
  // Exercise visible controls, including without hover or opening settings.
  const actions = ['切换为纯数字', '放大悬浮时钟', '缩小悬浮时钟', '隐藏悬浮时钟'];
  await clock.mouse.move(-20, -20);
  for (const name of actions) {
    assert.ok(
      await clock.getByRole('button', { name, exact: true }).evaluate((b) => {
        const r = b.getBoundingClientRect();
        return (
          Number(getComputedStyle(b).opacity) > 0.7 &&
          b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        );
      }),
    );
  }
  await click(clock, '放大悬浮时钟');
  await clock.waitForFunction(() => innerWidth === 258 && innerHeight === 299);
  await click(clock, '缩小悬浮时钟');
  await clock.waitForFunction(() => innerWidth === 224 && innerHeight === 260);
  const startX = await clock.evaluate(() => screenX);
  await clock.mouse.move(115, 130);
  await clock.mouse.down();
  await clock.mouse.move(80, 135);
  await clock.mouse.up();
  await clock.waitForFunction((x) => screenX === x - 35, startX);
  await clock.waitForFunction(() => !document.querySelector('.resizing'));
  const closed = clock.waitForEvent('close');
  await click(page, '隐藏悬浮时钟');
  await closed;
  assert.equal((await state()).timer.status, 'running');
  await open();
  await clock.getByLabel('本轮总时长').waitFor();
  console.log('PASS buttons stay visible, zoom in/out, move, hide via main & reopen mid-cycle');
  await size(280, 325);
  await clock.mouse.move(265, 310);
  await clock.mouse.down();
  await clock.mouse.move(241, 282, { steps: 8 });
  await clock.mouse.up();
  await clock.waitForFunction(() => innerWidth === 256 && innerHeight === 297);
  // Reproduce the video's top-left gesture, including direction reversals.
  await clock.mouse.move(4, 4);
  await clock.mouse.down();
  const base = await clock.evaluate(() => [screenX + innerWidth, screenY + innerHeight]);
  const samples = [];
  for (const step of [5, 6, 8, 10, 8, -8, -10, -8, -6, -5]) {
    const prev = await clock.evaluate(() => innerWidth);
    await clock.mouse.move(4 + step, 4 + (step * 260) / 224);
    await clock.waitForFunction((w) => innerWidth !== w, prev, { timeout: 2200 });
    const [x, y, w, h] = await clock.evaluate(() => [
      screenX + innerWidth,
      screenY + innerHeight,
      innerWidth,
      innerHeight,
    ]);
    assert.deepEqual([x, y], base);
    assert.ok(Math.abs(h - (w * 260) / 224) <= 0.51);
    assert.ok(Math.abs(prev - w - step) <= 1);
    samples.push(w);
  }
  await clock.mouse.move(4, 4);
  await clock.mouse.up();
  // Let the pointer-up sample flush before bypassing the renderer with
  // a separate synthetic IPC gesture for the small-window snapshot.
  await clock.evaluate(
    () =>
      new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
  await clock.waitForFunction(() => innerWidth === 256);
  console.log('PASS fixed bottom-right corner while dragging top-left:', samples.join(', '));
  await size(178, 207);
  await shot(clock, 'small');
  await size(448, 520);
  await shot(clock, 'large');
  await click(clock, '切换为纯数字');
  await clock.locator('.digits').waitFor();
  await clock.waitForFunction(() => innerWidth === 222 && innerHeight === 112);
  await click(clock, '缩小悬浮时钟');
  await clock.waitForFunction(() => innerWidth === 193 && innerHeight === 97);
  await click(clock, '缩小悬浮时钟');
  await clock.waitForFunction(() => innerWidth === 172 && innerHeight === 87);
  await shot(clock, 'mini');
  await click(clock, '放大悬浮时钟');
  await clock.waitForFunction(() => innerWidth === 198);
  await size(333, 168);
  await shot(clock, 'digital');
  await click(clock, '切换为指针表盘');
  await clock.waitForFunction(() => innerWidth === 448 && innerHeight === 520);
  console.log('PASS analog, countdown, pause and separate window sizes');
  await closeClock();
  await nav('设置');
  assert.equal(await page.getByText('主题色').count(), 0);
  await click(page, '时钟背景 #edf6f2');
  await shot(page, 'settings');
  await click(page, '保存设置');
  await nav('今日工作台');
  await shot(page, 'home');
  await app.close();
  await launch();
  let s = await state();
  assert.equal(s.settings.accentColor, undefined);
  assert.equal(s.settings.clockBackground, '#edf6f2');
  assert.equal(s.timer.status, 'paused');
  await open();
  await clock.waitForFunction(() => innerWidth === 448 && innerHeight === 520);
  await click(clock, '继续计时');
  await shot(clock, 'color');
  assert.equal(
    await clock.locator('main').evaluate((el) => getComputedStyle(el).backgroundColor),
    'rgb(237, 246, 242)',
  );
  await click(clock, '切换为纯数字');
  await clock.waitForFunction(() => innerWidth === 333 && innerHeight === 168);
  await closeClock();
  await nav('日历计划');
  await selectTomorrow();
  await page.locator('.calendar-details .empty').waitFor();
  await page.locator('.calendar-day.chosen').waitFor();
  await click(page, '下一周期');
  await click(page.locator('.calendar-details'), '删除 英语听力训练');
  await click(page, '删除当天及以后');
  await page.locator('.calendar-details .empty').waitFor();
  assert.ok((await state()).tasks[0].repeatUntil);
  assert.deepEqual(errors, []);
  console.log('PASS restart, colors, saved sizes and stopping series');
})()
  .catch(async (e) => {
    console.error(e);
    if (page) await shot(page, 'failure').catch(() => {});
    process.exitCode = 1;
  })
  .finally(async () => {
    if (app) await app.close().catch(() => {});
  });
