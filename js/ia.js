/* ============================================================
   IA: pedir em texto (pedido do usuário: "editar e/ou fazer layout a partir de um prompt", de graça pelo Gemini;
   e "a IA tem que trabalhar dentro do design system do projeto e poder criar design systems", que aqui são a marca + os componentes).
   Carregado antes do app.js: só declara; monta a seção "IA" no DOMContentLoaded (h, S, mkComp etc. já existem então).

   A IA não escreve o arquivo: devolve um plano em JSON ({ reply, actions:[…] }) e o Mola executa cada ação com as próprias
   funções (mkComp + addLayer, presetPut, setFormat, setDuration, frameToggle, S.brand.comps…), tudo num passo só de desfazer
   (pushUndo uma vez e, durante as ações, pushUndo/toast mudos). Nada troca o arquivo inteiro: cada ação mexe num elemento.
   Design system: elemento novo nasce do componente (o padrão do projeto); cor e fonte vão como referência à marca ('@c2', '@f0'),
   e no padrão ficam como referência (seguem a marca). "brand" muda paleta/fontes e repinta quem usava a cor/fonte antiga.
   Provedor: Gemini (generateContent, chave do Google AI Studio). A chave e o modelo ficam só neste navegador (localStorage 'mola-ia'),
   nunca no arquivo, no projeto ou no repositório. Teste: window.IA_DEV = { ask(sys, contents) → plano ou texto } no lugar da rede.
   ============================================================ */
const IA = {
  url: m => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`,
  models: [['gemini-3.6-flash', 'Gemini 3.6 Flash'], ['gemini-3.8-flash', 'Gemini 3.8 Flash'], ['gemini-3.5-flash-lite', 'Gemini 3.5 Flash-Lite (mais rápido)'], ['gemini-3.1-flash-lite', 'Gemini 3.1 Flash-Lite']],
  hist: [],   // conversa com o modelo (só nesta aba): [{ role, parts:[{ text }] }]
  log: [],    // o que aparece na seção: [{ q, reply, done, bad, err }]
  busy: null, // AbortController do pedido em andamento
  MAX_ACTS: 80,
};
function iaPref() { try { const o = JSON.parse(localStorage.getItem('mola-ia') || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
function iaSetPref(p) { try { localStorage.setItem('mola-ia', JSON.stringify({ ...iaPref(), ...p })); } catch (e) {} }
const iaModel = () => iaPref().model || IA.models[0][0];

/* ------------ o que a IA pode mudar (e em que faixa) ------------ */
const IA_COMMON = ['opacity', 'x', 'y', 'start', 'end', 'in', 'out', 'idle', 'inDur', 'outDur', 'inSpeed', 'inInt', 'outSpeed', 'outInt', 'idleSpeed', 'idleInt'];
const IA_PROPS = {
  text: ['text', 'font', 'weight', 'size', 'lh', 'ls', 'color', 'align', 'upper', 'italic', 'underline', 'maxW', 'tbg', 'hl', 'hlPadX', 'hlPadY', 'hlRad', 'rot'],
  cta: ['text', 'font', 'weight', 'size', 'ls', 'upper', 'color', 'bg', 'radius', 'padX', 'padY'],
  shape: ['kind', 'size', 'mh', 'radius', 'rot', 'mode', 'c1', 'c2', 'c3', 'c4', 'motion', 'angle', 'fill', 'stroke', 'strokeColor', 'strokeW', 'points', 'inner'],
  image: ['size', 'mh', 'mask', 'radius'],
  logo: ['size'],
  bg: ['mode', 'c1', 'c2', 'c3', 'c4', 'motion', 'angle', 'darken', 'grain'],
};
const IA_NUM = { weight:[100, 900], lh:[.6, 3], ls:[-.2, 1.5], opacity:[0, 1], radius:[0, 999], rot:[-360, 360], maxW:[.1, 1], hlPadX:[0, 2], hlPadY:[0, 2], hlRad:[0, 2],
  padX:[0, 300], padY:[0, 300], motion:[0, 3], angle:[0, 360], darken:[0, 1], grain:[0, 1], strokeW:[0, 200], points:[3, 24], inner:[.1, .95],
  inDur:[.05, 8], outDur:[.05, 8], inSpeed:[.25, 4], outSpeed:[.25, 4], idleSpeed:[.25, 4], inInt:[0, 1], outInt:[0, 1], idleInt:[0, 1] };
const IA_COLS = new Set(['color', 'bg', 'hl', 'strokeColor', 'c1', 'c2', 'c3', 'c4']);
const IA_BOOL = new Set(['upper', 'italic', 'underline', 'tbg', 'fill', 'stroke']);
const IA_ADD = ['title', 'sub', 'kicker', 'big', 'hl', 'impact', 'cta', 'shape', 'logo'];
const IA_COMPS = ['title', 'sub', 'kicker', 'big', 'hl', 'impact', 'cta', 'shape', 'logo', 'image', 'video', 'bg'];

// cor: referência à marca ('@c2', '@c2:80') ou hex. No padrão (comp) fica referência sempre que bate com a marca; na camada, o hex
function iaColor(v, comp) {
  if (typeof v !== 'string') return undefined;
  v = v.trim();
  const m = /^@c(\d+)(?::[0-9a-f]{2})?$/i.exec(v);
  if (m) return +m[1] < S.brand.colors.length ? (comp ? v.toLowerCase() : brandRef(v)) : undefined;
  if (!/^(#|rgb)/i.test(v)) return undefined;
  const c = parseHex(v); if (!c) return undefined;
  return comp ? toBrandRef('color', c) : c;
}
// fonte: '@f0'..'@f2' ou uma família que já está no projeto (as do Google entram antes, em iaApply)
function iaFont(v, comp) {
  if (typeof v !== 'string') return undefined;
  v = v.trim();
  if (/^@f[0-2]$/.test(v)) return comp ? v : brandRef(v);
  const f = allFonts().find(x => x.toLowerCase() === v.toLowerCase()); if (!f) return undefined;
  return comp ? toBrandRef('font', f) : f;
}
// tamanho de texto/botão em px; de forma, imagem e logo a IA fala em px e a camada guarda fração de SU (como o painel)
function iaNum(type, k, n) {
  if (k === 'size') return type === 'text' || type === 'cta' ? clamp(Math.round(n), 8, 900) : +(clamp(n, 8, 8000) / SU).toFixed(4);
  if (k === 'mh') return +(clamp(n, 8, 8000) / SU).toFixed(4);
  if (k === 'x') return +clamp(n, -.5, slides() + .5).toFixed(4);
  if (k === 'y') return +clamp(n, -.5, 1.5).toFixed(4);
  if (k === 'start' || k === 'end') return +clamp(n, 0, S.duration).toFixed(2);
  const r = IA_NUM[k]; return r ? +clamp(n, r[0], r[1]).toFixed(4) : undefined;
}
// filtra e converte as propriedades pedidas para um tipo. comp = vai para o padrão (referências; sem posição nem tempo)
function iaClean(type, props, comp) {
  const out = {}, bad = [];
  if (!props || typeof props !== 'object') return { out, bad };
  const keys = new Set([...(IA_PROPS[type] || []), ...(type === 'bg' ? [] : IA_COMMON)]);
  if (comp) ['x', 'y', 'start', 'end'].forEach(k => keys.delete(k));
  for (const k of Object.keys(props)) {
    const v0 = props[k];
    if (!keys.has(k) || (comp && type === 'logo' && k === 'size')) { bad.push(k); continue; }
    let v;
    if (IA_COLS.has(k)) v = iaColor(v0, comp);
    else if (k === 'font') v = iaFont(v0, comp);
    else if (k === 'text') v = typeof v0 === 'string' || typeof v0 === 'number' ? String(v0).slice(0, 600) : undefined;
    else if (k === 'in' || k === 'out' || k === 'idle') v = presetKeys({ type }, k).includes(v0) ? v0 : undefined;
    else if (k === 'align') v = ['left', 'center', 'right'].includes(v0) ? v0 : undefined;
    else if (k === 'mask') v = ['fit', 'rect', 'circle'].includes(v0) ? v0 : undefined;
    else if (k === 'kind') v = SHAPE_KINDS[v0] && v0 !== 'custom' ? v0 : undefined;
    else if (k === 'mode') v = BG_MODES[v0] && v0 !== 'image' ? v0 : undefined;
    else if (IA_BOOL.has(k)) v = typeof v0 === 'boolean' ? v0 : undefined;
    else if (k === 'end' && v0 === null) v = null;
    else if (typeof v0 === 'number' || (typeof v0 === 'string' && v0.trim() !== '' && Number.isFinite(+v0))) v = iaNum(type, k, +v0);
    if (v === undefined) bad.push(k + '=' + String(JSON.stringify(v0)).slice(0, 40)); else out[k] = v;
  }
  return { out, bad };
}

/* ------------ o estado que vai para a IA ------------ */
function iaLayer(L) {
  const o = { id:L.id, type:L.type, name:L.name };
  if (L.comp) o.comp = L.comp;
  for (const k of ['text', 'font', 'weight', 'size', 'color', 'bg', 'hl', 'tbg', 'align', 'upper', 'in', 'out', 'idle', 'kind', 'mask', 'mode', 'c1', 'c2', 'opacity'])
    if (L[k] != null && L[k] !== '' && !(k === 'opacity' && L[k] === 1)) o[k] = L[k];
  if (typeof o.text === 'string') o.text = o.text.slice(0, 200);
  if (L.type === 'shape' || L.type === 'image' || L.type === 'logo') { o.size = Math.round((+L.size || 0) * SU); if (L.mh) o.mh = Math.round(L.mh * SU); }
  if (L.type !== 'bg') { o.x = +(+L.x || 0).toFixed(3); o.y = +(+L.y || 0).toFixed(3); o.start = L.start; o.end = L.end ?? S.duration; }
  if (L.type === 'image') o.media = L.video ? 'vídeo' : L.src ? 'foto' : 'vazia';
  if (L.grp) o.group = (S.groups && S.groups[L.grp] && S.groups[L.grp].name) || L.grp;
  if (!L.visible) o.hidden = true;
  if (L.locked) o.locked = true;
  return o;
}
function iaContext() {
  const B = S.brand, nm = i => (B.names && B.names[i]) || ROLE_NAMES[i] || `Cor ${i + 1}`;
  const comps = {};
  for (const id of IA_COMPS) comps[id] = { label:COMP_DEF[id].label, type:COMP_DEF[id].type, custom:compCustom(id), props:compRaw(id) };
  return {
    file:{ format:S.format, principal:baseFmt(), w:W(), h:H(), duration:S.duration, still:!!S.still, slides:slides(), margin:S.margin || null, layout:S.flow || null },
    brand:{ colors:B.colors.map((c, i) => ({ ref:'@c' + i, name:nm(i), hex:c })), fonts:B.fonts.map((f, i) => ({ ref:'@f' + i, slot:FONT_SLOTS[i], family:f })), fontsLoaded:allFonts(), hasLogo:!!B.logo },
    components:comps,
    layers:S.layers.filter(l => l.type !== 'audio' && l.type !== 'sfx').map(iaLayer),
    selected:[...(RT.picks || [])],
  };
}
function iaPresets() {
  const lab = (k, t) => ((t === 'text' ? TP : BP)[k] || {}).label || k;
  return ['text', 'cta', 'shape', 'image', 'logo'].map(t => `${t}:\n  in: ${presetKeys({ type:t }, 'in').map(k => k + '=' + lab(k, t)).join(', ')}\n  out: ${presetKeys({ type:t }, 'out').map(k => k + '=' + lab(k, t)).join(', ')}\n  idle: ${presetKeys({ type:t }, 'idle').map(k => k + '=' + (IDLE[k] || k)).join(', ')}`).join('\n');
}
function iaSystem() {
  return `Você é a IA do Mola Studio, um editor de anúncios animados para Instagram e Facebook feito de presets (sem keyframes).
Você não desenha: responde SÓ com um JSON {"reply":"...","actions":[...]} e o editor executa as ações, na ordem, num passo só de desfazer.

DESIGN SYSTEM (regra principal)
- Trabalhe dentro do design system do projeto: a marca (paleta e fontes) e os componentes (o padrão de cada elemento: título, subtítulo, botão…).
- Elemento novo sempre nasce de um componente ("add" com "comp"). No elemento, mude só o que o pedido exige (texto, posição, tempo). Estilo que deve valer sempre = mude o componente ("component").
- Cor: use a referência da paleta ("@c0".."@cN"; "@c2:80" = a cor 2 com opacidade hex 80). Hex solto só se o usuário pedir uma cor que não existe na paleta (melhor ainda: acrescente essa cor à paleta com "brand" e use a referência).
- Fonte: "@f0" Título, "@f1" Texto, "@f2" Impacto. Família pelo nome só se estiver em fontsLoaded ou se for do Google Fonts (o editor carrega).
- Pedido para criar ou mudar o design system, a identidade, a marca ou "os componentes": use "brand" (paleta e fontes) e "component" (o padrão de cada um). Criando do zero: as 5 cores de papel (0 Fundo, 1 Texto, 2 Destaque, 3 Apoio, 4 Profundo) com bom contraste entre Fundo e Texto e entre o botão e o texto dele, as 3 fontes, e o padrão de title, sub, kicker, big, hl, impact, cta, shape e bg coerentes entre si (tamanhos em escala, mesma família de animações).

AÇÕES
{"do":"file","format":"1x1|4x5|3x4|9x16","duration":segundos (0 = imagem estática),"slides":1..10}
{"do":"brand","colors":{"0":"#hex","2":"#hex"},"names":{"0":"Fundo"},"fonts":["Família Título","Família Texto","Família Impacto"]}  (só o que muda; null mantém; índice novo = cor nova no fim; mudar uma cor repinta quem usava a antiga)
{"do":"component","id":"${IA_COMPS.join('|')}","props":{...},"reset":false,"apply":false}  (reset:true volta ao de fábrica antes; apply:true aplica nos que já existem neste arquivo)
{"do":"background","props":{"mode":"mesh|linear|spot|solid","c1":"@c0","c2":"@c3","c3":"@c2","c4":"@c4","motion":0..3,"angle":0..360,"darken":0..1,"grain":0..1}}
{"do":"add","comp":"${IA_ADD.join('|')}","ref":"apelido","text":"...","x":0.5,"y":0.4,"start":segundos,"end":segundos,"props":{...}}
{"do":"edit","target":"id, apelido ou nome","props":{...}}
{"do":"remove","target":"id, apelido ou nome"}
{"do":"layout","on":true,"gap":px,"align":"keep|start|center|end","pin":"start|center|end"}  (layout automático do quadro: empilha em coluna, com espaço igual, dentro da margem)

PROPRIEDADES
- comum: opacity 0..1, x, y, start, end, in, out, idle, inDur, outDur (segundos), inSpeed/outSpeed/idleSpeed 0.25..4, inInt/outInt/idleInt 0..1.
- text: text, font, weight 100..900, size (px), lh, ls (em, -0.1..1), color, align left|center|right, upper, italic, underline, maxW (fração da largura), tbg (fundo atrás do texto, cor em hl), hlPadX/hlPadY/hlRad (em), rot (graus).
- cta (botão): text, font, weight, size (px), ls, upper, color (texto), bg (fundo), radius (px; 999 = pílula), padX, padY (px).
- shape: kind rect|ellipse|triangle|polygon|star|line, size (largura px), mh (altura px), radius, rot, mode mesh|linear|spot|solid, c1..c4, motion, angle, fill, stroke, strokeColor, strokeW, points, inner.
- image e video: size, mh (px), mask fit|rect|circle, radius.  logo: só no "add"/"edit" (size em px).
- bg: veja "background".

COORDENADAS E TEMPO
- O quadro tem w×h px (veja file). x e y são frações do quadro no formato principal (0,0 = canto de cima à esquerda; 0.5,0.5 = centro) e marcam o centro do elemento. No carrossel x vai de 0 a slides (o slide 2 é de 1 a 2).
- Respeite a margem (file.margin, px por lado). Texto, logo e botão encolhem para caber; forma e imagem podem sangrar pela borda.
- Tempo em segundos dentro de file.duration. Elementos novos entram em sequência (0.3 a 0.8 s entre um e outro), cedo o bastante para dar tempo de ler.
- Composição de anúncio: hierarquia clara (título grande, apoio menor, botão embaixo), espaço para respirar, poucas palavras.

PRESETS (chave=nome; use só as chaves da lista do tipo)
${iaPresets()}

RESPOSTA
- "reply": uma ou duas frases curtas em português do Brasil dizendo o que fez. Pedido impossível ou ambíguo demais: explique ou pergunte no reply, com "actions" vazio.
- Mude só o que foi pedido. Não apague elementos que o usuário não pediu para tirar. Não mexa em elementos com locked:true.
- Não invente foto, vídeo nem logo: imagem e vídeo só pelo "component"; logo só se brand.hasLogo.
- Só JSON, nada fora dele.`;
}

/* ------------ executar o plano ------------ */
function iaFind(t, refs) {
  if (t == null) return null;
  t = String(t); const id = refs.get(t) || t;
  return S.layers.find(l => l.id === id) || S.layers.find(l => (l.name || '').toLowerCase() === t.toLowerCase()) || null;
}
function iaSet(L, props, bad) {
  const { out, bad:b } = iaClean(L.type, props);
  b.forEach(x => bad.push(`${L.name}: ${x}`));
  for (const k of Object.keys(out)) {
    if (k === 'in' || k === 'out') presetPut(L, k, out[k], {});
    else if (k !== 'inDur' && k !== 'outDur') L[k] = out[k];
  }
  if (out.inDur != null) L.inDur = out.inDur; // depois do preset, que põe a duração dele
  if (out.outDur != null) L.outDur = out.outDur;
  if (out.text != null && L.runs) delete L.runs; // os trechos com estilo eram do texto de antes
  if ((out.x != null || out.y != null) && L.fpos) delete L.fpos[baseFmt()];
  if (L.end != null && L.end < L.start + .2) L.end = +Math.min(S.duration, L.start + .2).toFixed(2);
  if (out.text != null || out.size != null || out.font != null) RT.layout.clear();
}
function iaAdd(a, refs, bad) {
  const id = a.comp;
  if (!IA_ADD.includes(id)) { bad.push(`não sei adicionar "${id}"`); return null; }
  if (id === 'logo' && !S.brand.logo) { bad.push('logo: a marca ainda não tem logo'); return null; }
  const L = mkComp(id), props = { ...(a.props && typeof a.props === 'object' ? a.props : {}) };
  if (a.text != null) props.text = a.text;
  for (const k of ['x', 'y', 'start', 'end']) if (a[k] !== undefined && props[k] === undefined) props[k] = a[k];
  const { out } = iaClean(L.type, { x:props.x, y:props.y, start:props.start });
  const opts = { noUndo:true };
  if (out.start != null) opts.start = out.start;
  if (out.x != null || out.y != null) { opts.x = out.x ?? L.x ?? .5; opts.y = out.y ?? L.y ?? .5; }
  addLayer(L, opts); // lugar, tempo, slide e frame escolhido como no botão Adicionar
  if (opts.x != null) { L.x = opts.x; L.y = opts.y; delete L.fpos; } // coordenadas do principal
  delete props.x; delete props.y; delete props.start;
  iaSet(L, props, bad);
  if (typeof a.name === 'string' && a.name.trim()) L.name = a.name.trim().slice(0, 40);
  if (a.ref != null) refs.set(String(a.ref), L.id);
  return L;
}
// padrão do componente: grava só o que difere da fábrica (como a janela Componentes)
function iaComp(id, props, reset) {
  const d = COMP_DEF[id], C = compsOf();
  if (reset) delete C[id];
  const { out, bad } = iaClean(d.type, props, true), cur = { ...(C[id] || {}) };
  for (const k of Object.keys(out)) { if (JSON.stringify(d.p[k]) === JSON.stringify(out[k])) delete cur[k]; else cur[k] = out[k]; }
  if (Object.keys(cur).length) C[id] = cur; else delete C[id];
  return bad.map(x => `padrão de ${d.label}: ${x}`);
}
// as camadas que usavam a cor antiga ficam com a nova (o painel da Marca só muda os componentes; aqui "mudar a paleta" repinta o arquivo)
const IA_PAINT = ['color', 'bg', 'hl', 'strokeColor', 'c1', 'c2', 'c3', 'c4', 'drawColor', 'lineColor', 'tintColor'];
function iaSwapColor(old, c) {
  const o = String(old).slice(0, 7).toLowerCase(), nw = c.slice(0, 7);
  const swap = (obj, k) => { if (typeof obj[k] === 'string' && obj[k].slice(0, 7).toLowerCase() === o) obj[k] = withA(nw, colA(obj[k])); };
  for (const L of S.layers) { for (const k of IA_PAINT) swap(L, k); if (L.runs) L.runs.forEach(r => swap(r, 'c')); }
  for (const g of Object.values(S.groups || {})) { swap(g, 'fill'); swap(g, 'strokeColor'); }
}
function iaBrand(a, bad) {
  const B = S.brand; B.names = B.names || [];
  if (a.colors && typeof a.colors === 'object') {
    const ent = Array.isArray(a.colors) ? a.colors.map((c, i) => [i, c]) : Object.entries(a.colors);
    for (const [i0, v] of ent) {
      if (v == null) continue;
      const i = +i0, c = typeof v === 'string' && parseHex(v);
      if (!(i >= 0 && i <= B.colors.length && i < 16) || !c) { bad.push(`cor ${i0}: ${String(v).slice(0, 20)}`); continue; }
      if (i === B.colors.length) B.colors.push(c);
      else { const old = B.colors[i]; B.colors[i] = c; if (old && old !== c) iaSwapColor(old, c); }
    }
  }
  if (a.names && typeof a.names === 'object') for (const [i0, v] of Object.entries(a.names)) if (+i0 >= 0 && +i0 < B.colors.length && typeof v === 'string') B.names[+i0] = v.trim().slice(0, 24);
  if (Array.isArray(a.fonts)) a.fonts.slice(0, 3).forEach((f, i) => {
    if (!f) return;
    const fam = allFonts().find(x => x.toLowerCase() === String(f).trim().toLowerCase());
    if (!fam) { bad.push(`fonte "${f}" não carregou`); return; }
    const old = B.fonts[i]; if (old === fam) return;
    B.fonts[i] = fam; // como o seletor da Marca: troca nas camadas que usavam a antiga
    S.layers.forEach(L => { if ((L.type === 'text' || L.type === 'cta') && L.font === old) L.font = fam; if (L.runs) for (const r of L.runs) if (r.f === old) r.f = fam; });
  });
}
function iaFile(a, bad) {
  if (a.format != null) { if (FORMATS[a.format] && a.format !== 'custom') setFormat(a.format); else bad.push(`formato "${a.format}"`); }
  if (a.slides != null) setSlides(a.slides);
  if (a.duration != null) {
    const v = +a.duration;
    if (v === 0) { if (!S.still) setStill(true); }
    else if (v > 0) { if (S.still) setStill(false); setDuration(v); }
    else bad.push(`duração "${a.duration}"`);
  }
}
function iaLayout(a) {
  if (a.on === false) { if (S.flow) frameToggle(); return; }
  if (!S.flow) frameToggle();
  if (!S.flow) return;
  if (a.gap != null && Number.isFinite(+a.gap)) S.flow.gap = Math.round(clamp(+a.gap, 0, 400));
  if (['keep', 'start', 'center', 'end'].includes(a.align)) S.flow.align = a.align;
  if (['start', 'center', 'end'].includes(a.pin)) S.flow.pin = a.pin;
}
function iaDo(a, refs, done, bad) {
  switch (a.do) {
    case 'file': iaFile(a, bad); done.push('formato e tempo'); break;
    case 'brand': iaBrand(a, bad); done.push('marca'); break;
    case 'component': {
      const id = a.id; if (!IA_COMPS.includes(id)) { bad.push(`componente "${id}" não existe`); break; }
      bad.push(...iaComp(id, a.props, !!a.reset));
      if (a.apply) compApply(S.layers.filter(l => compKindOf(l) === id && !l.locked), id);
      done.push(`padrão de ${COMP_DEF[id].label}`); break;
    }
    case 'background': {
      let bg = S.layers.find(l => l.type === 'bg');
      if (!bg) { bg = mkComp('bg'); S.layers.unshift(bg); }
      iaSet(bg, a.props, bad); done.push('fundo'); break;
    }
    case 'add': { const L = iaAdd(a, refs, bad); if (L) done.push(`+ ${L.name}`); break; }
    case 'edit': {
      const L = iaFind(a.target, refs);
      if (!L) { bad.push(`não achei "${a.target}"`); break; }
      if (L.locked) { bad.push(`${L.name} está bloqueado`); break; }
      iaSet(L, a.props, bad); done.push(`${L.name} mudou`); break;
    }
    case 'remove': {
      const L = iaFind(a.target, refs);
      if (!L || L.type === 'bg') { bad.push(`não achei "${a.target}"`); break; }
      if (L.locked) { bad.push(`${L.name} está bloqueado`); break; }
      RT.picks = new Set([L.id]); RT.selected = L.id; RT.itemPicks = null;
      deleteLayer(L); done.push(`− ${L.name}`); break;
    }
    case 'layout': iaLayout(a); done.push(a.on === false ? 'layout desligado' : 'layout do quadro'); break;
    default: bad.push(`ação desconhecida "${a.do}"`);
  }
}
async function iaApply(plan) {
  const acts = (Array.isArray(plan && plan.actions) ? plan.actions : []).filter(a => a && typeof a === 'object').slice(0, IA.MAX_ACTS);
  const done = [], bad = [];
  if (!acts.length) return { done, bad };
  // fontes que ainda não estão no projeto: carregam do Google antes (sem mexer no arquivo)
  const want = new Set();
  for (const a of acts) {
    const f = a.props && a.props.font; if (typeof f === 'string' && f.trim() && f[0] !== '@') want.add(f.trim());
    if (Array.isArray(a.fonts)) a.fonts.forEach(x => typeof x === 'string' && x.trim() && want.add(x.trim()));
  }
  const have = new Set(allFonts().map(f => f.toLowerCase())), fonts = [];
  for (const f of want) if (!have.has(f.toLowerCase())) { if (await loadGoogleFont(f, true)) fonts.push(f); else bad.push(`fonte "${f}" não existe no Google Fonts`); }
  // ordem: arquivo → marca → componentes → fundo → elementos → layout (o elemento novo já nasce com o padrão novo)
  const ORD = { file:0, brand:1, component:2, background:3, layout:5 };
  const list = acts.map((a, i) => [a, i]).sort((p, q) => (ORD[p[0].do] ?? 4) - (ORD[q[0].do] ?? 4) || p[1] - q[1]).map(p => p[0]);
  pushUndo(); // um passo só: durante as ações o pushUndo e os avisos de quem é chamado ficam mudos
  const pu = window.pushUndo, tt = window.toast, refs = new Map();
  window.pushUndo = () => {}; window.toast = () => {};
  try {
    for (const f of fonts) S.brand.loaded.push({ family:f, src:'google' });
    for (const a of list) { try { iaDo(a, refs, done, bad); } catch (e) { bad.push(`${a.do}: ${e.message}`); console.warn('IA', a, e); } }
  } finally { window.pushUndo = pu; window.toast = tt; }
  RT.layout.clear(); renderAll(); changed({ layers:true, props:true });
  if (fonts.length) ensureFonts();
  return { done, bad };
}

/* ------------ falar com o Gemini ------------ */
function iaErr(st, j) {
  const m = (j && j.error && j.error.message) || '';
  if (st === 400 && /api[ _-]?key/i.test(m)) return 'O Google não aceitou a chave. Confira em ⚙.';
  if (st === 401 || st === 403) return 'O Google não aceitou a chave (sem permissão). Confira em ⚙.';
  if (st === 404) return `O modelo "${iaModel()}" não foi encontrado. Escolha outro em ⚙.`;
  if (st === 429) return 'Limite do plano gratuito atingido agora. Espere um pouco ou troque para um Flash-Lite em ⚙.';
  if (st >= 500) return 'O Gemini está fora do ar ou ocupado. Tente de novo em instantes.';
  return 'Erro do Gemini' + (m ? ': ' + m.slice(0, 200) : ` (${st})`);
}
async function iaCall(sys, contents, key, signal) {
  if (window.IA_DEV) { const r = await window.IA_DEV.ask(sys, contents); return typeof r === 'string' ? r : JSON.stringify(r); }
  let json = true;
  for (let tries = 0; tries < 2; tries++) {
    const body = { systemInstruction:{ parts:[{ text:sys }] }, contents, generationConfig:{ temperature:.6, ...(json ? { responseMimeType:'application/json' } : {}) } };
    let res;
    try { res = await fetch(IA.url(iaModel()), { method:'POST', signal, headers:{ 'content-type':'application/json', 'x-goog-api-key':key }, body:JSON.stringify(body) }); }
    catch (e) { if (e.name === 'AbortError') throw e; throw new Error('Não consegui falar com o Gemini. Confira a internet.'); }
    const j = await res.json().catch(() => null);
    if (!res.ok) {
      if (res.status === 400 && json && /mime/i.test((j && j.error && j.error.message) || '')) { json = false; continue; } // modelo sem saída JSON: pede em texto
      throw new Error(iaErr(res.status, j));
    }
    const c = j && j.candidates && j.candidates[0];
    const txt = ((c && c.content && c.content.parts) || []).filter(p => !p.thought && typeof p.text === 'string').map(p => p.text).join('');
    if (!txt) throw new Error((c && c.finishReason === 'SAFETY') || (j && j.promptFeedback && j.promptFeedback.blockReason) ? 'O Gemini recusou esse pedido.' : 'O Gemini não respondeu nada. Tente de novo.');
    return txt;
  }
  throw new Error('O Gemini não respondeu no formato certo.');
}
function iaParse(t) {
  if (t && typeof t === 'object') return t;
  t = String(t || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(t); } catch (e) {}
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) try { return JSON.parse(t.slice(a, b + 1)); } catch (e) {}
  return null;
}
async function iaAsk() {
  const ta = document.getElementById('iaIn'), q = ta.value.trim();
  if (!q || IA.busy) return;
  const key = iaPref().key;
  if (!key && !window.IA_DEV) { iaSettings(document.getElementById('iaCfg')); toast('Cole a chave do Gemini para começar'); return; }
  const ctrl = new AbortController(); IA.busy = ctrl;
  const entry = { q, reply:'', done:[], bad:[], err:'' }; IA.log.push(entry); if (IA.log.length > 8) IA.log.shift();
  iaRender();
  try {
    const user = 'ESTADO DO ARQUIVO (JSON):\n' + JSON.stringify(iaContext()) + '\n\nPEDIDO:\n' + q;
    const raw = await iaCall(iaSystem(), [...IA.hist, { role:'user', parts:[{ text:user }] }], key, ctrl.signal);
    if (ctrl.signal.aborted) throw Object.assign(new Error(), { name:'AbortError' });
    const plan = iaParse(raw);
    if (!plan || typeof plan !== 'object') throw new Error('A IA respondeu fora do formato. Tente de novo ou escreva de outro jeito.');
    entry.reply = String(plan.reply || '').slice(0, 600);
    const r = await iaApply(plan); entry.done = r.done; entry.bad = r.bad;
    if (r.done.length) toast(entry.reply || 'Pronto', 3600, UNDO_ACT);
    IA.hist.push({ role:'user', parts:[{ text:q }] }, { role:'model', parts:[{ text:JSON.stringify({ reply:entry.reply, actions:(plan.actions || []).slice(0, IA.MAX_ACTS) }) }] });
    if (IA.hist.length > 12) IA.hist.splice(0, IA.hist.length - 12);
    ta.value = '';
  } catch (e) { entry.err = e.name === 'AbortError' ? 'Parado.' : (e.message || String(e)); }
  finally { IA.busy = null; iaRender(); }
}

/* ------------ seção "IA" na coluna da esquerda ------------ */
const IA_GEAR = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M3.6 12.4l1.1-1.1M11.3 4.7l1.1-1.1"/></svg>';
function iaRender() {
  const log = document.getElementById('iaLog'), go = document.getElementById('iaGo'); if (!log) return;
  go.textContent = IA.busy ? 'Parar' : 'Pedir';
  log.innerHTML = '';
  if (!iaPref().key && !window.IA_DEV) log.append(h('p', { class:'hint', text:'Para usar, cole a chave do Gemini em ⚙ (grátis no Google AI Studio).' }));
  for (const e of IA.log) {
    const kids = [h('div', { class:'ia-q', text:e.q })];
    if (e === IA.log[IA.log.length - 1] && IA.busy) kids.push(h('div', { class:'ia-d', text:'Pensando…' }));
    if (e.reply) kids.push(h('div', { class:'ia-a', text:e.reply }));
    if (e.done.length) kids.push(h('div', { class:'ia-d', text:e.done.join(' · ') }));
    if (e.bad.length) kids.push(h('div', { class:'ia-d ia-bad', text:'Não deu: ' + e.bad.slice(0, 6).join(' · ') + (e.bad.length > 6 ? ` e mais ${e.bad.length - 6}` : ''), title:e.bad.join('\n') }));
    if (e.err) kids.push(h('div', { class:'ia-e', text:e.err }));
    log.append(h('div', { class:'ia-it' }, kids));
  }
  if (IA.log.length && !IA.busy) log.append(h('button', { class:'btn small ghost ia-clear', text:'Começar outra conversa', onclick:() => { IA.hist = []; IA.log = []; iaRender(); } }));
  log.scrollTop = log.scrollHeight;
}
function iaSettings(anchor) {
  openPop(anchor, 'IA', () => {
    const p = iaPref();
    const key = h('input', { type:'password', id:'iaKey', value:p.key || '', placeholder:'Cole a chave aqui', autocomplete:'off', spellcheck:'false' });
    key.addEventListener('change', () => { iaSetPref({ key:key.value.trim() }); iaRender(); });
    const sel = h('select', { id:'iaModel' }, IA.models.map(([v, t]) => h('option', { value:v, text:t, selected:v === iaModel() })));
    if (!IA.models.some(m => m[0] === iaModel())) sel.append(h('option', { value:iaModel(), text:iaModel(), selected:true }));
    sel.addEventListener('change', () => iaSetPref({ model:sel.value }));
    return [
      field('Chave do Gemini', key, 'iaKey', true),
      field('Modelo', sel, 'iaModel', true),
      h('p', { class:'hint', text:'Grátis no plano gratuito do Google, com limite por dia. No gratuito o Google pode usar o que você manda para melhorar os produtos dele. A chave fica só neste navegador, fora do arquivo.' }),
      h('button', { class:'btn small', text:'Criar uma chave no Google AI Studio', onclick:() => window.open('https://aistudio.google.com/apikey', '_blank', 'noopener') }),
    ];
  }, { key:'ia' });
}
function iaInit() {
  const box = document.getElementById('iaBox'); if (!box || box._on) return; box._on = true;
  const ta = h('textarea', { id:'iaIn', rows:3, lang:'pt-BR', spellcheck:'true', 'aria-label':'Pedido para a IA',
    placeholder:'Peça em texto. Ex.: post de Black Friday com título, "-40%" em destaque e botão Comprar' });
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); iaAsk(); } });
  const go = h('button', { class:'btn small', id:'iaGo', title:'Pedir (Ctrl + Enter)', text:'Pedir', onclick:() => IA.busy ? IA.busy.abort() : iaAsk() });
  const cfg = h('button', { class:'icon-btn', id:'iaCfg', title:'Chave e modelo da IA', 'aria-label':'Chave e modelo da IA', html:IA_GEAR, onclick:e => iaSettings(e.currentTarget) });
  box.append(ta, h('div', { class:'ia-row' }, [go, cfg]), h('div', { class:'ia-log', id:'iaLog', 'aria-live':'polite' }));
  iaRender();
}
document.addEventListener('DOMContentLoaded', iaInit);
