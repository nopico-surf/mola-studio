// Teste no navegador: carrossel sem limite de slides (pedido do usuário: "tira o limite de slides").
// Digitar 40 no campo Slides, o quadro não deformar e as imagens saírem certas (a exportação vai de 10 em 10 slides).
// Rodar: node testes/muitos-slides.js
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
  const p = await b.newPage({ viewport:{ width:1500, height:950 } });
  p.on('pageerror', e => { falhas++; console.log('ERRO', e.message); });
  await p.goto(url); await p.waitForTimeout(1500);
  await p.fill('#slides', '40'); await p.press('#slides', 'Enter'); await p.waitForTimeout(500);
  confere('40 slides pelo campo do topo', await p.evaluate(() => [slides(), FW() / W(), $('#slides').value]), [40, 40, '40']);
  confere('o quadro na tela mantém a proporção', await p.evaluate(() => Math.abs(parseFloat(cv.style.width) / parseFloat(cv.style.height) / (FW() / H()) - 1) < .05), true);
  const cores = await p.evaluate(async () => {
    S.layers = S.layers.filter(l => l.type === 'bg');
    for (const i of [0, 11, 25, 39]) { const L = mkShape({ kind:'rect', size:.5, mh:.5, mode:'solid', c1:'#ff0000', stroke:false }); L.x = i + .5; L.y = .5; L.in = 'none'; L.start = 0; L.end = S.duration; S.layers.push(L); }
    RT.layout.clear(); changed({ props:true, layers:true });
    const out = [];
    for (const [blob] of await renderStills([0, 1, 11, 25, 39])) {
      const bm = await createImageBitmap(blob), c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height;
      const x = c.getContext('2d'); x.drawImage(bm, 0, 0);
      out.push([bm.width, x.getImageData(bm.width / 2, bm.height / 2, 1, 1).data[0] > 200]);
    }
    return out;
  });
  confere('PNG de cada slide tem o que é dele', cores, [[1080, true], [1080, false], [1080, true], [1080, true], [1080, true]]);
  confere('exportação agrupa de 10 em 10', await p.evaluate(() => slideBatches([0, 1, 9, 10, 11, 39])), [[0, 1, 9], [10, 11], [39]]);
  await b.close();
  console.log(falhas ? `${falhas} falha(s)` : 'tudo certo'); process.exit(falhas ? 1 : 0);
})();
