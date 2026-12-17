import {Cash,sizes} from './cash.js?v=20261217b';
import {HeadsUp,validSession} from './poker.js?v=20261217b';
import {handRecord} from './hand-history.js?v=20261217b';

export const signed=n=>n===0?'0':(n>0?'+':'')+n.toLocaleString('ko-KR');
const roomName=room=>room==='legacy'?'기존 1대1':room==='unknown'?'테이블 미상':room.replace('-','인 · ')+'BB';
function netOf(row){
  if(Number.isSafeInteger(row.stats?.net))return row.stats.net;
  const m=row.text?.match(/내 손익 ([+-]?(?:\d+|\d{1,3}(?:,\d{3})+))칩[ \t]*$/m);
  const value=m?Number(m[1].replaceAll(',','')):NaN;
  return Number.isSafeInteger(value)?value:null;
}

export function summarize(records,from='',to='',room=''){
  let gain=0,loss=0,unknown=0;
  const rows=records.filter(r=>(!from||r.day>=from)&&(!to||r.day<=to)&&(!room||room===r.room));
  for(const r of rows){
    const net=netOf(r);
    if(net===null)unknown++;
    else if(net>0)gain+=net;
    else loss-=net;
  }
  return {rows,gain,loss,net:gain-loss,unknown};
}

export function mountLedger(el,cash,classic,record,prefix){
  const box=el('ledger'),from=el('ledgerFrom'),to=el('ledgerTo'),room=el('ledgerRoom');
  const status=el('ledgerStatus'),download=el('ledgerExport'),days=el('ledgerDays');
  let records=[],selected=[],revision=0,recovered=0,limited=false,scanFailed=false;
  const backups=el('ledgerBackups');
  const backupKeys=()=>Object.keys(localStorage).filter(k=>k.startsWith('holdem-recovery:'));
  function render(){
    const invalid=from.value && to.value && from.value>to.value;
    const result=summarize(records,from.value,to.value,room.value);
    selected=result.rows;
    download.disabled=!selected.length;
    const partial=limited||result.unknown>0;
    for(const [id,n] of [['Gain',result.gain],['Loss',-result.loss],['Net',result.net]])
      el('ledger'+id).textContent=selected.length>result.unknown?signed(n):'—';
    status.textContent=invalid?'종료일을 시작일 이후로 선택하세요.':
      !selected.length?'선택한 조건에 표시할 기록이 없습니다.':
      (partial?'확인된 기록만 합산 · ':'')+selected.length+'핸드'+
      (result.unknown?' · 손익 미확인 '+result.unknown+'건 제외':'');
    days.replaceChildren();
    const groups=new Map();
    for(const r of selected){
      if(!groups.has(r.day))groups.set(r.day,[]);
      groups.get(r.day).push(r);
    }
    for(const [day,rows] of groups){
      const section=document.createElement('details'),heading=document.createElement('summary');
      const {net,unknown}=summarize(rows);
      heading.textContent=day+' · '+rows.length+'핸드';
      const value=document.createElement('span');
      value.textContent=unknown?'일부 미확인':signed(net)+'칩';
      heading.append(value);
      section.append(heading);
      section.ontoggle=()=>{
        if(!section.open || section.children.length>1)return;
        const pre=document.createElement('pre');
        pre.textContent=rows.map(r=>roomName(r.room)+'\n'+r.text).join('\n\n');
        section.append(pre);
      };
      days.append(section);
    }
  }
  async function refresh(){
    const version=++revision;
    const [c,h]=await Promise.all([cash.read(),classic.read()]);
    if(version!==revision)return;
    records=[...c.records.map(r=>typeof r.room==='string' && r.room?r:{...r,room:'unknown'}),...h.records.map(r=>({...r,room:'legacy'}))]
      .sort((a,b)=>b.day.localeCompare(a.day)||(b.finished??b.finishedAt??0)-(a.finished??a.finishedAt??0));
    const rooms=[...new Set(records.map(r=>r.room))].sort();
    const prior=room.value;
    room.replaceChildren(new Option('모든 테이블',''),...rooms.map(k=>new Option(roomName(k),k)));
    if(rooms.includes(prior))room.value=prior;
    limited=!c.stored||!h.stored||scanFailed;
    el('ledgerCount').textContent=limited?'일부 미확인':records.length+'핸드';
    const notices=[];
    backups.hidden=true;
    try{
      const count=backupKeys().length;
      if(count){
        notices.push('읽지 못한 이전 저장본 '+count+'개를 별도 보관 중입니다. 사본은 합산하지 않습니다.');
        backups.hidden=false;
      }
    }catch{notices.push('이전 저장본 보관 여부를 확인하지 못했어요.');}
    if(records.length)notices.push(records.at(-1).day+' ~ '+records[0].day+' · 2~6인 '+c.records.length+'핸드 · 기존 1대1 '+h.records.length+'핸드');
    else if(!limited)notices.push('이 앱의 저장 공간에서 정산이 끝난 기록을 찾지 못했어요.');
    if(recovered)notices.push('누락된 '+recovered+'핸드를 복구했어요.');
    if(limited)notices.push('일부 저장 공간을 읽지 못했어요. 기록 다시 찾기를 눌러 주세요.');
    if(c.temporary+h.temporary)notices.push('저장 대기 중인 기록이 있어요. 종료 전 전체 기간 TXT를 받아 두세요.');
    el('ledgerSource').textContent=notices.join(' ');
    render();
  }
  async function scan(){
    const button=el('ledgerScan');
    if(button.disabled)return;
    button.disabled=true;
    scanFailed=false;
    // Read before the active table starts or resumes. Only settled snapshots
    // with a real finish time can supply a missing hand.
    const jobs=[cash.retry(),classic.retry()];
    for(let n=2;n<=6;n++)for(const bb of sizes){
      try{
        const raw=JSON.parse(localStorage.getItem(prefix+n+'-'+bb));
        if(!raw?.result)continue;
        const g=Cash.restore(raw);
        if(g?.n===n && g.bb===bb && Number.isFinite(g.finished))
          jobs.push(cash.save(record(g),false));
        else scanFailed=true;
      }catch{scanFailed=true;}
    }
    try{
      const saved=JSON.parse(localStorage.getItem('holdem-practice-active-hand-v1'));
      if(saved?.hand?.result){
        const g=HeadsUp.restore(saved.hand);
        if(g && validSession(saved.session) && Number.isFinite(saved.finishedAt))
          jobs.push(classic.save(handRecord(g,saved.session,saved.finishedAt),false));
        else scanFailed=true;
      }
    }catch{scanFailed=true;}
    try{
      for(const count of await Promise.all(jobs))recovered+=Number(count);
      await refresh();
      box.closest('#view-play').dispatchEvent(new Event('ledger-scan'));
      el('legacyRoom').dispatchEvent(new Event('ledger-scan'));
    }finally{button.disabled=false;}
  }
  for(const input of [from,to,room])input.onchange=render;
  el('ledgerAll').onclick=()=>{from.value=to.value='';render();};
  el('ledgerScan').onclick=scan;
  function saveFile(name,content,type){
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([content],{type}));
    link.download=name;
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  };
  download.onclick=()=>{
    if(selected.length)saveFile('holdem-'+selected.at(-1).day+'_'+selected[0].day+'.txt',
      '\uFEFF'+selected.map(r=>r.text).join('\n\n'),'text/plain;charset=utf-8');
  };
  backups.onclick=()=>{
    try{
      const entries=backupKeys().map(k=>[k,localStorage.getItem(k)]);
      if(!entries.length || entries.some(([,raw])=>raw===null))return refresh();
      saveFile('holdem-recovery.json',JSON.stringify(Object.fromEntries(entries)),'application/json');
    }catch{status.textContent='저장본 사본을 내려받지 못했어요. 원본은 그대로 보관 중입니다.';}
  };
  box.ontoggle=()=>{if(box.open)refresh();};
  window.addEventListener('holdem-finished',refresh);
  window.addEventListener('focus',refresh);
  scan();
}
