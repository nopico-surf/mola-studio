// Teste da função do servidor da IA (api/ia.js, Vercel), sem navegador e sem rede: o fetch para o modelo é falso.
// Confere: a chave sai da variável de ambiente e vai só no cabeçalho para o Google; sem chave = 'off'; origem de fora recusada;
// modelo que não existe ou sem cota = tenta o próximo; formato de conversa estranho recusado; limite por IP.
// Rodar: node testes/ia-servidor.js
const path = require('path');
let falhas = 0;
const confere = (nome, ok, info) => { if (!ok) falhas++; console.log((ok ? 'ok   ' : 'FALHA') + ' ' + nome + (info != null ? '  (' + info + ')' : '')); };
const handler = require(path.resolve(__dirname, '..', 'api', 'ia.js'));
let ip = 0;
function call({ method = 'POST', origin = 'https://meu-mola.vercel.app', host = 'meu-mola.vercel.app', body, xff } = {}) {
  return new Promise(res => {
    const out = { status:200, headers:{}, body:null };
    const r = {
      setHeader:(k, v) => { out.headers[k.toLowerCase()] = v; },
      status:s => { out.status = s; return r; },
      json:j => { out.body = j; res(out); return r; },
      end:() => { res(out); return r; },
    };
    handler({ method, headers:{ origin, host, 'x-forwarded-for':xff || '10.0.0.' + (++ip) }, body }, r);
  });
}
const ok = { system:'regras', contents:[{ role:'user', parts:[{ text:'oi' }] }] };
let chamadas = [], roteiro = [];
global.fetch = async (url, o) => {
  chamadas.push({ url, key:o.headers['x-goog-api-key'], body:JSON.parse(o.body) });
  const [st, j] = roteiro.shift() || [200, { candidates:[{ content:{ parts:[{ text:'{"reply":"ok","actions":[]}' }] } }] }];
  return { status:st, json:async () => j };
};
(async () => {
  delete process.env.GEMINI_API_KEY;
  let r = await call({ body:ok });
  confere('sem chave no servidor = "off"', r.status === 503 && r.body.error === 'off');

  process.env.GEMINI_API_KEY = 'chave-do-servidor';
  chamadas = []; r = await call({ body:ok });
  confere('responde com o texto do modelo', r.status === 200 && /"reply":"ok"/.test(r.body.text), JSON.stringify(r.body));
  confere('a chave vai no cabeçalho para o Google, não na URL', chamadas[0].key === 'chave-do-servidor' && !chamadas[0].url.includes('chave'));
  confere('a chave nunca volta para o navegador', !JSON.stringify(r).includes('chave-do-servidor'));
  confere('pede JSON e limita a saída', chamadas[0].body.generationConfig.responseMimeType === 'application/json' && chamadas[0].body.generationConfig.maxOutputTokens > 0);
  confere('libera o próprio site (CORS)', r.headers['access-control-allow-origin'] === 'https://meu-mola.vercel.app');

  r = await call({ body:ok, origin:'https://outro-site.com' });
  confere('outro site é recusado', r.status === 403 && !r.headers['access-control-allow-origin']);
  r = await call({ body:ok, origin:'http://localhost:3000' });
  confere('localhost é aceito', r.status === 200);
  r = await call({ body:ok, origin:'null' });
  confere('index.html aberto direto é aceito', r.status === 200);
  r = await call({ method:'GET' });
  confere('só POST', r.status === 405);

  chamadas = []; roteiro = [[404, { error:{ message:'not found' } }], [429, { error:{ message:'quota' } }]];
  r = await call({ body:ok });
  confere('modelo inexistente e sem cota: tenta o próximo', r.status === 200 && chamadas.length === 3 && new Set(chamadas.map(c => c.url)).size === 3, chamadas.map(c => c.url.split('/models/')[1]).join(' → '));

  roteiro = [[429, {}], [429, {}], [429, {}], [429, {}]];
  r = await call({ body:ok });
  confere('todos sem cota = "quota"', r.status === 429 && r.body.error === 'quota');

  roteiro = [[400, { error:{ message:'API key not valid' } }]];
  r = await call({ body:ok });
  confere('chave recusada pelo Google = "key", sem detalhes', r.status === 502 && r.body.error === 'key' && Object.keys(r.body).length === 1);

  r = await call({ body:{ system:'x', contents:[{ role:'system', parts:[{ text:'oi' }] }] } });
  confere('papel estranho na conversa é recusado', r.status === 400);
  r = await call({ body:{ system:'x', contents:[{ role:'user', parts:[{ inlineData:{ data:'...' } }] }] } });
  confere('só texto (nada de arquivo)', r.status === 400);
  r = await call({ body:{ system:'x'.repeat(10), contents:[{ role:'user', parts:[{ text:'y'.repeat(500000) }] }] } });
  confere('corpo grande demais é recusado', r.status === 413);

  let last;
  for (let i = 0; i < 31; i++) last = await call({ body:ok, xff:'200.1.1.1' });
  confere('limite por IP', last.status === 429 && last.body.error === 'busy');

  console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo');
  process.exit(falhas ? 1 : 0);
})();
