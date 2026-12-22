// 高畫質包的退回情境：node scripts/hd/check.mjs [網址] [截圖資料夾]
import { chromium, devices } from '@playwright/test';
const base = process.argv[2] || 'http://127.0.0.1:5174/', out = process.argv[3];
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const isHD = u => !/[?&](import|url)/.test(u) && /\/hd\/|(ground|sky|snow|tree|twig|rock|models|light)-?[\w-]*\.(jpg|ktx2|zip)/.test(u);
let bad = 0; const say = (ok, name, info = '') => { if (!ok) bad++; console.log(ok ? '通過' : '失敗', name, info); };
async function open(hash, opt = {}, route) {
  const c = await b.newContext({ viewport: { width: 1280, height: 720 }, ...opt }), p = await c.newPage(), errs = [], hits = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errs.push(m.text().slice(0, 300)));
  p.on('request', r => isHD(r.url()) && hits.push(r.url())); if (route) await p.route(u => isHD(u.href), route);
  await p.goto(base + hash); await p.waitForSelector('body[data-ready="1"]', { timeout: 90000 });
  const settle = () => p.waitForFunction(() => !['idle', 'loading'].includes(dbg.hd.state), null, { timeout: 60000 });
  const moves = async () => { const a = await p.evaluate(() => { dbg.run('H1', true, 0); return dbg.S.p.slice(); }); await p.waitForTimeout(2500); const z = await p.evaluate(() => dbg.S.p.slice()); return Math.hypot(a[0] - z[0], a[1] - z[1]); };
  return { c, p, errs, hits, settle, moves, hd: () => p.evaluate(() => ({ ...dbg.hd })) };
}
const tests = [
  async () => { const t = await open('#qa-basic'); await t.settle(); const m = await t.moves(), h = await t.hd(); say(h.state === 'skipped' && !t.hits.length && m > 2 && !t.errs.length, '#basic 不下載、能滑', `${h.state} 請求${t.hits.length} 移動${m.toFixed(1)}m ${t.errs}`); await t.c.close(); },
  async () => { const { defaultBrowserType, ...phone } = devices['Pixel 7']; const t = await open('#qa', phone); await t.settle(); const h = await t.hd(); say(h.state === 'skipped' && !t.hits.length && !t.errs.length, '手機不下載', `${h.state} 請求${t.hits.length} ${t.errs}`); await t.c.close(); },
  async () => { const t = await open('#qa', {}, r => r.abort()); await t.settle(); const m = await t.moves(), h = await t.hd(); say(h.state === 'failed' && m > 2 && !t.errs.length, '全部抓不到仍能滑', `${h.state} 略過${h.failed} 移動${m.toFixed(1)}m ${t.errs}`); await t.c.close(); },
  async () => { const t = await open('#qa', {}, r => /tree-color|models/.test(r.request().url()) ? r.fulfill({ status: 404, body: '' }) : r.continue()); await t.settle(); const m = await t.moves(), h = await t.hd(); say(h.state === 'ready' && h.failed.join() === 'forest,buildings' && m > 2 && !t.errs.length, '部分抓不到，其他照換', `${h.done}｜略過 ${h.failed} ${t.errs}`); if (out) await t.p.screenshot({ path: out + '/partial.png' }); await t.c.close(); },
  async () => {
    const t = await open('#qa'); await t.settle(); const h = await t.hd();
    for (const q of [0, 1, 2, 0, 1]) { await t.p.evaluate(q => document.querySelector(`[data-quality="${q}"]`).click(), q); await t.p.waitForTimeout(500); if (out && q === 0) await t.p.screenshot({ path: out + '/low.png' }); }
    const m = await t.moves(); say(h.state === 'ready' && !h.failed.length && m > 2 && !t.errs.length, '畫質來回切換', `${h.done} 移動${m.toFixed(1)}m ${t.errs}`);
    for (const [n, hour, w, k] of [['snow', 11, 2, 'F1'], ['mist', 13, 3, 'A1'], ['cloud', 10, 1, 'D1'], ['dawn', 6.6, 0, 'K1']]) if (out) {
      await t.p.evaluate(([hour, w, k]) => { dbg.env.hour = hour; dbg.env.weather = w; dbg.S.freeze = true; dbg.S.instant = true; dbg.run(k, true, 0); for (let i = 0; i < 400; i++) dbg.step(1 / 60); for (let i = 0; i < 90; i++) dbg.draw(1 / 20, true); }, [hour, w, k]); await t.p.screenshot({ path: `${out}/${n}.png` });
    }
    say(!t.errs.length, '四種天候無錯誤', String(t.errs)); await t.c.close();
  },
  async () => { const c = await b.newContext(), p = await c.newPage(), errs = [], hits = []; p.on('pageerror', e => errs.push(e.message)); p.on('request', r => isHD(r.url()) && hits.push(r.url())); await p.goto(base + 'lab.html'); await p.waitForTimeout(4000); say(!errs.length && !hits.length && await p.locator('canvas').count() > 0, 'Ski Lab 不受影響', `請求${hits.length} ${errs}`); await c.close(); },
];
const pick = process.argv[4]?.split(',').map(Number);
for (const [i, t] of tests.entries()) if (!pick || pick.includes(i)) await t().catch(e => say(false, '第 ' + i + ' 項', e.message.split('\n')[0]));
await b.close(); console.log(bad ? `${bad} 項失敗` : '全部通過'); process.exit(bad ? 1 : 0);
