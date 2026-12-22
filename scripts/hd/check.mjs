// 高畫質包的退回情境：node scripts/hd/check.mjs [網址] [截圖資料夾]
import { chromium, devices } from '@playwright/test';
import { readFileSync } from 'node:fs';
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
  const covered = () => p.evaluate(() => !document.getElementById('load').hidden);
  return { c, p, errs, hits, settle, moves, covered, hd: () => p.evaluate(() => ({ ...dbg.hd })) };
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
  async () => {
    const t = await open('#qa', {}, r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>x</title>' })); await t.settle(); const m = await t.moves(), h = await t.hd(), k = await t.covered();
    say(h.state === 'failed' && h.failed.length === 4 && m > 2 && !k && !t.errs.length, '主機回傳網頁而不是素材，仍能滑', `${h.state} 略過${h.failed} 移動${m.toFixed(1)}m 蓋住${k} ${t.errs}`); await t.c.close();
  },
  async () => {
    const t = await open('#qa', {}, r => /models|tree-near/.test(r.request().url()) ? r.fulfill({ status: 200, body: Buffer.from('504b0304' + '00'.repeat(400), 'hex') }) : r.continue()); await t.settle(); const m = await t.moves(), h = await t.hd(), k = await t.covered();
    say(h.failed.join() === 'forest,buildings' && h.done.length === 2 && m > 2 && !k && !t.errs.length, '壓縮檔損壞，其他照換', `${h.done}｜略過 ${h.failed} 蓋住${k} ${t.errs}`); await t.c.close();
  },
  async () => {
    const c = await b.newContext({ viewport: { width: 1280, height: 720 } }), p = await c.newPage(), errs = []; let hit = 0; p.on('pageerror', e => errs.push(e.message));
    await c.route(/pack-worker/, r => { hit++; return r.fulfill({ status: 200, contentType: 'text/javascript', body: 'onmessage=()=>{throw new Error("worker broke")}' }); });
    await p.goto(base + '#qa'); await p.waitForSelector('body[data-hd]', { timeout: 90000 }); const h = await p.evaluate(() => ({ ...dbg.hd, k: !document.getElementById('load').hidden }));
    say(hit > 0 && h.done.length === 4 && !h.k && !errs.length, '背景解壓出錯，改在頁面解壓', `攔截${hit} ${h.done} 蓋住${h.k} ${errs}`); await c.close();
  },
  async () => {
    const t = await open('#qa-basic'), net = await t.c.newCDPSession(t.p), speed = n => net.send('Network.emulateNetworkConditions', { offline: false, latency: 5, downloadThroughput: n, uploadThroughput: -1 });
    const click = q => t.p.evaluate(q => document.querySelector(`[data-quality="${q}"]`).click(), q), textures = () => t.p.evaluate(() => { dbg.draw(); return dbg.renderer.info.memory.textures; });
    await speed(7e6); await t.p.evaluate(() => { location.hash = 'qa'; }); await click(1);
    await t.p.waitForFunction(() => dbg.hd.done.length === 1 && dbg.hd.bytes > dbg.hd.total * .2, null, { timeout: 60000 }); const during = (await t.hd()).bytes;
    await click(0); await t.p.waitForTimeout(1200); const a = await t.hd(), n = t.hits.length; await t.p.waitForTimeout(2500); const z = await t.hd(), label = await t.p.evaluate(() => document.getElementById('hd').hidden);
    say(a.state === 'skipped' && z.bytes === a.bytes && a.bytes < during && t.hits.length === n && label, '下載途中改選流暢就停', `${a.state} 已完成 ${a.done}，${(during / 1e6).toFixed(1)} MB 時停下`);
    await speed(-1); await click(1); await click(0); await click(1); await t.settle(); const h = await t.hd(), sky = t.hits.filter(u => /sky-/.test(u)).length;
    say(h.state === 'ready' && h.done.length === 4 && !h.failed.length && h.bytes === h.total && sky === 4 && !t.errs.length, '切回後從沒完成的那批接著下載', `${h.done} 天空只抓${sky}次 ${h.bytes}/${h.total} ${t.errs}`);
    const on = await textures(); await click(0); const off = await textures(); await click(1); const back = await textures(); say(off < on && back === on, '流暢會釋放後製緩衝', `貼圖數 ${on}→${off}→${back}`); await t.c.close();
  },
  async () => {
    const other = readFileSync(new URL('../../winter/hd/models.zip', import.meta.url)), t = await open('#qa', {}, r => /tree-near/.test(r.request().url()) ? r.fulfill({ status: 200, body: other }) : r.continue()); await t.settle(); const m = await t.moves(), h = await t.hd(), k = await t.covered();
    say(h.failed.join() === 'forest' && h.done.length === 3 && m > 2 && !k && !t.errs.length, '樹林檔內容不對，保留原本樹林', `略過 ${h.failed} 移動${m.toFixed(1)}m 蓋住${k} ${t.errs}`); if (out) await t.p.screenshot({ path: out + '/wrong-forest.png' }); await t.c.close();
  },
  async () => {
    const look = p => p.evaluate(() => { const keys = new Set(); dbg.scene.traverse(o => o.material?.customProgramCacheKey && keys.add(o.material.customProgramCacheKey())); return [...keys].filter(k => /^blender/.test(k)).join(); });
    const t = await open('#qa', {}, r => /sky-/.test(r.request().url()) ? r.abort() : r.continue()); await t.settle(); const h = await t.hd(), key = await look(t.p); await t.c.close();
    say(h.failed.join() === 'skies' && key === 'blender-v3' && !t.errs.length, '天空抓不到，建築沿用原本外觀', `${h.done}｜${key} ${t.errs}`);
  },
  async () => {
    const t = await open('#qa', {}, r => /sky-day/.test(r.request().url()) ? undefined : r.continue()); await t.settle(); const h = await t.hd();
    say(h.failed.join() === 'skies' && h.done.length === 3 && !t.errs.length, '連線卡住 30 秒後跳過，其他照換', `${h.done}｜略過 ${h.failed} ${t.errs}`); await t.c.close();
  },
  async () => {
    const { defaultBrowserType, ...tablet } = devices['iPad Pro 11 landscape'], i = await open('#qa', tablet); await i.settle(); say((await i.hd()).state === 'skipped' && !i.hits.length && !i.errs.length, '平板不下載', `請求${i.hits.length} ${i.errs}`); await i.c.close();
    const t = await open('#qa-basic'); await t.p.evaluate(() => document.querySelector('[data-quality="0"]').click()); t.hits.length = 0; await t.p.goto(base + '?again#qa'); await t.p.waitForSelector('body[data-ready="1"]', { timeout: 90000 }); await t.settle(); await t.p.waitForTimeout(800); const h = await t.hd(), q = await t.p.evaluate(() => dbg.env.quality);
    say(h.state === 'skipped' && q === 0 && !t.hits.length && !t.errs.length, '選過流暢，重新開啟仍不下載', `畫質${q} 請求${t.hits.length} ${t.errs}`); await t.c.close();
  },
];
const pick = process.argv[4]?.split(',').map(Number);
for (const [i, t] of tests.entries()) if (!pick || pick.includes(i)) await t().catch(e => say(false, '第 ' + i + ' 項', e.message.split('\n')[0]));
await b.close(); console.log(bad ? `${bad} 項失敗` : '全部通過'); process.exit(bad ? 1 : 0);
