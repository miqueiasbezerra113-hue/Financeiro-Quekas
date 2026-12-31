/* casal.js — função "Casal": compras do supermercado, tarefas e desejos.
   Não altera nada do app: acrescente UMA linha no fim do <body> do index.html:
   <script src="casal.js"></script>                                              */
(() => {
'use strict';

/* ================= CONFIGURAÇÃO (edite só aqui) ================= */
const CASAL = {
  eu: 'Miqueias',                        // quem usa ESTE app
  parceiro: 'Yasmim',
  urlEu: 'https://script.google.com/macros/s/AKfycbwhOOGp3BTMG2I33Xe6p85v-IWpviRWGh0YDBw9Apk0e24HK3wfmKb0H-OpAh3PFK3a/exec',
  urlParceiro: 'https://script.google.com/macros/s/AKfycbyhJTOypbxGkJ9QyLph5YEZ-ByY642h9sTe7BaGJh6kDUWG0S_idGxSVxWnmyAiQqHQ/exec',
  pinPessoal: '',                      // opcional: deixe vazio para não usar senha
  pinCasal: '',                        // opcional: deixe vazio para não usar senha
  bloqueio: 'app',                   // digital / Face ID: 'casal' = só a tela Casal | 'app' = app inteiro | 'nenhum'
  travarApos: 600                       // segundos fora do app até pedir a biometria de novo
};
/* urlEu = a SUA URL; urlParceiro = a URL dele. */

const CATS = ['Hortifruti', 'Padaria', 'Açougue', 'Laticínios', 'Mercearia', 'Bebidas', 'Limpeza', 'Higiene', 'Outros'];
const NOS = 'Nós';
const CHAVE = 'casal.cache.' + CASAL.eu;
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const brl = v => (v === '' || v == null || isNaN(+v)) ? '' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(+v);
const httpOk = u => /^https?:\/\//i.test(u || '');

let S = { compras: [], tarefas: [], desejos: [] };
try { Object.assign(S, JSON.parse(localStorage.getItem(CHAVE) || '{}')); } catch (_) {}
let aba = 'compras', seg = 'meus', verComprados = false, aberto = false, status = 'sync', msgErro = '', gravando = 0, sincronizando = false, root;
const cache = () => { try { localStorage.setItem(CHAVE, JSON.stringify(S)); } catch (_) {} };

/* ================= Rede ================= */
async function chamar(url, acao, dados, propria) {
  if (!url || url.includes('COLE_AQUI')) throw new Error('URL não configurada');
  const corpo = { acao, dados };
  if (CASAL.pinCasal) corpo.pinCasal = CASAL.pinCasal;
  if (propria && CASAL.pinPessoal) corpo.pinPessoal = CASAL.pinPessoal;   // o PIN pessoal nunca vai para a planilha do parceiro
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(corpo) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.erro);
  return j.dados;
}

// O que o parceiro pode receber: compras (tudo), desejos só se compartilhados; exclusões vão como "lápide" sem conteúdo.
function sombra(tipo, it, ant) {
  if (tipo === 'tarefas') return null;
  if (tipo === 'compras') return it;
  const lapide = { id: it.id, excluido: true, atualizadoEm: it.atualizadoEm, visibilidade: 'casal' };
  if (it.visibilidade === 'casal') return it.excluido ? lapide : it;
  return ant && ant.visibilidade === 'casal' && !ant.excluido ? lapide : null;   // deixou de ser compartilhado
}

// Junta as duas planilhas: vence a alteração mais recente; quem está defasado recebe a versão nova.
function mesclar(tipo, minha, dela) {
  const m = new Map(minha.map(x => [x.id, x])), h = new Map(dela.map(x => [x.id, x]));
  const aMim = [], aEla = [];
  const ids = new Set([...h.keys(), ...minha.filter(x => tipo === 'compras' || x.visibilidade === 'casal').map(x => x.id)]);
  ids.forEach(id => {
    const a = m.get(id), b = h.get(id);
    if (tipo === 'desejos' && a && a.visibilidade !== 'casal') {      // desejo meu que é/voltou a ser privado
      if (b && !b.excluido && a.atualizadoEm >= b.atualizadoEm) aEla.push({ id, excluido: true, atualizadoEm: a.atualizadoEm, visibilidade: 'casal' });
      return;
    }
    if (a && (!b || a.atualizadoEm > b.atualizadoEm)) aEla.push(sombra(tipo, a, null));
    else if (b && (!a || b.atualizadoEm > a.atualizadoEm)) aMim.push(b);
  });
  return { aMim, aEla: aEla.filter(Boolean) };
}

async function sincronizar() {
  if (sincronizando || gravando) return;
  sincronizando = true; setStatus('sync');
  try {
    const [rEu, rEla] = await Promise.allSettled([
      chamar(CASAL.urlEu, 'ler', { escopo: 'tudo' }, true),
      chamar(CASAL.urlParceiro, 'ler', { escopo: 'compartilhado' }, false)]);
    if (gravando) return;
    if (rEu.status !== 'fulfilled') return setStatus('erro', 'Sua planilha: ' + rEu.reason.message);
    const meu = rEu.value;
    if (rEla.status === 'fulfilled') {
      for (const tipo of ['compras', 'desejos']) {
        const { aMim, aEla } = mesclar(tipo, meu[tipo], rEla.value[tipo] || []);
        aMim.forEach(it => { const i = meu[tipo].findIndex(x => x.id === it.id); i >= 0 ? meu[tipo][i] = it : meu[tipo].push(it); });
        if (aMim.length) chamar(CASAL.urlEu, 'salvar', { tipo, itens: aMim }, true).catch(() => {});
        if (aEla.length) chamar(CASAL.urlParceiro, 'salvar', { tipo, itens: aEla }, false).catch(() => {});
      }
    }
    S = meu; cache();
    setStatus(rEla.status === 'fulfilled' ? 'ok' : 'parcial');
  } finally { sincronizando = false; }
}

async function gravar(tipo, item, anterior) {
  item.atualizadoEm = Date.now();
  const i = S[tipo].findIndex(x => x.id === item.id);
  i >= 0 ? S[tipo][i] = item : S[tipo].push(item);
  cache(); render();
  gravando++;
  const envios = [chamar(CASAL.urlEu, 'salvar', { tipo, itens: [item] }, true)];
  const s = sombra(tipo, item, anterior);
  if (s) envios.push(chamar(CASAL.urlParceiro, 'salvar', { tipo, itens: [s] }, false));
  const res = await Promise.allSettled(envios);
  gravando--;
  if (res[0].status !== 'fulfilled') { setStatus('erro', 'Não salvou na sua planilha: ' + res[0].reason.message); toast('Não consegui salvar. Tente de novo.'); }
  else if (res[1] && res[1].status !== 'fulfilled') { setStatus('parcial'); toast(CASAL.parceiro + ' verá isso quando a planilha dela voltar.'); }
  else setStatus('ok');
}

/* ================= Telas ================= */
function setStatus(s, m) { status = s; msgErro = m || ''; render(); }
const prioDot = p => `<i class="cz-p p${p}" title="Prioridade ${['', 'alta', 'média', 'baixa'][p] || ''}"></i>`;
const porPrio = (a, b) => (a.prioridade - b.prioridade) || String(a.nome || a.titulo).localeCompare(String(b.nome || b.titulo), 'pt-BR');
const vontade = x => x.vontadeDe ? ` · 💛 ${x.vontadeDe === 'Os dois' ? 'Os dois ficariam felizes' : esc(x.vontadeDe) + ' ficaria feliz'}` : '';

function htmlCompras() {
  const todos = S.compras.filter(x => !x.excluido), feitos = todos.filter(x => x.comprado), pend = todos.filter(x => !x.comprado).sort(porPrio);
  const g = {}; pend.forEach(x => (g[x.categoria || 'Outros'] = g[x.categoria || 'Outros'] || []).push(x));
  const ordem = [...CATS, ...Object.keys(g).filter(c => !CATS.includes(c))].filter(c => g[c]);
  const linha = x => `<div class="cz-row ${x.comprado ? 'feito' : ''}">
    <button class="cz-ck" data-ck="${x.id}" aria-label="${x.comprado ? 'Desmarcar' : 'Marcar como comprado'}: ${esc(x.nome)}" aria-pressed="${!!x.comprado}"></button>
    <div class="cz-t" data-ed="${x.id}"><b>${esc(x.nome)}</b>${x.quantidade ? `<span class="cz-chip">${esc(x.quantidade)}</span>` : ''}
    <div class="cz-s">${prioDot(x.prioridade)}${x.prioridade === 1 ? 'Alta' : x.prioridade === 3 ? 'Baixa' : 'Média'}${vontade(x)}${x.comprado && x.compradoPor ? ' · comprado por ' + esc(x.compradoPor) : ''}</div></div></div>`;
  const pct = todos.length ? feitos.length / todos.length * 100 : 0;
  return `${todos.length ? `<div class="cz-s">${feitos.length} de ${todos.length} no carrinho</div><div class="cz-bar"><i style="width:${pct}%"></i></div>` : ''}
    ${ordem.map(c => `<div class="cz-gh">${esc(c)}</div><div class="cz-card">${g[c].map(linha).join('')}</div>`).join('')}
    ${!todos.length ? '<div class="cz-vazio">A lista está vazia. Toque em + para adicionar o primeiro item.</div>'
      : !pend.length ? '<div class="cz-vazio">Tudo comprado!</div>' : ''}
    ${feitos.length ? `<div class="cz-acoes"><button class="cz-link" id="czVer">${verComprados ? 'Ocultar' : 'Mostrar'} comprados (${feitos.length})</button>
      <button class="cz-link" id="czLimpar">Limpar comprados</button></div>
      ${verComprados ? `<div class="cz-card">${feitos.sort(porPrio).map(linha).join('')}</div>` : ''}` : ''}`;
}

function htmlTarefas() {
  const todas = S.tarefas.filter(x => !x.excluido), hoje = new Date().toISOString().slice(0, 10);
  const ord = (a, b) => (a.prioridade - b.prioridade) || String(a.prazo || '9').localeCompare(String(b.prazo || '9'));
  const linha = x => `<div class="cz-row ${x.feito ? 'feito' : ''}"><button class="cz-ck" data-ck="${x.id}" aria-pressed="${!!x.feito}" aria-label="Concluir: ${esc(x.titulo)}"></button>
    <div class="cz-t" data-ed="${x.id}"><b>${esc(x.titulo)}</b><div class="cz-s">${prioDot(x.prioridade)}${['', 'Alta', 'Média', 'Baixa'][x.prioridade]}
    ${x.prazo ? ` · <span ${!x.feito && x.prazo < hoje ? 'style="color:var(--sai,#CF3F5A)"' : ''}>${x.prazo.slice(8)}/${x.prazo.slice(5, 7)}</span>` : ''}</div></div></div>`;
  const p = todas.filter(x => !x.feito).sort(ord), f = todas.filter(x => x.feito);
  return `<div class="cz-s">🔒 Só você vê as suas tarefas.</div>
    ${p.length ? `<div class="cz-card">${p.map(linha).join('')}</div>` : '<div class="cz-vazio">Nada pendente. Toque em + para criar uma tarefa.</div>'}
    ${f.length ? `<div class="cz-gh">Concluídas (${f.length})</div><div class="cz-card">${f.map(linha).join('')}</div>` : ''}`;
}

function htmlDesejos() {
  const v = S.desejos.filter(x => !x.excluido);
  const lista = seg === 'meus' ? v.filter(x => x.dono === CASAL.eu) : seg === 'dela' ? v.filter(x => x.dono === CASAL.parceiro && x.visibilidade === 'casal') : v.filter(x => x.dono === NOS);
  const linha = x => { const meu = x.dono !== CASAL.parceiro;
    return `<div class="cz-row ${x.realizado ? 'feito' : ''}">
    ${meu ? `<button class="cz-ck" data-ck="${x.id}" aria-pressed="${!!x.realizado}" aria-label="Realizado: ${esc(x.titulo)}"></button>` : '<span style="width:26px;flex:none">✨</span>'}
    <div class="cz-t" ${meu ? `data-ed="${x.id}"` : ''}><b>${esc(x.titulo)}</b>${x.preco ? `<span class="cz-chip">${brl(x.preco)}</span>` : ''}
    <div class="cz-s">${prioDot(x.prioridade)}${['', 'Quero muito', 'Quero', 'Um dia'][x.prioridade]}${x.visibilidade !== 'casal' ? ' · 🔒 privado' : ''}
    ${httpOk(x.link) ? ` · <a href="${esc(x.link)}" target="_blank" rel="noopener noreferrer">ver link</a>` : ''}</div></div></div>`; };
  const p = lista.filter(x => !x.realizado).sort((a, b) => (a.prioridade - b.prioridade) || a.titulo.localeCompare(b.titulo, 'pt-BR')), f = lista.filter(x => x.realizado);
  const vazio = { meus: 'Você ainda não tem desejos. Toque em + para adicionar.', dela: `${esc(CASAL.parceiro)} ainda não compartilhou desejos.`, nossos: 'Nenhum desejo do casal ainda.' }[seg];
  return `<div class="cz-seg">${[['meus', 'Meus'], ['dela', 'De ' + CASAL.parceiro], ['nossos', 'Nossos']].map(([k, t]) =>
    `<button data-seg="${k}" aria-pressed="${seg === k}">${esc(t)}</button>`).join('')}</div>
    ${p.length ? `<div class="cz-card">${p.map(linha).join('')}</div>` : `<div class="cz-vazio">${vazio}</div>`}
    ${f.length ? `<div class="cz-gh">Realizados (${f.length})</div><div class="cz-card">${f.map(linha).join('')}</div>` : ''}`;
}

function render() {
  if (!aberto) return;
  document.querySelectorAll('.cz-tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.a === aba));
  $('#czMain').innerHTML = { compras: htmlCompras, tarefas: htmlTarefas, desejos: htmlDesejos }[aba]();
  $('#czAdd').textContent = { compras: '+ Item', tarefas: '+ Tarefa', desejos: '+ Desejo' }[aba];
  $('#czDot').className = 'cz-dot ' + status;
  $('#czStatus').textContent = { ok: 'Sincronizado com ' + CASAL.parceiro, sync: 'Sincronizando…',
    parcial: `Sem conexão com a planilha de ${CASAL.parceiro}. O que você fizer é enviado depois.`, erro: msgErro || 'Sem conexão' }[status];
}

/* ================= Formulários ================= */
const opcoes = (o, atual) => Object.entries(o).map(([k, t]) => `<option value="${esc(k)}" ${String(k) === String(atual) ? 'selected' : ''}>${esc(t)}</option>`).join('');
const sel = (nome, rotulo, o, atual) => `<label>${rotulo}<select name="${nome}">${opcoes(o, atual)}</select></label>`;
const inp = (nome, rotulo, extra = '', v = '') => `<label>${rotulo}<input name="${nome}" value="${esc(v)}" ${extra}></label>`;
const PRI = { 1: 'Alta', 2: 'Média', 3: 'Baixa' };

function abrirForm(titulo, corpo, salvar, excluir) {
  const d = $('#czDlg');
  d.innerHTML = `<form class="cz-f"><div class="cz-fh"><h3>${esc(titulo)}</h3><button type="button" class="cz-link" data-x>Cancelar</button></div>${corpo}
    <button class="cz-btn" type="submit">Salvar</button>${excluir ? '<button class="cz-btn cz-del" type="button" data-del>Excluir</button>' : ''}</form>`;
  const f = $('form', d);
  d.showModal();
  $('[data-x]', d).onclick = () => d.close();
  if (excluir) $('[data-del]', d).onclick = () => { if (confirm('Excluir este item?')) { d.close(); excluir(); } };
  f.onsubmit = e => { e.preventDefault(); e.stopPropagation(); const dados = Object.fromEntries(new FormData(f)); d.close(); salvar(dados); };
  const p = f.querySelector('input'); if (p) p.focus();
}
function remover(tipo, x) { const ant = { ...x }; x.excluido = true; gravar(tipo, x, ant); }

function formCompra(x) {
  abrirForm(x ? 'Editar item' : 'Novo item', `
    ${inp('nome', 'Item', 'required maxlength="80"', x?.nome)}
    <div class="cz-2">${inp('quantidade', 'Quantidade', 'maxlength="20" placeholder="2 un, 1 kg"', x?.quantidade)}${sel('prioridade', 'Prioridade', PRI, x?.prioridade || 2)}</div>
    ${sel('categoria', 'Categoria', Object.fromEntries(CATS.map(c => [c, c])), x?.categoria || 'Mercearia')}
    ${sel('vontadeDe', 'Quem ficaria feliz com isso?', { '': 'Ninguém em especial', [CASAL.eu]: CASAL.eu, [CASAL.parceiro]: CASAL.parceiro, 'Os dois': 'Os dois' }, x?.vontadeDe || '')}`,
    d => gravar('compras', { id: x?.id || uid(), nome: d.nome.trim(), quantidade: d.quantidade.trim(), categoria: d.categoria, prioridade: +d.prioridade,
      comprado: x?.comprado || false, compradoPor: x?.compradoPor || '', vontadeDe: d.vontadeDe, criadoPor: x?.criadoPor || CASAL.eu, excluido: false }, x ? { ...x } : null),
    x ? () => remover('compras', x) : null);
}
function formTarefa(x) {
  abrirForm(x ? 'Editar tarefa' : 'Nova tarefa (só sua)', `
    ${inp('titulo', 'Tarefa', 'required maxlength="100"', x?.titulo)}
    <div class="cz-2">${sel('prioridade', 'Prioridade', PRI, x?.prioridade || 2)}${inp('prazo', 'Prazo (opcional)', 'type="date"', x?.prazo)}</div>`,
    d => gravar('tarefas', { id: x?.id || uid(), titulo: d.titulo.trim(), prioridade: +d.prioridade, prazo: d.prazo || '', feito: x?.feito || false, excluido: false }, x ? { ...x } : null),
    x ? () => remover('tarefas', x) : null);
}
function formDesejo(x) {
  abrirForm(x ? 'Editar desejo' : 'Novo desejo', `
    ${inp('titulo', 'O que você quer?', 'required maxlength="100"', x?.titulo)}
    ${sel('dono', 'De quem é?', { [CASAL.eu]: 'Meu', [NOS]: 'Nosso (do casal)' }, x?.dono || CASAL.eu)}
    <div class="cz-2">${inp('preco', 'Preço (opcional)', 'inputmode="decimal" placeholder="0,00"', x?.preco)}${sel('prioridade', 'Vontade', { 1: 'Quero muito', 2: 'Quero', 3: 'Um dia' }, x?.prioridade || 2)}</div>
    ${inp('link', 'Link (opcional)', 'type="url" placeholder="https://"', x?.link)}
    <label class="cz-chk"><input type="checkbox" name="compartilhar" ${!x || x.visibilidade === 'casal' ? 'checked' : ''}> Compartilhar com ${esc(CASAL.parceiro)}</label>
    <div class="cz-s">Desmarque para guardar só para você (ex.: surpresa). Desejos do casal são sempre compartilhados.</div>`,
    d => { const preco = parseFloat(String(d.preco || '').replace(',', '.'));
      gravar('desejos', { id: x?.id || uid(), titulo: d.titulo.trim(), dono: d.dono, visibilidade: d.dono === NOS || d.compartilhar ? 'casal' : 'privado',
        preco: isNaN(preco) ? '' : String(preco), link: d.link || '', prioridade: +d.prioridade, realizado: x?.realizado || false, excluido: false }, x ? { ...x } : null); },
    x ? () => remover('desejos', x) : null);
}

function alternar(tipo, id) {
  const x = S[tipo].find(i => i.id === id); if (!x) return;
  const ant = { ...x };
  if (tipo === 'compras') { x.comprado = !x.comprado; x.compradoPor = x.comprado ? CASAL.eu : ''; }
  else if (tipo === 'tarefas') x.feito = !x.feito;
  else x.realizado = !x.realizado;
  gravar(tipo, x, ant);
}

/* ================= Montagem ================= */
function toast(t) { const el = document.createElement('div'); el.className = 'cz-toast'; el.textContent = t; root.append(el); setTimeout(() => el.remove(), 3500); }

function montar() {
  if (root) return;
  root = document.createElement('div'); root.className = 'cz'; root.hidden = true; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Casal');
  root.innerHTML = `<div class="cz-w">
    <div class="cz-top"><button class="cz-link" id="czVoltar">‹ Voltar</button><h2>Casal</h2><button class="cz-link" id="czSync" aria-label="Sincronizar agora"><i class="cz-dot" id="czDot"></i></button></div>
    <div class="cz-s" id="czStatus" role="status" style="margin-bottom:10px"></div>
    <nav class="cz-tabs"><button data-a="compras">Compras</button><button data-a="tarefas">Tarefas</button><button data-a="desejos">Desejos</button></nav>
    <main id="czMain"></main></div>
    <button class="cz-add" id="czAdd"></button><dialog class="cz-dlg" id="czDlg"></dialog>`;
  document.body.append(root);
  $('#czVoltar').onclick = fechar; $('#czSync').onclick = sincronizar;
  $('#czAdd').onclick = () => ({ compras: formCompra, tarefas: formTarefa, desejos: formDesejo }[aba])();
  root.querySelectorAll('.cz-tabs button').forEach(b => b.onclick = () => { aba = b.dataset.a; render(); });
  $('#czMain').onclick = e => {
    const t = e.target.closest('[data-ck],[data-ed],[data-seg],#czVer,#czLimpar'); if (!t) return;
    if (t.dataset.ck) return alternar(aba, t.dataset.ck);
    if (t.dataset.ed) { const x = S[aba].find(i => i.id === t.dataset.ed); return x && ({ compras: formCompra, tarefas: formTarefa, desejos: formDesejo }[aba])(x); }
    if (t.dataset.seg) { seg = t.dataset.seg; return render(); }
    if (t.id === 'czVer') { verComprados = !verComprados; return render(); }
    if (t.id === 'czLimpar' && confirm('Remover todos os itens comprados da lista?')) S.compras.filter(x => x.comprado && !x.excluido).forEach(x => remover('compras', x));
  };
}
/* ================= Bloqueio com digital / Face ID (WebAuthn) ================= */
// Tranca a tela NESTE aparelho (como o bloqueio de app de banco). Não protege a URL do Apps Script.
const CHAVE_BIO = 'casal.bio.' + CASAL.eu;
let desbloqueado = false, saiuEm = null, travaAberta = null;
const b64 = { de: b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  para: t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)) };
const aleatorio = n => crypto.getRandomValues(new Uint8Array(n));
async function biometriaDisponivel() {
  try { return !!(window.PublicKeyCredential && navigator.credentials && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); }
  catch (_) { return false; }
}
async function criarBio() {
  const c = await navigator.credentials.create({ publicKey: { challenge: aleatorio(32), rp: { name: 'Finanças' }, timeout: 60000,
    user: { id: aleatorio(16), name: CASAL.eu, displayName: CASAL.eu },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' } } });
  localStorage.setItem(CHAVE_BIO, b64.de(c.rawId));
}
async function pedirBio() {
  await navigator.credentials.get({ publicKey: { challenge: aleatorio(32), userVerification: 'required', timeout: 60000,
    allowCredentials: [{ type: 'public-key', id: b64.para(localStorage.getItem(CHAVE_BIO)), transports: ['internal'] }] } });
}

// Resolve true quando liberado. Aparelho sem biometria/tela de bloqueio: libera sem travar.
function liberar() {
  if (CASAL.bloqueio === 'nenhum' || desbloqueado) return Promise.resolve(true);
  if (travaAberta) return travaAberta;
  travaAberta = (async () => {
    if (!(await biometriaDisponivel())) { desbloqueado = true; return true; }
    return new Promise(resolve => {
      const tem = () => !!localStorage.getItem(CHAVE_BIO);
      const el = document.createElement('div'); el.className = 'cz-lock'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Bloqueado');
      el.innerHTML = `<div class="cz-lk"><div style="font-size:44px">🔒</div><h2>Finanças</h2><p id="czBioTxt"></p>
        <button class="cz-btn" id="czBio"></button><div class="cz-s" id="czBioMsg" role="alert"></div>
        <button class="cz-link" id="czBioRecria" hidden>Recriar biometria neste aparelho</button>
        ${CASAL.bloqueio === 'app' ? '' : '<button class="cz-link" id="czBioCancela">Voltar</button>'}</div>`;
      document.body.append(el);
      const txt = () => { $('#czBioTxt', el).textContent = tem() ? 'Use a digital ou o Face ID para entrar.' : 'Ative o desbloqueio com digital ou Face ID neste aparelho.';
        $('#czBio', el).textContent = tem() ? 'Desbloquear' : 'Ativar biometria'; };
      const tentar = async manual => {
        try { if (tem()) await pedirBio(); else await criarBio(); desbloqueado = true; el.remove(); resolve(true); }
        catch (e) { if (manual) { $('#czBioMsg', el).textContent = 'Não foi possível confirmar. Tente de novo.'; $('#czBioRecria', el).hidden = !tem(); txt(); } }
      };
      txt();
      $('#czBio', el).onclick = () => tentar(true);
      $('#czBioRecria', el).onclick = () => { localStorage.removeItem(CHAVE_BIO); txt(); $('#czBioRecria', el).hidden = true; tentar(true); };  // criar também exige biometria
      const c = $('#czBioCancela', el); if (c) c.onclick = () => { el.remove(); resolve(false); };
      if (tem()) tentar(false);                       // tenta sozinho; se o navegador exigir um toque, o botão está aí
    });
  })().finally(() => { travaAberta = null; });
  return travaAberta;
}
// Voltou de outro app depois do tempo limite? Pede de novo.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { saiuEm = Date.now(); return; }
  if (saiuEm && Date.now() - saiuEm > CASAL.travarApos * 1000) desbloqueado = false;
  saiuEm = null;
  if (!desbloqueado && (aberto || CASAL.bloqueio === 'app')) liberar().then(ok => { if (!ok) fechar(); });
});

async function abrir() { if (!(await liberar())) return; montar(); aberto = true; root.hidden = false; document.body.style.overflow = 'hidden'; render(); sincronizar(); }
function fechar() { aberto = false; root.hidden = true; document.body.style.overflow = ''; }

function init() {
  const css = document.createElement('style');
  css.textContent = `.cz,.cz-lock,.cz-entrada-flutuante{--ink:var(--tx);--surf:var(--card);--mut:var(--sub);--line:var(--bd);--ent:var(--ok);--sai:var(--no)}
.cz .cz-tabs{position:static;max-width:none;margin:0 0 12px;padding:0;background:none;border:0}.cz .cz-ck{min-width:26px;min-height:26px}.cz .cz-add,.cz .cz-btn{color:var(--bg)}.cz .cz-del{color:var(--sai)}
.cz{position:fixed;inset:0;z-index:100;background:var(--bg,#EEF2F6);color:var(--ink,#0F172A);overflow:auto;-webkit-overflow-scrolling:touch;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)}
.cz[hidden]{display:none}.cz *{box-sizing:border-box}.cz button,.cz input,.cz select{font:inherit;color:inherit}
.cz-w{max-width:720px;margin:0 auto;padding:14px 16px 120px}.cz-top{display:flex;align-items:center;gap:10px;margin-bottom:6px}.cz-top h2{flex:1;font-size:18px;margin:0;text-align:center}
.cz-link{background:none;border:0;color:var(--mut,#64748B);cursor:pointer;padding:8px;font-size:14px;text-decoration:underline}.cz-top .cz-link{text-decoration:none}
.cz-dot{display:inline-block;width:11px;height:11px;border-radius:99px;background:#999}.cz-dot.ok{background:var(--ent,#16805A)}.cz-dot.parcial,.cz-dot.sync{background:#D99A00}.cz-dot.erro{background:var(--sai,#CF3F5A)}
.cz-s{font-size:13px;color:var(--mut,#64748B)}.cz-tabs,.cz-seg{display:flex;gap:4px;margin-bottom:12px;overflow-x:auto}
.cz-tabs button,.cz-seg button{border:0;background:none;padding:8px 14px;border-radius:99px;font-weight:600;color:var(--mut,#64748B);cursor:pointer;white-space:nowrap}
.cz-tabs button[aria-selected=true],.cz-seg button[aria-pressed=true]{background:var(--ink,#0F172A);color:var(--bg,#EEF2F6)}
.cz-card{background:var(--surf,#fff);border:1px solid var(--line,#DDE4EC);border-radius:14px;padding:2px 14px;margin-bottom:14px}.cz-gh{font-size:13px;font-weight:600;color:var(--mut,#64748B);margin:14px 2px 6px}
.cz-row{display:flex;gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid var(--line,#DDE4EC)}.cz-row:last-child{border:0}
.cz-ck{flex:none;width:26px;height:26px;border-radius:99px;border:2px solid var(--mut,#64748B);background:none;cursor:pointer;display:grid;place-items:center;padding:0}
.cz-row.feito .cz-ck{background:var(--ent,#16805A);border-color:var(--ent,#16805A);color:#fff}.cz-row.feito .cz-ck::after{content:'✓';font-size:14px}.cz-row.feito .cz-t b{text-decoration:line-through;opacity:.55}
.cz-t{flex:1;min-width:0}.cz-t[data-ed]{cursor:pointer}.cz-t b{font-weight:600;overflow-wrap:anywhere}.cz-t .cz-s{margin-top:2px}.cz-t a{color:inherit}
.cz-chip{font-size:12px;background:var(--bg,#EEF2F6);border-radius:99px;padding:1px 8px;margin-left:6px;color:var(--mut,#64748B)}
.cz-p{display:inline-block;width:8px;height:8px;border-radius:99px;margin-right:5px}.p1{background:var(--sai,#CF3F5A)}.p2{background:#D99A00}.p3{background:var(--mut,#64748B)}
.cz-bar{height:8px;border-radius:99px;background:var(--line,#DDE4EC);overflow:hidden;margin:6px 0 4px}.cz-bar i{display:block;height:100%;background:var(--ent,#16805A);transition:width .4s}
.cz-vazio{color:var(--mut,#64748B);text-align:center;padding:28px 8px}.cz-acoes{display:flex;justify-content:space-between}
.cz-add{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(18px + env(safe-area-inset-bottom));border:0;border-radius:99px;padding:14px 28px;font-weight:700;background:var(--ink,#0F172A);color:var(--bg,#EEF2F6);box-shadow:0 8px 24px rgba(0,0,0,.25);cursor:pointer}
.cz-dlg{border:0;border-radius:20px 20px 0 0;padding:0;width:100%;max-width:520px;background:var(--surf,#fff);color:var(--ink,#0F172A);margin:auto auto 0;max-height:92vh;overflow:auto}
@media(min-width:600px){.cz-dlg{border-radius:20px;margin:auto}}.cz-dlg::backdrop{background:rgba(15,23,42,.55)}
.cz-f{display:grid;gap:12px;padding:20px 18px calc(20px + env(safe-area-inset-bottom))}.cz-fh{display:flex;justify-content:space-between;align-items:center}.cz-fh h3{margin:0;font-size:18px}
.cz-f label{display:grid;gap:5px;font-size:13px;color:var(--mut,#64748B);font-weight:500}.cz-2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.cz-f input,.cz-f select{background:var(--bg,#EEF2F6);border:1px solid var(--line,#DDE4EC);border-radius:10px;padding:11px 12px;width:100%;font-size:16px;color:var(--ink,#0F172A)}
.cz-f .cz-chk{display:flex;align-items:center;gap:10px;color:var(--ink,#0F172A)}.cz-f .cz-chk input{width:auto}
.cz-btn{border:0;border-radius:12px;padding:14px;font-weight:600;background:var(--ink,#0F172A);color:var(--bg,#EEF2F6);cursor:pointer}.cz-del{background:none;color:var(--sai,#CF3F5A)}
.cz-toast{position:fixed;left:50%;bottom:90px;transform:translateX(-50%);background:var(--ink,#0F172A);color:var(--bg,#EEF2F6);padding:11px 16px;border-radius:12px;font-weight:500;max-width:90vw;z-index:5}
.cz-lock{position:fixed;inset:0;z-index:300;background:var(--bg,#EEF2F6);color:var(--ink,#0F172A);display:grid;place-items:center;text-align:center;padding:24px}
.cz-lk{max-width:320px;display:grid;gap:12px}.cz-lk h2{margin:0}.cz-lk p{margin:0;color:var(--mut,#64748B)}.cz-lock button{font:inherit}
.cz-entrada-flutuante{position:fixed;right:16px;bottom:90px;z-index:30;border:0;border-radius:99px;padding:12px 18px;font-weight:600;background:var(--ink,#0F172A);color:var(--bg,#EEF2F6)}`;
  document.head.append(css);
  const b = document.createElement('button'); b.type = 'button'; b.id = 'czEntrada'; b.textContent = 'Casal'; b.onclick = abrir;
  const nav = $('nav.tabs');
  if (nav) { b.setAttribute('role', 'tab'); nav.append(b); } else { b.className = 'cz-entrada-flutuante'; document.body.append(b); }
  if (CASAL.bloqueio === 'app') liberar();
  setInterval(() => { if (aberto && !document.hidden) sincronizar(); }, 25000);
  document.addEventListener('visibilitychange', () => { if (aberto && !document.hidden) sincronizar(); });
}
document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();
})();
