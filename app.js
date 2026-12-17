(() => {
'use strict';

const $app = document.getElementById('app');
const LS_KEY = 'aslquiz.v1';
const INTERVALS = { 1: 1, 2: 3, 3: 7, 4: 21, 5: 60 }; // giorni per scatola (Leitner)
const PASS_SCORE = 35;   // soglia di sufficienza su 50 (bando)
const MAX_SCORE = 50;
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

let DATA = null;
let BY_ID = {};
let THEORY = null; // { chapters: [...] }
let NORME = null;  // indice delle norme { norme: [...] }
const NCACHE = {}; // testi delle norme già caricati, per id
let state = loadState();
let S = null;     // sessione di studio
let SIM = null;   // simulazione in corso
let simTimer = null;

/* ---------- utilità ---------- */
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const today = () => { const d = new Date(); return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000); };
const fmt = n => (Math.round(n * 100) / 100).toString().replace('.', ',');
const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };

function defaultState() { return { v: 1, cards: {}, sims: [], read: {}, settings: { simN: 30, simMinutes: 30, penalty: 0 }, hintDismissed: false }; }
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/* mini-markup della teoria: paragrafi, elenchi "- " (anche rientrati), **grassetto** */
function inline(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); }
function md(text) {
  let html = '', para = [], list = [];
  const flushP = () => { if (para.length) { html += '<p>' + inline(para.join(' ')) + '</p>'; para = []; } };
  const flushL = () => { if (list.length) { html += '<ul>' + list.join('') + '</ul>'; list = []; } };
  for (const raw of text.split('\n')) {
    const m = raw.match(/^(\s*)- (.*)$/);
    if (m) { flushP(); list.push(`<li${m[1].length ? ' class="sub"' : ''}>${inline(m[2])}</li>`); }
    else if (!raw.trim()) { flushP(); flushL(); }
    else { flushL(); para.push(raw.trim()); }
  }
  flushP(); flushL();
  return html;
}
function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(LS_KEY));
    if (s && s.v === 1) return Object.assign(defaultState(), s, { settings: Object.assign(defaultState().settings, s.settings || {}) });
  } catch (e) { /* storage non disponibile: si lavora in memoria */ }
  return defaultState();
}
function saveState() { try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) { /* ignora */ } }

function record(id, ok) {
  const c = state.cards[id] || (state.cards[id] = { box: 0, due: 0, ok: 0, ko: 0, last: null });
  if (ok) { c.ok++; c.box = Math.min(5, c.box + 1); c.due = today() + INTERVALS[c.box]; c.last = 'ok'; }
  else { c.ko++; c.box = 1; c.due = today(); c.last = 'ko'; }
  saveState();
}

function topicStats(t) {
  let ok = 0, ko = 0, total = 0, seen = 0;
  for (const q of DATA.questions) {
    if (t && q.t !== t) continue;
    total++;
    const c = state.cards[q.id];
    if (c && (c.ok + c.ko) > 0) { seen++; ok += c.ok; ko += c.ko; }
  }
  return { total, seen, ok, ko, acc: ok + ko ? Math.round(ok * 100 / (ok + ko)) : null };
}
const dueIds = () => DATA.questions.filter(q => { const c = state.cards[q.id]; return c && c.box > 0 && c.due <= today(); }).map(q => q.id);
const newIds = () => DATA.questions.filter(q => !state.cards[q.id] || state.cards[q.id].box === 0).map(q => q.id);
const wrongIds = () => DATA.questions.filter(q => state.cards[q.id] && state.cards[q.id].last === 'ko').map(q => q.id);

function isStandalone() { return window.navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches); }

/* ---------- viste ---------- */
function setView(html) { $app.innerHTML = html; window.scrollTo(0, 0); }

function header(title, sub, back) {
  return `<header class="top">${back ? `<button class="back" data-a="${back}" aria-label="Indietro">‹</button>` : ''}
  <h1>${esc(title)}${sub ? `<span class="sub">${esc(sub)}</span>` : ''}</h1></header>`;
}

function viewHome() {
  stopTimer(); S = null; SIM = null;
  const due = dueIds().length, fresh = newIds().length, wrong = wrongIds().length;
  const all = topicStats(null);
  const hint = (!isStandalone() && !state.hintDismissed) ? `<div class="hint"><button data-a="dismissHint" aria-label="Chiudi">×</button>
    <b>Installa l'app:</b> in Safari tocca <b>Condividi</b> ⬆︎ e poi <b>Aggiungi a Home</b>. Dopo la prima apertura funziona anche offline.</div>` : '';
  setView(`${header('Concorso ASL', 'Assistente Amministrativo')}
  ${hint}
  <div class="card"><h2>I tuoi progressi</h2>
    <div class="muted">${all.seen} di ${all.total} quesiti visti${all.acc !== null ? ` · risposte corrette ${all.acc}%` : ''}</div>
    <div class="topicbar"><i style="width:${all.total ? Math.round(all.seen * 100 / all.total) : 0}%"></i></div></div>
  <button class="btn primary" data-a="startDue" ${due + fresh ? '' : 'disabled'}>Ripasso di oggi
    <small>${due} da ripassare · ${fresh} nuovi disponibili</small></button>
  ${THEORY ? `<button class="btn" data-a="viewTheory">Teoria<small>${THEORY.chapters.length} capitoli · ${THEORY.chapters.filter(c => state.read[c.id]).length} letti</small></button>` : ''}
  ${NORME ? `<button class="btn" data-a="viewNorme">Norme<small>${NORME.norme.length} testi ufficiali, articolo per articolo</small></button>` : ''}
  <button class="btn" data-a="viewTopics">Studia per materia<small>Risposta e spiegazione subito dopo ogni quesito</small></button>
  <button class="btn" data-a="viewSimSetup">Simulazione d'esame<small>Timer, punteggio su 50, soglia 35/50</small></button>
  <button class="btn" data-a="startWrong" ${wrong ? '' : 'disabled'}>Ripassa gli errori<small>${wrong} quesiti sbagliati l'ultima volta</small></button>
  <button class="btn" data-a="viewStats">Statistiche e backup</button>`);
}

function viewTopics() {
  const rows = Object.entries(DATA.topics).map(([k, name]) => {
    const s = topicStats(k);
    return `<button class="btn" data-a="startTopic" data-k="${k}">${esc(name)}
      <small>${s.total} quesiti · ${s.seen} visti${s.acc !== null ? ` · ${s.acc}% corrette` : ''}</small></button>`;
  }).join('');
  setView(`${header('Studia per materia', '', 'home')}
  ${rows}
  <button class="btn primary" data-a="startTopic" data-k="">Tutte le materie<small>${DATA.questions.length} quesiti in ordine casuale</small></button>`);
}

/* ----- teoria ----- */
function viewTheory() {
  const chs = THEORY.chapters, read = chs.filter(c => state.read[c.id]).length;
  const list = chs.map((c, i) => `<button class="btn" data-a="openChap" data-k="${i}">
      ${state.read[c.id] ? '<span class="tick-ok">✓</span> ' : ''}${esc(c.title)}
      <small>${c.t ? esc(DATA.topics[c.t]) + ' · ' : ''}${c.s.length} paragrafi</small></button>`).join('');
  setView(`${header('Teoria', `${read} di ${chs.length} capitoli letti`, 'home')}
  <input id="tsearch" class="search" type="search" placeholder="Cerca nella teoria (es. revoca, DVR, 241)" autocomplete="off">
  <div id="tresults"></div>
  <div id="tlist">${list}</div>`);
  const inp = document.getElementById('tsearch');
  inp.addEventListener('input', () => {
    const q = norm(inp.value.trim());
    const res = document.getElementById('tresults'), lst = document.getElementById('tlist');
    if (q.length < 3) { res.innerHTML = ''; lst.hidden = false; return; }
    const hits = [];
    chs.forEach((c, i) => c.s.forEach((s, j) => {
      const body = norm(s.b), pos = body.indexOf(q);
      if (pos >= 0 || norm(s.h).includes(q)) {
        const plain = s.b.replace(/\*\*/g, '').replace(/\n/g, ' ');
        const p = Math.max(0, pos);
        hits.push(`<button class="btn" data-a="openChap" data-k="${i}" data-s="${j}">${esc(s.h)}
          <small>${esc(c.title)} · …${esc(plain.slice(Math.max(0, p - 40), p + 80))}…</small></button>`);
      }
    }));
    lst.hidden = true;
    res.innerHTML = hits.length ? hits.slice(0, 40).join('') : '<p class="muted">Nessun risultato.</p>';
  });
}

function viewChapter(i, sec) {
  const c = THEORY.chapters[i];
  if (!c) return viewTheory();
  const toc = c.s.map((s, j) => `<a href="#s${j}" data-a="jump" data-k="${j}">${esc(s.h)}</a>`).join('');
  const body = c.s.map((s, j) => `<section class="th" id="s${j}"><h3>${esc(s.h)}</h3>${md(s.b)}</section>`).join('');
  const key = c.key && c.key.length ? `<div class="key"><b>Da ricordare</b><ul>${c.key.map(k => `<li>${inline(k)}</li>`).join('')}</ul></div>` : '';
  const isRead = !!state.read[c.id];
  const next = i + 1 < THEORY.chapters.length;
  setView(`${header(c.title, `Capitolo ${i + 1} di ${THEORY.chapters.length}`, 'viewTheory')}
  ${c.t ? `<span class="topic-tag">${esc(DATA.topics[c.t])}</span>` : ''}
  <nav class="toc">${toc}</nav>
  ${body}${key}
  <button class="btn center ${isRead ? '' : 'primary'}" data-a="markRead" data-k="${i}">${isRead ? '✓ Letto' : 'Segna come letto'}</button>
  ${c.t ? `<button class="btn center" data-a="startTopic" data-k="${c.t}">Allenati: ${esc(DATA.topics[c.t])}</button>` : ''}
  ${next ? `<button class="btn center" data-a="openChap" data-k="${i + 1}">Capitolo successivo ›</button>` : ''}`);
  if (sec !== undefined) { const el = document.getElementById('s' + sec); if (el && el.scrollIntoView) el.scrollIntoView(); }
}

/* ----- norme ----- */
async function loadNorma(id) {
  if (NCACHE[id]) return NCACHE[id];
  const r = await fetch('data/norme/' + id + '.json');
  if (!r.ok) throw new Error(r.status);
  return (NCACHE[id] = await r.json());
}
const artLabel = a => 'Art. ' + a.n;
const normN = s => norm(s).replace(/[\s.\-]+/g, '');  // "21 octies" == "21-octies"
const textHtml = t => t.split(/\n+/).filter(Boolean).map(p => `<p>${esc(p)}</p>`).join('');

function viewNorme() {
  const list = NORME.norme.map(n => `<button class="btn" data-a="openNorma" data-k="${n.id}">${esc(n.short)}
      <small>${esc(n.desc)} · ${n.n} articoli</small></button>`).join('');
  setView(`${header('Norme', 'Testi ufficiali da Normattiva', 'home')}
  <input id="nsearch" class="search" type="search" placeholder="Cerca in tutte le norme (es. silenzio assenso)" autocomplete="off">
  <div id="nresults"></div>
  <div id="nlist">${list}
  <p class="muted">Testo vigente alla data indicata in ogni norma. Per atti con valore legale fa fede la Gazzetta Ufficiale.</p></div>`);
  const inp = document.getElementById('nsearch');
  let timer = null;
  inp.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => searchAll(inp.value), 250); });
}

async function searchAll(raw) {
  const q = norm(raw.trim());
  const res = document.getElementById('nresults'), lst = document.getElementById('nlist');
  if (!res) return;
  if (q.length < 3) { res.innerHTML = ''; lst.hidden = false; return; }
  lst.hidden = true;
  res.innerHTML = '<p class="muted">Ricerca…</p>';
  const hits = [];
  for (const meta of NORME.norme) {
    let doc; try { doc = await loadNorma(meta.id); } catch (e) { continue; }
    doc.art.forEach((a, i) => {
      const body = norm(a.x), pos = body.indexOf(q);
      if (pos >= 0 || norm(a.r || '').includes(q)) {
        const p = Math.max(0, pos);
        hits.push(`<button class="btn" data-a="openArt" data-k="${meta.id}" data-s="${i}">${esc(meta.short)} · ${esc(artLabel(a))}${a.r ? ' – ' + esc(a.r) : ''}
          <small>…${esc(a.x.replace(/\n/g, ' ').slice(Math.max(0, p - 50), p + 90))}…</small></button>`);
      }
    });
  }
  if (norm(document.getElementById('nsearch')?.value || '').trim() !== q) return; // testo cambiato nel frattempo
  res.innerHTML = hits.length ? `<p class="muted">${hits.length} articoli trovati${hits.length > 60 ? ' (primi 60)' : ''}</p>` + hits.slice(0, 60).join('') : '<p class="muted">Nessun risultato.</p>';
}

async function viewNorma(id) {
  const meta = NORME.norme.find(n => n.id === id);
  setView(`${header(meta.short, meta.desc, 'viewNorme')}<p class="loading">Caricamento…</p>`);
  let doc;
  try { doc = await loadNorma(id); } catch (e) { setView(`${header(meta.short, '', 'viewNorme')}<p class="muted">Testo non disponibile offline. Riprova con la connessione attiva.</p>`); return; }
  const rows = () => {
    let html = '', lastCap = null;
    doc.art.forEach((a, i) => {
      if (a.cap && a.cap !== lastCap) { html += `<h3 class="cap">${esc(a.cap)}</h3>`; lastCap = a.cap; }
      html += `<button class="art" data-a="openArt" data-k="${id}" data-s="${i}"><b>${esc(artLabel(a))}</b>${a.r ? `<span>${esc(a.r)}</span>` : ''}</button>`;
    });
    return html;
  };
  setView(`${header(meta.short, meta.title, 'viewNorme')}
  <input id="asearch" class="search" type="search" placeholder="Numero o parola (es. 21-octies, revoca)" autocomplete="off">
  <div id="alist">${rows()}</div>
  <p class="muted">${esc(meta.agg || '')} · <a href="${esc(meta.url)}" target="_blank" rel="noopener">Apri su Normattiva</a></p>`);
  const inp = document.getElementById('asearch');
  inp.addEventListener('input', () => {
    const q = inp.value.trim(), list = document.getElementById('alist');
    if (!q) { list.innerHTML = rows(); return; }
    const qn = normN(q), qt = norm(q);
    const out = doc.art.map((a, i) => ({ a, i })).filter(({ a }) =>
      normN(a.n) === qn || normN(a.n).startsWith(qn) && /^\d/.test(qn) || norm(a.r || '').includes(qt) || (qt.length >= 3 && norm(a.x).includes(qt)));
    list.innerHTML = out.length ? out.map(({ a, i }) => `<button class="art" data-a="openArt" data-k="${id}" data-s="${i}"><b>${esc(artLabel(a))}</b>${a.r ? `<span>${esc(a.r)}</span>` : ''}</button>`).join('') : '<p class="muted">Nessun articolo trovato.</p>';
  });
}

async function viewArt(id, i) {
  const meta = NORME.norme.find(n => n.id === id);
  const doc = await loadNorma(id);
  const a = doc.art[i];
  if (!a) return viewNorma(id);
  setView(`${header(`${meta.short} · ${artLabel(a)}`, a.cap || '', 'openNorma:' + id)}
  ${a.r ? `<div class="rubrica">${esc(a.r)}</div>` : ''}
  <article class="legal">${textHtml(a.x)}</article>
  <div class="bar"><div class="inner">
    <button class="btn center" data-a="openArt" data-k="${id}" data-s="${i - 1}" ${i > 0 ? '' : 'disabled'}>‹ Art. prec.</button>
    <button class="btn center" data-a="openArt" data-k="${id}" data-s="${i + 1}" ${i < doc.art.length - 1 ? '' : 'disabled'}>Art. succ. ›</button>
  </div></div>`);
}

/* ----- studio ----- */
function startSession(kind, title, ids) {
  if (!ids.length) { viewHome(); return; }
  S = { kind, title, ids, i: 0, sel: null, order: null, ok: 0, ko: 0 };
  renderStudy();
}

function renderStudy() {
  if (S.i >= S.ids.length) return renderStudyEnd();
  const q = BY_ID[S.ids[S.i]];
  if (!S.order) S.order = shuffle(q.a.map((_, k) => k));
  const answered = S.sel !== null;
  const opts = S.order.map((k, p) => {
    let cls = '';
    if (answered) cls = k === q.c ? 'correct' : (k === S.sel ? 'wrong' : '');
    return `<button class="opt ${cls}" data-a="pick" data-k="${k}" ${answered ? 'disabled' : ''}><b>${LETTERS[p]}</b><span>${esc(q.a[k])}</span></button>`;
  }).join('');
  const good = answered && S.sel === q.c;
  const fb = answered ? `<div class="feedback ${good ? 'ok' : 'ko'}" id="fb"><strong>${good ? 'Corretto' : 'Sbagliato'}</strong>${esc(q.e || '')}</div>` : '';
  const last = S.i === S.ids.length - 1;
  setView(`${header(S.title, `Quesito ${S.i + 1} di ${S.ids.length}`, 'home')}
  <div class="progress"><i style="width:${Math.round(S.i * 100 / S.ids.length)}%"></i></div>
  <span class="topic-tag">${esc(DATA.topics[q.t] || '')}</span>
  <div class="question">${esc(q.q)}</div>
  ${opts}${fb}
  <div class="bar"><div class="inner"><button class="btn primary center" data-a="next" ${answered ? '' : 'disabled'}>${last ? 'Termina' : 'Avanti'}</button></div></div>`);
  if (answered) { const el = document.getElementById('fb'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }
}

function renderStudyEnd() {
  const tot = S.ok + S.ko;
  setView(`${header('Sessione completata', S.title)}
  <div class="score"><div class="big ${S.ok / Math.max(1, tot) >= 0.7 ? 'pass' : 'fail'}">${S.ok}/${tot}</div>
    <div class="muted">risposte corrette</div></div>
  ${S.ko ? `<button class="btn primary center" data-a="startWrong">Ripassa gli errori</button>` : ''}
  <button class="btn center" data-a="home">Torna alla home</button>`);
}

/* ----- simulazione ----- */
function viewSimSetup() {
  const st = state.settings, max = DATA.questions.length;
  setView(`${header("Simulazione d'esame", '', 'home')}
  <div class="card"><div class="muted">Punteggio finale in cinquantesimi (come la prova del bando), sufficienza a ${PASS_SCORE}/${MAX_SCORE}.
  Il bando non indica la penalità per le risposte errate: scegli tu come simulare.</div></div>
  <label class="field">Numero di quesiti (max ${max})<input id="simN" type="number" inputmode="numeric" min="5" max="${max}" value="${Math.min(st.simN, max)}"></label>
  <label class="field">Tempo (minuti)<input id="simMin" type="number" inputmode="numeric" min="5" max="180" value="${st.simMinutes}"></label>
  <label class="field">Penalità per risposta errata<select id="simPen">
    <option value="0" ${st.penalty === 0 ? 'selected' : ''}>Nessuna (errata = 0)</option>
    <option value="0.25" ${st.penalty === 0.25 ? 'selected' : ''}>−0,25 punti</option>
    <option value="0.33" ${st.penalty === 0.33 ? 'selected' : ''}>−0,33 punti</option>
    <option value="0.5" ${st.penalty === 0.5 ? 'selected' : ''}>−0,5 punti</option></select></label>
  <button class="btn primary center" data-a="startSim">Inizia simulazione</button>`);
}

function startSim() {
  const max = DATA.questions.length;
  const n = Math.max(5, Math.min(max, parseInt(document.getElementById('simN').value, 10) || 30));
  const minutes = Math.max(5, Math.min(180, parseInt(document.getElementById('simMin').value, 10) || 30));
  const penalty = parseFloat(document.getElementById('simPen').value) || 0;
  state.settings = { simN: n, simMinutes: minutes, penalty };
  saveState();
  const ids = shuffle(DATA.questions.map(q => q.id)).slice(0, n);
  SIM = { ids, orders: ids.map(id => shuffle(BY_ID[id].a.map((_, k) => k))), ans: {}, flag: {}, i: 0,
          endAt: Date.now() + minutes * 60000, minutes, penalty, grid: false };
  renderSim();
  stopTimer();
  simTimer = setInterval(tick, 1000);
}

function tick() {
  if (!SIM) { stopTimer(); return; }
  const left = SIM.endAt - Date.now();
  const el = document.getElementById('timer');
  if (el) { el.textContent = mmss(left); el.classList.toggle('warn', left < 60000); }
  if (left <= 0) finishSim(true);
}
function stopTimer() { if (simTimer) { clearInterval(simTimer); simTimer = null; } }

function renderSim() {
  const i = SIM.i, q = BY_ID[SIM.ids[i]], order = SIM.orders[i];
  const opts = order.map((k, p) => `<button class="opt ${SIM.ans[i] === k ? 'sel' : ''}" data-a="simPick" data-k="${k}"><b>${LETTERS[p]}</b><span>${esc(q.a[k])}</span></button>`).join('');
  const answered = Object.keys(SIM.ans).length;
  const grid = SIM.grid ? `<div class="grid">${SIM.ids.map((_, j) =>
    `<button data-a="simGo" data-k="${j}" class="${SIM.ans[j] !== undefined ? 'done' : ''} ${j === i ? 'cur' : ''} ${SIM.flag[j] ? 'flag' : ''}">${j + 1}</button>`).join('')}</div>` : '';
  const last = i === SIM.ids.length - 1;
  setView(`<header class="top"><button class="back" data-a="simQuit" aria-label="Esci">✕</button>
    <h1>Quesito ${i + 1} di ${SIM.ids.length}<span class="sub">${answered} risposte date</span></h1>
    <span class="pill" id="timer">${mmss(SIM.endAt - Date.now())}</span></header>
  <div class="progress"><i style="width:${Math.round(answered * 100 / SIM.ids.length)}%"></i></div>
  <div class="question">${esc(q.q)}</div>
  ${opts}
  <div class="row"><button class="btn center" data-a="simFlag">${SIM.flag[i] ? '⚑ Segnato' : '⚐ Segna'}</button>
    <button class="btn center" data-a="simGrid">${SIM.grid ? 'Nascondi elenco' : 'Elenco quesiti'}</button></div>
  ${grid}
  <div class="bar"><div class="inner">
    <button class="btn center" data-a="simPrev" ${i === 0 ? 'disabled' : ''}>‹ Indietro</button>
    ${last ? `<button class="btn primary center" data-a="simSubmit">Consegna</button>` : `<button class="btn primary center" data-a="simNext">Avanti ›</button>`}
  </div></div>`);
}

function finishSim(timeUp) {
  if (!SIM) return;
  stopTimer();
  const n = SIM.ids.length;
  let correct = 0, wrong = 0;
  const items = SIM.ids.map((id, i) => {
    const q = BY_ID[id], a = SIM.ans[i];
    let st = 'bl';
    if (a !== undefined) { st = a === q.c ? 'ok' : 'ko'; record(id, a === q.c); }
    if (st === 'ok') correct++; else if (st === 'ko') wrong++;
    return { q, a, st };
  });
  const blank = n - correct - wrong;
  const raw = correct - SIM.penalty * wrong;
  const score = Math.max(0, raw) / n * MAX_SCORE;
  const pass = score >= PASS_SCORE;
  state.sims.push({ t: Date.now(), n, correct, wrong, blank, penalty: SIM.penalty, score: Math.round(score * 100) / 100, pass });
  state.sims = state.sims.slice(-30);
  saveState();
  const rev = items.map((it, i) => {
    const mark = it.st === 'ok' ? '<span class="tick-ok">✓</span>' : it.st === 'ko' ? '<span class="tick-ko">✗</span>' : '<span class="tick-bl">–</span>';
    return `<details class="rev"><summary>${mark} ${i + 1}. ${esc(it.q.q)}</summary>
      <p><b>La tua risposta:</b> ${it.a === undefined ? 'nessuna' : esc(it.q.a[it.a])}</p>
      <p><b>Risposta corretta:</b> ${esc(it.q.a[it.q.c])}</p>
      <p class="muted">${esc(it.q.e || '')}</p></details>`;
  }).join('');
  SIM = null;
  setView(`${header('Risultato', timeUp ? 'Tempo scaduto' : 'Simulazione consegnata')}
  <div class="score"><div class="big ${pass ? 'pass' : 'fail'}">${fmt(score)}/${MAX_SCORE}</div>
    <div class="muted">${pass ? 'Sufficienza raggiunta' : 'Sotto la sufficienza'} (soglia ${PASS_SCORE}/${MAX_SCORE})</div></div>
  <div class="stats3"><div><b class="tick-ok">${correct}</b>corrette</div><div><b class="tick-ko">${wrong}</b>errate</div><div><b>${blank}</b>non date</div></div>
  <button class="btn primary center" data-a="home">Torna alla home</button>
  <h2 style="font-size:16px;margin:18px 0 8px">Rivedi i quesiti</h2>${rev}`);
}

/* ----- statistiche ----- */
function viewStats() {
  const rows = Object.entries(DATA.topics).map(([k, name]) => {
    const s = topicStats(k);
    return `<div class="card"><b>${esc(name)}</b><div class="muted">${s.seen}/${s.total} visti${s.acc !== null ? ` · ${s.acc}% corrette` : ''}</div>
      <div class="topicbar"><i style="width:${s.acc || 0}%"></i></div></div>`;
  }).join('');
  const sims = state.sims.slice(-8).reverse().map(s => {
    const d = new Date(s.t);
    return `<div class="card"><b class="${s.pass ? 'tick-ok' : 'tick-ko'}">${fmt(s.score)}/50</b>
      <span class="muted"> · ${d.toLocaleDateString('it-IT')} · ${s.correct}✓ ${s.wrong}✗ ${s.blank} non date (${s.n} quesiti)</span></div>`;
  }).join('') || '<p class="muted">Nessuna simulazione ancora svolta.</p>';
  setView(`${header('Statistiche e backup', '', 'home')}
  ${rows}
  <h2 style="font-size:16px;margin:18px 0 8px">Ultime simulazioni</h2>${sims}
  <h2 style="font-size:16px;margin:18px 0 8px">Backup dei progressi</h2>
  <p class="muted">I progressi sono salvati solo su questo telefono. Se cancelli i dati del sito o disinstalli l'app, vanno persi: ogni tanto esporta un backup.</p>
  <button class="btn" data-a="export">Esporta backup</button>
  <label class="btn" style="cursor:pointer">Importa backup<input id="imp" type="file" accept=".json,application/json" hidden></label>
  <button class="btn danger" data-a="reset">Azzera tutti i progressi</button>`);
  const imp = document.getElementById('imp');
  imp.addEventListener('change', () => {
    const f = imp.files && imp.files[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const s = JSON.parse(r.result);
        if (!s || s.v !== 1 || typeof s.cards !== 'object') throw new Error('formato');
        state = Object.assign(defaultState(), s);
        saveState(); alert('Backup importato.'); viewHome();
      } catch (e) { alert('File di backup non valido.'); }
    };
    r.readAsText(f);
  });
}

function exportBackup() {
  const blob = new Blob([JSON.stringify(state)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'quiz-asl-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ---------- eventi ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled) return;
  let a = el.dataset.a, k = el.dataset.k;
  if (a.startsWith('openNorma:')) { k = a.slice(10); a = 'openNorma'; }
  switch (a) {
    case 'viewNorme': viewNorme(); break;
    case 'openNorma': viewNorma(k); break;
    case 'openArt': viewArt(k, parseInt(el.dataset.s, 10)); break;
    case 'home': viewHome(); break;
    case 'dismissHint': state.hintDismissed = true; saveState(); viewHome(); break;
    case 'viewTopics': viewTopics(); break;
    case 'viewTheory': viewTheory(); break;
    case 'openChap': viewChapter(parseInt(k, 10), el.dataset.s !== undefined ? parseInt(el.dataset.s, 10) : undefined); break;
    case 'jump': { e.preventDefault(); const t = document.getElementById('s' + k); if (t) t.scrollIntoView({ behavior: 'smooth' }); break; }
    case 'markRead': {
      const c = THEORY.chapters[parseInt(k, 10)];
      if (state.read[c.id]) delete state.read[c.id]; else state.read[c.id] = Date.now();
      saveState(); viewChapter(parseInt(k, 10)); break;
    }
    case 'viewStats': viewStats(); break;
    case 'viewSimSetup': viewSimSetup(); break;
    case 'startTopic': {
      const ids = shuffle(DATA.questions.filter(q => !k || q.t === k).map(q => q.id));
      startSession('topic', k ? DATA.topics[k] : 'Tutte le materie', ids); break;
    }
    case 'startDue': {
      const ids = dueIds().concat(shuffle(newIds()).slice(0, 10));
      startSession('due', 'Ripasso di oggi', shuffle(ids)); break;
    }
    case 'startWrong': startSession('wrong', 'Ripasso errori', shuffle(wrongIds())); break;
    case 'pick': {
      if (!S || S.sel !== null) break;
      const q = BY_ID[S.ids[S.i]];
      S.sel = parseInt(k, 10);
      const ok = S.sel === q.c;
      if (ok) S.ok++; else S.ko++;
      record(q.id, ok);
      renderStudy(); break;
    }
    case 'next': if (S) { S.i++; S.sel = null; S.order = null; renderStudy(); } break;
    case 'startSim': startSim(); break;
    case 'simPick': {
      const v = parseInt(k, 10);
      if (SIM.ans[SIM.i] === v) delete SIM.ans[SIM.i]; else SIM.ans[SIM.i] = v;
      renderSim(); break;
    }
    case 'simNext': if (SIM.i < SIM.ids.length - 1) { SIM.i++; renderSim(); } break;
    case 'simPrev': if (SIM.i > 0) { SIM.i--; renderSim(); } break;
    case 'simGo': SIM.i = parseInt(k, 10); renderSim(); break;
    case 'simFlag': SIM.flag[SIM.i] = !SIM.flag[SIM.i]; renderSim(); break;
    case 'simGrid': SIM.grid = !SIM.grid; renderSim(); break;
    case 'simSubmit': {
      const blank = SIM.ids.length - Object.keys(SIM.ans).length;
      if (!blank || confirm(`Hai ${blank} quesiti senza risposta. Consegnare comunque?`)) finishSim(false);
      break;
    }
    case 'simQuit': if (confirm('Uscire dalla simulazione? Il tentativo andrà perso.')) viewHome(); break;
    case 'export': exportBackup(); break;
    case 'reset':
      if (confirm('Azzerare tutti i progressi e le simulazioni? Non si può annullare.')) { state = defaultState(); saveState(); viewHome(); }
      break;
  }
});

/* ---------- avvio ---------- */
async function boot() {
  try {
    const r = await fetch('data/questions.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    DATA = await r.json();
    DATA.questions.forEach(q => { BY_ID[q.id] = q; });
    try {
      const t = await fetch('data/theory.json', { cache: 'no-cache' });
      if (t.ok) THEORY = await t.json();
    } catch (e) { THEORY = null; }
    try {
      const n = await fetch('data/norme/index.json', { cache: 'no-cache' });
      if (n.ok) NORME = await n.json();
    } catch (e) { NORME = null; }
    viewHome();
  } catch (e) {
    $app.innerHTML = `<p class="loading">Impossibile caricare i quesiti.<br>Controlla la connessione e riprova.</p>
      <button class="btn center" onclick="location.reload()">Riprova</button>`;
  }
}
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
boot();
})();
