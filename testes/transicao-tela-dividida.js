// Teste no navegador: transições de tela dividida (Abrir ao meio, Fechar ao meio, Tela dividida, Faixas).
// Foto vermelha 0–2 s e azul 2–4 s coladas (a de cima na pilha desenha a mistura). Confere, em cada direção:
// antes da janela só vermelho, depois só azul, e no meio os dois aparecem (nenhum buraco preto).
// Rodar: node testes/transicao-tela-dividida.js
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
    const mk = async (col, name, s, e) => {
      const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, 64, 64);
      const L = mkImage({ src:c.toDataURL(), name, in:'cut', out:'cut', inDur:0, outDur:0, size:1, mh:H() / SU, radius:0, x:.5, y:.5 });
      await getImage(L.src); S.layers.push(L); L.start = s; L.end = e; return L;
    };
    await mk('#ff0000', 'Vermelha', 0, 2); window.__B = await mk('#0000ff', 'Azul', 2, 4); changed({ layers:true });
  });
  const grid = (t) => p.evaluate(t => {
    const c = document.createElement('canvas'); c.width = Math.round(W() * .1); c.height = Math.round(H() * .1);
    const x = c.getContext('2d', { willReadFrequently:true }); renderFrame(x, t, .1); const d = x.getImageData(0, 0, c.width, c.height).data;
    let r = 0, bl = 0, other = 0; for (let i = 0; i < d.length; i += 4) { if (d[i] > 100 && d[i + 2] < 60) r++; else if (d[i + 2] > 100 && d[i] < 60) bl++; else other++; }
    const n = d.length / 4; return { r:r / n, b:bl / n, o:other / n };
  }, t);
  for (const k of ['doors', 'doorsin', 'split2', 'strips', 'meld', 'meldin', 'meldwipe']) for (const dir of ['l', 'r', 'u', 'd']) {
    await p.evaluate(({ k, dir }) => { __B.xin = { k, d:1, dir }; changed({ layers:true }); }, { k, dir });
    const a = await grid(1.45), z = await grid(2.55), m = await grid(2);
    ok(a.r > .995, `${k}/${dir}: antes da janela só o vermelho`, a);
    ok(z.b > .995, `${k}/${dir}: depois da janela só o azul`, z);
    const soft = k.startsWith('meld'); ok(soft ? m.o > .1 : (m.r > .02 && m.b > .02 && m.o < .4), `${k}/${dir}: no meio aparecem os dois`, m);
  }
  await b.close(); console.log(falhas ? falhas + ' falha(s)' : 'tudo certo'); process.exit(falhas ? 1 : 0);
})();
