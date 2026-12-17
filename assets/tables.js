import {clubMenu,setupRaise,layHand,transfer,pile} from './club.js?v=20261217b';
import {Cash, streets, sizes, handStats, positions} from './cash.js?v=20261217b';
import {setLevels,cardLabel,handName} from './poker.js?v=20261217b';
import {cardTile,mountHeadsUp,showAdditional} from './heads-up.js?v=20261217b';
import {mountLedger} from './ledger.js?v=20261217b';
import {createHistory} from './hand-history.js?v=20261217b';
import {coloredCards} from './card-suits.js?v=20261217b';
import {actionCue} from './table-sound.js?v=20261217b';

const PREF='holdem-cash-select-v1', SAVE='holdem-cash-hand-v1-';
const title=(g,i)=>i?g.position[i]:'나';
const signed=x=>(x>0?'+':'')+x;
const cards=list=>list.map(cardLabel).join(' ');
const pct=(x,n)=>n?Math.round(100*x/n)+'%':'–';
const labels={SB:'SB',BB:'BB',check:'체크',fold:'폴드',call:'콜',bet:'베팅',raise:'레이즈',refund:'반환'};
const clock=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',dateStyle:'short',timeStyle:'medium'});
const roomKey=g=>g.n+'-'+g.bb;

function action(e){
  if(!e) return '';
  if(e.type==='street') return streets[e.street]+' · '+cards(e.cards);
  const amount=e.type==='raise'?e.total:Math.abs(e.delta);
  return labels[e.type]+(amount?' '+amount:'')+(e.allIn?' 올인':'');
}
function line(g,e){
  if(e.type==='street') return action(e);
  return title(g,e.seat)+' · '+action(e)+(e.type==='raise'?' (+'+e.delta+')':'')+' · 팟 '+e.pot;
}
function awards(g){
  return g.result.pots.map(({amount,winners},j)=>
    (j?'사이드 '+j:'메인')+' 팟 '+amount+'칩 → '+winners.map(i=>title(g,i)+
      (g.result.showdown?' '+handName(g.result.scores[i]):'')).join(' · ')).join('\n');
}
function record(g){
  const stamp=clock.format(g.finished);
  const stats=handStats(g);
  const text=[
    '핸드 '+g.number+' · '+stamp+' KST · '+g.n+'인 '+g.bb+'BB 시작 · 블라인드 '+g.bigBlind/2+'/'+g.bigBlind+'칩',
    ...g.ids.map(i=>(i?'':'나 ')+g.position[i]+' · '+g.initial[i]+'칩'),
    '내 카드 '+cards(g.hole[0]),'프리플롭',...g.log.map(e=>line(g,e)),
    ...(g.result.showdown?g.live.map(i=>title(g,i)+' '+cards(g.hole[i])+' '+handName(g.result.scores[i])):[]),
    awards(g),...g.ids.map(i=>title(g,i)+' · 기여 '+g.paid[i]+' · 수령 '+g.result.payouts[i]+' · 잔액 '+g.stacks[i]),
    '내 손익 '+signed(stats.net)+'칩'
  ].join('\n');
  return {day:stamp.slice(0,10),id:g.session+'/'+g.number,room:roomKey(g),stats,text,finished:g.finished};
}

const SPEED_KEY='holdem-table-speed-v1';
const delays={
  slow:   {action:1650, street:2100, allIn:2350, end:1750},
  normal: {action:1000, street:1300, allIn:1500, end:1050},
  fast:   {action:490, street:560, allIn:680, end:410}
};

export function mountTables(root,sound){

  const el=id=>root.querySelector('#'+id);
  clubMenu(el);
  const speed=el('tableSpeed');
  try {
    const key=localStorage.getItem(SPEED_KEY);
    if(Object.hasOwn(delays,key)) speed.value=key;
  } catch {}
  const delayFor=event=>delays[speed.value][event];
  speed.onchange=()=>{
    try { localStorage.setItem(SPEED_KEY,speed.value); } catch {}
    schedule();
  };
  const count=el('cashCount'),depth=el('cashDepth'),day=el('cashDay');
  const history=createHistory('holdem-cash-history-v1');
  const classic=createHistory();
  mountLedger(el,history,classic,record,SAVE);
  const controls=el('legacyRoom').querySelector('.heads-up-controls').cloneNode(true);
  for(const attr of ['id','for','aria-describedby']){
    controls.querySelectorAll('['+attr+']').forEach(x=>x.setAttribute(attr,x.getAttribute(attr).replace('headsUp','cash')));
  }
  el('cashControls').append(controls);
  const ui=Object.fromEntries([...controls.querySelectorAll('[data-game]')].map(x=>[x.dataset.game,x]));
  const resetRaise=setupRaise(ui);
  const felt=el('cashRoom').querySelector('.cash-felt');
  const presets=['half-pot','full-pot','max'];
  let g,legacy,visible=true,timer,records=[],revision=0;
  const levels=el('blindLevels');
  function showBlinds(game,persist){
    const bb=game.bigBlind;
    el('blindInfo').textContent='블라인드 '+bb/2+'/'+bb+'칩';
    levels.checked=!!game.nextLevel;
    el('blindNext').textContent=game.nextLevel
      ? '#'+game.nextLevel+'부터 '+bb+'/'+bb*2+'칩' : '';
    levels.onchange=()=>{
      setLevels(game,levels.checked);
      persist();
      showBlinds(game,persist);
    };
  }
  const onTable=()=>visible && !document.hidden && g;
  let unreadable=false;
  function save(){
    try {
      const key=SAVE+roomKey(g);
      if(unreadable){
        const raw=localStorage.getItem(key);
        if(raw!==null)localStorage.setItem('holdem-recovery:'+key+':'+Date.now(),raw);
        unreadable=false;
      }
      localStorage.setItem(key,JSON.stringify(g));
      el('cashNotice').textContent='';
    } catch { el('cashNotice').textContent='이 핸드를 저장하지 못했어요. 화면을 닫으면 진행 상황이 사라질 수 있어요.'; }
  }
  function report(){
    const rows=records.filter(r=>r.day===day.value);
    const group=rows.map(r=>r.stats);
    const total=group.reduce((a,r)=>a+r.net,0);
    el('cashExport').disabled=!group.length;
    day.disabled=!records.length;
    el('cashInfo').textContent=g.n+'인 · '+g.bb+'BB 시작 · 한국시간 기준'+(rows.length?' · '+rows.length+'핸드 · '+signed(total)+'칩':' · 이 테이블에 기록이 없습니다. 위에서 전체 기록을 확인하세요.');
    const table=el('cashReport');
    table.replaceChildren();
    if(!rows.length)return;
    const tr=pos=>{
      const a=group.filter(x=>pos==='전체'||x.position===pos);
      const num=k=>a.filter(x=>x[k]).length;
      const values=[pos,a.length,pct(num('won'),a.length),signed(a.reduce((v,x)=>v+x.net,0)),pct(num('vpip'),a.length),pct(num('pfr'),a.length),pct(num('three'),num('opportunity'))];
      return '<tr>'+values.map(v=>'<td>'+v+'</td>').join('')+'</tr>';
    };
    table.innerHTML='<table><thead><tr><th>자리</th><th>핸드</th><th>승률</th><th>손익</th><th>VPIP</th><th>PFR</th><th>3벳</th></tr></thead><tbody>'+
      ['전체',...positions(g.n)].map(tr).join('')+'</tbody></table>';
  }
  async function refresh(){
    const version=++revision;
    const data=await history.read();
    if(version!==revision || !g)return;
    records=data.records.filter(r=>r.room===roomKey(g)).sort((a,b)=>a.finished-b.finished);
    const dates=[...new Set(records.map(r=>r.day))].reverse();
    const selected=day.value;
    day.replaceChildren(...(dates.length?dates.map(d=>new Option(d,d)):[new Option('기록 없음','')]));
    if(dates.includes(selected))day.value=selected;
    report();
    if(!data.stored || data.temporary) el('cashNotice').textContent='일부 복기 기록은 임시 보관 중입니다. 종료 전에 TXT로 저장하세요.';
  }
  day.onchange=report;
  root.addEventListener('ledger-scan',refresh);
  el('cashExport').onclick=()=>{
    const rows=records.filter(r=>r.day===day.value);
    if(!rows.length)return;
    const link=document.createElement('a');
    const text=rows.map(r=>r.text).join('\n\n');
    link.href=URL.createObjectURL(new Blob(['\uFEFF',text],{type:'text/plain;charset=utf-8'}));
    link.download='holdem-'+roomKey(g)+'-'+day.value+'.txt';
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  };
  function seat(i){
    const box=document.createElement('div');
    box.dataset.seat=i;
    const win=g.result?.payouts[i];
    const show=g.result?.showdown && !g.folded[i];
    box.className='cash-seat'+(!i?' cash-player':'')+(g.actor===i?' turn':'')+(g.folded[i]?' out':'')+(win?' paid':'');
    const last=g.log.findLast(e=>e.seat===i && e.street===g.street && e.type!=='refund');
    const label=g.folded[i]?'폴드':win?'수령 '+win:g.result?(show?handName(g.result.scores[i]):''):
      !g.stacks[i]?'올인 '+g.paid[i]:g.actor===i?'● 차례':action(last)||'대기';
    box.innerHTML='<strong>'+g.position[i]+'</strong>';
    if(i && show){
      const pair=document.createElement('div');
      pair.className='shown';pair.innerHTML=coloredCards(cards(g.hole[i]));box.append(pair);
    }
    const chips=document.createElement('div');
    if(i && !show && !g.folded[i]) chips.innerHTML='<span class="down"></span><span class="down"></span> ';
    chips.append(g.stacks[i]+'칩');
    const move=document.createElement('small');move.textContent=label;
    box.append(chips,move);
    if(!g.result){
      const total=document.createElement('small');
      total.textContent=g.bets[i]?'합 '+g.bets[i]:'';
      box.append(total);
    }
    return box;
  }
  function draw(reveal=0,deposit=0){
    showBlinds(g,save);
    felt.dataset.count=g.n;
    el('cashSeats').replaceChildren(...g.ids.slice(1).map(seat));
    const bottom=el('cashBottom'),key=g.session+'/'+g.number;
    if(felt.dataset.hand!==key || g.result){
      const pair=document.createElement('div');
      pair.className='heads-up-cards';
      pair.append(...g.hole[0].map(cardTile));
      layHand(pair,felt,key,g.folded[0],!!g.result);
      bottom.replaceChildren(seat(0),pair);
    }else{
      bottom.firstElementChild.replaceWith(seat(0));
      bottom.lastElementChild.classList.toggle('mucked',g.folded[0]);
    }
    el('cashStreet').textContent='#'+g.number+' · '+streets[g.street];
    el('cashPot').textContent='팟 '+(g.result?.amount??g.pot)+'칩';
    pile(felt,g.result?0:g.pot,deposit);
    const board=Array.from({length:5},(_,i)=>{
      const card=cardTile(g.board[i]??null);
      const j=i-g.board.length+reveal;
      if(i<g.board.length && j>=0 && !matchMedia('(prefers-reduced-motion: reduce)').matches){
        card.classList.add('heads-up-card-deal');
        card.style.animationDelay=j*66+'ms';
      }
      return card;
    });
    el('cashBoard').replaceChildren(...board);
    el('cashLog').replaceChildren(...g.log.map(e=>{
      const li=document.createElement('li');li.innerHTML=coloredCards(line(g,e));return li;
    }));
    el('cashSkip').hidden=!g.folded[0] || !!g.result;
    ui.next.hidden=!g.result;
    ui.actions.hidden=g.actor!==0;
    if(g.result){
      const net=handStats(g).net;
      ui.status.textContent=awards(g)+'\n내 손익 '+signed(net)+'칩';
      ui.next.textContent=g.stacks[0]?'다음 핸드':'다시 입장 · '+g.bb*2+'칩';
      return;
    }
    const last=g.log.at(-1);
    const info=last.type==='street'?streets[g.street]+' 공개':title(g,last.seat)+' '+action(last);
    ui.status.textContent=info+(g.actor===null?'':g.actor?' · '+title(g,g.actor)+' 차례':' · 내 차례');
    if(g.actor!==0)return;
    const {price,toCall,min,max}=g.legal();
    ui.fold.hidden=!toCall;
    ui.match.textContent=toCall?'콜 '+toCall+'칩'+(toCall===g.stacks[0]?' · 올인':''):'체크';
    ui.raise.hidden=min===null;
    resetRaise(price);
    if(min===null)return;
    Object.assign(ui.amount,{min,max,value:min});
    ui['raise-button'].textContent=price?'레이즈':'베팅';
    ui.range.textContent=min+'~'+max+'칩';
    const values=[price+Math.round((g.pot+toCall)/2),price+g.pot+toCall,max];
    presets.forEach((key,i)=>{
      ui[key].value=values[i];
      ui[key].disabled=values[i]<min||values[i]>max;
    });
    preset();
  }
  function preset(key){
    showAdditional(ui,g.bets[0]);
    presets.forEach(k=>ui[k].setAttribute('aria-pressed',String(key===k)));
  }
  for(const key of presets)ui[key].onclick=()=>{ui.amount.value=ui[key].value;preset(key);};
  ui.amount.oninput=()=>preset();

  function schedule(){
    clearTimeout(timer);
    if(!onTable() || g.result || g.actor===0)return;
    const last=g.log.at(-1);
    const delay=delayFor(last.type==='street'?'street':last.allIn?'allIn':g.actor===null?'end':'action');
    timer=setTimeout(()=>{
      if(!onTable())return;
      if(g.actor===null)g.advance();else g.bot();
      changed();
    },delay);
  }
  function changed(){
    const e=g.log.at(-1);
    if(g.result){
      g.finished=Date.now();
      const net=handStats(g).net;
      sound.play(net>0?'win':net<0?'loss':'split');
      history.save(record(g)).then(refresh);
    } else sound.play(actionCue(e));
    save();
    draw(!g.result && e.type==='street'?e.cards.length:0,e.delta);
    if(g.result){
      g.result.payouts.forEach((amount,i)=>{if(amount)transfer(felt,i,'award',amount);});
    }else if(e.type==='fold'||e.delta>0)transfer(felt,e.seat,e.type,e.delta);
    schedule();
  }
  function move(type){
    if(!onTable() || g.actor!==0)return;
    sound.unlock();
    if(g.act(type,ui.amount.valueAsNumber)) changed();
  }
  ui.match.onclick=()=>move(g.legal()?.toCall?'call':'check');
  ui.fold.onclick=()=>move('fold');
  ui.raise.onsubmit=e=>{e.preventDefault();move('raise');};
  el('cashSkip').onclick=()=>{
    if(!onTable() || !g.folded[0] || g.result)return;
    clearTimeout(timer);
    sound.unlock();
    // Play through the same legal actions without intermediate renders or cues.
    while(!g.result){
      if(!(g.actor===null ? g.advance() : g.bot()))break;
    }
    changed();
  };
  ui.next.onclick=()=>{
    if(!onTable()||!g.result)return;
    sound.unlock();g.start();sound.stop();sound.play('deal');save();draw(0,g.pot);
    for(const e of g.log)transfer(felt,e.seat,e.type,e.delta);
    schedule();
  };

  function select(fresh=false){
    clearTimeout(timer);revision++;
    sound.stop();
    const old=count.value==='legacy';
    el('legacyRoom').hidden=!old;
    el('cashRoom').hidden=old;
    depth.hidden=el('cashNew').hidden=old;
    el('headsUpTitle').textContent=old?'1대1 홀덤':count.value+'인 홀덤';
    try { localStorage.setItem(PREF,JSON.stringify([count.value,depth.value])); } catch {}
    if(old){
      g=null;
      if(!legacy)legacy=mountHeadsUp(el('legacyRoom'),sound,delayFor,showBlinds,classic);else legacy(true);
      return;
    }
    legacy?.(false);
    const n=Number(count.value),bb=Number(depth.value);
    g=null;
    unreadable=false;
    if(!fresh){
      try {
        const raw=localStorage.getItem(SAVE+n+'-'+bb);
        const loaded=Cash.restore(JSON.parse(raw));
        if(loaded?.n===n && loaded.bb===bb)g=loaded;
        else unreadable=raw!==null;
      } catch {unreadable=true;}
    }
    if(!g){
      g=new Cash(n,bb,Math.random,fresh && levels.checked);save();sound.play('deal');
    } else if(g.result)history.save(record(g)).then(refresh);
    records=[];day.replaceChildren();report();refresh();
    draw();schedule();
  }
  count.onchange=depth.onchange=()=>{select();sound.unlock();};
  el('cashNew').onclick=()=>{
    if(confirm('상대 성향을 새로 뽑고 스택과 핸드를 초기화할까요? 완료한 복기 기록은 남습니다.')){
      select(true);sound.unlock();
    }
  };
  try {
    const [n,bb]=JSON.parse(localStorage.getItem(PREF))||[];
    if(['legacy','2','3','4','5','6'].includes(n) && sizes.includes(+bb)){
      count.value=n;depth.value=bb;
    }
  } catch {}
  document.addEventListener('visibilitychange',schedule);
  select();
  return active=>{
    visible=active;
    if(!g)legacy(active);
    else if(!active)sound.release();
    schedule();
  };
}
