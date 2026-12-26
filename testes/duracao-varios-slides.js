// Teste no navegador: Shift + clique nos nomes dos slides escolhe vários e o campo Duração vale para todos eles.
// Rodar: node testes/duracao-varios-slides.js
const path = require('path');
let pw; try { pw = require('playwright'); } catch (e) { pw = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright'); }
const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
let falhas = 0;
const confere = (nome, real, esperado) => {
  const ok = JSON.stringify(real) === JSON.stringify(esperado); if (!ok) falhas++;
  console.log((ok ? 'ok   ' : 'FALHA') + ' ' + nome + (ok ? '' : `\n      esperado ${JSON.stringify(esperado)}\n      veio     ${JSON.stringify(real)}`));
};
(async () => {
  let b; try { b = await pw.chromium.launch({ channel:'chrome' }); } catch (e) { b = await pw.chromium.launch(); }
  const p = await b.newPage({ viewport:{ width:1500, height:950 } });
  p.on('pageerror', e => { falhas++; console.log('ERRO', e.message); });
  await p.goto(url); await p.waitForTimeout(1500);
  await p.evaluate(() => {
    S.layers = S.layers.filter(l => l.type === 'bg'); S.slides = 4; S.duration = 8; S.sdur = [4, 6, 8, 8];
    const t = (n, x) => { const L = mkText('title', { text:n }); L.name = n; L.x = x; L.y = .5; L.start = 0; L.end = null; S.layers.push(L); };
    t('A', .5); t('B', 1.5); t('D', 3.5); // o slide 3 fica vazio
    selectBg(); RT.layout.clear(); changed({ props:true, layers:true }); renderFormats(); zoomFit();
  });
  await p.waitForTimeout(400);
  const nome = s => p.evaluate(s => { const r = cv.getBoundingClientRect(), k = H() / r.height; return { x:r.left + s * W() / k + 14, y:r.top - 10 }; }, s);
  const clique = async (s, shift) => { const q = await nome(s); await p.mouse.move(q.x, q.y); if (shift) await p.keyboard.down('Shift'); await p.mouse.down(); await p.mouse.up(); if (shift) await p.keyboard.up('Shift'); await p.waitForTimeout(150); };
  await clique(0); await clique(1, true); await clique(2, true); // 1, 2 e 3 (o 3 é vazio)
  confere('três slides escolhidos', await p.evaluate(() => pickedSlides()), [0, 1, 2]);
  confere('rótulo', await p.evaluate(() => $('#durL').textContent), 'Duração · 3 slides');
  await p.fill('#dur', '5'); await p.press('#dur', 'Enter'); await p.waitForTimeout(200);
  confere('durações', await p.evaluate(() => [0, 1, 2, 3].map(slideDur)), [5, 5, 5, 8]);
  await p.evaluate(() => undo()); await p.waitForTimeout(100);
  confere('um desfazer volta tudo', await p.evaluate(() => [0, 1, 2, 3].map(slideDur)), [4, 6, 8, 8]);
  await b.close(); console.log(falhas ? falhas + ' falha(s)' : 'tudo certo'); process.exit(falhas ? 1 : 0);
})();
