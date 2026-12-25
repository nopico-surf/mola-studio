// Teste no navegador: "Juntar clipes" (pedido do usuário: jogar vários trechos, o app tira os silêncios de cada um e emenda numa linha
// só, com o som de um entrando no outro, em corte seco ou na transição escolhida).
// Dois vídeos de 10 s com fala e silêncios conhecidos. Esperado: cada um perde o silêncio (vIn/vOut/vSkip), B começa onde A termina,
// B.xin = a emenda escolhida, o som cruza na janela (sem buraco na emenda) e o arquivo acaba no fim do último clipe.
// Rodar: node testes/juntar-clipes.js
const path = require('path'), fs = require('fs'), os = require('os');
let pw; try { pw = require('playwright'); } catch (e) { pw = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright'); }
const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
const outDir = path.join(os.tmpdir(), 'mola-testes'); fs.mkdirSync(outDir, { recursive:true });
let falhas = 0;
const ok = (c, msg, extra) => { if (c) console.log('ok   ' + msg); else { falhas++; console.log('FALHA ' + msg, extra !== undefined ? JSON.stringify(extra) : ''); } };
const FPS = 10, DUR = 10, TALKS = [[[1, 4], [6, 9]], [[2, 5], [7, 9.5]]];
(async () => {
  let b; try { b = await pw.chromium.launch({ channel:'chrome' }); } catch (e) { b = await pw.chromium.launch(); }
  const p = await b.newPage({ viewport:{ width:1500, height:950 } });
  p.on('pageerror', e => { falhas++; console.log('ERRO', e.message); });
  await p.goto(url); await p.waitForTimeout(1200);
  await p.evaluate(() => { S.layers = S.layers.filter(l => l.type === 'bg'); S.groups = {}; S.flow = null; S.audio = null; S.sfx = 'off'; T = 0; setDuration(30); changed({ layers:true, props:true }); renderTimeline(); });
  await p.evaluate(() => { localStorage.setItem('mola-sil', 'soft'); Object.assign(SIL, SIL_MODES.soft); });
  const files = [];
  for (const [k, TALK] of TALKS.entries()) {
    const g = await p.evaluate(async ({ FPS, DUR, TALK }) => {
      const w = 160, hh = 96, N = FPS * DUR, c = new OffscreenCanvas(w, hh), x = c.getContext('2d'), sr = 48000, aCfg = { codec:'mp4a.40.2', sampleRate:sr, numberOfChannels:2, bitrate:128000 };
      if (!window.AudioEncoder || !(await AudioEncoder.isConfigSupported(aCfg)).supported) return { noA:true };
      const mux = new Mp4Muxer.Muxer({ target:new Mp4Muxer.ArrayBufferTarget(), video:{ codec:'avc', width:w, height:hh }, audio:{ codec:'aac', sampleRate:sr, numberOfChannels:2 }, fastStart:'in-memory', firstTimestampBehavior:'strict' });
      const enc = new VideoEncoder({ output:(ch, m) => mux.addVideoChunk(ch, m), error:e => { throw e; } });
      enc.configure({ codec:'avc1.42001f', width:w, height:hh, bitrate:300000, framerate:FPS });
      const ae = new AudioEncoder({ output:(ch, m) => mux.addAudioChunk(ch, m), error:e => { throw e; } }); ae.configure(aCfg);
      const talk = t => TALK.some(([a, b]) => t >= a && t < b);
      const smp = i => { const t = i / sr, n = Math.sin(i * 12.9898) * 43758.5453; return (n - Math.floor(n) - .5) * .004 + (talk(t) ? .35 * (.55 + .45 * Math.sin(2 * Math.PI * 4 * t)) * Math.sin(2 * Math.PI * 220 * t) : 0); };
      let aPos = 0;
      for (let n = 0; n < N; n++) {
        x.fillStyle = `hsl(${n * 7},60%,50%)`; x.fillRect(0, 0, w, hh);
        const vf = new VideoFrame(c, { timestamp:Math.round(n * 1e6 / FPS), duration:Math.round(1e6 / FPS) }); enc.encode(vf, { keyFrame:n % (FPS * 2) === 0 }); vf.close();
        while (aPos < (n + 1) / FPS * sr) { const d = new Float32Array(9600); for (let i = 0; i < 4800; i++) d[i] = d[i + 4800] = smp(aPos + i);
          const ad = new AudioData({ format:'f32-planar', sampleRate:sr, numberOfFrames:4800, numberOfChannels:2, timestamp:Math.round(aPos / sr * 1e6), data:d }); ae.encode(ad); ad.close(); aPos += 4800; }
      }
      await enc.flush(); await ae.flush(); mux.finalize();
      const u8 = new Uint8Array(mux.target.buffer); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
      return { b64:btoa(s) };
    }, { FPS, DUR, TALK });
    if (g.noA) { console.log('este Chrome não grava AAC: teste pulado'); await b.close(); return; }
    const f = path.join(outDir, `juntar-${k}.mp4`); fs.writeFileSync(f, Buffer.from(g.b64, 'base64')); files.push(f);
  }
  for (const f of files) {
    const n0 = await p.evaluate(() => S.layers.filter(l => l.video).length);
    const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.locator('#adds button.add', { hasText:'Vídeo' }).click()]);
    await ch.setFiles(f);
    await p.waitForFunction(n => S.layers.filter(l => l.video).length > n && S.layers.filter(l => l.type === 'audio').length > n, n0, { timeout:20000 });
  }
  await p.evaluate(() => { const vs = S.layers.filter(l => l.video); RT.picks = new Set(vs.map(v => v.id)); RT.selected = vs[vs.length - 1].id; RT.itemPicks = null; renderProps(); });
  const btn = p.locator('#joinBox .sil-card button', { hasText:'Juntar clipes' });
  ok(await btn.count() === 1, 'com 2 vídeos escolhidos o painel tem o botão "Juntar clipes"');
  ok(await p.locator('#joinBox select#join-k').count() === 1, 'a emenda se escolhe num campo');
  await p.locator('#joinBox select#join-k').selectOption('cut');
  await btn.scrollIntoViewIfNeeded(); await btn.click();
  await p.waitForFunction(() => S.layers.filter(l => l.video).every(v => v.vSkip || v.vIn || v.vOut) && S.layers.filter(l => l.video)[1].start < S.layers.filter(l => l.video)[0].end - .05, null, { timeout:20000 });
  await p.waitForTimeout(400);
  const r = await p.evaluate(() => {
    const vs = S.layers.filter(l => l.video).sort((x, y) => x.start - y.start), [A, B] = vs, au = v => S.layers.find(l => l.type === 'audio' && l.link === v.id);
    return { A:{ s:A.start, e:A.end, vIn:A.vIn, vOut:A.vOut, sk:(A.vSkip || []).length, xin:A.xin }, B:{ s:B.start, e:B.end, vIn:B.vIn, sk:(B.vSkip || []).length, xin:B.xin, in:B.in },
      aA:{ s:au(A).start, e:au(A).end, fo:au(A).afOut }, aB:{ s:au(B).start, e:au(B).end, fi:au(B).afIn }, up:S.layers.indexOf(B) > S.layers.indexOf(A), dur:S.duration, pairs:xfPairs(true).n, toast:(document.querySelector('.toast') || {}).textContent || '' };
  });
  console.log('resultado:', JSON.stringify(r));
  ok(r.A.vIn > .5 && r.A.sk >= 1 && r.B.vIn > 1 && r.B.sk >= 1, 'cada vídeo perdeu os silêncios (começo e pausa do meio)', r);
  ok(Math.abs((r.A.e - r.B.s) - .2) < .01, 'o segundo clipe entra 0,2 s antes do fim do primeiro (sobreposição), sem vão', r);
  ok(r.up && !r.B.xin, 'o que entra fica por cima na pilha e o corte é seco (sem transição)', r);
  ok(Math.abs(r.aA.fo - .2) < .01 && Math.abs(r.aB.fi - .2) < .01, 'o som de um sai suave e o do outro entra suave na sobreposição', r);
  ok(Math.abs(r.aB.s - r.B.s) < .01 && Math.abs(r.aA.e - r.A.e) < .01, 'o som de cada um segue o vídeo dele', r);
  ok(Math.abs(r.dur - r.B.e) < .06, 'o arquivo acaba onde o último clipe acaba', r);
  ok(/clipes juntos/.test(r.toast), 'o aviso diz o resultado', r.toast);
  // som: sem buraco na emenda (a janela cruza os dois) e sem silêncio longo no total
  const gap = await p.evaluate(async () => {
    const buf = await buildMix(16000, S.duration, null, true), d = buf.getChannelData(0), hop = 160, F = Math.floor(d.length / hop), rms = [];
    for (let f = 0; f < F; f++) { let s = 0; for (let i = f * hop; i < f * hop + hop; i++) s += d[i] * d[i]; rms.push(Math.sqrt(s / hop)); }
    const c = S.layers.filter(l => l.video).sort((x, y) => x.start - y.start)[1].start;
    let run = 0, best = 0; for (let f = 20; f < F - 20; f++) { if (rms[f] < .02) { run++; best = Math.max(best, run); } else run = 0; }
    return { best:best / 100, c };
  });
  ok(gap.best < .5, `o som montado não tem pausa longa (maior: ${gap.best.toFixed(2)} s)`, gap);
    // com transição de verdade
  await p.evaluate(() => { const vs = S.layers.filter(l => l.video); RT.picks = new Set(vs.map(v => v.id)); RT.selected = vs[0].id; renderProps(); });
  await p.locator('#joinBox select#join-k').selectOption('dissolve');
  await p.locator('#joinBox .sil-card button', { hasText:'Juntar clipes' }).click();
  await p.waitForFunction(() => { const B = S.layers.filter(l => l.video).sort((x, y) => x.start - y.start)[1]; return B && B.xin && B.xin.k === 'dissolve'; }, null, { timeout:20000 });
  const x = await p.evaluate(() => { const [A, B] = S.layers.filter(l => l.video).sort((x, y) => x.start - y.start); const au = v => S.layers.find(l => l.type === 'audio' && l.link === v.id); return { gap:Math.abs(B.start - A.end), pairs:xfPairs(true).n, fo:au(A).afOut, fi:au(B).afIn }; });
  ok(x.gap < .01 && x.pairs === 1 && !x.fo && !x.fi, 'com transição os clipes se encostam, formam o par e saem as suaves do som', x);
  const mix = await p.evaluate(async () => { const buf = await buildMix(16000, S.duration, null, true), d = buf.getChannelData(0); let e = 0; for (let i = 0; i < d.length; i++) e += d[i] * d[i]; return { dur:buf.duration, rms:Math.sqrt(e / d.length) }; });
  ok(mix.rms > .05, 'o som montado com transição e cortes secos toca (mistura não vazia)', mix);
  // o botão da coluna da esquerda vale para todos os vídeos, sem escolher nada
  await p.evaluate(() => { RT.picks = new Set(); RT.selected = null; renderProps(); renderLayers(); });
  ok(await p.locator('#joinBox .sil-go').count() === 1, 'a coluna da esquerda tem o botão Juntar clipes com nada escolhido');
  await p.locator('#joinBox select#join-k').selectOption('cut');
  await p.locator('#joinBox .sil-go').click();
  await p.waitForFunction(() => { const [A, B] = S.layers.filter(l => l.video).sort((x, y) => x.start - y.start); return B && !B.xin && B.start < A.end - .05; }, null, { timeout:20000 });
  ok(true, 'o botão da esquerda junta todos os vídeos da timeline (Corte seco)');
  // emendas: uma linha por par, com o tipo e a sobreposição de cada uma; mudar leva os clipes seguintes
  ok(await p.locator('#joinBox .sil-card:has(.sil-head:text-is("Emendas")) select').count() === 1, 'a lista de Emendas tem uma linha para o par de clipes');
  const before = await p.evaluate(() => { const [A, B] = S.layers.filter(l => l.video).sort((x, y) => x.start - y.start); return { ov:A.end - B.start, end:B.end }; });
  await p.locator('#joinBox .sil-card:has(.sil-head:text-is("Emendas")) .segs button', { hasText:'Longa' }).click();
  const after = await p.evaluate(() => { const [A, B] = S.layers.filter(l => l.video).sort((x, y) => x.start - y.start), au = S.layers.find(l => l.type === 'audio' && l.link === A.id); return { ov:A.end - B.start, end:B.end, fo:au.afOut }; });
  ok(Math.abs(after.ov - .5) < .01 && Math.abs(after.fo - .5) < .01 && after.end < before.end, 'trocar a sobreposição da emenda para Longa (0,5 s) aproxima o clipe seguinte', { before, after });
  await p.locator('#joinBox .sil-card:has(.sil-head:text-is("Emendas")) select').selectOption('dissolve');
  const tr = await p.evaluate(() => { const [A, B] = S.layers.filter(l => l.video).sort((x, y) => x.start - y.start); return { gap:Math.abs(A.end - B.start), xin:B.xin && B.xin.k }; });
  ok(tr.gap < .01 && tr.xin === 'dissolve', 'trocar a emenda para Dissolver encosta os clipes e liga a transição', tr);
  // quem entra: desmarcar um vídeo o deixa de fora do botão da esquerda
  ok(await p.locator('#joinBox .sil-card:has(.sil-head:text-is("Quem entra")) input[type=checkbox]').count() === 2, 'a lista "Quem entra" tem uma caixa por vídeo');
  await p.locator('#joinBox .sil-card:has(.sil-head:text-is("Quem entra")) input[type=checkbox]').nth(1).uncheck();
  const out = await p.evaluate(() => ({ outN:S.layers.filter(l => l.joinOut).length, btn:!!document.querySelector('#joinBox .sil-go'), rows:document.querySelectorAll('#joinBox select').length }));
  ok(out.outN === 1 && !out.btn && out.rows === 0, 'com um vídeo de fora sobra 1 só: o botão e as emendas saem', out);
  await p.locator('#joinBox .sil-card:has(.sil-head:text-is("Quem entra")) input[type=checkbox]').nth(1).check();
  // linha "Sequência": os clipes juntos numa faixa só no alto da timeline; clicar num pedaço escolhe o clipe
  await p.evaluate(() => { RT.picks = new Set(); RT.selected = null; renderTimeline(); });
  const segs = await p.locator('#tl .tl-seqrow .tl-seg').count();
  ok(segs === 2, 'a timeline tem uma linha "Sequência" com um pedaço por clipe', segs);
  const geo = await p.evaluate(() => { const r = [...document.querySelectorAll('#tl .tl-seqrow .tl-seg')].map(e => e.getBoundingClientRect()), top = [...document.querySelectorAll('#tl .tl-seqrow .tl-seg')].map(e => e.getBoundingClientRect().top); return { sameTop:Math.abs(top[0] - top[1]) < 1, order:r[0].left < r[1].left }; });
  ok(geo.sameTop && geo.order, 'os pedaços ficam lado a lado na mesma linha', geo);
  await p.locator('#tl .tl-seqrow .tl-seg').nth(1).click();
  const sel = await p.evaluate(() => { const vs = S.layers.filter(l => l.video).sort((x, y) => x.start - y.start); return RT.selected === vs[1].id; });
  ok(sel, 'clicar no 2º pedaço escolhe o 2º clipe', sel);
  // clipes que NÃO estavam em sequência: fora de ordem e com vãos, depois empilhados no mesmo instante
  const state = () => p.evaluate(() => { const vs = S.layers.filter(l => l.video).sort((x, y) => x.start - y.start), au = v => S.layers.find(l => l.type === 'audio' && l.link === v.id);
    return { names:vs.map(v => v.name), starts:vs.map(v => +v.start.toFixed(2)), ends:vs.map(v => +v.end.toFixed(2)), async:vs.every(v => Math.abs(au(v).start - v.start) < .01 && Math.abs(au(v).end - v.end) < .01), dur:S.duration, xin:vs.map(v => !!v.xin) }; });
  const scatter = (sa, sb) => p.evaluate(({ sa, sb }) => { const [A, B] = S.layers.filter(l => l.video).sort((x, y) => x.name < y.name ? -1 : 1); // A = juntar-0, B = juntar-1
    setDuration(40); for (const [V, st] of [[A, sa], [B, sb]]) { delete V.vIn; delete V.vOut; delete V.vSkip; delete V.xin; V.start = st; V.end = Math.min(40, st + 10); }
    for (const au of S.layers.filter(l => l.type === 'audio')) { delete au.afIn; delete au.afOut; }
    changed({ layers:true, props:true }); renderTimeline(); renderLayers(); }, { sa, sb });
  await p.locator('#joinBox select#join-k').selectOption('cut');
  await scatter(20, 3); // o 2º arquivo vem primeiro na timeline, com um vão grande entre eles
  const s0 = await state();
  ok(s0.starts[1] - s0.ends[0] > 5, 'ponto de partida: fora de ordem e com vão de mais de 5 s', s0);
  await p.locator('#joinBox .sil-go').click();
  await p.waitForFunction(() => { const vs = S.layers.filter(l => l.video).sort((x, y) => x.start - y.start); return vs[1].start - vs[0].end < .05 && vs[0].vIn > 0; }, null, { timeout:20000 });
  const s1 = await state();
  ok(s1.names[0] === 'juntar-1' && s1.names[1] === 'juntar-0', 'fora de ordem: a ordem da timeline (quem começa antes) é respeitada', s1);
  ok(Math.abs(s1.starts[1] - (s1.ends[0] - .2)) < .02, 'o vão sumiu: o 2º entra 0,2 s antes do fim do 1º', s1);
  ok(s1.async, 'o som de cada clipe acompanha o vídeo depois de mover', s1);
  ok(s1.starts[0] >= 2.9 && s1.starts[0] <= 3.1, 'o primeiro fica onde estava (3 s)', s1);
  await scatter(0, 0); // empilhados no mesmo instante
  await p.locator('#joinBox .sil-go').click();
  await p.waitForFunction(() => { const vs = S.layers.filter(l => l.video).sort((x, y) => x.start - y.start); return vs[1].start > vs[0].start + 1 && vs[0].vIn > 0; }, null, { timeout:20000 });
  const s2 = await state();
  ok(s2.starts[1] > s2.starts[0] + 1 && Math.abs(s2.starts[1] - (s2.ends[0] - .2)) < .02 && s2.async, 'empilhados no mesmo instante: viram um depois do outro, com a sobreposição', s2);
  await p.evaluate(() => { RT.picks = new Set(); RT.selected = null; renderTimeline(); });
  ok(await p.locator('#tl .tl-seqrow .tl-seg').count() === 2, 'a linha Sequência mostra os dois depois de juntar os empilhados');
  // linha única: os clipes e o som deles saem das linhas separadas; "Detalhes" traz de volta
  const rows = () => p.evaluate(() => ({ lanes:document.querySelectorAll('#tl .tl-row:not(.tl-seqrow):not(.tl-audio)').length, vids:S.layers.filter(l => l.video || l.type === 'audio').filter(l => [...document.querySelectorAll('#tl .tl-row .lnm')].some(n => n.textContent.includes(l.name))).length }));
  const r0 = await rows();
  ok(r0.vids === 0, 'com a Sequência recolhida nenhum clipe nem som tem linha própria na timeline', r0);
  await p.locator('#tl .seq-tg').click();
  const r1 = await rows();
  ok(r1.vids >= 4 && await p.locator('#tl .seq-tg', { hasText:'Recolher' }).count() === 1, '"Detalhes" mostra cada clipe e cada som em linhas separadas', r1);
  await p.locator('#tl .seq-tg').click();
  await p.screenshot({ path:path.join(outDir, 'juntar-2.png') });
  await p.screenshot({ path:path.join(outDir, 'juntar-1.png') });
  await p.evaluate(() => undo()); await p.evaluate(() => undo());
  await b.close();
  console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo');
  process.exit(falhas ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
