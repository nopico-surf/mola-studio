// Teste no navegador: estilos da voz, Tirar eco e volume alto sem estourar (pedido do usuário: "presets diferentes pra mexer na
// voz, principalmente deixar grave e aumentar ainda mais sem distorcer"; depois "incluir tirar eco").
// Um WAV com um tom de 440 Hz entra como som solto; no cartão "Aprimorar a voz", "Estilo da voz" muda o tom (Grave ~392 Hz, Bem
// grave ~348 Hz, Aguda ~493 Hz) sem mudar a duração, a legenda continua ouvindo 440 Hz, o Volume vai a 400% e o pico não passa de
// −1 dBFS, e Tirar eco abaixa a cauda de reverberação depois de cada palavra sem comer a palavra.
// Rodar: node testes/estilos-da-voz.js (prints na pasta temporária, mola-testes/estilo-voz-*.png)
const path = require('path'), fs = require('fs'), os = require('os');
let pw; try { pw = require('playwright'); } catch (e) { pw = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright'); }
const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
const outDir = path.join(os.tmpdir(), 'mola-testes'); fs.mkdirSync(outDir, { recursive:true });
let falhas = 0;
const ok = (c, msg, extra) => { if (c) console.log('ok   ' + msg); else { falhas++; console.log('FALHA ' + msg, extra !== undefined ? JSON.stringify(extra) : ''); } };
// 6 s mono; f(t) = amostra
function wav(f, sr = 48000, secs = 6) {
  const n = secs * sr, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, f(i / sr, i))) * 32767), 44 + i * 2);
  return b;
}
(async () => {
  let b; try { b = await pw.chromium.launch({ channel:'chrome' }); } catch (e) { b = await pw.chromium.launch(); }
  const p = await b.newPage({ viewport:{ width:1500, height:950 } });
  p.on('pageerror', e => { falhas++; console.log('ERRO', e.message); });
  await p.goto(url); await p.waitForTimeout(1200);
  const reset = () => p.evaluate(() => { S.layers = S.layers.filter(l => l.type === 'bg'); S.groups = {}; S.flow = null; S.audio = null; S.sfx = 'off'; S.duration = 6; T = 0; RT.userSeek = true; changed({ layers:true, props:true }); renderTimeline(); });
  const addWav = async (name, buf) => {
    const f = path.join(outDir, name); fs.writeFileSync(f, buf);
    const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.locator('#adds button.add', { hasText:'Som' }).click()]);
    await ch.setFiles(f);
    await p.waitForFunction(() => S.layers.some(l => l.type === 'audio'), null, { timeout:15000 }); await p.waitForTimeout(400);
  };
  // frequência pelos cruzamentos do zero (sinal limpo), rms e pico de um trecho da mistura
  const meas = (t0, t1, voice) => p.evaluate(async ([t0, t1, voice]) => {
    const m = await buildMix(48000, S.duration, null, !!voice), d = m.getChannelData(0), a = Math.floor(t0 * 48000), e = Math.min(d.length, Math.floor(t1 * 48000));
    let zc = 0, s = 0, pk = 0; for (let i = a + 1; i < e; i++) { if ((d[i - 1] < 0) !== (d[i] < 0)) zc++; s += d[i] * d[i]; }
    for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i]));
    let last = 0; for (let i = d.length - 1; i >= 0; i--) if (Math.abs(d[i]) > .02) { last = i / 48000; break; }
    return { hz:zc / 2 / ((e - a) / 48000), rms:Math.sqrt(s / Math.max(1, e - a)), pk, last };
  }, [t0, t1, voice]);

  // 1) estilo da voz: um tom de 440 Hz de 1 a 5 s
  await reset();
  await addWav('estilo-voz-tom.wav', wav(t => t >= 1 && t < 5 ? Math.sin(2 * Math.PI * 440 * t) * .25 : 0));
  const card = p.locator('#props .voice-card');
  const r0 = await p.evaluate(() => { const c = document.querySelector('#props .voice-card'); return c && [...c.querySelectorAll('.voice-fx .chip')].map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')); });
  ok(r0 && r0[0] === 'Natural*' && r0.includes('Grave') && r0.includes('Bem grave') && r0.includes('Locutor'), 'cartão tem "Estilo da voz" com Natural marcado', r0);
  const nat = await meas(2, 4);
  ok(Math.abs(nat.hz - 440) < 6, 'Natural: 440 Hz', nat);
  const want = { 'Grave':440 * .89, 'Bem grave':440 * .79, 'Aguda':440 * 1.12 };
  for (const [nm, hz] of Object.entries(want)) {
    await card.locator('.voice-fx .chip', { hasText:new RegExp('^' + nm + '$') }).click(); await p.waitForTimeout(200);
    const m = await meas(2, 4);
    ok(Math.abs(m.hz - hz) < hz * .02, `${nm}: tom vai a ~${Math.round(hz)} Hz`, m);
    ok(Math.abs(m.last - nat.last) < .08, `${nm}: a duração não muda (o som acaba no mesmo lugar)`, { nat:nat.last, agora:m.last });
  }
  await card.locator('.voice-fx .chip', { hasText:/^Grave$/ }).click(); await p.waitForTimeout(200);
  const leg = await meas(2, 4, true);
  ok(Math.abs(leg.hz - 440) < 6, 'a legenda ouve a voz sem o estilo (440 Hz)', leg);
  const r1 = await p.evaluate(() => { const A = S.layers.find(l => l.type === 'audio'); return { vFx:A.vFx, marc:[...document.querySelectorAll('#props .voice-fx .chip[aria-pressed=true]')].map(b => b.textContent) }; });
  ok(r1.vFx === 'deep' && r1.marc.join() === 'Grave', 'o chip escolhido fica marcado', r1);
  await p.screenshot({ path:path.join(outDir, 'estilo-voz-1.png') });
  await p.keyboard.press('Control+z'); await p.waitForTimeout(250);
  ok(await p.evaluate(() => S.layers.find(l => l.type === 'audio').vFx) === 'high', 'Ctrl+Z volta ao estilo anterior');
  await card.locator('.voice-fx .chip', { hasText:/^Natural$/ }).click(); await p.waitForTimeout(200);
  ok(await p.evaluate(() => S.layers.find(l => l.type === 'audio').vFx === undefined), 'Natural tira o estilo do arquivo');

  // 2) volume a 400%: o tom (0,25) iria a 1,0; o pico fica em −1 dBFS e o som fica bem mais alto
  const v1 = await meas(2, 4);
  await p.evaluate(() => { const A = S.layers.find(l => l.type === 'audio'); A.vol = 4; changed(); renderProps(); });
  const v4 = await meas(2, 4);
  ok(v4.pk <= .892 && v4.rms > v1.rms * 3, '400%: bem mais alto e o pico não passa de −1 dBFS', { v1, v4 });
  ok(await p.evaluate(() => VOL_MAX) === 4, 'o campo Volume vai até 400%');
  // sem nada passar do teto, o limitador não mexe em nada
  ok(await p.evaluate(() => { const B = new AudioBuffer({ length:4800, numberOfChannels:1, sampleRate:48000 }), d = B.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.sin(i / 7) * .5; const c = Float32Array.from(d); return limitBuf(B) === 0 && d.every((v, i) => v === c[i]); }), 'abaixo do teto o som sai igual');

  // 3) Tirar eco: "palavras" de 0,3 s com uma cauda de reverberação (ruído que decai, t60 ≈ 0,8 s)
  await reset();
  let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296 * 2 - 1; };
  const words = [1, 2.5, 4];
  await addWav('estilo-voz-eco.wav', wav(t => {
    let v = 0;
    for (const w of words) {
      // "palavra" com cara de fala: 3 sílabas de 0,1 s (volume sobe e desce) e o tom deslizando de 200 a 260 Hz, com harmônicos
      if (t >= w && t < w + .3) { const u = t - w, ph = 2 * Math.PI * (200 * u + 100 * u * u), env = Math.sin(Math.PI * (u % .1) / .1) ** .6;
        v += (Math.sin(ph) + .5 * Math.sin(2 * ph) + .3 * Math.sin(3 * ph)) * .2 * env; }
      if (t >= w) v += rnd() * .12 * Math.exp(-(t - w) / .12) * Math.min(1, (t - w) / .3);
    }
    return v;
  }));
  const tail = async () => { let s = 0; for (const w of words) s += (await meas(w + .42, w + .9)).rms; return s / words.length; };
  const word = async () => { let s = 0; for (const w of words) s += (await meas(w + .05, w + .25)).rms; return s / words.length; };
  const tail0 = await tail(), word0 = await word();
  await card.locator('label.check', { hasText:'Tirar eco' }).click();
  await p.waitForFunction(() => S.layers.find(l => l.type === 'audio').vEcho === 2, null, { timeout:5000 }); await p.waitForTimeout(300);
  const t0 = Date.now(), tail1 = await tail(), ms = Date.now() - t0, word1 = await word();
  const dB = 20 * Math.log10(tail1 / tail0);
  ok(dB < -6, 'Tirar eco: a cauda depois de cada palavra cai mais de 6 dB', { tail0, tail1, dB:+dB.toFixed(1) });
  ok(word1 > word0 * .7, 'a palavra continua', { word0, word1 });
  console.log('     limpar o eco de 6 s + 3 misturas:', ms, 'ms; cauda', dB.toFixed(1), 'dB; palavra', (20 * Math.log10(word1 / word0)).toFixed(1), 'dB');
  const r3 = await p.evaluate(() => document.querySelector('#props .voice-card').textContent.includes('Força'));
  ok(r3, 'Tirar eco ligado mostra a Força');
  await p.locator('#props .voice-card .field', { hasText:'Força' }).locator('button', { hasText:'Forte' }).click(); await p.waitForTimeout(200);
  const tail3 = await tail();
  ok(await p.evaluate(() => S.layers.find(l => l.type === 'audio').vEcho) === 3 && tail3 < tail1, 'Forte tira mais que Médio', { tail1, tail3 });
  // eco + ruído + estilo juntos não quebram a mistura
  await card.locator('label.check', { hasText:'Tirar ruído' }).click(); await p.waitForTimeout(200);
  await card.locator('.voice-fx .chip', { hasText:/^Bem grave$/ }).click(); await p.waitForTimeout(200);
  const all = await meas(.5, 5.5);
  ok(all.rms > 0 && all.pk <= .892, 'eco + ruído + Bem grave juntos tocam', all);
  await p.screenshot({ path:path.join(outDir, 'estilo-voz-2.png') });
  await b.close();
  console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo');
  process.exit(falhas ? 1 : 0);
})();
