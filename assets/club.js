export function clubMenu(el){
  const ledger=el('ledger'), settings=el('clubSettings');
  const logs=el('openLedger'),menu=el('openSettings');
  function sync(){
    logs.setAttribute('aria-expanded',String(ledger.open));
    menu.setAttribute('aria-expanded',String(!settings.hidden));
  }
  logs.onclick=()=>{settings.hidden=true;ledger.open=!ledger.open;sync();};
  menu.onclick=()=>{ledger.open=false;settings.hidden=!settings.hidden;sync();};
  ledger.addEventListener('toggle',sync);
}

export function setupRaise(ui){
  const toggle=ui['raise-toggle'];
  toggle.onclick=()=>{
    const expanded=ui.raise.classList.toggle('editing');
    toggle.setAttribute('aria-expanded',String(expanded));
    if(expanded)ui.raise.scrollIntoView({block:'nearest'});
  };
  return price=>{
    toggle.hidden=ui.raise.hidden;
    toggle.textContent=price?'레이즈':'베팅';
    toggle.setAttribute('aria-expanded','false');
    ui.raise.classList.remove('editing');
  };
}

const motion=()=>!matchMedia('(prefers-reduced-motion: reduce)').matches;
export function layHand(pair,felt,key,folded,finished=false){

  if(felt.dataset.hand!==key){
    felt.dataset.hand=key;
    felt.dataset.cover='yes';
    felt.querySelectorAll('.flying').forEach(el=>el.remove());
  }
  if(finished)felt.dataset.cover='no';
  pair.classList.add('pocket');
  pair.classList.toggle('mucked',folded);
  pair.setAttribute('role','button');
  pair.tabIndex=0;
  pair.querySelector('.peel-zone')?.remove();
  const cards=Array.from(pair.children);
  const labels=cards.map(c=>c.getAttribute('aria-label')).join(', ');
  const grip=document.createElement('span');
  grip.className='peel-zone';
  grip.setAttribute('aria-hidden','true');
  pair.append(grip);
  function update(){
    const covered=felt.dataset.cover==='yes';
    pair.classList.toggle('covered',covered);
    pair.setAttribute('aria-label',covered?'내 카드 펼치기':labels+' · 내 카드 덮기');
    for(const card of cards)card.setAttribute('aria-hidden',String(covered));
  }
  let pointer=null,startY,travel,moved=false;
  function peel(amount){
    pair.style.setProperty('--lift',String(amount));
    pair.classList.toggle('peeling',amount>0);
  }
  pair.onpointerdown=e=>{
    if(!e.isPrimary || e.button!==0)return;
    moved=false;
    if(e.target!==grip)return;
    pointer=e.pointerId;
    startY=e.clientY;
    travel=Math.max(60,pair.offsetHeight*.72);
    pair.setPointerCapture(pointer);
  };
  pair.onpointermove=e=>{
    if(pointer!==e.pointerId)return;
    const dy=startY-e.clientY;
    if(Math.abs(dy)>5)moved=true;
    if(moved && felt.dataset.cover==='yes')peel(Math.max(0,Math.min(1,dy/travel)));
  };
  pair.onpointerup=pair.onpointercancel=pair.onlostpointercapture=e=>{
    if(pointer!==e.pointerId)return;
    pointer=null;
    peel(0);
  };
  pair.oncontextmenu=e=>e.preventDefault();
  pair.onclick=e=>{
    if(moved && (e.detail || e.pointerType)){moved=false;return;}
    felt.dataset.cover=felt.dataset.cover==='yes'?'no':'yes';
    update();
  };
  pair.onkeydown=e=>{
    if(e.key==='Enter'||e.key===' ')e.preventDefault();
    if(e.key==='Enter' && !e.repeat)pair.click();
  };
  pair.onkeyup=e=>{if(e.key===' ')pair.click();};
  peel(0);
  update();
}

// A compressed visual scale keeps even a multi-way all-in clear of the board.
// The text counter always uses the exact amount from the engine.
export function stackHeights(amount){
  const visible=Math.min(60,Math.floor(1.22*Math.sqrt(amount)+2*Math.log2(1+amount)),amount);
  const heights=[0,0,0,0,0,0];
  const columns=6;
  for(let i=0;i<visible;i++)heights[i<36?Math.floor(i/6):i%columns]++;
  return heights;
}

export function pile(table,amount,deposit=0){
  const pot=table.querySelector('.heads-up-pot');
  let rack=pot.querySelector('.rack');
  if(!rack){
    rack=document.createElement('span');
    rack.className='rack';
    rack.setAttribute('aria-hidden','true');
    for(let i=0;i<6;i++)rack.append(document.createElement('span'));
    pot.append(rack);
  }
  const heights=stackHeights(amount);
  const before=stackHeights(deposit>0?Math.max(0,amount-deposit):amount);
  Array.from(rack.children).forEach((stack,i)=>{
    while(stack.childElementCount>heights[i])stack.lastElementChild.remove();
    while(stack.childElementCount<heights[i]){
      const chip=document.createElement('i');
      chip.style.bottom=stack.childElementCount*.57+'cqw';
      if(stack.childElementCount>=before[i] && motion())chip.className='land';
      stack.append(chip);
    }
  });
}

// Coordinates come from the actual seat and chip stacks, including split pots.
export function transfer(table,seat,type,amount=0){
  if(!motion() || !table.offsetWidth || !table.animate)return;
  const target=table.querySelector('[data-seat="'+seat+'"]')||
    table.querySelector(seat?'.heads-up-seat-bot .heads-up-seat-info':'.heads-up-seat-player .heads-up-seat-info');
  if(!target)return;
  const rect=table.getBoundingClientRect();
  const center=node=>{
    const r=node.getBoundingClientRect();
    return [r.left-rect.left+r.width/2,r.top-rect.top+r.height/2];
  };
  const fold=type==='fold',award=type==='award';
  const stacks=Array.from(table.querySelectorAll('.rack>span'));
  const filled=stacks.filter(s=>s.childElementCount);
  const pots=fold?[table.querySelector('.heads-up-pot')]:filled.length?filled:stacks;
  const count=fold?2:Math.min(8,Math.ceil(Math.log2(1+amount)));
  for(let i=0;i<count;i++){
    const token=document.createElement('i');
    token.className='flying '+(fold?'discard':'disc');
    token.setAttribute('aria-hidden','true');
    const stack=pots[i%pots.length];
    const [x,y]=center(award?stack:target);
    const [tx,ty]=center(award?target:stack);
    table.append(token);
    const spin=fold?130:300;
    const pose=(a,b,r,s)=>'translate('+a+'px,'+b+'px) translate(-50%,-50%) rotate('+r+'deg) scale('+s+')';
    const effect=token.animate([
      {transform:pose(x,y,0,.7),opacity:1},
      {transform:pose((x+tx)/2+(i%3-1)*9,(y+ty)/2-Math.min(55,rect.height*.082),spin*.5,1.28),opacity:1,offset:.48},
      {transform:pose(tx,ty,spin,.85),opacity:1,offset:.91},
      {transform:pose(tx,ty,spin,.72),opacity:0}
    ],{duration:award?490:350,delay:i*19,easing:'ease-in-out',fill:'backwards'});
    effect.onfinish=()=>token.remove();
  }
}
