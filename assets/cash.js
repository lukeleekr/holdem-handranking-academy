import { best, shuffledDeck, botStrength } from './poker.js?v=20261214d';

export const streets = ['프리플롭','플롭','턴','리버'];
export const sizes = [50,100,200];
export function positions(n) {
  return n === 2 ? ['BTN/SB','BB'] : ['BTN','SB','BB', ...['UTG','HJ','CO'].slice(6-n)];
}
const sum = a => a.reduce((x,y) => x+y,0);
const seats = n => Array.from({length:n},(_,i)=>i);

// Build layers at live players' contribution caps. Folded chips fund the pots
// but never create additional eligible winners or separate odd-chip awards.
export function settle(paid, scores, button) {
  const n=paid.length;
  const order=seats(n).map(i=>(button+1+i)%n);
  const live=order.filter(i=>scores[i] !== null);
  const payouts=paid.map(()=>0), pots=[];
  let floor=0;
  const caps=[...new Set(live.map(i=>paid[i]))].sort((a,b)=>a-b);
  for (const cap of caps) {
    const amount=sum(paid.map(x=>Math.max(0,Math.min(x,cap)-floor)));
    floor=cap;
    if (!amount) continue;
    const eligible=live.filter(i=>paid[i]>=cap);
    const high=Math.max(...eligible.map(i=>scores[i]));
    const winners=eligible.filter(i=>scores[i]===high);
    winners.forEach((i,j)=>{ payouts[i]+=Math.floor(amount/winners.length)+Number(j<amount%winners.length); });
    pots.push({amount,winners});
  }
  if (sum(paid)!==sum(payouts)) throw Error('Unmatched contribution');
  return {pots,payouts};
}

// Tightness, aggression, bluff frequency, and sizing. Five variants per style.
const styles=[
  [.12,.45,.015,.44], [.055,.7,.06,.64], [-.055,.78,.16,.73],
  [-.13,.16,.01,.38], [-.09,.93,.31,.98], [.015,.35,.12,.56], [0,.56,.08,.52]
];
function profiles(n,random) {
  const pool=styles.flatMap(([tight,agg,bluff,size])=>[-2,-1,0,1,2].map(k=>
    ({tight:tight+.012*k,agg:agg-.032*k,bluff:bluff*(1+.1*k),size:size+.052*k})));
  return seats(n).map(i=>i ? pool.splice(Math.floor(random()*pool.length),1)[0] : null);
}

export class Cash {
  constructor(n=6,bb=100,random=Math.random) {
    if (!Number.isInteger(n)||n<2||n>6||!sizes.includes(bb)) throw RangeError('Table size');
    this.n=n;
    this.bb=bb;
    this.random=random;
    this.ids=seats(n);
    this.profiles=profiles(n,random);
    this.stacks=this.ids.map(()=>bb*2);
    this.number=0;
    this.button=n-1;
    this.start();
  }
  static restore(state,random=Math.random) {
    if (!state || !sizes.includes(state.bb) || ![2,3,4,5,6].includes(state.n)) return null;
    const g=Object.assign(Object.create(Cash.prototype),state,{random});
    try {
      if (![g.stacks,g.initial,g.bets,g.paid,g.hole,g.folded,g.acted,g.profiles,g.ids].every(x=>x.length===g.n)
        || g.ids.some((x,i)=>x!==i) || !Array.isArray(g.pending) || !Array.isArray(g.log)
        || g.board.length!==[0,3,4,5][g.street] || g.hole.some(h=>h.length!==2)
        || g.stacks.some(x=>!Number.isInteger(x)||x<0)
        || sum(g.initial)!==sum(g.stacks)+g.pot) return null;
      return g;
    } catch { return null; }
  }
  get pot(){return this.result ? 0 : sum(this.paid);}
  get actor(){return this.pending[0] ?? null;}
  get live(){return this.ids.filter(i=>!this.folded[i]);}
  get active(){return this.live.filter(i=>this.stacks[i]>0);}
  get position(){return this.ids.map(i=>positions(this.n)[(i-this.button+this.n)%this.n]);}
  order(first){return this.ids.map(i=>(first+i)%this.n);}
  start(){
    if (this.number && !this.result) return false;
    this.number++;
    this.button=(this.button+1)%this.n;
    this.stacks=this.stacks.map(x=>x||this.bb*2);
    this.initial=[...this.stacks];
    this.deck=shuffledDeck(this.random);
    this.hole=this.ids.map(()=>[]);
    for(let r=0;r<2;r++) for(const i of this.order(this.button+1)) this.hole[i].push(this.deck.pop());
    this.board=[]; this.street=0; this.log=[]; this.result=null;
    this.paid=this.ids.map(()=>0); this.folded=this.ids.map(()=>false);
    this.resetRound();
    const sb=(this.button+(this.n===2?0:1))%this.n, big=(sb+1)%this.n;
    this.pay(sb,Math.min(1,this.stacks[sb]),'SB');
    this.pay(big,Math.min(2,this.stacks[big]),'BB');
    this.pending=this.order(big+1);
    this.filter();
    return true;
  }
  resetRound(){
    this.bets=this.ids.map(()=>0);
    this.acted=this.ids.map(()=>null);
    this.lastRaise=2;
  }
  pay(seat,delta,type){
    this.stacks[seat]-=delta;
    this.bets[seat]+=delta;
    this.paid[seat]+=delta;
    this.log.push({street:this.street,seat,type,delta,total:this.bets[seat],pot:this.pot,allIn:!this.stacks[seat]});
  }
  filter(){
    const active=this.active;
    this.pending=this.live.length===1 ? [] : this.pending.filter(i=>
      active.includes(i) && (active.length>1 || this.bets[i]<Math.max(...this.bets)));
  }
  legal(){
    if(this.actor===null) return null;
    const i=this.actor;
    const price=Math.max(!this.street && this.active.length>1 ? 2 : 0,...this.bets);
    const max=this.bets[i]+this.stacks[i];
    const toCall=Math.min(this.stacks[i],price-this.bets[i]);
    const reopened=this.acted[i]===null || price-this.acted[i]>=this.lastRaise;
    const canRaise=this.active.length>1 && max>price && reopened;
    return {price,toCall,min:canRaise?Math.min(max,price+this.lastRaise):null,max};
  }
  act(type,target){
    const opts=this.legal();
    if(!opts) return false;
    const {price,toCall,min,max}=opts, i=this.actor;
    const raises=this.log.filter(x=>x.street===0 && x.type==='raise');
    const opportunity=!this.street && raises.length===1 && raises[0].seat!==i && min!==null;
    if(type==='raise'){
      if(min===null || !Number.isInteger(target) || target<min || target>max) return false;
      this.pay(i,target-this.bets[i],price?'raise':'bet');
      this.lastRaise=Math.max(this.lastRaise,target-price);
      this.pending=this.order(i+1).slice(0,-1);
    } else {
      if(toCall?!['fold','call'].includes(type):type!=='check') return false;
      this.pending.shift();
      if(type==='fold') this.folded[i]=true;
      this.pay(i,type==='call'?toCall:0,type);
    }
    this.log.at(-1).opportunity=opportunity;
    this.acted[i]=this.bets[i];
    this.filter();
    return true;
  }
  // Advance one street at a time so an all-in runout can be paused and saved.
  advance(){
    if(this.actor!==null || this.result) return false;
    const [a,b]=this.ids.slice().sort((a,b)=>this.bets[b]-this.bets[a]);
    if(this.bets[a]>this.bets[b]) this.pay(a,this.bets[b]-this.bets[a],'refund');
    if(this.live.length===1 || this.street===3){
      const showdown=this.live.length>1;
      const scores=this.ids.map(i=>this.folded[i]?null:showdown?best([...this.hole[i],...this.board]):0);
      const {pots,payouts}=settle(this.paid,scores,this.button);
      this.result={scores,showdown,pots,payouts,amount:this.pot};
      this.stacks=this.stacks.map((x,i)=>x+payouts[i]);
      return true;
    }
    this.street++;
    this.deck.pop();
    const cards=Array.from({length:this.street===1?3:1},()=>this.deck.pop());
    this.board.push(...cards);
    this.log.push({street:this.street,type:'street',cards,pot:this.pot});
    this.resetRound();
    this.pending=this.order(this.button+1);
    this.filter();
    return true;
  }
  bot(){
    const i=this.actor;
    if(!i) return false;
    const {tight,agg,bluff,size}=this.profiles[i];
    const {price,toCall,min,max}=this.legal();
    const strength=botStrength(this.hole[i],this.board);
    const field=this.live.length-2;
    const position=this.position[i];
    const late=['BTN','BTN/SB','CO'].includes(position);
    const pressure=toCall/(this.pot+toCall);
    const pre=!this.street;
    const threshold=(pre?.37:.23)+tight+field*.023-(late?.06:0)+
      pressure*(pre?.46:.8)+(pre?Math.min(.25,Math.max(0,price-2)*.016):0);
    const steal=this.random()<bluff/(1+field*.55) && toCall<=this.pot*.45;
    if(toCall && !steal && strength+this.random()*.13<threshold) return this.act('fold');
    const value=strength>(pre?.6:.64)+tight*.45+field*.013;
    if(min!==null && (steal || this.random()<agg*(value?1:pre&&price===2?.53:.13))){
      const amount=pre && price===2 ? 4+Math.round(3*size) : price+Math.round((this.pot+toCall)*size);
      return this.act('raise',Math.max(min,Math.min(max,amount)));
    }
    return this.act(toCall?'call':'check');
  }
}

export function handStats(game){
  const pre=game.log.filter(e=>e.street===0 && e.seat===0);
  const pfr=pre.some(e=>e.type==='raise');
  return {position:game.position[0],net:game.stacks[0]-game.initial[0],
    won:game.result.payouts[0]>0, vpip:pfr||pre.some(e=>e.type==='call'), pfr,
    opportunity:pre.some(e=>e.opportunity), three:pre.some(e=>e.opportunity&&e.type==='raise')};
}
