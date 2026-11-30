// Teste no navegador: texto dentro de frame com layout automático.
// Bug relatado: o 1º clique duplo já abria a edição; deve só escolher o texto (como um texto comum: dá para arrastar),
// e o clique duplo seguinte, no texto já escolhido, edita.
// Rodar: node testes/clique-duplo-texto-em-layout.js
const path = require('path');
let pw; try { pw = require('playwright'); } catch (e) { pw = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright'); }
const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
let falhas = 0;
const confere = (nome, real, esperado) => {
  const ok = JSON.stringify(real) === JSON.stringify(esperado);
  if (!ok) falhas++;
  console.log((ok ? 'ok   ' : 'FALHA') + ' ' + nome + (ok ? '' : `\n      esperado ${JSON.stringify(esperado)}\n      veio     ${JSON.stringify(real)}`));
};
(async () => {
  let b; try { b = await pw.chromium.launch({ channel:'chrome' }); } catch (e) { b = await pw.chromium.launch(); }
  const p = await (await b.newContext({ viewport:{ width:1500, height:950 } })).newPage();
  p.on('pageerror', e => { falhas++; console.log('ERRO', e.message); });
  await p.goto(url); await p.waitForTimeout(1200);
  await p.evaluate(() => {
    S.layers = S.layers.filter(l => l.type === 'bg'); S.groups = {}; delete S.flow;
    const mk = (L, x, y) => { L.start = 0; L.end = S.duration; addLayer(L, { x, y }); return L; };
    const a = mk(mkText('title', { text:'Primeiro texto', size:64 }), .5, .3);
    const c = mk(mkText('title', { text:'Segundo texto', size:64 }), .5, .5);
    T = 3; window.__t = a.id;
    RT.picks = new Set([a.id, c.id]); RT.selected = a.id; groupSel();
    S.groups[a.grp] = S.groups[a.grp] || {}; S.groups[a.grp].flow = { dir:'v', gap:24, auto:false, align:'center', pin:'start' };
    changed({ layers:true, props:true }); selectBg(); RT.frameNo++; renderFrame(pctx, T, RS, false);
  });
  const pos = await p.evaluate(() => { const L = S.layers.find(l => l.id === window.__t); RT.frameNo++; renderFrame(pctx, T, RS, false); const r = cv.getBoundingClientRect(), k = r.width / FW(), bb = L._bounds, pt = camFwd(camOf(L), { x:bb.x + bb.w / 2, y:bb.y + bb.h / 2 }); return { x:r.left + pt.x * k, y:r.top + pt.y * k }; });
  const est = () => p.evaluate(() => ({ sed:!!SED.el, so:pickedLayers().length === 1 && pickedLayers()[0].id === window.__t }));
  await p.mouse.click(pos.x, pos.y); await p.waitForTimeout(150);
  confere('frame com layout escolhido inteiro', await p.evaluate(() => !!wholeGroup() && !!flowOf(wholeGroup())), true);
  await p.mouse.dblclick(pos.x, pos.y); await p.waitForTimeout(300);
  confere('1º clique duplo: só escolhe o texto, sem editar', await est(), { sed:false, so:true });
  await p.mouse.dblclick(pos.x, pos.y); await p.waitForTimeout(300);
  confere('2º clique duplo: edita', await est(), { sed:true, so:true });
  await b.close();
  console.log(falhas ? `${falhas} falha(s)` : 'tudo certo'); process.exit(falhas ? 1 : 0);
})();
