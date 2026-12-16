import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Cash,settle,handStats} from '../assets/cash.js';
import {HeadsUp,setLevels,botDecision,drawProfiles,botStrength,parseCards} from '../assets/poker.js';
const sum=a=>a.reduce((x,y)=>x+y,0);
function seeded(seed){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}
test('six seats, button rotation, blind option and postflop order',()=>{
  const g=new Cash();
  assert.deepEqual(g.position,['BTN','SB','BB','UTG','HJ','CO']);
  assert.deepEqual(g.pending,[3,4,5,0,1,2]);
  for(let i=0;i<5;i++)assert.ok(g.act('call'));
  assert.equal(g.actor,2);
  assert.ok(g.act('check'));
  g.advance();
  assert.equal(g.actor,1);
  assert.equal(g.board.length,3);
  assert.equal(g.deck.length,36);
  assert.ok(g.act('raise',8));
  while(g.actor!==null)g.act('fold');
  g.advance();
  assert.deepEqual(g.stacks,[198,210,198,198,198,198]);
  assert.equal(g.result.amount,12);
  assert.equal(g.result.showdown,false);
  g.start();assert.equal(g.position[0],'CO');
});
test('heads-up button acts first before flop only',()=>{
  const g=new Cash(2,50);
  assert.equal(g.actor,0);
  assert.equal(g.stacks[0],99);
  g.act('call');g.act('check');g.advance();
  assert.equal(g.actor,1);
});
test('short all-in does not reopen action unless cumulative increase is full',()=>{
  for(const amount of [14,18]){
    const g=new Cash(4);
    g.stacks[1]=11;
    g.stacks[2]=amount-2;
    g.act('raise',10);g.act('call');
    assert.equal(g.act('raise',11),false);
    assert.ok(g.act('raise',12));
    assert.ok(g.act('raise',amount));
    assert.equal(g.actor,3);
    assert.equal(g.legal().min,amount===14?null:26);
  }
});
test('multiple all-ins, uncalled excess, three tiers and burn cards',()=>{
  const g=new Cash(4);
  g.stacks=[50,199,98,20];
  g.initial=[50,200,100,20];
  for(const target of [20,50,200])assert.ok(g.act('raise',target));
  assert.equal(g.legal().min,null);assert.ok(g.act('call'));assert.equal(g.actor,null);
  while(!g.result)g.advance();
  assert.equal(g.board.length,5);
  assert.deepEqual(g.paid,[50,100,100,20]);
  assert.deepEqual(g.result.pots.map(p=>p.amount),[80,90,100]);
  assert.equal(sum(g.stacks),370);
  assert.equal(g.deck.length,36);
});
test('folded money, split main, side winner and odd chip left of button',()=>{
  const {payouts,pots}=settle([20,70,70,17],[90,90,80,null],0);
  assert.deepEqual(payouts,[38,139,0,0]);
  assert.equal(pots.length,2);
  assert.deepEqual(settle([20,50,100,100],[100,90,50,10],3).payouts,[80,90,100,0]);
});
test('does not charge full BB when only a short BB and caller remain',()=>{
  const g=new Cash(3);
  g.stacks=[100,99,0];g.bets[2]=g.paid[2]=1;g.filter();
  assert.equal(g.legal().toCall,2);
  g.act('fold'); assert.equal(g.actor,null);
  while(!g.result)g.advance();
  assert.equal(g.result.amount,2);
});
test('three-bet statistics count opportunities, exclude blind walks',()=>{
  const g=new Cash(3);
  g.act('fold');g.act('fold');g.advance();g.start();
  assert.equal(g.actor,1);
  g.act('raise',6);g.act('fold');g.act('raise',18);g.act('fold');g.advance();
  const s=handStats(g);
  assert.ok(s.opportunity&&s.three&&s.vpip&&s.pfr&&s.won);
  assert.equal(s.net,7);
});
test('1500 reproducible hands preserve chips and restore mid-hand at every size and stack',()=>{
  const rnd=seeded(11);
  for(const n of [2,3,4,5,6])for(const bb of [50,100,200]){
    let g=new Cash(n,bb,rnd);
    for(let hand=0;hand<100;hand++){
      let steps=0;
      while(!g.result){
        assert.ok(++steps<200);
        assert.equal(sum(g.stacks)+g.pot,sum(g.initial));
        assert.ok(g.stacks.every(x=>x>=0));
        if(steps===3){
          const before=JSON.stringify(g);
          g=Cash.restore(JSON.parse(before),rnd);
          assert.equal(JSON.stringify(g),before);
        }
        if(g.actor===null)g.advance();
        else if(g.actor)assert.ok(g.bot());
        else{
          const {toCall,min,max}=g.legal();
          if(min!==null && rnd()<.22)assert.ok(g.act('raise',rnd()<.4?max:min));
          else assert.ok(g.act(toCall?rnd()<.28?'fold':'call':'check'));
        }
      }
      assert.equal(sum(g.stacks),sum(g.initial));
      assert.equal(sum(g.result.payouts),sum(g.paid));
      assert.equal(new Set([...g.hole.flat(),...g.board]).size,n*2+g.board.length);
      assert.ok(g.start());
    }
  }
});


test('table personalities survive hands and reloads, and old saves gain new tendencies',()=>{
  const rnd=seeded(121);
  const game=new Cash(6,100,rnd);
  const original=structuredClone(game.profiles);
  assert.equal(new Set(original.slice(1).map(p=>p.steal)).size,5);
  while(game.actor!==null)game.act('fold');
  game.advance();
  game.start();
  const saved=JSON.parse(JSON.stringify(game));
  assert.deepEqual(Cash.restore(saved,rnd).profiles,original);
  assert.notDeepEqual(new Cash(6,100,rnd).profiles,original);
  for(const p of saved.profiles.slice(1)){
    for(const k of ['steal','defend','cbet','trap'])delete p[k];
  }
  const restored=Cash.restore(saved,rnd);
  assert.ok(restored.profiles.slice(1).every((p,i)=>p.trap>0&&p.tight===original[i+1].tight));
  const legacy=new HeadsUp(rnd);
  assert.deepEqual(HeadsUp.restore(legacy.snapshot(),rnd).profile,legacy.profile);
  const old=legacy.snapshot();
  delete old.profile;
  assert.ok(HeadsUp.restore(old,rnd).profile.steal>0);
});

test('mixed actions and bet sizes with identical cards, position and opponent profile',()=>{
  const random=seeded(51);
  const spot={seat:1,cards:[0,5],board:[],pot:3,log:[],opponents:2,position:'BTN',
    legal:{price:2,toCall:2,min:4,max:200},profile:drawProfiles(1,()=>.35)[0],random};
  const plays=Array.from({length:500},()=>botDecision(spot));
  const raises=plays.filter(([a])=>a==='raise');
  assert.ok(raises.length>0 && raises.length<40);
  const better=Array.from({length:500},()=>botDecision({...spot,cards:[40,25]}));
  assert.ok(better.filter(([a])=>a==='raise').length>150);
  assert.ok(plays.some(([a])=>a==='fold'));
  assert.ok(new Set(raises.map(([,v])=>v)).size>=2);
  assert.equal(botDecision({...spot,position:'UTG',random:()=>.3})[0],'fold');
  assert.equal(botDecision({...spot,random:()=>.01})[0],'raise');
});

test('previous aggressor can c-bet, check-raise requires an open raise option',()=>{
  const flop={type:'street'};
  const spot={seat:1,cards:[48,41],board:[0,13,26],pot:12,opponents:1,position:'BB',
    legal:{price:0,toCall:0,min:2,max:100},profile:drawProfiles(1,()=>.2)[0],random:()=>.28};
  const decide=(log,changes={})=>botDecision({...spot,log,...changes})[0];
  assert.equal(decide([{type:'raise',seat:1},flop]),'raise');
  assert.equal(decide([{type:'raise',seat:0},flop]),'check');
  const after=[flop,{type:'check',seat:1},{type:'bet',seat:0}];
  const legal={price:4,toCall:4,min:8,max:100};
  const pair={cards:[24,49],profile:drawProfiles(1,()=>.79)[0],legal};
  assert.equal(decide(after,pair),'raise');
  assert.equal(decide(after,{...pair,legal:{...legal,min:null}}),'call');
});

test('other seats’ private cards do not affect bot actions and legacy matches conserve chips',()=>{
  const rnd=seeded(248);
  const g=new Cash(6,100,rnd);
  const copy=Cash.restore(JSON.parse(JSON.stringify(g)),seeded(8));
  g.random=seeded(8);
  for(const i of copy.ids)if(i!==copy.actor)copy.hole[i]=[50,51];
  g.bot();copy.bot();
  assert.deepEqual(copy.log,g.log);
  let hu=new HeadsUp(rnd);
  for(let hand=0;hand<300;hand++){
    let steps=0;
    while(!hu.result){
      assert.ok(++steps<100);
      if(hu.actor===1)assert.ok(hu.actForBot());
      else assert.ok(hu.act(hu.legal().toCall?'call':'check'));
      assert.equal(sum(hu.stacks)+hu.pot,200);
    }
    if(!hu.startHand())hu=new HeadsUp(rnd);
  }
});

test('kickers on paired, double paired, trips and quads boards are not private made hands',()=>{
  const strength=(hand,board)=>botStrength(parseCards(hand,[2]),parseCards(board,[3,4,5]));
  for(const board of ['Kh Ks 7d','Kh Ks 7d 7c','Kh Ks Kd','Kh Ks Kd Kc','Kh Ks 7d 7c 2d']){
    assert.ok(strength('Qh 9c',board)<.5);
    assert.ok(strength('Ah 9c',board)>strength('Qh 9c',board));
  }
  assert.ok(strength('Qh Qc','Kh Ks 7d 7c')>strength('Qh 9c','Kh Ks 7d 7c'));
  assert.ok(strength('Kc 9c','Kh Ks 7d 7c')>.9);
  assert.ok(strength('Qh Qc','Kh Ks Kd')>.9);
  assert.ok(strength('Qh 9c','Kh Ks Qd')>strength('Jh 9c','Kh Ks Qd'));
  assert.ok(strength('Qh 9c','Kh Ks 7d 7c Qd')>strength('Jh 9c','Kh Ks 7d 7c Qd'));
  assert.equal(strength('Qh 9c','Kh Ks 7d 7c Ad'),.35);
});

test('restoring cash hands rejects duplicate cards, invalid actors and redistributed stacks',()=>{
  const g=new Cash();
  for(const alter of [
    h=>delete h.session,
    h=>h.session='undefined',
    h=>delete h.lastRaise,
    h=>h.lastRaise=1,
    h=>h.lastRaise=2.5,
    h=>delete h.acted,
    h=>h.acted[0]='0',
    h=>h.acted[1]=6,
    h=>h.folded[1]=0,
    h=>h.deck[0]=h.hole[0][0],
    h=>h.pending.push(h.actor??3),
    h=>h.pending[0]=6,
    h=>{h.stacks[0]--;h.stacks[1]++}
  ]){
    const h=JSON.parse(JSON.stringify(g));
    alter(h);
    assert.equal(Cash.restore(h),null);
  }
  while(g.actor!==null)g.act('fold');
  g.advance();
  assert.deepEqual(Cash.restore(JSON.parse(JSON.stringify(g))).result,g.result);
});

test('overcards weaken a pocket pair, and a shared pair is not two private pairs',()=>{
  const strength=(hand,board)=>botStrength(parseCards(hand,[2]),parseCards(board,[3,4,5]));
  const values=['2h 2c','Jh Jc','Qh Qc','Kh Kc'].map(h=>strength(h,'Qs Jd 7c'));
  assert.ok(values[0]<.40 && values[1]>.8 && values[2]>.8 && values[3]>=.7);
  const scores=['2h 2c','8h 8c','Jh Jc','Kh Kc'].map(h=>strength(h,'Qs Td 7c'));
  assert.ok(scores[0]<scores[1] && scores[1]<scores[2] && scores[2]<scores[3]);
  assert.ok(strength('2h 2c','Ah Ks Qd')<.4);
  assert.ok(strength('2h 2c','Ah As 7d')<.5);
  assert.ok(strength('Qc Qd','Ah As 7d')>strength('2h 2c','Ah As 7d'));
  assert.ok(strength('Qc 9c','Kh Ks Qd')<strength('Qc 9c','Kh 9s Qd'));
  const decision=botDecision({seat:1,cards:parseCards('2h 2c',[2]),board:parseCards('Ah Ks Qd',[3]),
    pot:20,log:[{type:'street'},{seat:0,type:'bet'}],opponents:1,position:'BB',
    legal:{price:10,toCall:10,min:20,max:100},profile:drawProfiles(1,()=>.99)[0],random:()=>.5});
  assert.deepEqual(decision,['fold']);
});

test('weak offsuit opens are less frequent at cutoff and remain mixed on the button',()=>{
  const profile=drawProfiles(1,()=>.35)[0];
  function frequency(position,hand){
    let raises=0;
    for(let i=0;i<1000;i++){
      const choice=botDecision({seat:1,cards:parseCards(hand,[2]),board:[],pot:3,log:[],opponents:2,position,
        legal:{price:2,toCall:2,min:4,max:200},profile,random:()=>(i+.5)/1000});
      if(choice[0]==='raise')raises++;
    }
    return raises;
  }
  const btn=frequency('BTN','Th 2c');
  assert.ok(btn>frequency('CO','Th 2c') && btn<100);
  assert.ok(frequency('BTN','3h 2c')<btn);
});

test('a folded second-highest contribution still matches the winning bet',()=>{
  const game=new Cash(3);
  game.act('raise',8);
  game.act('raise',22);
  game.act('fold');
  game.act('fold');
  game.advance();
  assert.deepEqual(game.paid,[8,8,2]);
  assert.equal(game.result.amount,18);
  assert.deepEqual(game.stacks,[192,210,198]);
});

test('20-hand levels survive reload and scale bets in every game',()=>{
  for(let n=1;n<=6;n++){
    let g=n===1?new HeadsUp(seeded(n),true):new Cash(n,200,seeded(n),true);
    for(let h=1;h<=41;h++){
      const bb=h<=20?2:h<=40?4:8;
      assert.equal(g.number,h);
      assert.equal(g.bigBlind,bb);
      assert.deepEqual(g.log.slice(0,2).map(e=>e.delta??e.amount),[bb/2,bb]);
      assert.equal(g.legal().min,bb*2);
      if(h===41){
        while(!g.street && g.actor!==null)assert.ok(g.act(g.legal().toCall?'call':'check'));
        if(n!==1)assert.ok(g.advance());
        assert.equal(g.legal().min,bb);
        break;
      }
      while(g.actor!==null)assert.ok(g.act('fold'));
      if(n!==1)assert.ok(g.advance());
      if(h===20 || h===40){
        g=n===1?HeadsUp.restore(JSON.parse(JSON.stringify(g.snapshot()))):Cash.restore(JSON.parse(JSON.stringify(g)));
        assert.ok(g);
      }
      assert.ok(n===1?g.startHand():g.start());
    }
  }
});
test('old saves stay fixed, toggles leave posted chips unchanged, short BB posts all in',()=>{
  const g=new Cash(3);
  const old=JSON.parse(JSON.stringify(g));
  delete old.bigBlind;delete old.nextLevel;
  const restored=Cash.restore(old);
  assert.equal(restored.bigBlind,2);
  assert.equal(restored.nextLevel,null);
  assert.equal(Cash.restore({...old,bigBlind:3}),null);
  assert.equal(Cash.restore({...old,nextLevel:1}),null);
  setLevels(g,true);
  assert.equal(g.nextLevel,21);
  assert.equal(g.pot,3);
  while(g.actor!==null)g.act('fold');
  g.advance();
  setLevels(g,true);
  assert.equal(g.nextLevel,22);
  g.number=21;
  g.stacks[0]=1;
  g.start();
  assert.deepEqual(g.bets,[1,0,2]);
  assert.equal(g.legal().price,4);
  setLevels(g,false);
  assert.equal(g.nextLevel,null);
  assert.equal(g.bigBlind,4);
  assert.ok(g.act('call'));
  assert.ok(g.act('call'));
  g.advance();
  assert.equal(g.legal().min,4);
  assert.ok(Cash.restore(JSON.parse(JSON.stringify(g))));
});
