// 固定機位截圖：node scripts/hd/shots.mjs <輸出資料夾> [網址] [機位,機位] [fps]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const out = process.argv[2], base = process.argv[3] || 'http://127.0.0.1:5174/';
const only = process.argv[4]?.split(',');
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1.5 });
const errs = [];
p.on('pageerror', e => errs.push(e.message));
p.on('console', m => ['error', 'warning'].includes(m.type()) && errs.push(m.text().slice(0, 1800)));
const t0 = Date.now();
await p.goto(base + '#qa');
await p.waitForSelector('body[data-ready="1"]', { timeout: 120000 });
console.log('ready ms', Date.now() - t0);
await p.waitForFunction(() => !window.dbg?.hd || !['idle', 'loading'].includes(window.dbg.hd.state), null, { timeout: 40000 }).catch(() => console.log('HD 逾時'));
console.log('hd ms', Date.now() - t0, JSON.stringify(await p.evaluate(() => window.dbg.hd)));
console.log(await p.evaluate(() => { const g = dbg.renderer.getContext(); const e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER) + ' max ' + g.getParameter(g.MAX_TEXTURE_SIZE) }));
if (errs.length) console.log(errs.slice(0, 2).join('\n'));
const shots = {
  slope: `dbg.run('H1',true,0);for(let i=0;i<420;i++)dbg.step(1/60)`,
  pov: `dbg.run('A1',true,1);for(let i=0;i<600;i++)dbg.step(1/60)`,
  black: `dbg.run('B2',true,0);for(let i=0;i<500;i++)dbg.step(1/60)`,
  summit: `dbg.run('K1',true,2);for(let i=0;i<200;i++)dbg.step(1/60)`,
  hotel: `dbg.hotelFront(4)`,
  lobby: `dbg.lobby(4)`,
  room: `dbg.roomView()`,
  lift: `dbg.ride('H');for(let i=0;i<1500;i++)dbg.step(1/60)`,
  cabin: `dbg.ride('B');for(let i=0;i<2400;i++)dbg.step(1/60)`,
  dusk: `dbg.env.hour=16.6;dbg.run('E1',true,0);for(let i=0;i<500;i++)dbg.step(1/60)`,
  night: `dbg.env.hour=19;dbg.run('H1',true,0);for(let i=0;i<420;i++)dbg.step(1/60)`,
};
for (const [name, code] of Object.entries(shots)) {
  if (only && !only.includes(name)) continue;
  const info = await p.evaluate(async code => {
    dbg.env.hour = 590 / 60; dbg.env.quality = 2; dbg.env.perf = 1; dbg.resize();
    dbg.S.freeze = true; dbg.S.paused = false; dbg.S.instant = true;
    (0, eval)(code);
    for (let i = 0; i < 40; i++) dbg.draw(1 / 20, true);
    dbg.S.instant = true; dbg.draw(1 / 60, true);
    const r = dbg.renderer.info.render;
    return { calls: r.calls, tris: r.triangles, tex: dbg.renderer.info.memory.textures, p: dbg.S.p.map(Math.round) };
  }, code);
  await p.waitForTimeout(150);
  await p.evaluate(() => dbg.draw(1 / 60, true));
  await p.screenshot({ path: `${out}/${name}.png` });
  console.log(name, JSON.stringify(info));
}
// 真實滑一段：高畫質包下載中最長的停頓，以及換上之後兩種畫質的每秒張數
if (!only || process.argv[5] === 'fps') {
  await p.addInitScript(() => { window.gaps = []; let t = 0; const f = n => { if (t) window.gaps.push(n - t); t = n; requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await p.reload(); await p.waitForSelector('body[data-ready="1"]', { timeout: 120000 });
  await p.locator('#primaryGo').click(); await p.evaluate(() => { window.gaps.length = 0; });
  await p.waitForFunction(() => !['idle', 'loading'].includes(dbg.hd.state), null, { timeout: 60000 });
  console.log('下載與換裝期間', await p.evaluate(() => { const g = window.gaps.slice().sort((a, b) => b - a); return { 最長停頓ms: g.slice(0, 4).map(Math.round), 超過50ms: g.filter(x => x > 50).length, 總格數: g.length }; }));
  for (const [name, q, run] of [['均衡 H1', 1, 'H1'], ['高畫質 H1', 2, 'H1'], ['均衡 A1', 1, 'A1'], ['高畫質 A1', 2, 'A1'], ['高畫質 K1', 2, 'K1']]) {
    await p.evaluate(([q, run]) => { document.querySelector(`[data-quality="${q}"]`).click(); dbg.run(run, true, 0); }, [q, run]);
    await p.waitForTimeout(1500); await p.evaluate(() => { window.gaps.length = 0; }); await p.waitForTimeout(4500);
    console.log(name, JSON.stringify(await p.evaluate(() => { const g = window.gaps.slice().sort((a, b) => a - b), s = g.reduce((a, b) => a + b, 0); return { fps: +(1000 * g.length / s).toFixed(1), p95ms: +g[Math.floor(g.length * .95)].toFixed(1), 解析度倍率: dbg.env.perf }; })));
  }
}
console.log('errors', errs.length, JSON.stringify(errs.slice(0, 4)).slice(0, 1500));
await b.close();
