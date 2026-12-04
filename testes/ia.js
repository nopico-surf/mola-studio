// Teste no navegador: seção "IA" (js/ia.js). Pedido do usuário: editar e fazer layout a partir de um prompt, trabalhando dentro do
// design system do projeto (marca + componentes) e podendo criar/mudar esse design system; todo mundo usa sem chave e sem saber
// qual modelo roda de fundo (a chave fica no servidor, api/ia.js; testes/ia-servidor.js testa a função).
// Sem rede: a função é trocada por respostas prontas (page.route em window.IA_URL) e, no fim, por window.IA_DEV.
// Caminho real: digitar no campo, clicar em Pedir / Ctrl + Enter.
// Rodar: node testes/ia.js
const path = require('path');
let pw; try { pw = require('playwright'); } catch (e) { pw = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright'); }
const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
let falhas = 0;
const confere = (nome, ok, info) => { if (!ok) falhas++; console.log((ok ? 'ok   ' : 'FALHA') + ' ' + nome + (info != null ? '  (' + info + ')' : '')); };
(async () => {
  let b; try { b = await pw.chromium.launch({ channel:'chrome' }); } catch (e) { b = await pw.chromium.launch(); }
  const p = await (await b.newContext({ viewport:{ width:1400, height:900 } })).newPage();
  p.on('pageerror', e => { falhas++; console.log('ERRO', e.message); });
  // a função do servidor: devolve o plano que o teste deixou em window.__plano, e guarda o que recebeu
  let pedidos = [], status = 200;
  await p.addInitScript(() => { window.IA_URL = 'https://servidor.teste/api/ia'; try { localStorage.setItem('mola-ia', '{"key":"chave-velha"}'); } catch (e) {} });
  await p.route('https://servidor.teste/api/ia', async r => {
    const req = r.request(), cors = { 'access-control-allow-origin':'*' };
    if (req.method() === 'OPTIONS') return r.fulfill({ status:204, headers:{ ...cors, 'access-control-allow-headers':'content-type' } });
    pedidos.push({ headers:req.headers(), body:JSON.parse(req.postData() || '{}') });
    if (status !== 200) return r.fulfill({ status, headers:cors, contentType:'application/json', body:JSON.stringify({ error:'quota' }) });
    const plano = await p.evaluate(() => window.__plano);
    r.fulfill({ status:200, headers:cors, contentType:'application/json', body:JSON.stringify({ text:'```json\n' + JSON.stringify(plano) + '\n```' }) });
  });
  await p.goto(url); await p.waitForTimeout(1200);

  confere('seção IA na coluna da esquerda', await p.locator('.left #iaBox textarea#iaIn').count() === 1);
  const sec = await p.locator('#iaBox').innerText();
  confere('sem campo de chave nem engrenagem', await p.locator('#iaBox input[type=password], #iaCfg').count() === 0);
  confere('a seção não fala do modelo de fundo', !/gemini|google/i.test(sec), sec.slice(0, 80));
  confere('a chave que a 1ª versão guardava sai do navegador', await p.evaluate(() => localStorage.getItem('mola-ia')) === null);

  // 1º pedido pelo campo: muda o padrão do Título (design system) e monta um anúncio com componentes
  const n0 = await p.evaluate(() => S.layers.length);
  await p.evaluate(() => { window.__plano = { reply:'Montei o anúncio.', actions:[
    { do:'add', comp:'title', ref:'t', text:'Black Friday', y:.36 },
    { do:'component', id:'title', props:{ color:'@c2', size:120, in:'rise', weight:800 } },
    { do:'add', comp:'hl', ref:'off', text:'-40% em tudo', y:.55, props:{ in:'nao-existe' } },
    { do:'add', comp:'cta', ref:'b', text:'Comprar', y:.74, start:1.4 },
    { do:'background', props:{ mode:'solid', c1:'@c4' } },
    { do:'edit', target:'b', props:{ bg:'@c2', radius:999, size:44 } },
  ] }; });
  await p.locator('#iaIn').click(); await p.keyboard.type('post de black friday com botão comprar');
  await p.locator('#iaGo').click(); await p.waitForTimeout(800);
  const r1 = await p.evaluate(() => {
    const t = S.layers.find(l => l.type === 'text' && l.text === 'Black Friday'), o = S.layers.find(l => l.text === '-40% em tudo'), c = S.layers.find(l => l.type === 'cta');
    return { n:S.layers.length, comp:S.brand.comps.title, t:t && { color:t.color, size:t.size, inn:t.in, comp:t.comp }, c2:S.brand.colors[2], c4:S.brand.colors[4],
      o:o && { inn:o.in }, c:c && { text:c.text, bg:c.bg, radius:c.radius, size:c.size, start:c.start },
      bg:S.layers.find(l => l.type === 'bg'), log:document.getElementById('iaLog').innerText, val:document.getElementById('iaIn').value };
  });
  const req = pedidos[pedidos.length - 1];
  confere('pedido vai para o servidor do Mola, sem chave', req && !Object.keys(req.headers).some(k => /key|authorization/i.test(k)), req && Object.keys(req.headers).join(','));
  confere('manda as regras e o estado do arquivo', /DESIGN SYSTEM/.test(req.body.system) && /ESTADO DO ARQUIVO/.test(req.body.contents.at(-1).parts[0].text));
  confere('o estado leva marca e componentes', /"components"/.test(req.body.contents.at(-1).parts[0].text) && /"@c2"/.test(req.body.contents.at(-1).parts[0].text));
  confere('padrão do Título guarda referência à marca', r1.comp && r1.comp.color === '@c2' && r1.comp.size === 120, JSON.stringify(r1.comp));
  confere('título novo já nasce com o padrão novo (ordem: componente antes)', r1.t && r1.t.color === r1.c2 && r1.t.size === 120 && r1.t.inn === 'rise' && r1.t.comp === 'title', JSON.stringify(r1.t));
  confere('preset que não existe é ignorado e avisado', r1.o && r1.o.inn !== 'nao-existe' && /in=/.test(r1.log), r1.o && r1.o.inn);
  confere('botão com texto, cor da marca e tempo pedido', r1.c && r1.c.text === 'Comprar' && r1.c.bg === r1.c2 && r1.c.radius === 999 && r1.c.size === 44 && r1.c.start === 1.4, JSON.stringify(r1.c));
  confere('fundo sólido na cor 4 da marca', r1.bg.mode === 'solid' && r1.bg.c1 === r1.c4);
  confere('3 elementos novos', r1.n === n0 + 3, r1.n - n0);
  confere('resposta aparece na seção e o campo limpa', /Montei o anúncio/.test(r1.log) && r1.val === '');

  // um desfazer volta tudo (padrão do componente junto)
  await p.locator('#stageBox').click({ position:{ x:5, y:5 } }).catch(() => {});
  await p.keyboard.press('Control+z'); await p.waitForTimeout(300);
  const u = await p.evaluate(() => ({ n:S.layers.length, comp:S.brand.comps && S.brand.comps.title, bg:S.layers.find(l => l.type === 'bg').mode }));
  confere('um Ctrl+Z desfaz o pedido inteiro', u.n === n0 && !u.comp && u.bg !== 'solid', JSON.stringify(u));
  await p.keyboard.press('Control+Shift+z'); await p.waitForTimeout(300);
  confere('refazer traz de volta', await p.evaluate(n => S.layers.length === n + 3, n0));

  // 2º pedido (Ctrl + Enter): paleta nova; quem usava a cor antiga é repintado, o padrão continua ligado
  await p.evaluate(() => { window.__plano = { reply:'Paleta nova.', actions:[{ do:'brand', colors:{ '2':'#ff0055', '5':'#00aaff' }, names:{ '5':'Extra' } }] }; });
  await p.locator('#iaIn').click(); await p.keyboard.type('troca o destaque para rosa');
  await p.keyboard.press('Control+Enter'); await p.waitForTimeout(800);
  const r2 = await p.evaluate(() => {
    const t = S.layers.find(l => l.text === 'Black Friday'), c = S.layers.find(l => l.type === 'cta');
    return { c2:S.brand.colors[2], c5:S.brand.colors[5], nm:S.brand.names[5], t:t.color, cbg:c.bg, comp:S.brand.comps.title.color, mk:mkComp('title').color };
  });
  confere('paleta muda e ganha cor nova', r2.c2 === '#ff0055' && r2.c5 === '#00aaff' && r2.nm === 'Extra', JSON.stringify(r2));
  confere('elementos com a cor antiga repintados', r2.t === '#ff0055' && r2.cbg === '#ff0055');
  confere('padrão continua ligado à marca', r2.comp === '@c2' && r2.mk === '#ff0055');
  confere('conversa continua (histórico vai junto)', pedidos.at(-1).body.contents.length === 3, pedidos.at(-1).body.contents.length);

  // erro do servidor: limite do dia, sem citar o modelo
  status = 429;
  await p.locator('#iaIn').fill('mais um'); await p.locator('#iaGo').click(); await p.waitForTimeout(600);
  const lg = await p.locator('#iaLog').innerText();
  confere('limite atingido vira aviso claro', /limite de hoje/.test(lg));
  confere('aviso não cita o modelo', !/gemini|google/i.test(lg));
  status = 200;

  // design system pelo caminho de teste (IA_DEV): componente com apply nos que já existem, e cta sem posição/tempo no padrão
  await p.evaluate(() => { window.IA_DEV = { ask:() => ({ reply:'ok', actions:[{ do:'component', id:'cta', props:{ bg:'@c3', x:.2, start:3 }, apply:true }] }) }; });
  await p.locator('#iaIn').fill('botões na cor de apoio'); await p.locator('#iaGo').click(); await p.waitForTimeout(600);
  const r3 = await p.evaluate(() => ({ comp:S.brand.comps.cta, bg:S.layers.find(l => l.type === 'cta').bg, c3:S.brand.colors[3] }));
  confere('padrão do botão aplicado nos que existem', r3.comp && r3.comp.bg === '@c3' && r3.bg === r3.c3, JSON.stringify(r3));
  confere('posição e tempo não entram no padrão', r3.comp && r3.comp.x == null && r3.comp.start == null);

  // sem IA_URL e aberto direto do computador: avisa para usar o site
  await p.evaluate(() => { delete window.IA_DEV; delete window.IA_URL; });
  await p.locator('#iaIn').fill('teste sem servidor'); await p.locator('#iaGo').click(); await p.waitForTimeout(800);
  confere('aberto direto do computador, explica que precisa do site', /site do Mola/.test(await p.locator('#iaLog').innerText()));

  await p.screenshot({ path:path.resolve(__dirname, 'ia.png') });
  await b.close();
  console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo');
  process.exit(falhas ? 1 : 0);
})();
