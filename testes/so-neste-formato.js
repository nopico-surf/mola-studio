// Teste no navegador: mudanças que valem só no formato aberto (pedido do usuário): direção do layout automático,
// tamanho da fonte e esconder um elemento. O principal e os outros formatos não podem mudar.
// Rodar: node testes/so-neste-formato.js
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
  await p.goto(url); await p.waitForTimeout(1500);
  await p.evaluate(() => {
    S.layers = S.layers.filter(l => l.type === 'bg'); S.groups = {}; delete S.flow; setFormat('4x5');
    const mk = (L, x, y) => { L.start = 0; L.end = S.duration; addLayer(L, { x, y }); return L; };
    const a = mk(mkText('body', { text:'Primeiro', size:60 }), .5, .4), c = mk(mkText('body', { text:'Segundo', size:60 }), .5, .5);
    const s = mk(mkText('body', { text:'Solto', size:50 }), .5, .8);
    T = 3;
    RT.picks = new Set([a.id, c.id]); RT.selected = a.id; flowToggle();
    window.__ = { a:a.id, c:c.id, s:s.id, g:a.grp };
    changed({ layers:true, props:true });
  });
  // estado de um formato: os dois da fila lado a lado ou um embaixo do outro, px da fonte, quem está visível
  const estado = f => p.evaluate(f => {
    const was = S.format; S.format = f; fmtSync(); RT.frameNo++;
    const g = id => S.layers.find(l => l.id === id), A = g(__.a), C = g(__.c), s = g(__.s);
    const pa = posOf(A), pc = posOf(C);
    const o = {
      fila:Math.abs(pa.x - pc.x) * W() < 2 ? 'coluna' : Math.abs(pa.y - pc.y) * H() < 2 ? 'linha' : 'torta',
      ordem:pa.x < pc.x - .001 || pa.y < pc.y - .001,
      fonte:Math.round(s.size * placeOf(s).k), solto:shown(s),
    };
    S.format = was; fmtSync(); RT.frameNo++; return o;
  }, f);
  const P = { fila:'coluna', ordem:true, fonte:50, solto:true };
  confere('começo: principal', await estado('4x5'), P);
  confere('começo: 9:16', await estado('9x16'), P);

  // pela interface: abre o 9:16, escolhe o frame e clica "Em linha"
  await p.click('#fmt button:has-text("9:16")');
  await p.evaluate(() => { selectGroup(__.g); }); await p.waitForTimeout(300);
  await p.click('#props [aria-label="Em linha"]'); await p.waitForTimeout(400);
  confere('9:16 em linha', await estado('9x16'), { ...P, fila:'linha' });
  confere('principal continua em coluna', await estado('4x5'), P);
  confere('1:1 continua em coluna', await estado('1x1'), P);
  await p.screenshot({ path:path.join(__dirname, 'so-neste-formato.png') });
  // depois de gravar várias vezes (desfazer/autosave) a linha não anda
  const antes = await p.evaluate(() => { RT.frameNo++; return posOf(S.layers.find(l => l.id === __.a)); });
  await p.evaluate(() => { for (let i = 0; i < 4; i++) { pushUndo(); changed(); } });
  confere('a linha fica parada', await p.evaluate(() => { RT.frameNo++; return posOf(S.layers.find(l => l.id === __.a)); }), antes);

  // tamanho da fonte, pelo campo do painel
  await p.evaluate(() => { select(__.s); }); await p.waitForTimeout(300);
  const campo = p.locator('#props input[aria-label="Tamanho (valor)"]');
  await campo.click(); await campo.fill('90'); await campo.press('Enter'); await p.waitForTimeout(300);
  confere('9:16 com a fonte maior', (await estado('9x16')).fonte, 90);
  confere('principal com a fonte de antes', (await estado('4x5')).fonte, 50);
  confere('o tamanho guardado não mudou', await p.evaluate(() => JSON.parse(JSON.stringify(S)).layers.find(l => l.id === __.s).size), 50);

  // esconder, pelo atalho
  await p.keyboard.press('Control+Shift+H'); await p.waitForTimeout(300);
  confere('escondido no 9:16', (await estado('9x16')).solto, false);
  confere('visível no principal', (await estado('4x5')).solto, true);
  confere('visível no 1:1', (await estado('1x1')).solto, true);
  await p.keyboard.press('Control+Shift+H'); await p.waitForTimeout(300);
  confere('mostrar de novo', (await estado('9x16')).solto, true);
  await p.keyboard.press('Control+Shift+H');

  // trocar o principal para o 9:16: ninguém muda
  await p.evaluate(() => makeBase('9x16')); await p.waitForTimeout(400);
  const N = await estado('9x16'), Q = await estado('4x5');
  confere('9:16 principal: continua em linha e escondido', [N.fila, N.solto], ['linha', false]);
  confere('4:5: continua em coluna e visível', [Q.fila, Q.solto], ['coluna', true]);
  await p.evaluate(() => undo()); await p.waitForTimeout(300);

  // voltar a direção
  await p.evaluate(() => { selectGroup(__.g); }); await p.waitForTimeout(300);
  await p.click('#props [aria-label="Em coluna"]'); await p.waitForTimeout(300);
  confere('9:16 volta à coluna na mesma ordem', (({ fila, ordem }) => ({ fila, ordem }))(await estado('9x16')), { fila:'coluna', ordem:true });

  // qualquer alteração fica só no formato: cor, texto, contorno, espaço da fila
  await p.click('#fmt button:has-text("9:16")'); await p.waitForTimeout(300);
  await p.evaluate(() => { const L = S.layers.find(l => l.id === __.s); pushUndo(); L.color = '#ff0000'; L.text = 'Story'; L.stroke = true; S.groups[__.g].flow.gap = 200; changed({ layers:true, props:true }); });
  const ver = f => p.evaluate(f => { const was = S.format; S.format = f; fmtSync(); const L = S.layers.find(l => l.id === __.s); const o = { cor:L.color, texto:L.text, borda:!!L.stroke, gap:S.groups[__.g].flow.gap }; S.format = was; fmtSync(); return o; }, f);
  const base = await ver('4x5');
  confere('9:16 com o que foi mudado', await ver('9x16'), { cor:'#ff0000', texto:'Story', borda:true, gap:200 });
  confere('principal sem nada disso', [base.texto, base.cor !== '#ff0000', base.borda, base.gap !== 200], ['Solto', true, false, true]);
  confere('1:1 igual ao principal', await ver('1x1'), base);
  confere('salvo: principal no objeto, mudanças no ov', await p.evaluate(() => { const j = JSON.parse(JSON.stringify(S)), L = j.layers.find(l => l.id === __.s); return [L.text, Object.keys(L.ov), L.ov['9x16'].text, S.layers.find(l => l.id === __.s).text]; }), ['Solto', ['9x16'], 'Story', 'Story']);
  await p.evaluate(() => undo()); await p.waitForTimeout(300);
  confere('desfazer', (await ver('9x16')).texto, 'Solto');
  await p.evaluate(() => redo()); await p.waitForTimeout(300);
  confere('refazer', (await ver('9x16')).texto, 'Story');
  // mudar no principal: os outros acompanham o que não foi alterado neles
  await p.click('#fmt button:has-text("4:5")'); await p.waitForTimeout(300);
  await p.evaluate(() => { const L = S.layers.find(l => l.id === __.s); pushUndo(); L.text = 'Novo'; L.ls = .1; changed(); });
  confere('9:16 mantém o texto dele', (await ver('9x16')).texto, 'Story');
  confere('9:16 recebe o que não mudou nele', await p.evaluate(() => { S.format = '9x16'; fmtSync(); const v = S.layers.find(l => l.id === __.s).ls; S.format = '4x5'; fmtSync(); return v; }), .1);
  // apagar e adicionar só no formato
  await p.click('#fmt button:has-text("9:16")'); await p.waitForTimeout(300);
  await p.evaluate(() => select(__.s)); await p.keyboard.press('Delete'); await p.waitForTimeout(300);
  confere('Delete no 9:16 some só ali', [(await estado('9x16')).solto, (await estado('4x5')).solto], [false, true]);
  const novo = await p.evaluate(() => addLayer(mkText('body', { text:'Só story' })).id); await p.waitForTimeout(300);
  confere('adicionado no 9:16 só aparece nele', await p.evaluate(id => ['9x16', '4x5', '1x1'].map(f => shownAt(S.layers.find(l => l.id === id), f)), novo), [true, false, false]);

  console.log(falhas ? falhas + ' falha(s)' : 'tudo ok'); await b.close(); process.exit(falhas ? 1 : 0);
})();
