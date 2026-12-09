// Teste no navegador: Moldura "Selo" da imagem (borda de papel picotada, como selo de correio).
// Escolhe pelo painel com clique de verdade e confere: o papel ocupa a caixa da imagem (seleção não muda), a borda é picotada
// (pixels transparentes nos vãos do picote, papel na borda), a foto fica por dentro afastada pela Borda, os campos aparecem,
// o Contorno segue o picote e "Nenhuma" volta ao de antes. Rodar: node testes/moldura-selo.js (print em mola-testes/moldura-selo.png)
const path = require('path'), fs = require('fs');
let pw; try { pw = require('playwright'); } catch (e) { pw = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright'); }
const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
const outDir = path.join(require('os').tmpdir(), 'mola-testes'); fs.mkdirSync(outDir, { recursive:true });
let falhas = 0;
const ok = (c, msg, extra) => { if (c) console.log('ok   ' + msg); else { falhas++; console.log('FALHA ' + msg, extra !== undefined ? JSON.stringify(extra) : ''); } };
(async () => {
  const b = await pw.chromium.launch();
  const p = await b.newPage({ viewport:{ width:1500, height:950 } });
  p.on('pageerror', e => { falhas++; console.log('ERRO', e.message); });
  await p.goto(url); await p.waitForTimeout(1200);
  await p.evaluate(async () => {
    S.layers = S.layers.filter(l => l.type === 'bg'); S.groups = {}; S.flow = null; T = 0; changed({ layers:true, props:true });
    const c = document.createElement('canvas'); c.width = 900; c.height = 700; const x = c.getContext('2d'); x.fillStyle = '#2a6a20'; x.fillRect(0, 0, 900, 700);
    const bl = await new Promise(r => c.toBlob(r, 'image/png')); await addImageFile(new File([bl], 'foto.png', { type:'image/png' }));
  });
  await p.waitForTimeout(800);
  const box0 = await p.evaluate(() => { const L = S.layers.find(l => l.type === 'image'); select(L.id); T = heroTime(); changed({ props:true }); renderProps(); return blockGeom(L); });
  const btn = p.locator('#props .segs button', { hasText:'Selo' });
  await btn.scrollIntoViewIfNeeded(); await btn.click(); await p.waitForTimeout(300);
  const r = await p.evaluate(() => {
    const L = S.layers.find(l => l.type === 'image'), G = blockGeom(L);
    const fields = [...document.querySelectorAll('#props label')].map(l => l.textContent.trim());
    // desenha só a imagem, parada, e mede pixels
    const c = document.createElement('canvas'), w = Math.ceil(G.w) + 20, hh = Math.ceil(G.h) + 20; c.width = w; c.height = hh;
    const x = c.getContext('2d'); x.translate(w / 2, hh / 2);
    drawBlockContent(x, L, G, { key:'fade', pp:1, I:.5 }, { export:false });
    const px = (u, v) => x.getImageData(Math.round(w / 2 + u), Math.round(hh / 2 + v), 1, 1).data;
    const B = stampV(L, 'stB'), sw = stampV(L, 'stW');
    // ao longo da borda de cima, a 60% da fundura do picote: alterna papel e vão
    let paper = 0, gap = 0; for (let u = -G.w / 2 + sw; u < G.w / 2 - sw; u += 2) { const a = px(u, -G.h / 2 + stampV(L, 'stH') * .6)[3]; if (a > 200) paper++; else if (a < 30) gap++; }
    const mid = px(-G.w / 2 + B / 2, 0), photo = px(0, 0), out = px(G.w / 2 + 6, 0);
    return { device:L.device, mask:L.mask, G:{ w:G.w, h:G.h }, fields, paper, gap, mid:[...mid], photo:[...photo], out:out[3] };
  });
  ok(r.device === 'stamp' && r.mask === 'rect', 'Selo liga pelo painel', r);
  ok(Math.abs(r.G.w - box0.w) < .5 && Math.abs(r.G.h - box0.h) < 1.5, 'a caixa da imagem não muda (o papel fica dentro dela)', { box0, G:r.G });
  ok(['Cor do papel', 'Borda', 'Picote ↔', 'Picote ↕', 'Irregular'].every(t => r.fields.includes(t)), 'campos do selo no painel', r.fields);
  ok(r.paper > 10 && r.gap > 10, 'a borda de cima é picotada (papel e vãos alternando)', r);
  ok(r.mid[3] > 250 && r.mid[0] > 230 && r.mid[1] > 225, 'a borda tem a cor do papel', r.mid);
  ok(r.photo[1] > r.photo[0] + 40 && r.photo[3] > 250, 'a foto fica por dentro', r.photo);
  ok(r.out === 0, 'nada fora da caixa', r.out);
  // contorno segue o picote: com contorno por fora, o vão do picote ganha tinta
  const r2 = await p.evaluate(() => {
    const L = S.layers.find(l => l.type === 'image'), G = blockGeom(L), c = document.createElement('canvas');
    c.width = Math.ceil(G.w) + 40; c.height = Math.ceil(G.h) + 40; const x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2);
    L.stroke = true; L.strokeW = 4; L.strokeColor = '#ff0000'; L.strokePos = 'center';
    drawBlockContent(x, L, G, { key:'fade', pp:1, I:.5 }, { export:false });
    let red = 0; for (let u = -G.w / 2 + 40; u < G.w / 2 - 40; u += 2) for (let v = -G.h / 2; v < -G.h / 2 + 14; v++) { const d = x.getImageData(Math.round(c.width / 2 + u), Math.round(c.height / 2 + v), 1, 1).data; if (d[0] > 200 && d[1] < 60) red++; }
    L.stroke = false; return red;
  });
  ok(r2 > 50, 'o Contorno acompanha a borda picotada', r2);
  await p.evaluate(() => { zoomFit(); RT.picks = []; changed(); });
  await p.waitForTimeout(300); await p.screenshot({ path:path.join(outDir, 'moldura-selo.png') });
  await p.evaluate(() => { const L = S.layers.find(l => l.type === 'image'); select(L.id); renderProps(); });
  await p.locator('#props .segs button', { hasText:'Nenhuma' }).first().click(); await p.waitForTimeout(200);
  const r3 = await p.evaluate(() => { const L = S.layers.find(l => l.type === 'image'); return { device:L.device, f:[...document.querySelectorAll('#props label')].some(l => l.textContent.trim() === 'Cor do papel') }; });
  ok(r3.device === 'none' && !r3.f, '"Nenhuma" tira o selo e os campos', r3);
  await b.close();
  console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo'); process.exit(falhas ? 1 : 0);
})();
