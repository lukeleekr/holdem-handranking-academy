/* 홀덤, 한 수씩 — 입문자 바이블 · app.js */
import { best, cardLabel, parseCards } from './poker.js?v=20261206b';
import { mountHeadsUp } from './heads-up.js?v=20261206b';
import { coloredCards as card, escapeText as esc } from './card-suits.js?v=20261206b';

(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const STORE = 'holdem-bible-v1';
  const THEME_KEY = 'holdem-theme-v2';

  /* ────────────────────────────── 저장 ────────────────────────────── */
  // 테마는 별도 키로 관리합니다. 기존 방문자의 저장값(어두운 테마 포함)과
  // 무관하게 처음에는 파스텔 옐로우 라이트로 열립니다.
  let savedTheme = 'light';
  try { savedTheme = localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'; } catch { savedTheme = 'light'; }
  const defaults = {
    theme: savedTheme, mode: 'read', pos: { read: 0, drill: 0 }, max: { read: 0, drill: 0 },
    bookmarks: [], tilt: {}, last: null, lastView: null
  };
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORE)) || {}; } catch { saved = {}; }
  if (saved && typeof saved === 'object') delete saved.theme;
  const state = Object.assign({}, defaults, saved, {
    pos: Object.assign({}, defaults.pos, saved.pos),
    max: Object.assign({}, defaults.max, saved.max),
    bookmarks: Array.isArray(saved.bookmarks) ? saved.bookmarks : [],
    tilt: saved.tilt || {}
  });
  const save = () => {
    try {
      localStorage.setItem(STORE, JSON.stringify({
        theme: state.theme, mode: state.mode, pos: state.pos, max: state.max,
        bookmarks: state.bookmarks, tilt: state.tilt, last: state.last, lastView: state.lastView
      }));
      localStorage.setItem(THEME_KEY, state.theme === 'dark' ? 'dark' : 'light');
    } catch { /* 저장이 막혀도 읽기는 계속됩니다 */ }
  };

  /* ────────────────────────────── 테마 ────────────────────────────── */
  function applyTheme(theme) {
    const t = theme === 'dark' ? 'dark' : 'light';
    state.theme = t;
    document.documentElement.dataset.theme = t;
    const btn = $('#themeBtn');
    const dark = t === 'dark';
    btn.textContent = dark ? '☀' : '☾';
    btn.setAttribute('aria-pressed', String(dark));
    btn.setAttribute('aria-label', dark ? '라이트 모드로 바꾸기' : '다크 모드로 바꾸기');
    let meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0c1512' : '#FEF9E7');
  }
  applyTheme(state.theme);
  $('#themeBtn').addEventListener('click', () => {
    const now = document.documentElement.dataset.theme;
    applyTheme(now === 'dark' ? 'light' : 'dark');
    save();
  });

  /* ────────────────────────────── 공용 ────────────────────────────── */
  const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
  const comb2 = n => n * (n - 1) / 2;
  const RANKS = 'AKQJT98765432';

  /* ─────────────────────── 169 매트릭스 · 그룹 ─────────────────────── */
  const GROUPS = [
    ['AA', 'KK'], ['QQ', 'AKs'],
    ['AKo', 'AQs', 'AJs', 'KQs', 'JJ', 'TT', 'JTs', 'QJs', 'KJs', 'ATs', 'AQo'],
    ['99', 'T9s', 'KQo', '88', 'QTs', '98s', 'AJo', 'KTs', 'J9s'],
    ['77', '87s', 'Q9s', 'T8s', 'KJo', 'QJo', 'JTo', '76s', '97s', '65s', 'A9s', 'A8s', 'A7s', 'A6s', 'A5s', 'A4s', 'A3s', 'A2s'],
    ['66', 'ATo', '55', '86s', 'KTo', 'QTo', '54s', 'K9s', 'J8s', '75s'],
    ['44', 'J9o', '64s', '53s', '33', '98o', '43s', '22', 'T7s', 'Q8s', 'T9o', 'K8s', 'K7s', 'K6s', 'K5s', 'K4s', 'K3s', 'K2s'],
    ['87o', 'A9o', 'Q9o', '76o', '42s', '32s', '96s', '85s', 'J8o', 'J7s', '65o', '54o', '74s', 'K9o', 'T8o']
  ];
  const GCOLOR = ['#14532d', '#15803d', '#4ade80', '#bef264', '#fde047', '#fdba74', '#fca5a5', '#c4b5fd'];
  const GMAP = {};
  GROUPS.forEach((g, i) => g.forEach(h => { GMAP[h] = i + 1; }));
  const SUPPLEMENT = new Set(['J9s', 'A9s', 'A8s', 'A7s', 'A6s', 'A5s', 'A4s', 'A3s', 'A2s', 'T9o', 'K8s', 'K7s', 'K6s', 'K5s', 'K4s', 'K3s', 'K2s']);
  const gInk = n => (n === 1 || n === 2 ? '#fff' : '#14231c');

  /* ─────────────────────── 레인지 데이터 ─────────────────────── */
  const RANGE_DATA = {
    UTG: {
      name: '언더 더 건', sub: '첫 행동',
      open: '22+ A9s+ A5s A4s KTs+ QTs+ JTs T9s 98s AJo+ KQo',
      call: '', threebet: '',
      read: '가장 먼저 결정하므로 레인지가 제일 좁습니다. 림프 없이 레이즈/폴드로 단순하게. 오픈은 2.5BB.',
      note: '앞에 오픈이 없어 콜·3-bet 범위를 표시하지 않습니다.'
    },
    HJ: {
      name: '하이잭', sub: '두 번째',
      open: '22+ A7s+ A5s A4s KTs+ QTs+ JTs T9s 98s 87s ATo+ KJo+ QJo',
      call: '22-99 A5s A4s KTs KJs QTs QJs JTs T9s 98s 87s AJo KQo',
      threebet: 'TT+ AQs+ AKo',
      read: 'UTG보다 한 단계 넓힙니다. 약한 오프수트 브로드웨이는 여전히 폴드. 앞 오픈에는 타이트하게 콜합니다.',
      note: ''
    },
    CO: {
      name: '컷오프', sub: '스틸의 시작',
      open: '22+ A2s+ K8s+ Q8s+ J8s+ T7s+ 97s+ 86s+ 75s+ 65s 54s A9o+ KTo+ QTo+ JTo',
      call: '22-99 A2s-A9s K9s KTs Q9s QTs J9s JTs T8s T9s 98s 87s 76s 65s AJo KQo',
      threebet: 'TT+ AQs+ AKo',
      read: '버튼 바로 앞. 블라인드 스틸을 시작하는 자리로, 수티드 갭퍼와 낮은 수티드 에이스까지 넓힙니다.',
      note: ''
    },
    BTN: {
      name: '버튼', sub: '포스트플롭 마지막',
      open: '22+ A2s+ K2s+ Q5s+ J6s+ T6s+ 95s+ 85s+ 75s+ 64s+ 54s A7o+ K8o+ Q9o+ J9o+ T9o 98o',
      call: '22-77 A2s-A9s K8s-KTs Q8s-QTs J8s-JTs T8s-T9s 98s 87s 76s 65s ATo AJo KJo QJo',
      threebet: '88+ ATs+ KQs AQo+',
      read: '가장 넓게 열고 가장 작게(2.2~2.5BB) 레이즈합니다. 포스트플롭에서 항상 마지막에 말하므로 약한 핸드도 수익이 납니다.',
      note: ''
    },
    SB: {
      name: '스몰블라인드', sub: '포스트플롭 첫 행동',
      open: '22+ A2s+ K3s+ Q6s+ J7s+ T7s+ 96s+ 85s+ 75s+ 64s+ 54s A5o+ K9o+ Q9o+ J9o+ T9o',
      call: '22-99 A2s-A9s K9s KTs Q9s QTs J9s JTs T8s T9s 98s 87s 76s 65s AJo KQo',
      threebet: 'TT+ AQs+ AKo',
      read: '오픈은 3BB 이상, 또는 3-bet 위주. 포스트플롭에서 먼저 말해야 하므로 플랫 콜은 줄입니다.',
      note: ''
    },
    BB: {
      name: '빅블라인드', sub: '이미 1BB 지불',
      open: '',
      call: '22+ A2s+ K4s+ Q6s+ J7s+ T7s+ 96s+ 86s+ 75s+ 65s+ A4o+ K9o+ Q9o+ J9o+ T9o 98o',
      threebet: 'JJ+ AQs+ AKo KQs',
      read: '가격이 싸서 가장 넓게 디펜드합니다. 오픈 대신 콜과 3-bet으로 나누고, 체크 옵션도 있습니다.',
      note: '빅블라인드는 오픈(RFI) 자리가 아니므로 초록색 범위가 없습니다.'
    }
  };

  function normalizeHand(h) {
    if (h.length === 2) return h[0] + h[1];
    let a = h[0], b = h[1], s = h[2] || '';
    if (RANKS.indexOf(a) > RANKS.indexOf(b)) [a, b] = [b, a];
    return a + b + s;
  }
  function expandRange(spec) {
    const out = new Set();
    if (!spec) return out;
    for (const raw of spec.split(/\s+/)) {
      const token = raw.trim();
      if (!token) continue;
      let m;
      if ((m = token.match(/^([AKQJT98765432])\1\+$/))) {
        const i = RANKS.indexOf(m[1]);
        RANKS.slice(0, i + 1).split('').forEach(r => out.add(r + r));
      } else if ((m = token.match(/^([AKQJT98765432])([AKQJT98765432])([so])\+$/))) {
        const hi = m[1], s = m[3];
        const a = RANKS.indexOf(hi), b = RANKS.indexOf(m[2]);
        for (let k = b; k > a; k--) out.add(normalizeHand(hi + RANKS[k] + s));
      } else if ((m = token.match(/^([AKQJT98765432])\1-([AKQJT98765432])\1$/))) {
        const a = RANKS.indexOf(m[1]), b = RANKS.indexOf(m[2]);
        for (let k = Math.min(a, b); k <= Math.max(a, b); k++) out.add(RANKS[k] + RANKS[k]);
      } else if ((m = token.match(/^([AKQJT98765432])([AKQJT98765432])([so])-([AKQJT98765432])([AKQJT98765432])([so])$/))) {
        const hi = m[1], s = m[3];
        const a = RANKS.indexOf(m[2]), b = RANKS.indexOf(m[5]);
        for (let k = Math.min(a, b); k <= Math.max(a, b); k++) {
          if (k === RANKS.indexOf(hi)) continue;
          out.add(normalizeHand(hi + RANKS[k] + s));
        }
      } else if (/^[AKQJT98765432]{2}[so]?$/.test(token)) {
        out.add(normalizeHand(token));
      }
    }
    return out;
  }
  const combosOf = h => (h.length === 2 ? 6 : h.endsWith('s') ? 4 : 12);

  /* ─────────────────────── 라우팅 ─────────────────────── */
  const views = ['home', 'guide', 'read', 'cheat', 'play'];
  let currentView = 'home';
  let setGameActive;

  // 한 번이라도 읽은 기록이 있으면, 해시 없이 앱을 다시 켰을 때 마지막 위치로 이어 엽니다.
  const hasProgress = () => state.last !== null || state.pos.read > 0 || state.pos.drill > 0;

  function showView(name) {
    currentView = name;
    if (state.lastView !== name) {
      state.lastView = name;
      save();
    }
    views.forEach(v => { const el = $('#view-' + v); if (el) el.hidden = v !== name; });
    document.body.dataset.view = name;
    $$('#tabbar a').forEach(a => {
      const tab = a.dataset.tab;
      const active = tab === name || (name === 'reader' && tab === 'read');
      if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    if (name !== 'read') { $('#pager').hidden = true; }
    else if (book) { $('#pager').hidden = false; }
    setGameActive?.(name === 'play');
    window.scrollTo(0, 0);
  }

  function route() {
    const hash = location.hash.replace(/^#\/?/, '');
    const [view, arg] = hash.split('/');
    if (view === 'play' || (!location.hash && state.lastView === 'play')) {
      showView('play');
      setGameActive ??= mountHeadsUp($('#view-play'));
      return;
    }
    if (view === '' && hasProgress()) {
      // '#', '#/' 또는 해시 없음 = 앱을 새로 연 상태. 마지막 읽던 모드·위치부터.
      showView('read');
      renderPage();
      return;
    }
    if (view === 'guide') {
      showView('guide');
      if (arg) {
        const el = document.getElementById('sec-' + arg);
        if (el) requestAnimationFrame(() => el.scrollIntoView({ block: 'start' }));
      }
      return;
    }
    if (view === 'cheat') { showView('cheat'); return; }
    if (view === 'read') {
      showView('read');
      if (book) {
        if (unitById.has(arg)) {
          const index = unitById.get(arg);
          state.mode = book.units[index].read ? 'read' : 'drill';
          state.pos[state.mode] = list().indexOf(index);
        } else if (arg !== undefined && arg !== '') {
          const n = Number(arg);
          if (Number.isInteger(n) && n >= 0 && n < list().length) state.pos[state.mode] = n;
        }
        renderPage();
      }
      return;
    }
    showView('home');
    renderHome();
  }
  window.addEventListener('hashchange', route);

  /* ────────────────────────────── 도서 데이터 ────────────────────────────── */
  let book = null;
  const sectionName = new Map();
  const unitById = new Map();
  let readList = [];
  let drillList = [];

  const list = () => (state.mode === 'read' ? readList : drillList);
  const unitAt = (i) => book.units[list()[i]];

  function buildIndexes() {
    book.sections.forEach(s => sectionName.set(s.id, s.title));
    readList = []; drillList = [];
    book.units.forEach((u, i) => {
      unitById.set(u.id, i);
      (u.read ? readList : drillList).push(i);
    });
  }

  async function loadBook() {
    const res = await fetch('./data/book-data.json?v=20261207a');
    if (!res.ok) throw new Error('book data ' + res.status);
    book = await res.json();
    buildIndexes();
    const sheet = book.units.find(u => u.mathSheet)?.mathSheet;
    if (sheet) $('#cheatMath').innerHTML = mathSheetHTML(sheet);
    $('#homeReadCount').textContent = readList.length;
    $('#modeRead').textContent = `본편 ${readList.length}`;
    $('#modeDrill').textContent = `연습 ${book.exerciseCount}`;
    renderHome();
    if (location.hash.startsWith('#/read')) {
      route();
    } else if (currentView === 'read') {
      // 해시 없이 이어 읽기로 들어온 경우: 데이터가 준비됐으니 마지막 위치를 그립니다.
      showView('read');
      renderPage();
    }
  }

  /* ────────────────────────────── 홈 ────────────────────────────── */
  function renderHome() {
    if (!book) return;
    const total = readList.length;
    const done = Math.min(total, state.max.read + 1);
    const ratio = total ? done / total : 0;
    $('#homeBar').setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
    $('#homeBar').firstElementChild.style.width = (ratio * 100) + '%';
    $('#homeProgressPill').textContent = Math.round(ratio * 100) + '%';
    if (state.last) {
      const u = book.units.find(x => x.id === state.last);
      $('#homeProgressText').innerHTML = card(u ? `마지막 위치 · ${u.display}` : `본편 ${done} / ${total} 위치`);
      $('#homeResume').textContent = '이어 읽기 ›';
      $('#homeRead').textContent = '이어 읽기';
    } else {
      $('#homeProgressText').textContent = `아직 읽기 기록이 없어요. 본편 ${total}개 위치 · 연습 ${book.exerciseCount}문항.`;
    }
  }

  /* ────────────────────────────── 리더 ────────────────────────────── */
  function goto(i, opts = {}) {
    const len = list().length;
    if (!len) return;
    const n = Math.max(0, Math.min(len - 1, i));
    state.pos[state.mode] = n;
    state.max[state.mode] = Math.max(state.max[state.mode], n);
    const u = unitAt(n);
    state.last = u.id;
    save();
    if (opts.hash !== false) {
      const target = `#/read/${n}`;
      if (location.hash !== target) history.replaceState(null, '', target);
    }
    renderPage();
  }

  function setMode(mode) {
    if (mode === state.mode) return;
    state.mode = mode;
    save();
    $('#modeRead').setAttribute('aria-pressed', String(mode === 'read'));
    $('#modeDrill').setAttribute('aria-pressed', String(mode === 'drill'));
    if (book) goto(state.pos[mode]);
  }

  function mathSheetHTML(sheet) {
    const rows = sheet.rows.map(row => `<tr>
      <th scope="row"><a class="linklike" href="#/read/${esc(row.unit)}">${esc(row.label)}</a></th>
      <td><span>${esc(row.when)}</span><strong>${esc(row.calc)}</strong></td>
    </tr>`).join('');
    return `<table class="data math-sheet"><caption>${esc(sheet.title)}</caption>
      <thead><tr><th scope="col">본문 바로가기</th><th scope="col">언제 · 어떻게 계산하나</th></tr></thead>
      <tbody>${rows}</tbody></table><p class="small sheet-note">${esc(sheet.note)}</p>`;
  }

  function pageHTML(u) {
    const bits = [];
    const secTitle = sectionName.get(u.section) || '';
    bits.push(`<div class="folio"><span class="where">${esc(secTitle)}</span><span class="loc">위치 ${u.pages[0]}${u.pages.length > 1 ? '–' + u.pages[u.pages.length - 1] : ''}</span></div>`);

    if (u.kind === 'cover') {
      bits.push(`<div class="cover-page">
        <div class="cover-cards">
          <div class="playing"><span>A</span><span>${card('♠')}</span><span>A</span></div>
          <div class="playing red"><span>K</span><span>${card('♥')}</span><span>K</span></div>
        </div>
        <h1>${esc(book.title)}</h1>
        <p class="lead">${esc(book.subtitle)}</p>
        <p class="pill gold">${esc(book.edition)}</p>
        <div class="btn-row" style="justify-content:center;margin-top:18px">
          <button class="btn primary" type="button" data-jump="1">1장부터 읽기</button>
          <a class="btn" href="#/guide">실전 가이드</a>
        </div>
      </div>`);
      return bits.join('');
    }

    const chip = [];
    if (u.kind === 'worked' && state.mode === 'read') chip.push('<span class="pill gold">대표 예제</span>');
    else if (u.kind === 'worked') chip.push('<span class="pill felt">연습</span>');
    if (u.label && u.kind === 'worked') chip.push(`<span class="pill">${card(u.label)}</span>`);
    if (u.matrix) chip.push('<span class="pill">169 매트릭스</span>');
    if (u.rankTable) chip.push('<span class="pill">족보표</span>');
    if (u.calculator) chip.push('<span class="pill">확률 계산기</span>');

    bits.push(`<h1>${card(u.display)}</h1>`);
    if (chip.length) bits.push(`<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">${chip.join('')}</div>`);
    if (u.lead) bits.push(`<p class="lead">${card(u.lead)}</p>`);
    if (u.mathSheet) bits.push(mathSheetHTML(u.mathSheet));
    if (state.mode === 'read' && u.kind === 'worked') {
      bits.push(`<p class="small muted" style="margin:-2px 0 14px">연습문제 535문항 가운데 이 유형의 대표 1개만 본편에 넣었습니다. 나머지는 <button type="button" class="linklike" data-mode="drill">연습·드릴</button>에서 풀 수 있습니다.</p>`);
    }

    if (u.paragraphs.length) {
      bits.push('<div class="body">' + u.paragraphs.map(p => `<p>${card(p)}</p>`).join('') + '</div>');
    }

    if (u.example) {
      bits.push(`<aside class="example"><b>${card(u.example.label)}</b><p>${card(u.example.text)}</p></aside>`);
    }

    if (u.table) {
      bits.push('<div class="table-wrap"><table class="data"><thead><tr>' +
        u.table.headers.map(h => `<th scope="col">${card(h)}</th>`).join('') +
        '</tr></thead><tbody>' +
        u.table.rows.map(r => '<tr>' + r.map(c => `<td>${card(c)}</td>`).join('') + '</tr>').join('') +
        '</tbody></table></div>');
    }

    if (u.matrix) bits.push('<div id="readerMatrixFilters" class="matrix-filters" aria-label="암기 그룹 강조"></div><div id="readerMatrix" class="table-wrap"></div><div id="readerMatrixDetail" class="range-read" aria-live="polite"></div>');

    const question = u.selfCheck?.question || u.exercise?.question;
    if (question) {
      const sol = u.selfCheck?.solution.join('\n\n') || u.solution || '';
      bits.push(`<div class="exercise">
        <div class="ex-head">${u.selfCheck ? '직접 계산하기' : '연습 문제'}</div>
        <div class="ex-q">${card(question)}</div>
        <div class="ex-actions"><button class="btn small" type="button" id="revealBtn" aria-expanded="false">정답 보기</button></div>
        <div class="solution" id="solutionBox" hidden>${sol ? `<span class="sol-label">풀이</span>${card(sol)}` : '<span class="muted">이 위치에는 풀이가 따로 없습니다. 앞의 계산 순서를 따라 직접 검산해 보세요.</span>'}</div>
      </div>`);
    }

    if (u.takeaway) {
      bits.push(`<div class="takeaway"><b>정리</b><span>${card(u.takeaway)}</span></div>`);
    }

    if (u.relatedUnits?.length) {
      const links = u.relatedUnits.map(id => {
        const target = book.units[unitById.get(id)];
        return `<li><a class="linklike" href="#/read/${esc(id)}">${card(target.display)} · 위치 ${target.pages[0]}</a></li>`;
      });
      bits.push(`<nav class="reader-related" aria-label="함께 읽기"><h2>함께 읽기</h2><ul>${links.join('')}</ul></nav>`);
    }

    if (u.sharedNotes?.length) {
      bits.push(`<details class="shared-notes"><summary>앞에서 설명한 내용</summary>${u.sharedNotes.map(note => {
        const source = book.units[unitById.get(note.unit)];
        const value = note.field === 'paragraphs' ? source.paragraphs[note.index] : source[note.field];
        return `<p>${card(value)} <button class="linklike" type="button" data-note-unit="${esc(source.id)}">위치 ${source.pages[0]}에서 읽기</button></p>`;
      }).join('')}</details>`);
    }

    if (u.calculator) bits.push('<div id="calcSlot"></div>');

    if (u.terms && u.terms.length) {
      bits.push(`<details class="terms"><summary>이 위치의 용어 ${u.terms.length}</summary><dl>` +
        u.terms.map(t => `<dt>${card(t.term)}</dt><dd>${card(t.definition)}</dd>`).join('') + '</dl></details>');
    }
    if (u.sources && u.sources.length) {
      bits.push(`<details class="sources"><summary>참고 자료 ${u.sources.length}</summary><ul>` +
        u.sources.map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a></li>`).join('') +
        '</ul></details>');
    }
    return bits.join('');
  }

  function renderPage() {
    if (!book) return;
    const arr = list();
    if (!arr.length) return;
    const pos = Math.min(state.pos[state.mode], arr.length - 1);
    const u = arr.length ? book.units[arr[pos]] : null;
    if (u) state.last = u.id;   // 해시로 바로 들어와도 홈의 '마지막 위치'가 실제로 본 위치와 맞게
    const page = $('#bookPage');
    page.innerHTML = pageHTML(u);
    $('#pager').hidden = false;

    const ratio = (pos + 1) / arr.length;
    $('#progressFill').style.width = (ratio * 100) + '%';
    $('#progressLabel').textContent = state.mode === 'read' ? '본편' : '연습';
    $('#progressCount').textContent = `${pos + 1} / ${arr.length}`;
    $('#posTitle').innerHTML = card(u.display);
    $('#posMeta').textContent = `${u.pages[0]}${u.pages.length > 1 ? '–' + u.pages[u.pages.length - 1] : ''}쪽 · ${pos + 1}/${arr.length}`;
    $('#prevBtn').disabled = pos === 0;
    $('#nextBtn').disabled = pos === arr.length - 1;
    $('#bookmarkBtn').setAttribute('aria-pressed', String(state.bookmarks.includes(u.id)));
    $('#bookmarkBtn').textContent = state.bookmarks.includes(u.id) ? '★' : '☆';
    $('#modeRead').setAttribute('aria-pressed', String(state.mode === 'read'));
    $('#modeDrill').setAttribute('aria-pressed', String(state.mode === 'drill'));
    $('#modeHint').textContent = state.mode === 'read'
      ? '본편은 개념과 대표 예제만 이어집니다. 반복 연습은 상단의 ‘연습·드릴’에서.'
      : `연습 모드는 문제와 풀이를 모두 담습니다. 전체 ${book.exerciseCount}문항.`;
    if (window.scrollY > 8) window.scrollTo(0, 0);
    page.querySelectorAll('[data-jump]').forEach(b => b.addEventListener('click', () => goto(Number(b.dataset.jump))));
    page.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
    page.querySelectorAll('[data-note-unit]').forEach(b => b.addEventListener('click', () => {
      const index = unitById.get(b.dataset.noteUnit);
      const mode = book.units[index].read ? 'read' : 'drill';
      setMode(mode);
      goto(list().indexOf(index));
    }));

    const reveal = $('#revealBtn');
    if (reveal) {
      reveal.addEventListener('click', () => {
        const box = $('#solutionBox');
        const open = box.hidden;
        box.hidden = !open;
        reveal.textContent = open ? '정답 숨기기' : '정답 보기';
        reveal.setAttribute('aria-expanded', String(open));
      });
    }
    if (u.calculator) mountCalculator(u.calculator);
    if (u.matrix) mountReaderMatrix('#readerMatrix', '#readerMatrixDetail');
    if (state.mode === 'read') state.max.read = Math.max(state.max.read, pos);
    else state.max.drill = Math.max(state.max.drill, pos);
    save();
    if (currentView === 'home') renderHome();
  }

  $('#prevBtn').addEventListener('click', () => goto(state.pos[state.mode] - 1));
  $('#nextBtn').addEventListener('click', () => goto(state.pos[state.mode] + 1));
  $('#modeRead').addEventListener('click', () => { setMode('read'); goto(state.pos.read); });
  $('#modeDrill').addEventListener('click', () => { setMode('drill'); goto(state.pos.drill); });
  $('#bookmarkBtn').addEventListener('click', () => {
    const u = unitAt(Math.min(state.pos[state.mode], list().length - 1));
    if (!u) return;
    const i = state.bookmarks.indexOf(u.id);
    if (i >= 0) state.bookmarks.splice(i, 1); else state.bookmarks.push(u.id);
    save();
    renderPage();
    if (!$('#drawer').hidden) renderBookmarks();
  });

  /* 키보드 이동 */
  document.addEventListener('keydown', e => {
    if (currentView !== 'read' || !$('#drawer').hidden) return;
    if (/input|textarea|select/i.test(e.target.tagName)) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); goto(state.pos[state.mode] + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); goto(state.pos[state.mode] - 1); }
  });

  /* 스와이프 */
  (() => {
    let x0 = null, y0 = null, t0 = 0;
    const page = $('#bookPage');
    page.addEventListener('touchstart', e => {
      if (e.touches.length !== 1) return;
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now();
    }, { passive: true });
    page.addEventListener('touchend', e => {
      if (x0 == null) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - x0, dy = t.clientY - y0;
      x0 = null;
      if (Date.now() - t0 > 700) return;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) {
        if (dx < 0) goto(state.pos[state.mode] + 1); else goto(state.pos[state.mode] - 1);
      }
    }, { passive: true });
  })();

  /* ────────────────────────────── 목차 · 검색 · 책갈피 ────────────────────────────── */
  function openDrawer() {
    if (!book) return;
    $('#drawer').hidden = false;
    renderToc();
    renderBookmarks();
    $('#searchInput').focus();
    document.body.style.overflow = 'hidden';
  }
  function closeDrawer() {
    $('#drawer').hidden = true;
    document.body.style.overflow = '';
  }
  $('#tocBtn').addEventListener('click', openDrawer);
  $('#drawerClose').addEventListener('click', closeDrawer);
  $('#drawer').addEventListener('click', e => { if (e.target.id === 'drawer') closeDrawer(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#drawer').hidden) closeDrawer(); });

  function renderToc() {
    const toc = $('#toc');
    const arr = list();
    const posIds = new Set();
    const currentUnit = arr.length ? book.units[arr[Math.min(state.pos[state.mode], arr.length - 1)]] : null;
    let html = '';
    book.sections.forEach(sec => {
      // 이 섹션에 현재 모드로 볼 수 있는 위치가 있는지
      const entries = [];
      arr.forEach((ui, ai) => {
        const u = book.units[ui];
        if (u.section !== sec.id) return;
        const prev = entries[entries.length - 1];
        if (prev && prev.series === u.series && prev.section === u.section && prev.end === ai - 1) {
          prev.end = ai; prev.loc = u.pages[0];
        } else {
          entries.push({ series: u.series, section: u.section, start: ai, end: ai, loc: u.pages[0] });
        }
      });
      if (!entries.length) return;
      const open = currentUnit && currentUnit.section === sec.id;
      html += `<details class="toc-sec" ${open ? 'open' : ''}><summary>${card(sec.title)}<span class="cnt">${entries.length}</span></summary><ul>`;
      entries.forEach(en => {
        const active = currentUnit && currentUnit.section === en.section && en.start <= state.pos[state.mode] && state.pos[state.mode] <= en.end;
        html += `<li><button type="button" data-goto="${en.start}" ${active ? 'aria-current="true"' : ''}>${card(en.series)}<span class="loc">${en.loc}</span></button></li>`;
      });
      html += '</ul></details>';
    });
    toc.innerHTML = html;
    toc.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => {
      goto(Number(b.dataset.goto));
      closeDrawer();
    }));
    if (currentUnit) {
      const active = toc.querySelector('[aria-current="true"]');
      if (active) active.scrollIntoView({ block: 'center' });
    }
  }

  function renderBookmarks() {
    const box = $('#bookmarkList');
    if (!state.bookmarks.length) {
      box.innerHTML = '<p class="bookmark-empty">책갈피가 없습니다. 읽는 화면에서 ☆를 누르면 저장됩니다.</p>';
      return;
    }
    box.innerHTML = '<h3 style="margin:6px 0 4px;font-size:.84rem">책갈피</h3>' + state.bookmarks.map(id => {
      const u = book.units.find(x => x.id === id);
      if (!u) return '';
      const inList = list().findIndex(ui => book.units[ui].id === id);
      return `<button class="result-item" type="button" data-bm="${esc(id)}"><b>★ ${card(u.display)}</b><small>${card(sectionName.get(u.section) || '')} · ${u.pages[0]}쪽</small></button>`;
    }).join('');
    box.querySelectorAll('[data-bm]').forEach(b => b.addEventListener('click', () => {
      const id = b.dataset.bm;
      const idx = list().findIndex(ui => book.units[ui].id === id);
      if (idx >= 0) { goto(idx); closeDrawer(); return; }
      const unitIdx = book.units.findIndex(u => u.id === id);
      const mode = book.units[unitIdx].read ? 'read' : 'drill';
      state.mode = mode;
      $('#modeRead').setAttribute('aria-pressed', String(mode === 'read'));
      $('#modeDrill').setAttribute('aria-pressed', String(mode === 'drill'));
      goto(Math.max(0, list().findIndex(ui => book.units[ui].id === id)));
      closeDrawer();
    }));
  }

  function search(q) {
    const query = q.trim().toLowerCase();
    const box = $('#searchResults');
    if (!query) { box.hidden = true; box.innerHTML = ''; return; }
    const hits = [];
    book.units.forEach((u, i) => {
      const sheet = u.mathSheet;
      const hay = [u.display, u.lead, ...u.paragraphs, u.exercise?.question, u.solution, u.example?.text,
        u.selfCheck?.question, sheet?.title, sheet?.note,
        ...(sheet?.rows || []).map(r => [r.label, r.when, r.calc].join(' ')),
        ...u.terms.map(t => t.term + ' ' + t.definition)].join('\n');
      const at = hay.toLowerCase().indexOf(query);
      if (at >= 0) hits.push({ u, i, at, hay });
    });
    box.hidden = false;
    if (!hits.length) {
      box.innerHTML = `<p class="bookmark-empty">‘${esc(q)}’와 맞는 위치가 없습니다.</p>`;
      return;
    }
    const matchQuery = new RegExp('(' + query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'giu');
    box.innerHTML = `<p class="small muted" style="margin:10px 0 4px">${hits.length}개 위치</p>` + hits.slice(0, 50).map(h => {
      const start = Math.max(0, h.at - 40), end = Math.min(h.hay.length, h.at + query.length + 70);
      const snippet = h.hay.slice(start, end).replace(/\s+/g, ' ');
      const mark = snippet.split(matchQuery).map((part, i) => i % 2 ? `<mark>${card(part)}</mark>` : card(part)).join('');
      return `<button class="result-item" type="button" data-hit="${h.i}"><b>${card(h.u.display)}</b><small>${mark}</small></button>`;
    }).join('');
    box.querySelectorAll('[data-hit]').forEach(b => b.addEventListener('click', () => {
      const unitIdx = Number(b.dataset.hit);
      const u = book.units[unitIdx];
      const idx = list().indexOf(unitIdx);
      if (idx >= 0) { goto(idx); closeDrawer(); return; }
      state.mode = u.read ? 'read' : 'drill';
      goto(Math.max(0, list().findIndex(x => x === unitIdx)));
      closeDrawer();
    }));
  }
  $('#searchForm').addEventListener('submit', e => { e.preventDefault(); search($('#searchInput').value); });
  let searchTimer = 0;
  $('#searchInput').addEventListener('input', e => {
    const value = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { if (value.trim().length >= 2) search(value); }, 180);
  });

  /* ────────────────────────────── 포지션 도표 ────────────────────────────── */
  const SEATS = [
    { id: 'UTG', pos: { left: 50, top: 12 }, short: '첫 행동', full: 'Under the Gun', order: '프리플롭 1번' },
    { id: 'HJ', pos: { left: 84, top: 30 }, short: '두 번째', full: 'Hijack', order: '프리플롭 2번' },
    { id: 'CO', pos: { left: 84, top: 68 }, short: '스틸 시작', full: 'Cutoff', order: '프리플롭 3번' },
    { id: 'BTN', pos: { left: 50, top: 88 }, short: '마지막 행동', full: 'Button', order: '프리플롭 4번', hero: true },
    { id: 'SB', pos: { left: 16, top: 68 }, short: '포스트 첫', full: 'Small Blind', order: '프리플롭 5번' },
    { id: 'BB', pos: { left: 16, top: 30 }, short: '1BB 지불', full: 'Big Blind', order: '프리플롭 6번' }
  ];
  function renderSeats() {
    const stage = $('#tableStage');
    SEATS.forEach(s => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'seat' + (s.hero ? ' hero-seat' : '');
      b.style.left = s.pos.left + '%';
      b.style.top = s.pos.top + '%';
      b.setAttribute('aria-pressed', 'false');
      b.innerHTML = `<b>${s.id}</b><small>${s.short}</small>`;
      b.addEventListener('click', () => selectSeat(s.id));
      stage.append(b);
    });
    selectSeat('BTN');
  }
  function selectSeat(id) {
    $$('#tableStage .seat').forEach(b => b.setAttribute('aria-pressed', String(b.querySelector('b').textContent === id)));
    const s = SEATS.find(x => x.id === id);
    const r = RANGE_DATA[id];
    const open = expandRange(r.open);
    const d = $('#seatDetail');
    d.innerHTML = `<div class="card" style="background:var(--paper-2);box-shadow:none">
      <h3>${id} <span class="pill">${esc(s.full)}</span></h3>
      <dl>
        <div><dt>행동 순서</dt><dd>${esc(s.order)} · ${esc(r.sub)}</dd></div>
        <div><dt>오픈 전략</dt><dd>${esc(r.read)}</dd></div>
        <div><dt>오픈 레인지</dt><dd>${r.open ? `${open.size}종 · 전체 조합의 ${pct([...open].reduce((a, h) => a + combosOf(h), 0) / 1326)}` : '없음 (디펜드 자리)'}</dd></div>
      </dl>
      <p class="small" style="margin:10px 0 0"><a href="#/guide/ranges" data-range-open="${id}">이 자리의 169칸 레인지 보기 ›</a></p>
    </div>`;
    d.querySelector('[data-range-open]')?.addEventListener('click', () => {
      state.rangePos = id;
      renderRangeMatrix(id);
    });
    state.rangePos = id;
    if ($('#rmatrix').children.length) renderRangeMatrix(id);
  }

  /* ────────────────────────────── 진행 흐름 ────────────────────────────── */
  const STREETS = [
    { id: 'preflop', name: '프리플롭', cards: 0, actors: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
      detail: '카드를 두 장 받고 SB 1BB, BB 2BB를 의무로 냅니다. UTG부터 시계 방향으로 콜·레이즈·폴드 가운데 고르고, BB까지 한 바퀴 돌아 모두 같은 금액에 맞추면 끝납니다. 아무도 레이즈하지 않으면 BB는 체크 옵션을 갖습니다.' },
    { id: 'flop', name: '플롭', cards: 3, actors: ['SB', 'BB', 'UTG', 'HJ', 'CO', 'BTN'],
      detail: '보드 3장이 한 번에 깔립니다. 포스트플롭은 SB부터 시작해 BB, UTG 순서로 돌고 버튼이 마지막입니다. 앞사람이 체크하면 체크로 넘길 수 있고, 베팅이 나오면 콜·레이즈·폴드로 응답합니다.' },
    { id: 'turn', name: '턴', cards: 4, actors: ['SB', 'BB', 'UTG', 'HJ', 'CO', 'BTN'],
      detail: '보드 4장. 같은 순서로 다시 베팅합니다. 팟이 커졌으니 같은 비율이라도 금액이 커지고, 드로우는 남은 한 장의 가격을 다시 계산해야 합니다.' },
    { id: 'river', name: '리버', cards: 5, actors: ['SB', 'BB', 'UTG', 'HJ', 'CO', 'BTN'],
      detail: '보드 5장. 마지막 베팅 라운드입니다. 남은 플레이어가 카드를 공개하는 쇼다운으로 가고, 같은 최선의 다섯 장이면 팟을 나눕니다.' }
  ];
  let street = 'preflop';

  function renderFlowButtons() {
    const box = $('#flowButtons');
    box.innerHTML = STREETS.map(s => `<button type="button" data-street="${s.id}" aria-pressed="${s.id === street}">${s.name}</button>`).join('');
    box.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { street = b.dataset.street; renderFlow(); }));
  }

  function renderFlow() {
    const lanes = $('#flowLanes');
    const cardsG = $('#flowCards');
    const laneH = 96, gap = 8, top = 40, chipW = 84, chipH = 36;
    let html = '';
    STREETS.forEach((s, i) => {
      const y = top + i * (laneH + gap);
      const on = s.id === street;
      html += `<g class="lane ${on ? 'on' : 'dim'}" data-street="${s.id}">
        <rect class="lane-bg" x="0" y="${y}" width="760" height="${laneH}" rx="14"/>
        <text class="lane-label" x="16" y="${y + 26}">${s.name}</text>
        <text class="lane-sub" x="16" y="${y + 42}">보드 ${s.cards}장</text>`;
      // 미니 카드
      for (let c = 0; c < 5; c++) {
        const filled = c < s.cards;
        html += `<rect x="${16 + c * 13}" y="${y + 52}" width="10" height="15" rx="2" fill="${filled ? '#FFFFFF' : 'none'}" stroke="${filled ? '#C9B98E' : 'rgba(122,113,103,.45)'}" stroke-width="1"/>`;
      }
      s.actors.forEach((a, k) => {
        const x = 118 + k * (chipW + 12);
        const blind = s.id === 'preflop' && (a === 'SB' || a === 'BB');
        html += `<rect class="chip ${blind ? 'bet-chip' : ''}" x="${x}" y="${y + 34}" width="${chipW}" height="${chipH}" rx="10"/>
          <text class="chip-t" x="${x + chipW / 2}" y="${y + 57}" text-anchor="middle">${a}${blind ? (a === 'SB' ? ' 1BB' : ' 2BB') : ''}</text>`;
        if (k < s.actors.length - 1) {
          const x2 = x + chipW + 11;
          html += `<path class="arrow" d="M${x + chipW + 2} ${y + 52} H${x2 - 3}" marker-end="url(#arrowHead)"/>`;
        }
      });
      html += '</g>';
    });
    lanes.innerHTML = `<defs><marker id="arrowHead" markerWidth="7" markerHeight="7" refX="5" refY="3.5" orient="auto"><path d="M0 0 L6 3.5 L0 7 z" fill="rgba(122,113,103,.85)"/></marker></defs>` + html;
    // 카드 흐름 요약
    cardsG.innerHTML = '';
    const cur = STREETS.find(s => s.id === street);
    $('#flowDetail').innerHTML = `<p class="small" style="margin:4px 0 0"><b>${cur.name}</b> — ${esc(cur.detail)}</p>
      <p class="small muted" style="margin:6px 0 0">전체 흐름: 블라인드 → 카드 두 장 → 프리플롭 → 플롭(3장) → 턴(4장) → 리버(5장) → 쇼다운</p>`;
    $$('#flowButtons button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.street === street)));
  }

  /* ────────────────────────────── 레인지 매트릭스 ────────────────────────────── */
  function renderRangeTools() {
    const box = $('#rangeTools');
    box.innerHTML = Object.keys(RANGE_DATA).map(k => `<button type="button" data-pos="${k}" aria-pressed="${k === (state.rangePos || 'BTN')}">${k}</button>`).join('');
    box.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      state.rangePos = b.dataset.pos;
      renderRangeMatrix(b.dataset.pos);
    }));
  }

  function renderRangeMatrix(pos) {
    pos = pos || state.rangePos || 'BTN';
    state.rangePos = pos;
    $$('#rangeTools button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pos === pos)));
    const r = RANGE_DATA[pos];
    const open = expandRange(r.open), call = expandRange(r.call), three = expandRange(r.threebet);
    const grid = $('#rmatrix');
    let html = '';
    for (let i = 0; i < 13; i++) {
      for (let j = 0; j < 13; j++) {
        let h;
        if (i === j) h = RANKS[i] + RANKS[i];
        else if (i < j) h = RANKS[i] + RANKS[j] + 's';
        else h = RANKS[j] + RANKS[i] + 'o';
        const cls = open.has(h) ? 'in-open' : call.has(h) ? 'in-call' : three.has(h) ? 'in-3bet' : '';
        html += `<span class="${cls}${i === j ? ' pair' : ''}" title="${h}">${h}</span>`;
      }
    }
    grid.innerHTML = html;
    const count = set => [...set].reduce((a, h) => a + combosOf(h), 0);
    const parts = [];
    if (open.size) parts.push(`<b>오픈 ${open.size}종 · ${pct(count(open) / 1326)}</b>`);
    if (call.size) parts.push(`콜 ${call.size}종 · ${pct(count(call) / 1326)}`);
    if (three.size) parts.push(`3-bet ${three.size}종 · ${pct(count(three) / 1326)}`);
    $('#rangeRead').innerHTML = `<p style="margin:0 0 6px"><b>${pos} · ${esc(r.name)}</b> — ${esc(r.read)}</p>
      <p class="small muted" style="margin:0">${parts.join(' / ')} · 전체 1,326조합 기준.</p>
      ${r.note ? `<p class="small muted" style="margin:4px 0 0">${esc(r.note)}</p>` : ''}`;
  }

  /* ────────────────────────────── 베팅 사이징 계산 ────────────────────────────── */
  const SIZES = [
    { f: 1 / 3, label: '1/3 팟' }, { f: 1 / 2, label: '1/2 팟' }, { f: 2 / 3, label: '2/3 팟' },
    { f: 3 / 4, label: '3/4 팟' }, { f: 1, label: '팟' }, { f: 1.5, label: '1.5배 팟' }
  ];
  let sizeFrac = 2 / 3;
  function renderSize() {
    const pot = Math.max(0, Number($('#potInput').value) || 0);
    const bet = pot * sizeFrac;
    const equity = sizeFrac / (1 + 2 * sizeFrac);
    $('#sizeOut').innerHTML = `<p style="margin:0">팟 <b>${pot.toLocaleString()}</b> → 베팅 <b>${Math.round(bet).toLocaleString()}</b>
      <span class="muted small">(${esc(SIZES.find(s => Math.abs(s.f - sizeFrac) < 0.001)?.label || '직접')} = ${pct(sizeFrac, 0)} 팟)</span></p>
      <p class="small muted" style="margin:6px 0 0">헤즈업에서 수수료와 추가 베팅이 없다면 상대의 콜에는 에퀴티 <b>${pct(equity)}</b>가 필요합니다. 내가 순수 블러프를 하고 콜을 받으면 항상 진다고 가정할 때, 손익분기에 필요한 상대 폴드 빈도는 <b>${pct(sizeFrac / (1 + sizeFrac))}</b>입니다.</p>`;
    $$('#sizeBtns button').forEach(b => b.setAttribute('aria-pressed', String(Math.abs(Number(b.dataset.f) - sizeFrac) < 0.001)));
  }
  function mountSizing() {
    $('#sizeBtns').innerHTML = SIZES.map(s => `<button type="button" data-f="${s.f}">${s.label}</button>`).join('');
    $$('#sizeBtns button').forEach(b => b.addEventListener('click', () => { sizeFrac = Number(b.dataset.f); renderSize(); }));
    $('#potInput').addEventListener('input', renderSize);
    renderSize();
  }

  /* ────────────────────────────── 실수 · 뱅크롤 ────────────────────────────── */
  const MISTAKES = [
    { t: '림프 남발', w: '매번 1BB만 넣고 들어가면 팟은 작고 상대는 많아집니다. 좋은 패로도 팟을 키울 기회를 잃고, 약한 패로도 가격을 못 만듭니다.', f: '들어갈 패면 레이즈(2.2~2.5BB), 아니면 폴드. 림프는 예외적인 전략으로만.' },
    { t: '도미네이트 핸드 콜 (ATo·KJo)', w: 'AJo는 AK·AQ에게, KJo는 KQ·AK에게 지배당합니다. 같은 A·K가 맞아도 킥커에서 지고, 큰 팟에서 손실이 커집니다.', f: '앞자리에서 이 핸드는 폴드. 뒤자리에서도 레이즈로 주도권을 잡을 때만.' },
    { t: '오즈 안 맞는 드로우 추격', w: '플롭에서 한 번 콜한 뒤 턴에 또 베팅을 받을 수 있습니다. 리버까지의 적중 확률로 지금 콜의 값을 계산하면 드로우를 비싸게 살 수 있습니다.', f: '턴 한 장의 적중 확률은 아웃 수 × 2%로 어림합니다. 플롭 올인을 콜할 때는 상대 레인지에 대한 리버까지의 에퀴티를 콜 가격과 비교하세요.' },
    { t: '리버 히어로 콜', w: '상대가 리버에서 크게 베팅하면 블러프보다 밸류가 많습니다. “이 정도면 블러프겠지”로 부르면 레인지 상위에 계속 부딪힙니다.', f: '필요 승률을 먼저 계산하고, 상대가 블러프로 그 금액을 낼 근거가 있는지 봅니다. 없으면 폴드.' },
    { t: '포지션 무시', w: '같은 KQ도 버튼에서는 강하고 UTG에서는 약합니다. 앞자리에서 넓게 열면 뒤에서 더 강한 패가 기다립니다.', f: '앞자리일수록 좁게, 버튼·블라인드일수록 넓게. 포지션은 무료 정보입니다.' }
  ];
  function mountMistakes() {
    $('#mistakes').innerHTML = MISTAKES.map((m, i) => `<details class="acc" ${i === 0 ? 'open' : ''}>
      <summary><span class="n">${i + 1}</span>${esc(m.t)}</summary>
      <div class="body"><p style="margin-top:2px"><b>왜 문제인가</b> — ${esc(m.w)}</p>
      <p style="margin-bottom:0"><b>이렇게</b> — ${esc(m.f)}</p></div></details>`).join('');
  }

  const TILT = [
    '잃은 금액을 바로 만회하려는 마음인가?',
    '방금 언더콜을 당했는가? (상대 탓이 아니라 내 결정을 본다)',
    '술·피로·수면 부족으로 판단이 흐려졌는가?',
    '세션 스톱로스(3~5 바이인)에 닿았는가?',
    '핸드 기록 없이 기억에만 의존하고 있는가?',
    '지금 테이블이 내 실력보다 센가?'
  ];
  function mountTilt() {
    $('#tiltList').innerHTML = TILT.map((t, i) => `<label class="check"><input type="checkbox" data-tilt="${i}" ${state.tilt[i] ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('');
    $$('#tiltList input').forEach(x => x.addEventListener('change', () => {
      state.tilt[x.dataset.tilt] = x.checked; save();
    }));
  }

  /* ────────────────────────────── 치트시트 ────────────────────────────── */
  const HAND_RANKS = [
    { n: '로열 플러시', d: '같은 무늬의 T·J·Q·K·A', c: [['A', '♠'], ['K', '♠'], ['Q', '♠'], ['J', '♠'], ['T', '♠']] },
    { n: '스트레이트 플러시', d: '같은 무늬의 연속 다섯 장', c: [['9', '♥'], ['8', '♥'], ['7', '♥'], ['6', '♥'], ['5', '♥']] },
    { n: '포카드', d: '같은 랭크 네 장', c: [['Q', '♠'], ['Q', '♥'], ['Q', '♦'], ['Q', '♣'], ['A', '♠']] },
    { n: '풀하우스', d: '트리플 + 페어', c: [['J', '♠'], ['J', '♥'], ['J', '♦'], ['8', '♣'], ['8', '♠']] },
    { n: '플러시', d: '같은 무늬 다섯 장', c: [['A', '♥'], ['J', '♥'], ['8', '♥'], ['6', '♥'], ['3', '♥']] },
    { n: '스트레이트', d: '연속 다섯 장 (A-2-3-4-5는 5가 최고)', c: [['9', '♣'], ['8', '♦'], ['7', '♦'], ['6', '♠'], ['5', '♥']] },
    { n: '트리플', d: '같은 랭크 세 장', c: [['7', '♠'], ['7', '♥'], ['7', '♣'], ['A', '♣'], ['J', '♥']] },
    { n: '투페어', d: '같은 랭크 두 장 × 2', c: [['K', '♠'], ['K', '♥'], ['6', '♦'], ['6', '♣'], ['Q', '♠']] },
    { n: '원페어', d: '같은 랭크 두 장 + 킥커 3장', c: [['A', '♠'], ['A', '♦'], ['K', '♣'], ['J', '♥'], ['8', '♥']] },
    { n: '하이카드', d: '위에 해당하지 않는 다섯 장', c: [['A', '♠'], ['Q', '♦'], ['9', '♣'], ['6', '♥'], ['3', '♥']] }
  ];
  function mountCheat() {
    $('#rankList').innerHTML = HAND_RANKS.map((r, i) => `<div class="rank-row">
      <span class="no">${i + 1}</span>
      <span><span class="name">${esc(r.n)}</span><span class="desc" style="display:block">${esc(r.d)}</span></span>
      <span class="mini">${r.c.map(([v, s]) => `<span class="mini-c ${s === '♥' || s === '♦' ? 'red' : ''}">${card(v + s)}</span>`).join('')}</span>
    </div>`).join('');

    let rows = '<thead><tr><th>아웃</th><th>턴 (1장)</th><th>리버 (1장)</th><th>플롭→리버 (2장)</th><th>2·4 근사</th></tr></thead><tbody>';
    for (let o = 2; o <= 15; o++) {
      const one = o / 47;
      const river = o / 46;
      const two = 1 - comb2(47 - o) / comb2(47);
      rows += `<tr><td><b>${o}</b></td><td>${pct(one)}</td><td>${pct(river)}</td><td>${pct(two)}</td><td>${o * 2}% / ${o * 4}%</td></tr>`;
    }
    $('#outsTable').innerHTML = rows + '</tbody>';

    let p = '<thead><tr><th>상대 베팅</th><th>콜 금액 (팟 100)</th><th>필요 에퀴티</th></tr></thead><tbody>';
    [['1/4 팟', 0.25], ['1/3 팟', 1 / 3], ['1/2 팟', 0.5], ['2/3 팟', 2 / 3], ['3/4 팟', 0.75], ['팟', 1], ['1.5배 팟', 1.5], ['2배 팟', 2]].forEach(([label, f]) => {
      p += `<tr><td>${label}</td><td>${Math.round(f * 100)}</td><td><b>${pct(f / (1 + 2 * f))}</b></td></tr>`;
    });
    $('#potOddsTable').innerHTML = p + '</tbody>';

    const posRows = [
      ['UTG', '1번 (첫 행동)', '3번째 (마지막에서 네 번째)', '2.5BB', '약 14~16%'],
      ['HJ', '2번', '4번째 (마지막에서 세 번째)', '2.5BB', '약 17~20%'],
      ['CO', '3번', '5번째 (마지막에서 두 번째)', '2.5BB', '약 24~28%'],
      ['BTN', '4번', '6번째 (마지막)', '2.2~2.5BB', '약 38~45%'],
      ['SB', '5번', '1번 (첫 행동)', '3BB+', '약 35~40%'],
      ['BB', '6번 (마지막)', '2번', '오픈 없음 · 디펜드', '약 35~40% 디펜드']
    ];
    $('#posTable').innerHTML = '<thead><tr><th>자리</th><th>프리플롭</th><th>포스트플롭</th><th>오픈 크기</th><th>대략 범위</th></tr></thead><tbody>' +
      posRows.map(r => '<tr>' + r.map(c => `<td>${esc(c)}</td>`).join('') + '</tr>').join('') + '</tbody>';
  }

  /* ────────────────────────────── 5분 퀴즈 ────────────────────────────── */
  const QUIZ = [
    { q: '플롭에서 아웃이 9장이다. 턴 한 장으로 맞힐 확률은?', a: '약 19%', opts: ['약 9%', '약 19%', '약 36%', '약 47%'], why: '9 ÷ 47 ≈ 19.1%. 2배 법칙(18%)과 거의 같습니다.' },
    { q: '아웃 12장으로 플롭부터 리버까지 두 장을 본다. 4배 법칙 근사값은?', a: '48%', opts: ['24%', '36%', '48%', '60%'], why: '12 × 4 = 48%. 정확한 값은 45.0%로, 아웃이 많을수록 근사값이 조금 큽니다.' },
    { q: '헤즈업에서 팟 100에 상대가 50을 올인했다. 수수료가 없으면 콜에 필요한 최소 에퀴티는?', a: '25%', opts: ['20%', '25%', '33%', '50%'], why: '50 ÷ (100 + 50 + 50) = 25%. 콜 금액을 최종 팟으로 나눕니다.' },
    { q: '6인 테이블, 프리플롭에서 가장 먼저 행동하는 자리는?', a: 'UTG', opts: ['BTN', 'SB', 'UTG', 'BB'], why: '빅블라인드 왼쪽 UTG가 첫 행동입니다. 버튼은 프리플롭에서 4번째, 포스트플롭에서 마지막입니다.' },
    { q: '버튼에서 표준 프리플롭 오픈 크기는?', a: '2.2 ~ 2.5BB', opts: ['1BB 림프', '2.2 ~ 2.5BB', '4 ~ 5BB', '올인'], why: '요즘 표준은 2.2~2.5BB. 포지션이 앞설수록 작게, 블라인드가 있으면 조금 크게 갑니다.' },
    { q: '마른 보드(A♠ 7♦ 2♣ 레인보우)에서 C-bet 크기는?', a: '1/3 팟', opts: ['1/4 팟 이하', '1/3 팟', '팟', '2배 팟'], why: '마른 보드는 상대가 맞히기 어려워 작게 자주 베팅합니다. 젖은 보드라면 1/2~2/3 팟.' },
    { q: '같은 금액이 걸린 팟에서 플러시와 스트레이트가 맞붙으면?', a: '플러시가 이긴다', opts: ['스트레이트가 이긴다', '플러시가 이긴다', '무늬로 정한다', '동률이다'], why: '족보 서열은 스트레이트 플러시 > 포카드 > 풀하우스 > 플러시 > 스트레이트. 무늬에 별도 서열은 없습니다.' },
    { q: '스톱로스 없이 3바이인을 잃었다. 뱅크롤 관리상 가장 먼저 할 일은?', a: '세션을 끝낸다', opts: ['바이인을 두 배로 늘린다', '세션을 끝낸다', '블러프를 늘린다', '테이블을 바꾼다'], why: '한 세션 스톱로스는 3~5바이인. 닿으면 떠나는 것이 원칙이고, 만회하려는 마음이 틸트의 시작입니다.' }
  ];
  const quizState = { picked: new Array(QUIZ.length).fill(null) };
  function mountQuiz() {
    const box = $('#quiz');
    if (!box) return;
    const render = () => {
      box.innerHTML = QUIZ.map((item, qi) => {
        const picked = quizState.picked[qi];
        const done = picked !== null;
        const ok = picked === item.a;
        return `<div class="q">
          <p class="q-title"><span class="q-no">${qi + 1}</span>${card(item.q)}</p>
          <div class="q-opts">${item.opts.map(o => {
            const state = done ? (o === item.a ? ' correct' : (o === picked ? ' wrong' : '')) : '';
            return `<button type="button" data-q="${qi}" data-o="${esc(o)}" class="q-opt${state}" ${done ? 'disabled' : ''}>${esc(o)}</button>`;
          }).join('')}</div>
          ${done ? `<p class="q-why ${ok ? 'ok' : 'no'}">${ok ? '정답' : '오답 — 정답은 ' + esc(item.a)} · ${esc(item.why)}</p>` : ''}
        </div>`;
      }).join('');
      const answered = quizState.picked.filter(x => x !== null).length;
      const correct = quizState.picked.filter((x, i) => x === QUIZ[i].a).length;
      $('#quizScore').textContent = `${correct} / ${answered}${answered ? ` (${Math.round(correct / answered * 100)}%)` : ''}`;
      box.querySelectorAll('[data-q]').forEach(b => b.addEventListener('click', () => {
        const qi = Number(b.dataset.q);
        if (quizState.picked[qi] !== null) return;
        quizState.picked[qi] = b.dataset.o;
        render();
      }));
    };
    render();
    $('#quizReset').addEventListener('click', () => {
      quizState.picked = new Array(QUIZ.length).fill(null);
      render();
    });
  }

  /* ────────────────────────────── 169 매트릭스 (리더) ────────────────────────────── */
  function mountReaderMatrix(gridSel, detailSel) {
    const grid = $(gridSel);
    const filters = $('#readerMatrixFilters');
    const detail = $(detailSel);
    const ranks = [...RANKS];
    const selectedGroups = new Set();
    let rows = '';
    for (let i = 0; i < 13; i++) {
      rows += `<tr><th scope="row">${ranks[i]}</th>`;
      for (let j = 0; j < 13; j++) {
        let h;
        if (i === j) h = RANKS[i] + RANKS[i];
        else if (i < j) h = RANKS[i] + RANKS[j] + 's';
        else h = RANKS[j] + RANKS[i] + 'o';
        const g = GMAP[h] || 0;
        const bg = g ? GCOLOR[g - 1] : '#d1d5db';
        const fg = g ? gInk(g) : '#17231c';
        rows += `<td><button type="button" data-hand="${h}" data-group="${g}" style="background:${bg};color:${fg}" aria-label="${ranks[i]}행 ${ranks[j]}열, ${h}, ${g ? 'G' + g : '그룹 외'}" aria-pressed="false">${h}</button></td>`;
      }
      rows += '</tr>';
    }
    grid.innerHTML = `<table class="book-matrix" aria-label="시작 핸드 169칸 좌표 매트릭스"><thead><tr><td></td>
      ${ranks.map(r => `<th scope="col">${r}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
    filters.innerHTML = GCOLOR.map((color, index) => `<button type="button" class="btn small" data-group="${index + 1}" aria-pressed="false">
      <i aria-hidden="true" style="background:${color}"></i>G${index + 1}</button>`).join('');
    const cells = [...grid.querySelectorAll('[data-hand]')];
    function show(cell) {
      grid.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
      cell.setAttribute('aria-pressed', 'true');
      const h = cell.dataset.hand;
      const g = GMAP[h] || 0;
      const source = SUPPLEMENT.has(h) ? '스클랜스키와 맬머스의 분류표를 참고한 핸드'
        : h === 'AJs' ? '기존 아카데미의 G3 분류를 유지한 핸드'
          : 'Mr. Twice의 저서를 참고한 핸드';
      const row = cell.closest('tr').rowIndex - 1;
      const col = cell.closest('td').cellIndex - 1;
      detail.innerHTML = `<b>${h}</b> · ${ranks[row]}행 × ${ranks[col]}열 · ${g ? `G${g} · ${source}` : '그룹 외'}`;
    }
    cells.forEach(cell => cell.addEventListener('click', () => show(cell)));
    filters.querySelectorAll('[data-group]').forEach(button => button.addEventListener('click', () => {
      const group = button.dataset.group;
      if (selectedGroups.has(group)) selectedGroups.delete(group);
      else selectedGroups.add(group);
      button.setAttribute('aria-pressed', String(selectedGroups.has(group)));
      cells.forEach(cell => cell.classList.toggle('dimmed', selectedGroups.size > 0 && !selectedGroups.has(cell.dataset.group)));
    }));
    show(grid.querySelector('[data-hand="AKs"]'));
  }

  /* ────────────────────────────── 확률 계산기 ────────────────────────────── */
  function odds(hero, villain, board) {
    const known = new Set([...hero, ...villain, ...board]);
    if (known.size !== hero.length + villain.length + board.length) throw new Error('같은 카드가 두 번 나왔습니다.');
    const deck = Array.from({ length: 52 }, (_, i) => i).filter(c => !known.has(c));
    const cmp = cs => Math.sign(best([...hero, ...cs]) - best([...villain, ...cs]));
    const total = [0, 0, 0];
    const byCard = deck.map(card => ({ card, leader: 0, counts: [0, 0, 0] }));
    if (board.length === 3) {
      for (let i = 0; i < deck.length; i++) {
        byCard[i].leader = cmp([...board, deck[i]]);
        for (let j = i + 1; j < deck.length; j++) {
          const result = cmp([...board, deck[i], deck[j]]) + 1;
          total[result]++;
          byCard[i].counts[result]++;
          byCard[j].counts[result]++;
        }
      }
    } else if (board.length === 4) {
      for (const row of byCard) {
        row.leader = cmp([...board, row.card]);
        total[row.leader + 1]++;
      }
    } else {
      total[cmp(board) + 1]++;
      byCard.length = 0;
    }
    return { total, deckSize: deck.length, present: cmp(board), byCard };
  }

  const resultName = result => result > 0 ? 'A 선두' : result < 0 ? 'B 선두' : '동률';

  function oddsBreakdown(boardLength, deckSize, byCard) {
    if (!byCard.length) return '';
    const flop = boardLength === 3;
    const leadCounts = [0, 0, 0];
    const rows = byCard.map(({ card: value, leader, counts: [loss, tie, win] }) => {
      leadCounts[leader + 1]++;
      const cells = flop
        ? [resultName(leader), win, tie, loss, pct((win + tie / 2) / (deckSize - 1), 2)]
        : [leader > 0 ? 'A 승' : leader < 0 ? 'B 승' : '동률'];
      return `<tr><th scope="row">${card(cardLabel(value))}</th>${cells.map(cell => `<td>${cell}</td>`).join('')}</tr>`;
    }).join('');
    const headers = flop ? ['턴', '턴의 선두', 'A 승', '동률', 'B 승', 'A 지분'] : ['리버', '결과'];
    return `<details class="odds-detail">
      <summary>${flop ? '턴 카드별 리버 결과' : '리버 카드별 승패'}</summary>
      ${flop ? `<p>턴에서는 A가 ${leadCounts[2]}장, B가 ${leadCounts[0]}장에서 앞서고 ${leadCounts[1]}장에서 비긴다.
        각 행에는 해당 턴 카드를 뺀 리버 후보 ${deckSize - 1}장이 들어 있다.
        전체 표는 턴·리버 순서를 구분하므로 ${deckSize}×${deckSize - 1}=${(deckSize * (deckSize - 1)).toLocaleString()}가지다.</p>` : ''}
      <div class="table-wrap"><table class="data"><thead><tr>${headers.map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
    </details>`;
  }

  function mountCalculator(config) {
    const slot = $('#calcSlot');
    if (!slot) return;
    slot.innerHTML = `<div class="calc" style="background:var(--paper-2);margin-top:16px">
      <h3 style="margin:0">두 손을 놓고 검산</h3>
      <p class="small muted" style="margin:0">${card('A♠ 또는 As처럼 쓰고 카드 사이는 띄웁니다. 보드는 3·4·5장.')}</p>
      <div class="calc-row">
        <label class="small" style="font-weight:700;flex-basis:100%">A (나)
          <input type="text" id="calcHero" value="${esc(config.hero || '')}" autocomplete="off" spellcheck="false" style="display:block;width:100%;margin-top:4px;min-height:44px;padding:0 12px;border-radius:10px;border:1px solid var(--line-2);background:var(--card)">
        </label>
        <label class="small" style="font-weight:700;flex-basis:100%">B (상대)
          <input type="text" id="calcVillain" value="${esc(config.villain || '')}" autocomplete="off" spellcheck="false" style="display:block;width:100%;margin-top:4px;min-height:44px;padding:0 12px;border-radius:10px;border:1px solid var(--line-2);background:var(--card)">
        </label>
        <label class="small" style="font-weight:700;flex-basis:100%">보드
          <input type="text" id="calcBoard" value="${esc(config.board || '')}" autocomplete="off" spellcheck="false" style="display:block;width:100%;margin-top:4px;min-height:44px;padding:0 12px;border-radius:10px;border:1px solid var(--line-2);background:var(--card)">
        </label>
      </div>
      <button class="btn primary" type="button" id="calcGo">가능한 보드 전부 계산</button>
      <div class="calc-out" id="calcOut" aria-live="polite"></div>
    </div>`;
    const run = () => {
      const out = $('#calcOut');
      out.innerHTML = '<span class="muted small">계산 중…</span>';
      setTimeout(() => {
        try {
          const hero = parseCards($('#calcHero').value, [2], 'A의 홀카드는');
          const villain = parseCards($('#calcVillain').value, [2], 'B의 홀카드는');
          const board = parseCards($('#calcBoard').value, [3, 4, 5], '보드는');
          const { total: [loss, tie, win], deckSize, present, byCard } = odds(hero, villain, board);
          const n = loss + tie + win;
          const cases = board.length === 3 ? `${deckSize}×${deckSize - 1}÷2=${n.toLocaleString()}가지`
            : board.length === 4 ? `남은 리버 ${deckSize}가지` : '입력한 리버 보드 1가지';
          out.innerHTML = `<p><b>A 승 ${win}회 · ${pct(win / n, 2)}</b> / B 승 ${loss}회 · ${pct(loss / n, 2)} / 무승부 ${tie}회 · ${pct(tie / n, 2)}</p>
            <p>현재 ${resultName(present)}. 가능한 최종 보드는 ${cases}다.
              ${board.length === 3 ? '턴과 리버의 순서를 바꾼 쌍은 같은 최종 보드이므로 2로 나눈다.' : ''}</p>
            <p>A 에퀴티 = (${win} + ${tie} ÷ 2) ÷ ${n.toLocaleString()} = <b>${pct((win + tie / 2) / n, 2)}</b></p>
            ${oddsBreakdown(board.length, deckSize, byCard)}`;
        } catch (err) {
          out.innerHTML = `<span class="small" style="color:var(--red)">${esc(err.message)}</span>`;
        }
      }, 20);
    };
    $('#calcGo').addEventListener('click', run);
  }

  /* ────────────────────────────── 시작 ────────────────────────────── */
  function init() {
    renderSeats();
    renderFlowButtons();
    renderFlow();
    renderRangeTools();
    renderRangeMatrix('BTN');
    mountSizing();
    mountMistakes();
    mountTilt();
    mountCheat();
    mountQuiz();
    $('#modeRead').setAttribute('aria-pressed', String(state.mode === 'read'));
    $('#modeDrill').setAttribute('aria-pressed', String(state.mode === 'drill'));
    route();
    loadBook().catch(err => {
      $('#bookPage').innerHTML = `<p>책 데이터를 불러오지 못했습니다. (${esc(err.message)})</p><p class="small muted">인터넷에 연결한 뒤 새로 고침해 주세요.</p>`;
      $('#homeRead').textContent = '다시 시도';
    });
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
    }
  }
  init();
})();
