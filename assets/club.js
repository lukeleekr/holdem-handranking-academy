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
export function layHand(pair,felt,key,folded){
  if(felt.dataset.hand!==key){
    felt.dataset.hand=key;
    felt.dataset.cover='no';
    felt.querySelectorAll('.flying').forEach(el=>el.remove());
  }
  pair.classList.add('pocket');
  pair.classList.toggle('mucked',folded);
  pair.setAttribute('role','button');
  pair.tabIndex=0;
  const labels=Array.from(pair.children,c=>c.getAttribute('aria-label')).join(', ');
  function update(){
    const covered=felt.dataset.cover==='yes';
    pair.classList.toggle('covered',covered);
    pair.setAttribute('aria-label',covered?'내 카드 펼치기':labels+' · 내 카드 덮기');
    pair.setAttribute('aria-pressed',String(!covered));
    for(const card of pair.children)card.setAttribute('aria-hidden',String(covered));
  }
  // Hold a covered pair to peek. Release restores the backs, and a
  // quick tap toggles between a fully readable hand and face down.
  let held=false,timer;
  pair.onpointerdown=e=>{
    if(!e.isPrimary)return;
    held=false;
    if(felt.dataset.cover!=='yes')return;
    pair.setPointerCapture(e.pointerId);
    timer=setTimeout(()=>{
      held=true;
      pair.classList.remove('covered');
      pair.classList.add('peek');
    },180);
  };
  pair.onpointerup=pair.onpointercancel=pair.onlostpointercapture=()=>{
    clearTimeout(timer);
    pair.classList.remove('peek');
    update();
  };
  pair.oncontextmenu=e=>e.preventDefault();
  pair.onclick=e=>{
    if(held && e.detail){held=false;return;}
    felt.dataset.cover=felt.dataset.cover==='yes'?'no':'yes';
    update();
    if(motion() && felt.dataset.cover==='no'){
      for(const card of pair.children)card.animate([
        {clipPath:'polygon(0 0, 12% 0, 0 12%,0 12%)',translate:'0 12px'},
        {clipPath:'polygon(0 0,100% 0,100% 100%,0 100%)',translate:'0 0'}
      ],{duration:360,easing:'ease-out'});
    }
  };
  pair.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pair.click();}};
  update();
}

// Coordinates come from the live seat and pot, including for split pots.
export function transfer(table,seat,type){
  if(!motion() || !table.offsetWidth || !table.animate)return;
  const target=table.querySelector('[data-seat="'+seat+'"]')||
    table.querySelector(seat?'.heads-up-seat-bot':'.heads-up-seat-player');
  const pot=table.querySelector('.heads-up-pot b');
  if(!target || !pot)return;
  const rect=table.getBoundingClientRect();
  function center(node){
    const r=node.getBoundingClientRect();
    return [r.left-rect.left+r.width/2,r.top-rect.top+r.height/2];
  }
  const fold=type==='fold',award=type==='award';
  const [x,y]=center(award?pot:target);
  const [tx,ty]=center(award?target:pot);
  for(let i=0;i<(fold?2:3);i++){
    const token=document.createElement('i');
    token.className='flying '+(fold?'discard':'disc');
    token.setAttribute('aria-hidden','true');
    table.append(token);
    const pose=(a,b,r)=>'translate('+a+'px,'+b+'px) translate(-50%,-50%) rotate('+r+'deg)';
    const rot=fold?110+i*24:50;
    const effect=token.animate([
      {transform:pose(x,y,0),opacity:0},
      {transform:pose(x+(tx-x)*.16,y+(ty-y)*.16,rot*.2),opacity:1,offset:.12},
      {transform:pose(tx+6*i,ty,rot),opacity:1,offset:.85},
      {transform:pose(tx+6*i,ty,rot),opacity:0}
    ],{duration:award?570:390,delay:i*48,easing:'ease-out',fill:'both'});
    effect.onfinish=()=>token.remove();
  }
}
