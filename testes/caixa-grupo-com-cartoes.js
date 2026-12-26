// Teste no navegador: grupo solto (sem layout) com cartões pintados dentro. A caixa da seleção tem que cobrir o fundo
// de cada cartão, não só o texto e o ícone de dentro (reclamação do usuário).
// Rodar: node testes/caixa-grupo-com-cartoes.js
const path = require('path');
let pw; try { pw = require('playwright'); } catch (e) { pw = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright'); }
const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
let falhas = 0;
const confere = (nome, ok, info) => { if (!ok) falhas++; console.log((ok ? 'ok   ' : 'FALHA') + ' ' + nome + (ok ? '' : ' ' + JSON.stringify(info))); };
(async () => {
  const b = await pw.chromium.launch();
  const p = await b.newPage({ viewport:{ width:1500, height:950 } });
  p.on('pageerror', e => { falhas++; console.log('ERRO', e.message); });
  await p.goto(url); await p.waitForTimeout(1200);
  await p.evaluate(() => {
    const k = ADD_KINDS.find(k => k.id === 'sub'), f = () => ({ dir:'v', gap:20, auto:false, align:'center', pin:'start', pt:60, pr:60, pb:60, pl:60 });
    S.groups = S.groups || {};
    [['ga', .25], ['gb', .55]].forEach(([g, y]) => [0, 1].forEach(i => { const L = addLayer(k.mk(S.brand, S.brand.fonts)); L.y = y + i * .05; L.x = .5; L.start = 0; L.grp = g; L.fixW = true; L.maxW = .3; }));
    S.groups.ga = { name:'Cartão A', parent:'gc', flow:f(), fill:'#a8f0c6' }; S.groups.gb = { name:'Cartão B', parent:'gc', flow:f(), fill:'#a8f0c6' };
    S.groups.gc = { name:'Solto', open:true }; // grupo sem layout
    T = 3; RT.selected = null; RT.picks = new Set(); changed({ layers:true });
  });
  await p.waitForTimeout(800);
  const r = await p.evaluate(() => {
    const ls = S.layers.filter(l => l.grp); RT.picks = new Set(ls.map(l => l.id)); RT.selected = ls[0].id; needs = true; ensureBounds(ls);
    const u = selUnion(), A = frameRect('ga'), B = frameRect('gb');
    return { u, A, B, whole:wholeGroup() };
  });
  confere('seleciona o grupo solto inteiro', r.whole === 'gc', r.whole);
  confere('caixa cobre o fundo dos dois cartões', r.u && r.A && r.B && r.u.x <= r.A.x + .5 && r.u.y <= r.A.y + .5 && r.u.x + r.u.w >= r.B.x + r.B.w - .5 && r.u.y + r.u.h >= r.B.y + r.B.h - .5, r);
  await b.close(); process.exit(falhas ? 1 : 0);
})();
