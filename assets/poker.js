const CARD_RANKS = '23456789TJQKA';
const SUITS = '♣♦♥♠';
export function parseCards(input, count, label) {
  const tokens = input.trim().split(/[\s,]+/u).filter(Boolean);
  if (!count.includes(tokens.length)) throw new Error(`${label} ${count.join('장 또는 ')}장을 입력해 주세요.`);
  return tokens.map(v => {
    const t = v.replace(/^10/u, 'T');
    if (t.length !== 2) throw new Error(`카드 ${v}의 표기를 확인해 주세요.`);
    const r = CARD_RANKS.indexOf(t[0].toUpperCase());
    const s = { c: 0, d: 1, h: 2, s: 3 }[t[1].toLowerCase()] ?? SUITS.indexOf(t[1]);
    if (r < 0 || s < 0) throw new Error(`카드 ${v}의 표기를 확인해 주세요.`);
    return r * 4 + s;
  });
}
export const cardLabel = c => CARD_RANKS[c >> 2].replace('T', '10') + SUITS[c & 3];
function five(cards) {
  const rc = new Uint8Array(15);
  let flush = true;
  for (const c of cards) {
    rc[(c >> 2) + 2]++;
    if ((c & 3) !== (cards[0] & 3)) flush = false;
  }
  let run = 0, straight = 0;
  const ranks = [], byCount = [[], [], [], [], []];
  rc[1] = rc[14];
  for (let r = 14; r >= 1; r--) {
    if (rc[r]) {
      if (++run === 5 && !straight) straight = r + 4;
      if (r > 1) { ranks.push(r); byCount[rc[r]].push(r); }
    } else run = 0;
  }
  if (straight && flush) return [8, straight];
  if (byCount[4].length) return [7, ...byCount[4], ...byCount[1]];
  if (byCount[3].length && byCount[2].length) return [6, ...byCount[3], ...byCount[2]];
  if (flush) return [5, ...ranks];
  if (straight) return [4, straight];
  if (byCount[3].length) return [3, ...byCount[3], ...byCount[1]];
  if (byCount[2].length === 2) return [2, ...byCount[2], ...byCount[1]];
  if (byCount[2].length) return [1, ...byCount[2], ...byCount[1]];
  return [0, ...ranks];
}
const encode = ranks => {
  let out = 0;
  for (let i = 0; i < 6; i++) out = out * 15 + (ranks[i] || 0);
  return out;
};
export function best(cards) {
  let max = -1;
  for (let a = 0; a < cards.length - 4; a++)
    for (let b = a + 1; b < cards.length - 3; b++)
      for (let c = b + 1; c < cards.length - 2; c++)
        for (let d = c + 1; d < cards.length - 1; d++)
          for (let e = d + 1; e < cards.length; e++) {
            const v = encode(five([cards[a], cards[b], cards[c], cards[d], cards[e]]));
            if (v > max) max = v;
          }
  return max;
}

export function handName(score) {
  const category = Math.floor(score / 15 ** 5);
  if (category === 8 && Math.floor(score / 15 ** 4) % 15 === 14) return '로열 플러시';
  return ['하이 카드', '원페어', '투페어', '트리플', '스트레이트',
    '플러시', '풀하우스', '포카드', '스트레이트 플러시'][category];
}

// A fresh identifier for history keys, including LAN previews without randomUUID.
export function newSession() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2,'0')).join('');
}
export const validSession = id => typeof id === 'string' &&
  /^(?:[a-f0-9]{32}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i.test(id);

export const STARTING_STACK = 100;

const BIG_BLIND = 2;
const LEVEL_LENGTH = 20;
// Keep even a very long practice session within safe integer arithmetic.
const MAX_BLIND = 2 ** 40;
export function validBlinds(g) {
  const bb = g.bigBlind ?? BIG_BLIND;
  return Number.isSafeInteger(bb) && bb >= BIG_BLIND && bb <= MAX_BLIND
    && Number.isInteger(Math.log2(bb))
    && (g.nextLevel == null || (Number.isSafeInteger(g.nextLevel)
      && g.nextLevel > g.number && g.nextLevel <= g.number + LEVEL_LENGTH + (g.result ? 1 : 0)));
}
export function setLevels(g, enabled) {
  g.nextLevel = enabled && g.bigBlind < MAX_BLIND
    ? g.number + LEVEL_LENGTH + (g.result ? 1 : 0) : null;
}
export function beginHand(g) {
  g.number++;
  if (g.number === g.nextLevel) {
    g.bigBlind *= 2;
    g.nextLevel = g.bigBlind < MAX_BLIND ? g.number + LEVEL_LENGTH : null;
  }
}
const STREETS = ['프리플롭', '플롭', '턴', '리버'];
const other = seat => 1 - seat;
const HAND_STATE = [
  'number', 'button', 'stacks', 'startingStacks', 'deck', 'hole', 'board',
  'street', 'pot', 'bets', 'result', 'log', 'lastRaise', 'pending', 'actor'
];

export function shuffledDeck(random = Math.random) {
  const deck = Array.from({ length: 52 }, (_, card) => card);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export class HeadsUp {
  constructor(random = Math.random, levels = false) {
    this.bigBlind = BIG_BLIND;
    this.nextLevel = levels ? LEVEL_LENGTH + 1 : null;
    this.random = random;
    this.number = 0;
    this.button = 1;
    this.stacks = [STARTING_STACK, STARTING_STACK];
    this.profile = drawProfiles(1,random)[0];
    this.startHand();
  }

  snapshot() {
    return { bigBlind:this.bigBlind, nextLevel:this.nextLevel, ...Object.fromEntries(HAND_STATE.map(key => [key, this[key]])), profile: this.profile };
  }

  static restore(saved, random = Math.random) {
    if (!saved || !validBlinds(saved) || !HAND_STATE.every(key => Object.hasOwn(saved, key))) return null;
    const { number, button, actor, street, board, deck, hole, stacks, startingStacks, bets, pending, log, result } = saved;
    if (!Number.isSafeInteger(saved.lastRaise) || saved.lastRaise < (saved.bigBlind ?? BIG_BLIND)
        || !Number.isInteger(number) || number < 1 || ![0, 1].includes(button)
        || ![0, 1, null].includes(actor) || !Number.isInteger(street) || !STREETS[street]
        || ![board, deck, hole, stacks, startingStacks, bets, pending, log].every(Array.isArray)
        || board.length !== [0, 3, 4, 5][street] || hole.length !== 2
        || !hole.every(cards => Array.isArray(cards) && cards.length === 2)
        || ![stacks, startingStacks, bets].every(pair => pair.length === 2 && pair.every(n => Number.isInteger(n) && n >= 0))
        || pending[0] !== (actor ?? undefined)
        || (actor === null ? !Array.isArray(result?.scores) : result !== null)) return null;
    const game = Object.create(HeadsUp.prototype);
    for (const key of HAND_STATE) game[key] = saved[key];
    game.bigBlind = saved.bigBlind ?? BIG_BLIND;
    game.nextLevel = saved.nextLevel ?? null;
    game.random = random;
    game.profile = restoreProfile(saved.profile,random);
    return game;
  }

  startHand() {
    if (this.actor !== undefined && !this.result) return false;
    if (this.stacks.includes(0)) return false;
    beginHand(this);
    this.startingStacks = [...this.stacks];
    this.button = other(this.button);
    this.deck = shuffledDeck(this.random);
    this.hole = [[], []];
    for (let i = 0; i < 2; i++) {
      // 첫 카드는 빅 블라인드에게 줍니다.
      this.hole[other(this.button)].push(this.deck.pop());
      this.hole[this.button].push(this.deck.pop());
    }
    this.board = [];
    this.street = 0;
    this.pot = 0;
    this.bets = [0, 0];
    this.result = null;
    this.log = [];
    this.lastRaise = this.bigBlind;
    this.pay(this.button, Math.min(this.stacks[this.button], this.bigBlind / 2));
    this.record({ type: 'blind', seat: this.button, amount: this.bets[this.button], blind: 'SB' });
    this.pay(other(this.button), Math.min(this.stacks[other(this.button)], this.bigBlind));
    this.record({ type: 'blind', seat: other(this.button), amount: this.bets[other(this.button)], blind: 'BB' });
    this.progress([this.button, other(this.button)]);
    return true;
  }

  get streetName() { return STREETS[this.street]; }

  pay(seat, amount) {
    this.stacks[seat] -= amount;
    this.bets[seat] += amount;
    this.pot += amount;
  }

  record(entry) {
    this.log.push({ ...entry, pot: this.pot, stacks: [...this.stacks] });
  }

  legal() {
    if (this.actor === null) return null;
    const seat = this.actor;
    const price = Math.max(...this.bets);
    const toCall = Math.min(price - this.bets[seat], this.stacks[seat]);
    const max = this.bets[seat] + this.stacks[seat];
    const fullMin = price + this.lastRaise;
    // A smaller increase is legal only when it uses the player's entire stack.
    const increase = this.stacks[other(seat)] > 0 && max > price;
    return {
      price,
      toCall,
      min: increase ? Math.min(fullMin, max) : null,
      max: increase ? max : null
    };
  }

  act(action, target) {
    const legal = this.legal();
    if (!legal) return false;
    const seat = this.actor;
    const remaining = this.pending.slice(1);
    const toCall = legal.toCall;

    if (action === 'fold' && toCall > 0) {
      this.record({ type: action, seat, toCall });
      this.finish(other(seat));
      return true;
    }
    if (action === 'check' && toCall === 0) {
      this.record({ type: action, seat, toCall });
      this.progress(remaining);
      return true;
    }
    if (action === 'call' && toCall > 0) {
      this.pay(seat, toCall);
      this.record({ type: action, seat, toCall, amount: toCall, allIn: this.stacks[seat] === 0 });
      this.progress(remaining);
      return true;
    }
    if (action === 'increase' && legal.min !== null && Number.isInteger(target)
        && target >= legal.min && target <= legal.max) {
      this.pay(seat, target - this.bets[seat]);
      this.record({
        type: legal.price ? 'raise' : 'bet', seat, toCall,
        amount: target, allIn: this.stacks[seat] === 0
      });
      this.lastRaise = Math.max(this.lastRaise, target - legal.price);
      this.progress([other(seat)]);
      return true;
    }
    return false;
  }

  progress(pending) {
    this.pending = pending.filter(seat => this.stacks[seat] > 0);
    if (this.stacks.includes(0)) {
      // Once someone is all-in, only a player who still owes chips can act.
      this.pending = this.pending.filter(seat => this.bets[seat] < this.bets[other(seat)]);
    }
    this.actor = this.pending[0] ?? null;
    if (this.actor !== null) return;

    this.returnUncalled();
    while (this.street < STREETS.length - 1) {
      this.street++;
      this.bets = [0, 0];
      this.lastRaise = this.bigBlind;
      this.deck.pop(); // Burn one card before every street.
      const cards = Array.from({ length: this.street === 1 ? 3 : 1 }, () => this.deck.pop());
      this.board.push(...cards);
      this.record({ type: 'street', street: this.streetName, cards });
      if (!this.stacks.includes(0)) {
        this.pending = [other(this.button), this.button];
        this.actor = this.pending[0];
        return;
      }
    }
    this.finish();
  }

  returnUncalled() {
    const diff = this.bets[0] - this.bets[1];
    if (diff === 0) return;
    const seat = diff > 0 ? 0 : 1;
    const amount = Math.abs(diff);
    this.pay(seat, -amount);
    this.record({ type: 'refund', seat, amount });
  }

  finish(foldWinner) {
    this.returnUncalled();
    const showdown = foldWinner === undefined;
    const scores = showdown ? this.hole.map(cards => best([...cards, ...this.board])) : [];
    const winningSeat = foldWinner ?? (scores[0] === scores[1] ? null : Number(scores[1] > scores[0]));
    const amount = this.pot;
    if (winningSeat === null) {
      this.stacks[0] += amount / 2;
      this.stacks[1] += amount / 2;
    } else {
      this.stacks[winningSeat] += amount;
    }
    this.result = { winner: winningSeat, amount, scores };
    this.pot = 0;
    this.actor = null;
    this.pending = [];
  }

  actForBot() {
    if (this.actor !== 1) return;
    const [action, target] = botDecision({
      bigBlind:this.bigBlind, seat:1, cards:this.hole[1], board:this.board, pot:this.pot, log:this.log,
      opponents:1, position:this.button === 1 ? 'BTN/SB' : 'BB',
      legal:this.legal(), profile:this.profile, random:this.random
    });
    return action === 'raise' ? this.act('increase',target) : this.act(action);
  }
}

// A table draws distinct styles. Each player mixes actions independently
// on each decision, while their underlying tendencies persist between hands.
const styles = [
  // tight, aggression, bluff, size, steal, defend, c-bet, trap
  [ .12, .46, .015, .44, .09, .01, .23, .17], // selective
  [ .055,.75, .06,  .64, .42, .06, .62, .09], // tight aggressive
  [-.055,.78, .14,  .73, .60, .11, .68, .15], // loose aggressive
  [-.13, .16, .01,  .38, .04, .16, .09, .05], // calls widely
  [-.09, .9,  .25,  .98, .74, .12, .78, .06], // pressure
  [ .015,.48, .08,  .56, .19, .08, .18, .58], // check-raise
  [ 0,   .56, .08,  .52, .35, .08, .44, .22]  // balanced
];
function traits([tight,agg,bluff,size,steal,defend,cbet,trap]) {
  return {tight,agg,bluff,size,steal,defend,cbet,trap};
}
export function drawProfiles(count, random) {
  const pool = styles.slice();
  return Array.from({length:count}, () => {
    const [row] = pool.splice(Math.floor(random()*pool.length), 1);
    return traits(row.map((x,i) => i === 0 ? x+(random()-.5)*.05 : x*(.88+.24*random())));
  });
}

// Preserve the four existing tendencies when loading a pre-update table.
export function restoreProfile(saved, random) {
  if (!saved || !['tight','agg','bluff','size'].every(k => Number.isFinite(saved[k]))) {
    return drawProfiles(1,random)[0];
  }
  const distance = row => Math.abs(row[0]-saved.tight) + Math.abs(row[1]-saved.agg);
  const closest = styles.reduce((a,b) => distance(a)<distance(b) ? a : b);
  return {...traits(closest), ...saved};
}

// Only the acting seat's hand and public information enter the decision.
export function botDecision({bigBlind = BIG_BLIND, seat, cards, board, pot, log, opponents, position, legal, profile, random}) {
  const {price,toCall,min,max} = legal;
  const {tight,agg,bluff,size,steal,defend,cbet,trap} = profile;
  const pre = board.length === 0;
  const late = ['BTN','BTN/SB','CO'].includes(position);
  const extra = opponents - 1;
  const strength = botStrength(cards,board);
  const pressure = toCall/(pot+toCall);
  const boundary = log.findLastIndex(e => e.type === 'street');
  const round = log.slice(boundary+1);
  const raises = round.filter(e => e.type === 'bet' || e.type === 'raise');
  const limps = round.filter(e => e.type === 'call').length;
  const unopened = pre && !raises.length && !limps;
  const defense = pre && position === 'BB' && raises.length === 1 && price <= 3.5*bigBlind;
  const threshold = (pre ? .37 : .23) + tight + extra*.023 - (late ? .06 : 0)
    + pressure*(pre ? .46 : .8) + (pre ? Math.min(.25,Math.max(0,price*2/bigBlind-2)*.016) : 0)
    - (defense ? defend : 0);
  const value = strength > (pre ? .6 : .64) + tight*.45 + extra*.013;
  const premium = strength >= (pre ? .86 : .84);
  const checked = round.some(e => e.seat === seat && e.type === 'check');
  const scale = 1/(1+extra*.55);
  let chance = value ? agg : bluff*scale;
  if (pre) {
    if (!raises.length) {
      // Open wider on the button and isolate limpers. Some opponents limp behind.
      if (!value && unopened && late) {
        // A weak offsuit hand should only rarely steal, even for a loose player.
        const playability = Math.max(0, Math.min(1, (strength-.25)/.25));
        // The cutoff still has the button to act. Discount marginal opens.
        chance = steal * Math.max(.05, playability ** 2) * (position === 'CO' ? .7 : 1);
      } else if (!value) {
        chance = agg*(strength >= threshold ? .55 : .11);
      }
    } else {
      chance *= premium ? 1 : raises.length > 1 ? .09 : .45;
    }
  } else if (!price) {
    // Distinguish a continuation bet from a lead or a stab after checks.
    const previous = log.slice(0,boundary);
    const aggressor = previous.slice(previous.findLastIndex(e => e.type === 'street')+1)
      .findLast(e => e.type === 'bet' || e.type === 'raise');
    if (value) chance *= 1 - (late ? 0 : trap);
    else if (aggressor?.seat === seat) chance = cbet*scale;
    else if (late && round.length) chance = Math.max(bluff,steal*.65)*scale;
  } else {
    chance *= premium ? 1 : raises.length > 1 ? .08 : .38;
    if (checked && raises.length === 1) chance += trap*(value ? 1 : bluff*scale);
  }

  const affordable = (pre && !raises.length) || toCall <= pot*.45;
  const canBluff = affordable && (unopened && late || strength+.13 >= threshold || !pre);
  if (min !== null && (premium || canBluff || (value && strength >= threshold))
      && random() < Math.min(.97,chance)) {
    const fraction = size*(.68+.64*random());
    const target = pre && price === bigBlind
      ? bigBlind*(1.5+fraction*1.8+limps*.8)
      : price+(pot+toCall)*fraction;
    return ['raise', Math.max(min,Math.min(max,Math.round(target)))];
  }
  if (toCall && !premium && strength+random()*.13 < threshold) return ['fold'];
  return [toCall ? 'call' : 'check'];
}

export function botStrength(cards, board) {
  const ranks = cards.map(card => (card >> 2) + 2).sort((a, b) => b - a);
  if (!board.length) {
    const [high, low] = ranks;
    if (high === low) return 0.63 + high / 50;
    return 0.12 + (high + low) / 55
      + ((cards[0] & 3) === (cards[1] & 3) ? 0.08 : 0)
      + (high - low <= 2 ? 0.05 : 0);
  }

  const score = best([...cards, ...board]);
  const category = Math.floor(score / 15 ** 5);
  if (board.length === 5 && best(board) === score) return 0.35;
  const boardRanks = board.map(card => (card >> 2) + 2);
  // Discount hands that only supply kickers to the board's made ranks.
  // On the flop and turn, the public cards alone can't be scored by best().
  const counts = new Map();
  for (const rank of boardRanks) counts.set(rank,(counts.get(rank) || 0)+1);
  const shared = [...counts.values()];
  const kickerOnly = (category === 7 && shared.includes(4))
    || (category === 3 && shared.includes(3))
    || (category === 2 && shared.filter(n => n === 2).length === 2
        && Math.floor(score / 15 ** 3) % 15 === Math.min(...boardRanks.filter(r => counts.get(r) === 2)))
    || (category === 1 && shared.includes(2));
  if (!kickerOnly) {
    if (category >= 3) return Math.min(1, 0.78 + category * 0.03);
    if (category === 2 && !shared.includes(2)) return 0.76;
    if (category === 1 || category === 2) {
      // Rank the pair supplied by our hand against the other board ranks.
      // A shared pair does not by itself turn a weak pocket pair into value.
      const pocket = ranks[0] === ranks[1];
      const pair = pocket ? ranks[0] : ranks.find(r => counts.get(r) === 1);
      const higher = [...counts.keys()].filter(r => r > pair).length;
      if (category === 2) {
        const higherSingles = [...counts].filter(([r,n]) => n === 1 && r > pair).length;
        if (!higherSingles) return higher ? 0.62 : 0.70;
        return pocket ? 0.38 : 0.50;
      }
      if (!higher) return 0.72;
      if (!pocket) return 0.52;
      return higher === 1 ? 0.50 : higher === 2 ? 0.40 : 0.32;
    }
  }
  const suits = [0, 0, 0, 0];
  for (const card of [...cards, ...board]) suits[card & 3]++;
  if (board.length < 5 && cards.some(c => suits[c & 3] === 4)) return 0.49;
  return kickerOnly ? 0.24 + ranks[0]/60 : 0.20 + ranks[0]/180;
}
