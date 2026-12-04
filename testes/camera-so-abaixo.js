// Teste no navegador: a câmera só mexe no que está abaixo dela na pilha; o que está acima fica parado (pedido do usuário).
// Rodar: node testes/camera-so-abaixo.js
const path = require('path');
let pw; try { pw = require('playwright'); } catch (e) { pw = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright'); }
const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
let falhas = 0;
const confere = (nome, ok, info) => { if (!ok) falhas++; console.log((ok ? 'ok   ' : 'FALHA') + ' ' + nome + (ok ? '' : ' ' + JSON.stringify(info))); };
(async () => {
  let b; try { b = await pw.chromium.launch({ channel:'chrome' }); } catch (e) { b = await pw.chromium.launch(); }
  const p = await (await b.newContext({ viewport:{ width:1500, height:950 } })).newPage();
  p.on('pageerror', e => { falhas++; console.log('ERRO', e.message); });
  await p.goto(url); await p.waitForTimeout(1200);
  await p.evaluate(() => {
    const quad = (nome, y) => { const s = mkComp('shape'); Object.assign(s, { name:nome, in:'cut', out:'cut', idle:'none', size:.2, shadow:'none' }); addLayer(s, { x:.3, y, start:0 }); };
    quad('Baixo', .25);
    const cam = addCamera(); cam.cam = 'drift'; cam.intensity = 1; cam.start = 0;
    quad('Cima', .75);
  });
  // onde começa a borda esquerda de cada quadrado, nos pixels desenhados
  const medir = () => p.evaluate(() => {
    const desenha = t => {
      const c = softCv(); c.width = W() / 2; c.height = H() / 2; const x = c.getContext('2d');
      const keep = S.layers.find(l => l.type === 'bg'); keep.visible = false; renderFrame(x, t, .5, true); keep.visible = true;
      return ['Baixo', 'Cima'].map(n => {
        const L = S.layers.find(l => l.name === n), y = Math.round(L.y * c.height), d = x.getImageData(0, y, c.width, 1).data;
        for (let i = 0; i < c.width; i++) if (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2] > 30) return i;
        return -1;
      });
    };
    const a = desenha(0), f = desenha(S.duration - .05);
    T = S.duration - .05; renderFrame(pctx, T, RS, false);
    const dx = n => { const c = camOf(S.layers.find(l => l.name === n)); return Math.round(c.dx); };
    return { baixo:f[0] - a[0], cima:f[1] - a[1], palcoBaixo:dx('Baixo'), palcoCima:dx('Cima') };
  });
  let r = await medir();
  confere('o que está abaixo da câmera anda', r.baixo < -20, r);
  confere('o que está acima fica parado', r.cima === 0, r);
  confere('contorno no palco segue a mesma regra', r.palcoBaixo < -20 && r.palcoCima === 0, r);
  // câmera no topo: pega os dois
  await p.evaluate(() => { const i = S.layers.findIndex(l => l.type === 'camera'); S.layers.push(...S.layers.splice(i, 1)); changed({ layers:true }); });
  r = await medir();
  confere('câmera no topo pega os dois', r.baixo < -20 && r.cima < -20, r);
  await b.close();
  console.log(falhas ? falhas + ' falha(s)' : 'tudo certo'); process.exit(falhas ? 1 : 0);
})();
