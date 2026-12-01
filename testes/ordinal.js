// Teste no navegador: "º" e "ª" em fonte que não tem o desenho do ordinal.
// Reclamação do usuário (texto "1º de dezembro" em Urbanist): "o caractere do primeiro não funciona, nem colando nem digitando".
// A letra entrava no texto, mas na Urbanist o "º" é o mesmo desenho do "o" (mesma largura e altura) e saía "1o de dezembro".
// O Mola agora monta o ordinal com a letra da própria fonte, menor e no alto (ordFix em layoutText), no palco e no vetor.
// Caminho real: adiciona um título pelo botão, troca a fonte, Enter abre a edição no palco e o texto é digitado pelo teclado.
// Precisa de internet (Urbanist e Mona Sans vêm do Google Fonts).
// Rodar: node testes/ordinal.js
const path = require('path');
let pw; try { pw = require('playwright'); } catch (e) { pw = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright'); }
const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
let falhas = 0;
const confere = (nome, ok, info) => { if (!ok) falhas++; console.log((ok ? 'ok   ' : 'FALHA') + ' ' + nome + (info != null ? '  (' + info + ')' : '')); };
(async () => {
  let b; try { b = await pw.chromium.launch({ channel:'chrome' }); } catch (e) { b = await pw.chromium.launch(); }
  const p = await (await b.newContext({ viewport:{ width:1400, height:900 } })).newPage();
  p.on('pageerror', e => { falhas++; console.log('ERRO', e.message); });
  await p.goto(url); await p.waitForTimeout(1200);
  await p.locator('#adds button[title="Adicionar título"]').click(); await p.waitForTimeout(300);
  const fontOk = async fam => p.evaluate(async fam => {
    const L = S.layers.find(l => l.type === 'text'); L.font = fam; L.weight = 500; L.runs = null; changed(); await ensureFonts();
    for (let i = 0; i < 60 && !document.fonts.check(`500 40px "${fam}"`); i++) await new Promise(r => setTimeout(r, 100));
    await document.fonts.load(`500 40px "${fam}"`, 'oº'); RT.layout.clear(); return document.fonts.check(`500 40px "${fam}"`);
  }, fam);
  confere('Urbanist carregou', await fontOk('Urbanist'));

  // digitar pelo teclado no palco
  await p.evaluate(() => { const L = S.layers.find(l => l.type === 'text'); select(L.id); });
  await p.locator('#stageBox').focus().catch(() => {});
  await p.evaluate(() => stageEdit(S.layers.find(l => l.type === 'text')));
  await p.waitForTimeout(200);
  await p.keyboard.press('Control+A');
  await p.keyboard.type('1º de dezembro · 2ª vez');
  await p.waitForTimeout(200);
  await p.evaluate(() => seditClose());
  const r = await p.evaluate(() => {
    const L = S.layers.find(l => l.type === 'text'); RT.layout.clear();
    MCTX.font = '500 100px "Urbanist"';
    const igual = MCTX.measureText('º').width === MCTX.measureText('o').width;
    const lay = layoutText(L, caseTxt(L, L.text)), gs = lay.lines.flatMap(l => l.glyphs);
    const o = gs.find(g => g.ch === 'º'), a = gs.find(g => g.ch === 'ª'), um = gs.find(g => g.ch === '1');
    return { text:L.text, igual, o:o && { dy:o.dy || 0, oz:o.oz || 1, w:o.w }, a:a && { dy:a.dy || 0 }, um:um && um.w, size:lay.size };
  });
  confere('o texto digitado entra com º e ª', r.text === '1º de dezembro · 2ª vez', r.text);
  confere('na Urbanist o º é o mesmo desenho do o (o defeito da fonte)', r.igual);
  confere('º montado menor', r.o && r.o.oz < .8, r.o && r.o.oz);
  confere('º montado no alto', r.o && r.o.dy < -.25 * r.size, r.o && (r.o.dy / r.size).toFixed(2));
  confere('ª montado no alto', r.a && r.a.dy < -.25 * r.size);

  // no vetor o ordinal também fica pequeno e no alto
  const v = await p.evaluate(async () => {
    const L = S.layers.find(l => l.type === 'text'); L.text = '1º'; RT.layout.clear(); changed(); ensureBounds([L]);
    const res = await textVecs(L), subs = res.parts.flatMap(pt => pt.vec).map(s => { const ys = s.pts.map(q => q.y), xs = s.pts.map(q => q.x); return { x0:Math.min(...xs), y0:Math.min(...ys), y1:Math.max(...ys) }; });
    subs.sort((a, b) => a.x0 - b.x0);
    return { n:subs.length, um:subs[0], ord:subs[subs.length - 1] };
  });
  confere('no vetor o º termina bem acima da base do 1', v.n >= 2 && v.ord.y1 < v.um.y1 - .3 * (v.um.y1 - v.um.y0), JSON.stringify(v));

  // fonte que tem o desenho do ordinal: nada muda
  confere('Mona Sans carregou', await fontOk('Mona Sans'));
  const m = await p.evaluate(() => { const L = S.layers.find(l => l.type === 'text'); L.text = '1º'; RT.layout.clear(); const g = layoutText(L, L.text).lines[0].glyphs[1]; return { dy:g.dy || 0, oz:g.oz || 1 }; });
  confere('fonte com º próprio fica como está', m.dy === 0 && m.oz === 1, JSON.stringify(m));

  await b.close();
  console.log(falhas ? `${falhas} FALHA(S)` : 'tudo certo');
  process.exit(falhas ? 1 : 0);
})();
