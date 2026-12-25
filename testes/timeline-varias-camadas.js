// Teste no navegador: na timeline, (1) arrastar no vazio para cima/baixo escolhe as barras tocadas (Shift soma),
// (2) arrastar a barra de uma seleção com vários grupos/camadas para cima ou para baixo leva TODOS (antes só o grupo arrastado).
// Rodar: node testes/timeline-varias-camadas.js
const path = require('path');
let pw; try { pw = require('playwright'); } catch (e) { pw = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright'); }
const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
let falhas = 0;
const ok = (c, msg, extra) => { if (c) console.log('ok   ' + msg); else { falhas++; console.log('FALHA ' + msg, extra !== undefined ? JSON.stringify(extra) : ''); } };
(async () => {
  let b; try { b = await pw.chromium.launch({ channel:'chrome' }); } catch (e) { b = await pw.chromium.launch(); }
  const p = await b.newPage({ viewport:{ width:1500, height:950 } });
  p.on('pageerror', e => { falhas++; console.log('ERRO', e.message); });
  await p.goto(url); await p.waitForTimeout(1200);
  const ids = await p.evaluate(() => {
    S.layers = S.layers.filter(l => l.type === 'bg'); S.groups = {}; S.flow = null; S.audio = null; S.sfx = 'off'; S.duration = 10; T = 0;
    const out = [];
    for (let i = 0; i < 6; i++) { const L = addLayer(mkComp('title')); L.name = 'T' + i; L.start = 0; L.end = 3; out.push(L.id); }
    // T1+T2 num grupo, T3+T4 em outro
    RT.picks = new Set([out[1], out[2]]); RT.selected = out[2]; groupSel();
    RT.picks = new Set([out[3], out[4]]); RT.selected = out[4]; groupSel();
    RT.picks = new Set(); RT.selected = null; changed({ layers:true, props:true }); renderTimeline();
    return out;
  });
  await p.waitForTimeout(300);
  const order = () => p.evaluate(() => S.layers.filter(l => l.type !== 'bg').map(l => l.name).join(','));
  const picked = () => p.evaluate(() => pickedLayers().filter(l => l.type !== 'bg').map(l => l.name).sort().join(','));
  const rowBox = id => p.evaluate(id => { const r = document.querySelector(`#tl .tl-row[data-id="${id}"]`); r.scrollIntoView({ block:'nearest' }); const q = r.getBoundingClientRect(), s = document.querySelector('#tl .tl-scale').getBoundingClientRect(); return { top:q.top, bot:q.bottom, y:(q.top + q.bottom) / 2, x:s.right - 6 }; }, id);
  // 1) retângulo no vazio (lado direito da faixa), das linhas de T5 até T3 (de cima para baixo na tela)
  const a = await rowBox(ids[5]), c = await rowBox(ids[3]);
  await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(a.x, a.y + 8, { steps:3 }); await p.mouse.move(c.x - 900, c.y, { steps:12 });
  ok(await p.locator('.tl-marq').count() === 1, 'o retângulo aparece');
  await p.mouse.up(); await p.waitForTimeout(250);
  ok(await picked() === 'T3,T4,T5', 'escolhe as barras tocadas (T5 solta + grupo T3/T4)', await picked());
  ok(await p.locator('.tl-marq').count() === 0, 'o retângulo some');
  // 2) arrastar a barra de T5 para baixo: toda a seleção desce junto, mantendo o grupo
  const ob = await order();
  const bar = await p.evaluate(id => { const r = document.querySelector(`#tl .tl-row[data-id="${id}"] .tl-bar`).getBoundingClientRect(); return { x:(r.left + r.right) / 2, y:(r.top + r.bottom) / 2 }; }, ids[5]);
  const low = await rowBox(ids[0]);
  await p.mouse.move(bar.x, bar.y); await p.mouse.down(); await p.mouse.move(bar.x, bar.y + 8, { steps:3 }); await p.mouse.move(bar.x, low.bot - 3, { steps:10 }); await p.mouse.up(); await p.waitForTimeout(300);
  const oa = await order();
  const arr = oa.split(',');
  ok(oa !== ob, 'a ordem mudou', { ob, oa });
  ok(['T3', 'T4', 'T5'].every(n => arr.indexOf(n) < arr.indexOf('T0')), 'T3, T4 e T5 foram juntos para baixo de T0', oa);
  const same = await p.evaluate(() => { const g = x => S.layers.find(l => l.name === x).grp; return !!g('T3') && g('T3') === g('T4') && !g('T5') && !!g('T1') && g('T1') === g('T2'); });
  ok(same, 'os grupos continuam como estavam');
  // 3) clique solto no vazio ainda leva a agulha
  const r0 = await rowBox(ids[0]); await p.mouse.click(r0.x - 100, r0.y); await p.waitForTimeout(150);
  ok(await p.evaluate(() => T > 0), 'clique no vazio leva a agulha');
  // 4) Shift + arrastar soma ao que estava escolhido
  await p.evaluate(id => select(id, true), ids[0]);
  const g1 = await rowBox(ids[1]), g2 = await rowBox(ids[2]);
  await p.keyboard.down('Shift'); await p.mouse.move(g1.x, g1.top + 2); await p.mouse.down(); await p.mouse.move(g1.x - 900, g2.bot - 2, { steps:12 }); await p.mouse.up(); await p.keyboard.up('Shift'); await p.waitForTimeout(250);
  const pk = await picked(); ok(pk.includes('T0') && pk.includes('T1') && pk.includes('T2'), 'Shift + arrastar soma à seleção', pk);
  // 5) dois grupos escolhidos: arrastar a barra de um para cima leva os dois (antes só o arrastado)
  await p.evaluate(() => { const g = n => S.layers.find(l => l.name === n).grp; RT.picks = new Set(S.layers.filter(l => [g('T1'), g('T3')].includes(l.grp)).map(l => l.id)); RT.selected = [...RT.picks][0]; renderLayers(); renderProps(); });
  const gb = await p.evaluate(() => { const g = S.layers.find(l => l.name === 'T3').grp; const r = document.querySelector(`#tl .tl-row[data-gid="${g}"] .tl-bar`); r.scrollIntoView({ block:'nearest' }); const q = r.getBoundingClientRect(); return { x:(q.left + q.right) / 2, y:(q.top + q.bottom) / 2 }; });
  await p.mouse.move(gb.x, gb.y); await p.mouse.down(); await p.mouse.move(gb.x, gb.y - 8, { steps:3 }); await p.mouse.move(gb.x, gb.y - 600, { steps:14 }); await p.mouse.up(); await p.waitForTimeout(300);
  const o5 = (await order()).split(',');
  ok(['T1', 'T2', 'T3', 'T4'].every(n => o5.indexOf(n) > Math.max(o5.indexOf('T5'), o5.indexOf('T0'))), 'os dois grupos subiram juntos', o5.join());
  ok(await p.evaluate(() => { const g = n => S.layers.find(l => l.name === n).grp; return g('T1') === g('T2') && g('T3') === g('T4') && g('T1') !== g('T3'); }), 'os dois grupos seguem inteiros');
  await b.close();
  console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo');
  process.exit(falhas ? 1 : 0);
})();
