/* IA do Mola: o editor (js/ia.js) manda o pedido para cá e esta função fala com o modelo usando a chave guardada na Vercel
   (variável de ambiente GEMINI_API_KEY). A chave nunca vai para o navegador nem para o repositório; quem usa o Mola não precisa de chave.
   Proteções (o endereço é público): só POST, só do próprio site / localhost / arquivo aberto direto (ou IA_ORIGINS), corpo de no máximo
   MAX_BODY, só o formato de conversa que o editor manda, saída limitada e um limite simples por IP (por instância).
   Cota do plano gratuito acabou num modelo: tenta o próximo da lista (cada modelo tem a sua). */
const MODELS = ['gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.1-flash-lite'];
const MAX_BODY = 400000, MAX_SYS = 80000, MAX_TURNS = 14;
const RATE = { n:30, ms:10 * 60 * 1000 }; // pedidos por IP em 10 min
const HITS = new Map();

function originOk(req) {
  const o = req.headers.origin;
  if (!o || o === 'null') return true; // mesma origem sem cabeçalho, ou index.html aberto direto
  try {
    const u = new URL(o);
    if (u.host === req.headers.host) return true;
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname)) return true;
  } catch (e) { return false; }
  return (process.env.IA_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean).includes(o);
}
function limited(ip) {
  const now = Date.now(), a = (HITS.get(ip) || []).filter(t => now - t < RATE.ms);
  if (a.length >= RATE.n) { HITS.set(ip, a); return true; }
  a.push(now); HITS.set(ip, a);
  if (HITS.size > 5000) HITS.clear();
  return false;
}
function cleanTurns(c) {
  if (!Array.isArray(c) || !c.length || c.length > MAX_TURNS) return null;
  const out = [];
  for (const m of c) {
    if (!m || (m.role !== 'user' && m.role !== 'model') || !Array.isArray(m.parts) || !m.parts.length) return null;
    const parts = m.parts.map(p => p && typeof p.text === 'string' ? { text:p.text } : null);
    if (parts.some(p => !p)) return null;
    out.push({ role:m.role, parts });
  }
  return out[out.length - 1].role === 'user' ? out : null;
}
async function ask(model, key, system, contents, json) {
  const body = { systemInstruction:{ parts:[{ text:system }] }, contents,
    generationConfig:{ temperature:.6, maxOutputTokens:8192, ...(json ? { responseMimeType:'application/json' } : {}) } };
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method:'POST', headers:{ 'content-type':'application/json', 'x-goog-api-key':key }, body:JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  return { status:r.status, j };
}

module.exports = async function handler(req, res) {
  const ok = originOk(req), o = req.headers.origin;
  if (ok && o) { res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Vary', 'Origin'); }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(ok ? 204 : 403).end();
  if (req.method !== 'POST') return res.status(405).json({ error:'method' });
  if (!ok) return res.status(403).json({ error:'origin' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error:'off' });
  const ip = String(req.headers['x-forwarded-for'] || (req.socket && req.socket.remoteAddress) || '?').split(',')[0].trim();
  if (limited(ip)) return res.status(429).json({ error:'busy' });

  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
  if (!b || typeof b !== 'object' || JSON.stringify(b).length > MAX_BODY) return res.status(413).json({ error:'big' });
  const system = typeof b.system === 'string' ? b.system.slice(0, MAX_SYS) : '';
  const contents = cleanTurns(b.contents);
  if (!system || !contents) return res.status(400).json({ error:'bad' });

  let last = 'down';
  for (const model of MODELS) {
    let json = true, r;
    try {
      r = await ask(model, key, system, contents, json);
      if (r.status === 400 && /mime/i.test((r.j && r.j.error && r.j.error.message) || '')) { json = false; r = await ask(model, key, system, contents, json); }
    } catch (e) { last = 'down'; continue; }
    if (r.status === 404) { last = 'down'; continue; }      // modelo não existe mais: o próximo
    if (r.status === 429) { last = 'quota'; continue; }     // cota deste modelo acabou: o próximo
    if (r.status === 400 || r.status === 401 || r.status === 403) {
      console.error('IA: o Google recusou', r.status, r.j && r.j.error && r.j.error.message);
      return res.status(502).json({ error:'key' });
    }
    if (r.status >= 500 || !r.j) { last = 'down'; continue; }
    const c = r.j.candidates && r.j.candidates[0];
    const text = ((c && c.content && c.content.parts) || []).filter(p => !p.thought && typeof p.text === 'string').map(p => p.text).join('');
    if (!text) return res.status(200).json({ error:(c && c.finishReason === 'SAFETY') || (r.j.promptFeedback && r.j.promptFeedback.blockReason) ? 'refused' : 'empty' });
    return res.status(200).json({ text });
  }
  return res.status(last === 'quota' ? 429 : 502).json({ error:last });
};
