import {setupRaise,layHand,transfer,pile} from './club.js?v=20261217b';
import { actionCue } from './table-sound.js?v=20261217b';
import { newSession, validSession, HeadsUp, STARTING_STACK, cardLabel } from './poker.js?v=20261217b';
import { createHistory, dailySummary, handRecord, historyText, logEntry, resultText } from './hand-history.js?v=20261217b';
import { coloredCards, suitIcon, suitName } from './card-suits.js?v=20261217b';
const SAVE_KEY = 'holdem-practice-active-hand-v1';
const PRESETS = ['half-pot', 'full-pot', 'max'];
const ACTIONS = { check: '체크', fold: '폴드', call: '콜', bet: '베팅', raise: '레이즈' };

export function showAdditional(controls, paid) {
  const amount = controls.amount;
  const extra = amount.validity.valid ? ' · 추가 ' + (amount.valueAsNumber - paid) + '칩' : '';
  controls['amount-label'].textContent = '이번 라운드 총액' + extra;
}

export function cardTile(card) {
  const tile = document.createElement('span');
  tile.className = 'heads-up-card';
  if (card === null) {
    tile.classList.add('heads-up-card-empty');
    tile.setAttribute('aria-hidden', 'true');
    return tile;
  }
  tile.setAttribute('role', 'img');
  if (card === undefined) {
    tile.classList.add('heads-up-card-back');
    tile.setAttribute('aria-label', '뒷면');
    return tile;
  }
  const label = cardLabel(card);
  const rank = label.slice(0, -1);
  const suit = label.slice(-1);
  tile.setAttribute('aria-label', rank + ' ' + suitName(suit));
  if (suit === '♥' || suit === '♦') tile.classList.add('heads-up-card-red');
  const corner = document.createElement('b');
  corner.textContent = rank;
  const pip = document.createElement('span');
  pip.className = 'heads-up-pip';
  pip.innerHTML = suitIcon(suit);
  tile.append(corner, pip);
  return tile;
}

export function mountHeadsUp(root, sound, delayFor, showBlinds, history = createHistory()) {
  const els = Object.fromEntries(Array.from(root.querySelectorAll('[data-game]'),
    el => [el.dataset.game, el]));
  const resetRaise=setupRaise(els);
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const wait = event => new Promise(resolve => setTimeout(resolve, delayFor(event)));
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { /* 첫 방문 또는 저장 불가 */ }
  const restored = validSession(saved?.session) ? HeadsUp.restore(saved.hand) : null;
  let unreadable = !restored;
  let game = restored ?? new HeadsUp();
  let session = restored ? saved.session : newSession();
  let finishedAt = restored?.result && Number.isFinite(saved.finishedAt) ? saved.finishedAt : null;
  let recordedResult;
  root.addEventListener('ledger-scan', refreshHistory);
  let historyRecords = [];
  let latestDay;
  let busy = false;
  let active = true;
  let presented, street, boardCount, shownPot, lastBotAction;

  function saveProgress() {
    finishedAt = game.result ? (finishedAt ?? Date.now()) : null;
    try {
      if(unreadable){
        const raw=localStorage.getItem(SAVE_KEY);
        if(raw!==null)localStorage.setItem('holdem-recovery:'+SAVE_KEY+':'+Date.now(),raw);
        unreadable=false;
      }
      localStorage.setItem(SAVE_KEY, JSON.stringify({ session, finishedAt, hand: game.snapshot() }));
    } catch { /* 저장소를 쓸 수 없어도 현재 게임 계속 */ }
  }

  const canPlay = () => active && document.visibilityState !== 'hidden';

  async function refreshHistory() {
    const { records, stored, temporary } = await history.read();
    historyRecords = records;
    const counts = new Map();
    for (const { day } of records) counts.set(day, (counts.get(day) || 0) + 1);
    const days = [...counts.keys()].sort().reverse();
    const dates = els['history-date'];
    const current = dates.value;
    const selected = current !== latestDay && counts.has(current) ? current : days[0];
    latestDay = days[0];
    dates.replaceChildren(...(days.length
      ? days.map(day => new Option(`${day} · ${counts.get(day)}핸드`, day))
      : [new Option('저장된 날짜 없음', '')]));
    dates.disabled = !days.length;
    els['history-download'].disabled = dates.disabled;
    if (selected) dates.value = selected;
    showDailyResults();
    const message = !stored
      ? '이 브라우저에서 저장 공간을 사용할 수 없어요. 이번 접속의 기록은 TXT로 받을 수 있어요.'
      : temporary
        ? `${temporary}핸드는 임시 보관 중이에요. 앱을 닫기 전에 TXT로 받아두세요.`
        : '끝낸 핸드를 한국시간 기준으로 이 브라우저에 저장해요.';
    const status = els['history-status'];
    if (status.textContent !== message) status.textContent = message;
  }

  function selectedDayRecords() {
    return historyRecords.filter(record => record.day === els['history-date'].value);
  }

  function showDailyResults() {
    const records = selectedDayRecords();
    els['history-summary'].hidden = !records.length;
    if (!records.length) return;
    const { match, allIn, chips } = dailySummary(records);
    els['history-matches'].textContent = match;
    els['history-all-ins'].textContent = allIn;
    els['history-chips'].textContent = chips;
  }

  function recordCompletedHand() {
    if (!game.result || game.result === recordedResult) return;
    recordedResult = game.result;
    history.save(handRecord(game, session, finishedAt)).then(refreshHistory);
  }

  function startPresentation(animate = true) {
    showBlinds(game,saveProgress);
    els.table.dataset.turn = 'dealing';
    if (animate && canPlay()) {
      sound.stop();
      sound.play('deal');
    }
    presented = 0;
    boardCount = 0;
    shownPot = 0;
    lastBotAction = null;
    street = '프리플롭';
    els.street.textContent = `#${game.number} · ${street}`;
    els['player-position'].textContent = game.button === 0 ? 'BTN/SB' : 'BB';
    els['bot-position'].textContent = game.button === 1 ? 'BTN/SB' : 'BB';
    els['player-cards'].replaceChildren(...game.hole[0].map(cardTile));
    layHand(els['player-cards'],els.table,session+'/'+game.number,false);
    els['bot-cards'].replaceChildren(cardTile(undefined), cardTile(undefined));
    els.board.replaceChildren(...Array.from({ length: 5 }, () => cardTile(null)));
    els['bot-action'].hidden = true;
    els['chip-motion'].replaceChildren();
    els.log.replaceChildren();
    play(animate);
  }

  function showBalances(stacks, pot) {
    els['player-stack'].textContent = `${stacks[0]}칩`;
    els['bot-stack'].textContent = `${stacks[1]}칩`;
    els.pot.textContent = `팟 ${pot}칩`;
  }

  function showBotAction(entry) {
    lastBotAction = { entry, street };
    const label = ACTIONS[entry.type];
    const amount = entry.amount ? `${entry.type === 'raise' ? '총 ' : ''}${entry.amount}칩` : '';
    const badge = els['bot-action'];
    badge.dataset.action = entry.type;
    badge.dataset.allIn = String(Boolean(entry.allIn));
    els['bot-action-street'].textContent = street;
    els['bot-action-label'].textContent = entry.allIn ? `${label} · 올인` : label;
    els['bot-action-amount'].textContent = amount;
    els['bot-action-amount'].hidden = !amount;
    badge.hidden = false;
  }

  async function showEvents(animate) {
    while (presented < game.log.length) {
      const entry = game.log[presented++];
      if (animate && entry.type === 'street' && game.log[presented - 2]?.seat === 0) {
        await wait(game.log[presented - 2].allIn ? 'allIn' : 'end');
      }
      if (animate && canPlay()) sound.play(actionCue(entry));
      const item = document.createElement('li');
      item.innerHTML = coloredCards(logEntry(entry,els['bot-position'].textContent));
      els.log.append(item);
      showBalances(entry.stacks, entry.pot);
      const delta = entry.pot - shownPot;
      shownPot = entry.pot;
      pile(els.table,entry.pot,animate && canPlay()?delta:0);
      if(animate && canPlay() && (entry.type==='fold'||delta>0))
        transfer(els.table,entry.seat,entry.type,delta);
      if(entry.type==='fold' && entry.seat===0)els['player-cards'].classList.add('mucked');
      if (entry.type === 'street') {
        street = entry.street;
        els.table.dataset.turn = 'dealing';
        els.street.textContent = `#${game.number} · ${street}`;
        for (const [index, card] of entry.cards.entries()) {
          const tile = cardTile(card);
          if (animate && !motion.matches) {
            tile.classList.add('heads-up-card-deal');
            tile.style.animationDelay = (66 * index) + 'ms';
          }
          els.board.children[boardCount++].replaceWith(tile);
        }
        els.status.textContent = `${street} 공개`;
        if (animate) await wait('street');
      } else if (entry.seat === 1 && ACTIONS[entry.type]) {
        showBotAction(entry);
        if (animate && (presented < game.log.length || game.result)) {
          els.table.dataset.turn = 'bot-action';
          els.status.textContent = logEntry(entry,els['bot-position'].textContent);
          await wait(entry.allIn ? 'allIn' : 'end');
        }
      }
    }
  }

  async function play(animate = true) {
    if (busy) return;
    busy = true;
    els.actions.hidden = true;
    els.next.hidden = true;
    recordCompletedHand();
    while (true) {
      await showEvents(animate);
      if (game.actor !== 1) break;
      if (!canPlay()) {
        busy = false;
        return;
      }
      els.table.dataset.turn = 'bot';
      els.status.textContent = els['bot-position'].textContent+' 차례';
      await wait('action');
      if (!canPlay()) {
        busy = false;
        return;
      }
      game.actForBot();
      saveProgress();
      recordCompletedHand();
      animate = true;
    }

    if (game.result) {
      els.table.dataset.turn = 'done';
      layHand(els['player-cards'],els.table,session+'/'+game.number,false,true);
      showBalances(game.stacks, game.result.amount);
      pile(els.table,0);
      if (game.result.scores.length) {
        els['bot-cards'].replaceChildren(...game.hole[1].map(card => {
          const tile = cardTile(card);
          if (animate) tile.classList.add('heads-up-card-deal');
          return tile;
        }));
      }
      els.status.textContent = resultText(game.result,els['bot-position'].textContent);
      if (animate && canPlay()) {
        const { winner } = game.result;
        for(const seat of winner===null?[0,1]:[winner])transfer(els.table,seat,'award',game.result.amount/(winner===null?2:1));
        sound.play(winner === null ? 'split' : winner === 0 ? 'win' : 'loss');
      }
      els.next.textContent = game.stacks.includes(0) ? `새 게임 · 각 ${STARTING_STACK}칩` : '다음 핸드';
      els.next.hidden = false;
    } else {
      els.table.dataset.turn = 'player';
      const currentBotAction = lastBotAction?.street === street ? lastBotAction.entry : null;
      const options = game.legal();
      els.status.textContent = '내 차례';
      if (currentBotAction) {
        const announcement = document.createElement('span');
        announcement.className = 'sr-only';
        announcement.textContent = ` · ${logEntry(currentBotAction,els['bot-position'].textContent)}`;
        els.status.append(announcement);
      }
      els.fold.hidden = options.toCall === 0;
      els.match.textContent = options.toCall ? `콜 ${options.toCall}칩` : '체크';
      els.raise.hidden = options.min === null;
      resetRaise(options.price);
      if (options.min !== null) showRaiseControls(options);
      els.actions.hidden = false;
    }
    busy = false;
  }

  function showRaiseControls({ price, toCall, min, max }) {
    els.amount.min = min;
    els.amount.max = max;
    els.amount.value = min;
    els['raise-button'].textContent = price ? '레이즈' : '베팅';
    els.range.textContent = min === max ? `올인 ${max}칩` : `${min}~${max}칩`;

    const potAfterCall = game.pot + toCall;
    for (const [name, total] of [
      ['half-pot', price + Math.round(potAfterCall / 2)],
      ['full-pot', price + potAfterCall],
      ['max', max]
    ]) {
      els[name].value = total;
      els[name].disabled = total < min || total > max;
    }
    selectPreset();
  }

  function selectPreset(selected) {
    showAdditional(els,game.bets[0]);
    for (const name of PRESETS) {
      els[name].setAttribute('aria-pressed', String(name === selected));
    }
  }

  function playerAction(action, amount) {
    if (busy || game.actor !== 0 || !game.act(action, amount)) return;
    sound.unlock();
    saveProgress();
    play();
    els.status.focus({ preventScroll: true });
  }

  els.fold.onclick = () => playerAction('fold');
  els.match.onclick = () => playerAction(game.legal()?.toCall ? 'call' : 'check');
  for (const name of PRESETS) {
    els[name].onclick = () => {
      els.amount.value = els[name].value;
      selectPreset(name);
    };
  }
  els.amount.addEventListener('input', () => selectPreset());
  els.raise.addEventListener('submit', event => {
    event.preventDefault();
    playerAction('increase', els.amount.valueAsNumber);
  });
  els.next.onclick = () => {
    if (busy || !game.result) return;
    sound.unlock();
    if (game.stacks.includes(0)) {
      game = new HeadsUp(Math.random, !!game.nextLevel);
      session = newSession();
    } else {
      game.startHand();
    }
    saveProgress();
    startPresentation();
    els.status.focus({ preventScroll: true });
  };

  els['history-date'].addEventListener('change', showDailyResults);
  els['history-download'].onclick = () => {
    const day = els['history-date'].value;
    const records = selectedDayRecords()
      .sort((a, b) => a.finishedAt - b.finishedAt || a.id.localeCompare(b.id));
    if (!records.length) return;
    const file = new Blob(['\uFEFF', historyText(day, records)], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = `holdem-${day}.txt`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
  function resumeBot() {
    if (canPlay() && game.actor === 1) play(false);
  }
  document.addEventListener('visibilitychange', resumeBot);
  window.addEventListener('focus', refreshHistory);
  refreshHistory();
  saveProgress();
  startPresentation(!restored);
  return visible => {
    active = visible;
    if (visible) showBlinds(game,saveProgress);
    if (!visible) sound.release();
    resumeBot();
  };
}
