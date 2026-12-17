import { STARTING_STACK, cardLabel, handName } from './poker.js?v=20261217b';

const NAMES = ['나', '상대'];
const SEOUL_CLOCK = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  hourCycle: 'h23'
});
const cardsText = cards => cards.map(cardLabel).join(' ');
const position = (button, seat) => seat === button ? 'BTN/SB' : 'BB';
const chipChange = chips => `${chips > 0 ? '+' : ''}${chips}칩`;
const matchOutcome = (player, bot) => bot === 0 ? 'win' : player === 0 ? 'loss' : null;

export function logEntry(entry, opponent='상대') {
  const name = entry.seat===1?opponent:'나';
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

export function resultText(result, opponent='상대') {
  const { winner, amount, scores } = result;
  const outcome = winner === null ? `무승부 · 각 ${amount / 2}칩`
    : `${winner === 0 ? '내 승리' : opponent+' 승리'} · ${amount}칩`;
  if (!scores.length) return `${outcome} (${winner===0?opponent:'나'} 폴드)`;
  return `${outcome} · 나 ${handName(scores[0])} / ${opponent} ${handName(scores[1])}`;
}

export function handRecord(game, session, finishedAt = Date.now()) {
  const stamp = SEOUL_CLOCK.format(finishedAt);
  const id = `${session}/${game.number}`;
  const opponent=position(game.button,1);
  const showStack = stacks => NAMES.map((name, seat) =>
    `${name} ${stacks[seat]}칩 (${position(game.button, seat)})`).join(' · ');
  const lines = [
    `=== 핸드 ${game.number} · ${stamp} KST ===`,
    `핸드 ID ${id}`,
    `블라인드 ${game.bigBlind/2}/${game.bigBlind}칩`,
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
      lines.push('', `[${logEntry(entry,opponent)}] 시작 팟 ${entry.pot}칩`);
    } else {
      const price = entry.toCall ? ` · 콜 비용 ${entry.toCall}칩` : '';
      const increase = entry.type === 'raise' ? ` · ${change}칩 추가` : '';
      lines.push(`${logEntry(entry,opponent)}${price}${increase} | 팟 ${pot} → ${entry.pot}칩`);
    }
    pot = entry.pot;
  }

  const net = game.stacks[0] - game.startingStacks[0];
  const { amount, scores, winner } = game.result;
  const match = matchOutcome(...game.stacks);
  let allIn = null;
  if (scores.length > 0 && amount === STARTING_STACK * 2) {
    allIn = winner === null ? 'tie' : winner === 0 ? 'win' : 'loss';
  }
  const contributions = NAMES.map((name, seat) => {
    const refund = returned[seat];
    const note = refund ? ` (${paid[seat]}칩 납부, ${refund}칩 반환)` : '';
    return `${name} ${paid[seat] - refund}칩${note}`;
  }).join(' · ');
  lines.push(
    '',
    `최종 팟 기여분 ${contributions}`,
    game.result.scores.length ? `쇼다운 상대 카드 ${cardsText(game.hole[1])}` : '상대 카드 미공개',
    `결과 ${resultText(game.result,opponent)}`,
    `종료 스택 ${showStack(game.stacks)} · 내 손익 ${chipChange(net)}`
  );
  return { id, day: stamp.slice(0, 10), finishedAt, text: lines.join('\n'), stats: { net, match, allIn } };
}

function legacyStats(text) {
  // Older saved hands contain the same figures in their final two lines.
  const stacks = text.match(/^종료 스택 나 (\d+)칩 \(.+?\) · (?:봇|상대) (\d+)칩 \(.+?\) · 내 손익 ([+-]?\d+)칩$/m);
  const result = text.match(/^결과 (.+)$/m)?.[1] || '';
  let allIn = null;
  if (result.includes(' / 봇 ') || result.includes(' / 상대 ')) {
    const [outcome, payout] = result.split(' · ', 2);
    if (outcome === '무승부' && payout === `각 ${STARTING_STACK}칩`) {
      allIn = 'tie';
    } else if (payout === `${STARTING_STACK * 2}칩`) {
      if (outcome === '내 승리') allIn = 'win';
      if (outcome === '봇 승리' || outcome === '상대 승리') allIn = 'loss';
    }
  }
  return {
    net: stacks ? Number(stacks[3]) : 0,
    match: stacks ? matchOutcome(Number(stacks[1]), Number(stacks[2])) : null,
    allIn
  };
}

export function dailySummary(records) {
  let chips = 0;
  const matches = { win: 0, loss: 0 };
  const allIns = { win: 0, loss: 0, tie: 0 };
  for (const record of records) {
    const { net, match, allIn } = record.stats ?? legacyStats(record.text);
    chips += net;
    if (match) matches[match]++;
    if (allIn) allIns[allIn]++;
  }
  return {
    match: `${matches.win}승 ${matches.loss}패`,
    allIn: `${allIns.win}승 ${allIns.loss}패${allIns.tie ? ` · ${allIns.tie}무승부` : ''}`,
    chips: chipChange(chips)
  };
}

export function historyText(day, records) {
  const { match, allIn, chips } = dailySummary(records);
  return [
    '홀덤, 한 수씩 · 1대1 노리밋 텍사스 홀덤',
    `${day} (한국시간) · ${records.length}핸드`,
    `100칩 매치 ${match} · 각 100칩 올인 ${allIn} · 칩 손익 ${chips}`,
    ...records.map(record => record.text)
  ].join('\n\n') + '\n';
}

function openHistory(databaseName) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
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

// A finished hand is immutable. Check and add in the same transaction, so
// reopening another tab or replaying a checkpoint cannot replace a record.
function addOnce(db, record) {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('hands','readwrite');
    const store=tx.objectStore('hands');
    const lookup=store.getKey(record.id);
    let added=false;
    lookup.onsuccess=()=>{
      if(lookup.result===undefined){store.add(record);added=true;}
    };
    tx.oncomplete=()=>resolve(added);
    tx.onabort=()=>reject(tx.error);
  });
}

export function createHistory(databaseName = 'holdem-practice-history') {
  let database;
  const connect=()=>database ??= openHistory(databaseName).catch(()=>{database=null;return null;});
  const pending=new Map();
  const prefix='holdem-unsaved-v1:'+databaseName+':';
  async function save(record, notify=true) {
    pending.set(record.id,record);
    const key=prefix+record.id;
    try { if(localStorage.getItem(key)===null)localStorage.setItem(key,JSON.stringify(record)); } catch {}
    let added=false;
    try {
      added=await addOnce(await connect(),record);
      pending.delete(record.id);
      try { localStorage.removeItem(key); } catch {}
    } catch { database=null; }
    if(notify && typeof window!=='undefined')window.dispatchEvent(new Event('holdem-finished'));
    return added;
  }
  return {
    save,
    async retry() {
      const queued=new Map(pending);
      try {
        for(const key of Object.keys(localStorage).filter(k=>k.startsWith(prefix))){
          try {
            const row=JSON.parse(localStorage.getItem(key));
            if(row?.id && prefix+row.id===key && typeof row.text==='string' && row.day)queued.set(row.id,row);
          } catch {}
        }
      } catch {}
      const results=await Promise.all([...queued.values()].map(row=>save(row,false)));
      return results.filter(Boolean).length;
    },
    async read() {
      let stored;
      try {
        stored = await historyRequest(await connect(), 'readonly', store => store.getAll());
      } catch {
        database=null;
        return {records:[...pending.values()],stored:false,temporary:pending.size};
      }
      const records=new Map(stored.map(r=>[r.id,r]));
      for(const [id,row] of pending)if(!records.has(id))records.set(id,row);
      return {records:[...records.values()],stored:true,temporary:records.size-stored.length};
    }
  };
}
