import { HeadsUp, cardLabel, handName } from './poker.js?v=20261205b';

const NAMES = ['나', '봇'];
const SUIT_NAMES = { '♣': '클로버', '♦': '다이아몬드', '♥': '하트', '♠': '스페이드' };

function showCards(root, cards) {
  root.replaceChildren(...cards.map(card => {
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
  }));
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
  let game = new HeadsUp();

  function play() {
    render();
    if (game.actor === 1) {
      setTimeout(() => {
        game.actForBot();
        play();
      }, 360);
    }
  }

  function render() {
    showCards(els['player-cards'], game.hole[0]);
    showCards(els['bot-cards'], game.result?.scores.length ? game.hole[1] : [undefined, undefined]);
    showCards(els.board, [...game.board, ...Array(5 - game.board.length).fill(null)]);
    els['player-stack'].textContent = `${game.stacks[0]}칩`;
    els['bot-stack'].textContent = `${game.stacks[1]}칩`;
    els['player-position'].textContent = game.button === 0 ? 'BTN · SB' : 'BB';
    els['bot-position'].textContent = game.button === 1 ? 'BTN · SB' : 'BB';
    els.street.textContent = `${game.number}번째 핸드 · ${game.streetName}`;
    els.pot.textContent = `팟 ${game.result?.amount ?? game.pot}칩`;
    els.log.replaceChildren(...game.log.map(entry => {
      const item = document.createElement('li');
      item.textContent = logEntry(entry);
      return item;
    }));

    els.actions.hidden = game.actor !== 0;
    els.next.hidden = !game.result;
    if (game.result) {
      els.status.textContent = resultText(game.result);
      els.next.textContent = game.stacks.includes(0) ? '새 게임 · 각 100칩' : '다음 핸드';
    } else if (game.actor === 1) {
      els.status.textContent = '봇 차례';
    } else {
      const options = game.legal();
      const last = game.log.at(-1);
      const botAction = last?.seat === 1 && ['check', 'bet', 'raise', 'call'].includes(last.type);
      els.status.textContent = botAction ? `${logEntry(last)} · 내 차례` : '내 차례';
      els.fold.hidden = options.toCall === 0;
      els.match.textContent = options.toCall ? `콜 ${options.toCall}칩` : '체크';
      els.raise.hidden = options.min === null;
      if (options.min !== null) {
        const raising = options.price > 0;
        els.amount.min = options.min;
        els.amount.max = options.max;
        els.amount.value = options.min;
        els['amount-label'].textContent = raising ? '이번 라운드에 낼 총액' : '베팅 금액';
        els['raise-button'].textContent = raising ? '레이즈' : '베팅';
        els.range.textContent = options.min === options.max
          ? `올인 ${options.max}칩` : `${options.min}~${options.max}칩`;
      }
    }
  }

  function playerAction(action, amount) {
    if (game.actor === 0 && game.act(action, amount)) {
      play();
      if (game.actor !== 0) els.status.focus({ preventScroll: true });
    }
  }

  els.fold.onclick = () => playerAction('fold');
  els.match.onclick = () => playerAction(game.legal()?.toCall ? 'call' : 'check');
  els.max.onclick = () => { els.amount.value = els.amount.max; };
  els.raise.addEventListener('submit', event => {
    event.preventDefault();
    playerAction('increase', els.amount.valueAsNumber);
  });
  els.next.onclick = () => {
    if (!game.result) return;
    if (game.stacks.includes(0)) game = new HeadsUp();
    else game.startHand();
    play();
    els.status.focus({ preventScroll: true });
  };

  play();
}
