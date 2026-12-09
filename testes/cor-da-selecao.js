// Teste no navegador: texto + SVG (e forma) no grupo / layout automático, ou escolhidos juntos, mudam de cor por uma linha só
// ("Cor dos elementos") no painel. Rodar: node testes/cor-da-selecao.js
const path = require('path'), fs = require('fs'), os = require('os');
let pw; try { pw = require('playwright'); } catch (e) { pw = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright'); }
const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
const outDir = path.join(os.tmpdir(), 'mola-testes'); fs.mkdirSync(outDir, { recursive:true });
let falhas = 0;
const ok = (c, msg, extra) => { if (c) console.log('ok   ' + msg); else { falhas++; console.log('FALHA ' + msg, extra !== undefined ? JSON.stringify(extra) : ''); } };
(async () => {
  let b; try { b = await pw.chromium.launch({ channel:'chrome' }); } catch (e) { b = await pw.chromium.launch(); }
  const p = await b.newPage({ viewport:{ width:1500, height:950 } });
  p.on('pageerror', e => { falhas++; console.log('ERRO', e.message); });
  await p.goto(url); await p.waitForTimeout(1500);
  await p.locator('#adds button.add', { hasText:'Título' }).first().click(); await p.waitForTimeout(300);
  await p.locator('#adds button.add', { hasText:'Logo' }).click(); await p.waitForTimeout(500);
  const cores = () => p.evaluate(() => S.layers.filter(l => l.type !== 'bg').map(l => l.type === 'logo' ? (l.tint ? l.tintColor : null) : l.color));
  const pintar = async hex => { const i = p.locator('#f-selcor-color').locator('xpath=ancestor::div[contains(@class,"prop-box")]').locator('input.hex'); await i.fill(hex); await i.press('Enter'); await p.waitForTimeout(300); };
  const aba = () => p.getByRole('tab', { name:'Conteúdo e estilo' }).click();
  const todos = () => p.evaluate(() => { const ls = S.layers.filter(l => l.type !== 'bg'); select(ls[0].id); RT.picks = new Set(ls.map(l => l.id)); renderAll(); });

  await todos(); await aba();
  ok(await p.locator('#f-selcor-color').count() === 1, 'texto + logo escolhidos: aparece a cor');
  await pintar('FF0000');
  let c = await cores(); ok(c.every(x => String(x).toLowerCase() === '#ff0000'), 'os dois ficaram vermelhos', c);

  await p.evaluate(() => { document.activeElement.blur(); }); await p.keyboard.press('Shift+A'); await p.waitForTimeout(400);
  await aba();
  ok(await p.evaluate(() => !!wholeGroup()), 'virou um layout automático');
  ok(await p.locator('#f-selcor-color').count() === 1, 'frame inteiro: aparece a cor');
  await pintar('00FF00');
  c = await cores(); ok(c.every(x => String(x).toLowerCase() === '#00ff00'), 'os dois ficaram verdes', c);
  await p.screenshot({ path:path.join(outDir, 'cor-da-selecao.png') });
  await p.evaluate(() => { document.activeElement.blur(); undo(); }); await p.waitForTimeout(300);
  c = await cores(); ok(c.every(x => String(x).toLowerCase() === '#ff0000'), 'desfazer volta', c);

  await b.close();
  console.log(falhas ? `${falhas} falha(s)` : 'tudo certo'); process.exit(falhas ? 1 : 0);
})();
