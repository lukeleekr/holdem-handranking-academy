import { cardLabel, handName } from './poker.js?v=20261205e';

const NAMES = ['나', '봇'];
const SEOUL_CLOCK = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  hourCycle: 'h23'
});
const cardsText = cards => cards.map(cardLabel).join(' ');
const position = (button, seat) => seat === button ? 'BTN/SB' : 'BB';

export function logEntry(entry) {
  const name = NAMES[entry.seat];
  const allIn = entry.allIn ? ' (올인)' : '';
  switch (entry.type) {
    case 'blind': return `${name} · ${entry.blind} ${entry.amount}칩`;
    case 'street': return `${entry.street} · ${cardsText(entry.cards)}`;
    case 'check': return `${name} · 체크`;
    case 'fold': return `${name} · 폴드`;
    case 'call': return `${name} · ${entry.amount}칩 콜${allIn}`;
    case 'bet': return `${name} · ${entry.amount}칩 베팅${allIn}`;
    case 'raise': return `${name} · 총 ${entry.amount}칩으로 레이즈${allIn}`;
    case 'refund': return `${name} · 상대가 맞추지 않은 ${entry.amount}칩 반환`;
  }
}

export function resultText(result) {
  const { winner, amount, scores } = result;
  const outcome = winner === null ? `무승부 · 각 ${amount / 2}칩`
    : `${winner === 0 ? '내 승리' : '봇 승리'} · ${amount}칩`;
  if (!scores.length) return `${outcome} (${NAMES[1 - winner]} 폴드)`;
  return `${outcome} · 나 ${handName(scores[0])} / 봇 ${handName(scores[1])}`;
}

export function handRecord(game, session, finishedAt = Date.now()) {
  const stamp = SEOUL_CLOCK.format(finishedAt);
  const id = `${session}/${game.number}`;
  const showStack = stacks => NAMES.map((name, seat) =>
    `${name} ${stacks[seat]}칩 (${position(game.button, seat)})`).join(' · ');
  const lines = [
    `=== 핸드 ${game.number} · ${stamp} KST ===`,
    `핸드 ID ${id}`,
    `시작 스택 ${showStack(game.startingStacks)}`,
    `내 카드 ${cardsText(game.hole[0])}`,
    '',
    '[프리플롭]'
  ];

  let pot = 0;
  const paid = [0, 0];
  const returned = [0, 0];
  for (const entry of game.log) {
    const change = entry.pot - pot;
    if (change > 0) paid[entry.seat] += change;
    if (entry.type === 'refund') returned[entry.seat] += entry.amount;
    if (entry.type === 'street') {
      lines.push('', `[${logEntry(entry)}] 시작 팟 ${entry.pot}칩`);
    } else {
      const price = entry.toCall ? ` · 콜 비용 ${entry.toCall}칩` : '';
      const increase = entry.type === 'raise' ? ` · ${change}칩 추가` : '';
      lines.push(`${logEntry(entry)}${price}${increase} | 팟 ${pot} → ${entry.pot}칩`);
    }
    pot = entry.pot;
  }

  const net = game.stacks[0] - game.startingStacks[0];
  const contributions = NAMES.map((name, seat) => {
    const refund = returned[seat];
    const note = refund ? ` (${paid[seat]}칩 납부, ${refund}칩 반환)` : '';
    return `${name} ${paid[seat] - refund}칩${note}`;
  }).join(' · ');
  lines.push(
    '',
    `최종 팟 기여분 ${contributions}`,
    game.result.scores.length ? `쇼다운 봇 카드 ${cardsText(game.hole[1])}` : '봇 카드 미공개',
    `결과 ${resultText(game.result)}`,
    `종료 스택 ${showStack(game.stacks)} · 내 손익 ${net > 0 ? '+' : ''}${net}칩`
  );
  return { id, day: stamp.slice(0, 10), finishedAt, text: lines.join('\n') };
}

export function historyText(day, records) {
  return [
    '홀덤, 한 수씩 · 1대1 노리밋 텍사스 홀덤',
    `${day} (한국시간) · 블라인드 1/2칩 · ${records.length}핸드`,
    ...records.map(record => record.text)
  ].join('\n\n') + '\n';
}

function openHistory() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('holdem-practice-history', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('hands', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('History storage is blocked.'));
  });
}

function historyRequest(db, mode, operation) {
  return new Promise((resolve, reject) => {
    if (!db) {
      reject(new Error('History storage is unavailable.'));
      return;
    }
    const transaction = db.transaction('hands', mode);
    const request = operation(transaction.objectStore('hands'));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error);
  });
}

export function createHistory() {
  const database = openHistory().catch(() => null);
  const pending = new Map();

  return {
    async save(record) {
      pending.set(record.id, record);
      try {
        await historyRequest(await database, 'readwrite', store => store.put(record));
        pending.delete(record.id);
      } catch {
        // Keep the hand exportable for as long as this page stays open.
      }
    },

    async read() {
      let stored;
      try {
        stored = await historyRequest(await database, 'readonly', store => store.getAll());
      } catch {
        return { records: [...pending.values()], stored: false, temporary: pending.size };
      }
      const records = new Map(stored.map(record => [record.id, record]));
      const temporary = [...pending.keys()].filter(id => !records.has(id)).length;
      for (const [id, record] of pending) records.set(id, record);
      return { records: [...records.values()], stored: true, temporary };
    }
  };
}
