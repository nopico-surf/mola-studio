// Teste no navegador: borda suave da imagem/vídeo (dois clipes empilhados com a emenda em degradê, não corte seco).
// Foto vermelha em cima (metade do quadro) com borda suave embaixo sobre foto azul: a emenda passa de vermelho a azul aos poucos;
// sem borda suave o corte é seco. Confere também os 4 campos no painel e que sem borda nada muda.
// Rodar: node testes/borda-suave.js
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
  await p.evaluate(async () => {
    S.layers = S.layers.filter(l => l.type === 'bg'); const bg = S.layers[0]; bg.mode = 'solid'; bg.c1 = '#000000'; bg.grain = 0; S.groups = {}; S.flow = null; S.audio = null; S.sfx = 'off'; S.duration = 4; S.slides = 1; T = 0;
    const mk = async (col, name, y, hh = .5) => {
      const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, 64, 64);
      const L = mkImage({ src:c.toDataURL(), name, in:'cut', out:'cut', inDur:0, outDur:0, size:1, mh:H() / SU * hh, radius:0, x:.5, y });
      await getImage(L.src); S.layers.push(L); L.start = 0; L.end = 4; return L;
    };
    await mk('#0000ff', 'Azul', .5, 1); window.__R = await mk('#ff0000', 'Vermelha', .25); changed({ layers:true });
  });
  const col = fy => p.evaluate(fy => {
    const c = document.createElement('canvas'); c.width = Math.round(W() * .1); c.height = Math.round(H() * .1);
    const x = c.getContext('2d', { willReadFrequently:true }); renderFrame(x, 1, .1);
    const d = x.getImageData(Math.floor(c.width / 2), Math.floor(c.height * fy), 1, 1).data; return [d[0], d[1], d[2]];
  }, fy);
  let seco = [await col(.45), await col(.49), await col(.51), await col(.55)];
  ok(seco[1][0] > 250 && seco[2][2] > 250, 'sem borda suave o corte é seco', seco);
  await p.evaluate(() => { __R.feB = 300; changed({ layers:true }); });
  const m = [await col(.2), await col(.3), await col(.4), await col(.48), await col(.7)];
  ok(m[0][0] > 250 && m[0][2] < 5, 'longe da borda a foto de cima continua inteira', m[0]);
  ok(m[4][2] > 250 && m[4][0] < 5, 'a de baixo continua inteira', m[4]);
  ok(m[1][0] > m[2][0] && m[2][0] > m[3][0] && m[3][2] > m[2][2], 'a emenda é um degradê (vermelho some aos poucos)', m);
  ok(m[2][2] > 30 && m[2][0] > 30, 'no meio da emenda aparece mistura dos dois', m[2]);
  await p.evaluate(id => { select(id, true); propTab = 'style'; renderProps(); }, await p.evaluate(() => __R.id));
  const f = await p.evaluate(() => [...document.querySelectorAll('#props .field')].map(e => e.textContent).filter(t => t.includes('Borda suave')).length);
  ok(f === 4, 'o painel tem os 4 campos de borda suave', f);
  await b.close(); console.log(falhas ? falhas + ' falha(s)' : 'tudo certo'); process.exit(falhas ? 1 : 0);
})();
