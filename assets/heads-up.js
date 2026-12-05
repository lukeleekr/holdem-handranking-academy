import { HeadsUp, cardLabel, handName } from './poker.js?v=20261205c';

const NAMES = ['나', '봇'];
const SUIT_NAMES = { '♣': '클로버', '♦': '다이아몬드', '♥': '하트', '♠': '스페이드' };
const PRESETS = ['half-pot', 'full-pot', 'max'];
const ACTIONS = { check: '체크', fold: '폴드', call: '콜', bet: '베팅', raise: '레이즈' };

function cardTile(card) {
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
  tile.setAttribute('aria-label', rank + ' ' + SUIT_NAMES[suit]);
  if (suit === '♥' || suit === '♦') tile.classList.add('heads-up-card-red');
  const corner = document.createElement('b');
  corner.textContent = rank;
  const pip = document.createElement('span');
  pip.textContent = suit;
  tile.append(corner, pip);
  return tile;
}

function logEntry(entry) {
  const name = NAMES[entry.seat];
  const allIn = entry.allIn ? ' (올인)' : '';
  switch (entry.type) {
    case 'blind': return `${name} · ${entry.blind} ${entry.amount}칩`;
    case 'street': return `${entry.street} · ${entry.cards.map(cardLabel).join(' ')}`;
    case 'check': return `${name} · 체크`;
    case 'fold': return `${name} · 폴드`;
    case 'call': return `${name} · ${entry.amount}칩 콜${allIn}`;
    case 'bet': return `${name} · ${entry.amount}칩 베팅${allIn}`;
    case 'raise': return `${name} · 총 ${entry.amount}칩으로 레이즈${allIn}`;
    case 'refund': return `${name} · 상대가 맞추지 않은 ${entry.amount}칩 반환`;
  }
}

function resultText(result) {
  const { winner, amount, scores } = result;
  const outcome = winner === null ? `무승부 · 각 ${amount / 2}칩`
    : `${winner === 0 ? '내 승리' : '봇 승리'} · ${amount}칩`;
  if (!scores.length) return `${outcome} (${NAMES[1 - winner]} 폴드)`;
  return `${outcome} · 나 ${handName(scores[0])} / 봇 ${handName(scores[1])}`;
}

export function mountHeadsUp(root) {
  const els = Object.fromEntries(Array.from(root.querySelectorAll('[data-game]'),
    el => [el.dataset.game, el]));
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const wait = (duration, reduced) => new Promise(resolve =>
    setTimeout(resolve, motion.matches ? reduced : duration));
  let game = new HeadsUp();
  let busy = false;
  let presented, street, boardCount, shownPot, lastBotAction;

  function startPresentation() {
    presented = 0;
    boardCount = 0;
    shownPot = 0;
    lastBotAction = null;
    street = '프리플롭';
    els.street.textContent = `${game.number}번째 핸드 · ${street}`;
    els['player-position'].textContent = game.button === 0 ? 'BTN · SB' : 'BB';
    els['bot-position'].textContent = game.button === 1 ? 'BTN · SB' : 'BB';
    els['player-cards'].replaceChildren(...game.hole[0].map(cardTile));
    els['bot-cards'].replaceChildren(cardTile(undefined), cardTile(undefined));
    els.board.replaceChildren(...Array.from({ length: 5 }, () => cardTile(null)));
    els['bot-action'].hidden = true;
    els['chip-motion'].replaceChildren();
    els.log.replaceChildren();
    play();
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

  async function showEvents() {
    while (presented < game.log.length) {
      const entry = game.log[presented++];
      const item = document.createElement('li');
      item.textContent = logEntry(entry);
      els.log.append(item);
      showBalances(entry.stacks, entry.pot);
      const delta = entry.pot - shownPot;
      shownPot = entry.pot;
      if (delta > 0 && entry.type !== 'blind' && !motion.matches) {
        const chip = document.createElement('span');
        chip.className = 'heads-up-chip';
        chip.dataset.from = entry.seat === 1 ? 'bot' : 'player';
        chip.textContent = `+${delta}`;
        els['chip-motion'].replaceChildren(chip);
        chip.addEventListener('animationend', () => chip.remove(), { once: true });
      }

      if (entry.type === 'street') {
        street = entry.street;
        els.table.dataset.turn = 'dealing';
        els.street.textContent = `${game.number}번째 핸드 · ${street}`;
        for (const card of entry.cards) {
          const tile = cardTile(card);
          tile.classList.add('heads-up-card-deal');
          els.board.children[boardCount++].replaceWith(tile);
        }
        els.status.textContent = `${street} 공개`;
        await wait(280, 135);
      } else if (entry.seat === 1 && ACTIONS[entry.type]) {
        showBotAction(entry);
        if (presented < game.log.length || game.result) {
          els.table.dataset.turn = 'bot-action';
          els.status.textContent = logEntry(entry);
          await wait(680, 530);
        }
      }
    }
  }

  async function play() {
    busy = true;
    els.actions.hidden = true;
    els.next.hidden = true;
    while (true) {
      await showEvents();
      if (game.actor !== 1) break;
      els.table.dataset.turn = 'bot';
      els.status.textContent = '봇이 선택 중…';
      await wait(480, 350);
      game.actForBot();
    }

    if (game.result) {
      els.table.dataset.turn = 'done';
      showBalances(game.stacks, game.result.amount);
      if (game.result.scores.length) {
        els['bot-cards'].replaceChildren(...game.hole[1].map(card => {
          const tile = cardTile(card);
          tile.classList.add('heads-up-card-deal');
          return tile;
        }));
      }
      els.status.textContent = resultText(game.result);
      els.next.textContent = game.stacks.includes(0) ? '새 게임 · 각 100칩' : '다음 핸드';
      els.next.hidden = false;
    } else {
      els.table.dataset.turn = 'player';
      const currentBotAction = lastBotAction?.street === street ? lastBotAction.entry : null;
      const options = game.legal();
      els.status.textContent = '내 차례';
      if (currentBotAction) {
        const announcement = document.createElement('span');
        announcement.className = 'sr-only';
        announcement.textContent = ` · ${logEntry(currentBotAction)}`;
        els.status.append(announcement);
      }
      els.fold.hidden = options.toCall === 0;
      els.match.textContent = options.toCall ? `콜 ${options.toCall}칩` : '체크';
      els.raise.hidden = options.min === null;
      if (options.min !== null) showRaiseControls(options);
      els.actions.hidden = false;
    }
    busy = false;
  }

  function showRaiseControls({ price, toCall, min, max }) {
    els.amount.min = min;
    els.amount.max = max;
    els.amount.value = min;
    els['amount-label'].textContent = price ? '이번 라운드에 낼 총액' : '베팅 금액';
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
    for (const name of PRESETS) {
      els[name].setAttribute('aria-pressed', String(name === selected));
    }
  }

  function playerAction(action, amount) {
    if (busy || game.actor !== 0 || !game.act(action, amount)) return;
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
    if (game.stacks.includes(0)) game = new HeadsUp();
    else game.startHand();
    startPresentation();
    els.status.focus({ preventScroll: true });
  };

  startPresentation();
}
