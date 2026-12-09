// Teste no navegador: transição de uma legenda para a outra (pedido do usuário: "uns 5 presets de transição").
// Sem a IA: as palavras entram por capCreate, coladas (os trechos se emendam). Confere:
// - 5 trocas além do Corte (CAP_TR) e as chips no painel;
// - Corte (padrão, sem capTr): o desenho de antes, e fora da janela da troca todas as trocas desenham igual ao Corte;
// - dentro da janela da emenda os dois trechos aparecem (drawText chamado 3×: a camada + um por trecho) e o quadro muda, cada troca de um jeito;
// - no meio da troca o texto sai do lugar (cada uma a seu jeito) e some por completo no fim da janela;
// - escolher uma troca leva a agulha parada até a emenda, sem tocar;
// - a duração da troca muda a janela.
// Rodar: node testes/legenda-troca-de-trecho.js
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
  await p.evaluate(() => {
    S.layers = S.layers.filter(l => l.type === 'bg'); S.groups = {}; S.flow = null; S.audio = null; setDuration(8); T = 0; changed({ layers:true, props:true });
    let t = .5; const words = 'um dois tres quatro cinco seis sete oito nove dez onze doze'.split(' ').map(w => { const o = { w, s:+t.toFixed(3), e:+(t + .28).toFixed(3), c:.95 }; t += .3; return o; });
    capCreate(words);
    const L = S.layers.find(l => l.capt); L.capWords = 3; RT.layout.clear(); changed({ layers:true, props:true }); renderProps();
  });
  await p.waitForTimeout(300);
  // a imagem do quadro em t, numa tela pequena: hash por faixa de pixels + quanto de "tinta" (pixel claro) existe
  await p.evaluate(() => {
    window.snap = (t, tr, dur) => {
      const L = S.layers.find(l => l.capt); if (tr === undefined) delete L.capTr; else L.capTr = tr; if (dur) L.capTrDur = dur; else delete L.capTrDur; RT.layout.clear();
      const rs = .25, c = document.createElement('canvas'); c.width = Math.round(W() * rs); c.height = Math.round(H() * rs);
      const x = c.getContext('2d', { willReadFrequently:true }); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
      let n = 0; const o = window.drawText; window.drawText = function (...a) { n++; return o.apply(this, a); };
      try { renderFrame(x, t, rs, false); } finally { window.drawText = o; }
      const d = x.getImageData(0, 0, c.width, c.height).data; let ink = 0, sx = 0, sy = 0, h = 0;
      for (let i = 0; i < d.length; i += 4) { const v = d[i] + d[i + 1] + d[i + 2]; h = (h * 31 + v) | 0; if (v > 600) { ink++; const k = i / 4; sx += k % c.width; sy += Math.floor(k / c.width); } }
      return { h, ink, cx:ink ? sx / ink / c.width : -1, cy:ink ? sy / ink / c.height : -1, calls:n };
    };
  });
  const bl = await p.evaluate(() => { const L = S.layers.find(l => l.capt); return capBlocks(L).map(b => ({ s:b.s, e:b.e, join:!!b.join })); });
  ok(bl.length >= 3 && bl[0].join && bl[1].join, 'trechos colados (emenda entre eles)', bl.slice(0, 3));
  const kinds = await p.evaluate(() => Object.keys(CAP_TR));
  ok(kinds.length === 6 && kinds[0] === 'cut', 'Corte + 5 trocas', kinds);
  const seam = bl[0].e;            // emenda entre o 1º e o 2º trecho
  const mid = bl[0].s + (bl[0].e - bl[0].s) / 2; // bem dentro do 1º trecho, longe da emenda e do começo

  const base = await p.evaluate(m => snap(m), mid), cut = await p.evaluate(s => snap(s - .05), seam);
  ok(base.ink > 50 && base.calls === 2, 'Corte: um trecho desenhado, com tinta', base);
  const seen = new Set();
  for (const k of kinds.slice(1)) {
    const rest = await p.evaluate(([m, k]) => snap(m, k), [mid, k]);
    ok(rest.h === base.h && rest.calls === 2, `${k}: longe da emenda desenha igual ao Corte`, { rest, base });
    const w = await p.evaluate(([s, k]) => snap(s - .02, k, .4), [seam, k]);   // dentro da janela (±0,2 s em volta da emenda)
    ok(w.calls === 3, `${k}: na janela os dois trechos são desenhados`, w);
    ok(w.h !== (await p.evaluate(s => snap(s - .02), seam)).h, `${k}: o quadro na troca é diferente do Corte`);
    seen.add(w.h);
    // no começo da janela o trecho que sai ainda está quase no lugar; no meio já saiu do lugar (movimento) ou perdeu a tinta
    const a = await p.evaluate(([s, k]) => snap(s - .19, k, .4), [seam, k]), m = await p.evaluate(([s, k]) => snap(s, k, .4), [seam, k]);
    ok(m.h !== a.h, `${k}: a troca anda entre o começo e o meio da janela`);
    // depois da janela só sobra o trecho novo, igual ao Corte
    const after = await p.evaluate(([s, k]) => snap(s + .25, k, .4), [seam, k]), afterCut = await p.evaluate(s => snap(s + .25), seam);
    ok(after.h === afterCut.h && after.calls === 2, `${k}: depois da janela só sobra o trecho novo, igual ao Corte`, { after, afterCut });
  }
  ok(seen.size === 5, 'cada troca tem uma cara', [...seen]);
  // movimento: Subir muda o centro de massa na vertical, Empurrar na horizontal
  const rise = await p.evaluate(s => [snap(s - .2, 'rise', .4), snap(s - .05, 'rise', .4)], seam), push = await p.evaluate(s => [snap(s - .2, 'push', .4), snap(s - .05, 'push', .4)], seam);
  ok(Math.abs(rise[1].cy - rise[0].cy) > .002 || rise[1].ink !== rise[0].ink, 'Subir: o texto sobe', rise);
  ok(Math.abs(push[1].cx - push[0].cx) > .002 || push[1].ink !== push[0].ink, 'Empurrar: o texto anda para o lado', push);
  // duração: com 0,08 s a janela é curta, 0,15 s antes da emenda já não há troca; com 0,8 s há
  const curto = await p.evaluate(s => snap(s - .15, 'zoom', .08), seam), longo = await p.evaluate(s => snap(s - .15, 'zoom', .8), seam);
  ok(curto.calls === 2 && longo.calls === 3, 'a duração da troca muda a janela', { curto, longo });

  // painel: as chips, e escolher uma troca leva a agulha (parada) até a emenda
  await p.evaluate(() => { const L = S.layers.find(l => l.capt); delete L.capTr; delete L.capTrDur; select(L.id); renderProps(); T = 0; });
  await p.waitForTimeout(300);
  const chips = await p.$$eval('.leg-styles button', bs => bs.map(x => x.textContent));
  ok(['Corte', 'Subir', 'Empurrar', 'Zoom', 'Desfocar', 'Virar'].every(n => chips.includes(n)), 'chips das trocas no painel', chips);
  await p.click('.leg-styles button:text-is("Zoom")'); await p.waitForTimeout(300);
  const st = await p.evaluate(() => { const L = S.layers.find(l => l.capt); return { tr:L.capTr, T, playing:!!RT.playing, near:capBlocks(L).some(b => b.join && Math.abs(b.e - T) < .1) }; });
  ok(st.tr === 'zoom' && st.near, 'escolher a troca leva a agulha até uma emenda', st);
  ok(await p.$('text=Duração da troca') !== null, 'campo de duração aparece com uma troca escolhida');
  const un = await p.evaluate(() => { undo(); return S.layers.find(l => l.capt).capTr || 'cut'; });
  ok(un === 'cut', 'desfazer volta ao Corte', un);
  await b.close();
  console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo'); process.exit(falhas ? 1 : 0);
})();
