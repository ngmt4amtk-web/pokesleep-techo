import {sleepHoursFromScore} from './assumptions.js';
import { recipeLevelBonus } from './vendor/nitoyon-engine.js';

const genres = {'カレー':'curry','サラダ':'salad','デザート':'dessert'};
const days = ['月','火','水','木','金','土','日'];
const times = [8,12.5,19];
const clean = n => Number.isFinite(Number(n)) ? Math.max(0, Number(n)) : 0;
export const recipeLevel = (r,s={}) => {
 const n=Number(s.recipeLevels?.[r.key]??s.recipeLevel??30);
 return Number.isFinite(n)?Math.min(70,Math.max(1,Math.floor(n))):30;
};

// 上乗せごとの確率を保持し、成功時だけ0へ戻す。丸めは同じ状態をまとめるためだけ。
export function tastyTransition(distribution, arrival, base) {
 const before=new Map(),after=new Map();let chance=0;
 for(const [carry,probability] of distribution){
  const value=Math.round(Math.min(.7,carry+arrival)*1e10)/1e10;
  before.set(value,(before.get(value)||0)+probability);
 }
 for(const [value,probability] of before){
  const success=Math.min(1,base+value);chance+=probability*success;
  after.set(0,(after.get(0)||0)+probability*success);
  after.set(value,(after.get(value)||0)+probability*(1-success));
 }
 return {chance,before:[...before],after:[...after].filter(([,p])=>p>1e-14)};
}

// 食材の期待個数は小数のまま保存し、使用個数だけ整数にする。
function planWeekOnce({production, data, settings={}, beamWidth=48, startStock, startSkillState, strategy='beam', details=true, fillMode='both'}) {
 beamWidth=Math.max(1,Math.floor(clean(beamWidth)||48));
 const items=data.ingredients.filter(x=>clean(production.ingredients?.[x.key])>0||clean(startStock?.[x.key])>0), size=items.length;
 const rates=items.map(x=>clean(production.ingredients?.[x.key]));
 const shares=items.map((x,i)=>Math.min(1,production.awakeIngredients && rates[i]>0 ? clean(production.awakeIngredients[x.key])/rates[i] : clean(production.awakeShare??.65)));
 const sleep=sleepHoursFromScore(settings), awake=24-sleep;
 const pot=Math.max(1,Math.floor(clean(settings.potSize??57))), extension=clean(production.potExtendPerDay);
 const bagLimit=clean(settings.bagLimit);
 const addStock=(stock,arrivals)=>{const incoming=arrivals.reduce((a,b)=>a+b,0),space=Math.max(0,bagLimit-stock.reduce((a,b)=>a+b,0));const factor=bagLimit&&incoming>space?space/incoming:1;return {stock:stock.map((v,i)=>v+arrivals[i]*factor),lost:incoming*(1-factor)};};
 const bonus=Math.min(100,Math.floor(clean(settings.fieldBonus)))/100;
 const genre=genres[settings.genre]||settings.genre||'curry';
 const indexes=new Map(items.map((x,i)=>[x.key,i]));
 const values=items.map(x=>clean(x.value));
 const recipes=data.recipes.filter(r=>r.genre===genre&&r.total>0).map(r=>({...r,slots:r.ingredients.map(x=>[indexes.get(x.key),x.amount]),level:recipeLevel(r,settings)})).filter(r=>r.slots.every(([i])=>i!==undefined));
 const used=new Set(data.recipes.filter(r=>r.genre===genre&&r.total>0).flatMap(r=>r.ingredients.map(x=>indexes.get(x.key))).filter(i=>i!==undefined));
 const rawPriorities=items.map((_,i)=>i).sort((a,b)=>values[b]-values[a]||a-b);
 const priorities=items.map((_,i)=>i).sort((a,b)=>Number(!used.has(b))-Number(!used.has(a))||values[b]-values[a]||a-b);
 const isUsed=items.map((_,i)=>used.has(i));
 const worth=values.slice();
 for(const r of recipes){const raw=r.slots.reduce((s,[i,n])=>s+values[i]*n,0);const factor=raw?r.baseEnergy*(1+recipeLevelBonus[r.level]/100)/raw:1;for(const[i]of r.slots)worth[i]=Math.max(worth[i],values[i]*factor);}
 const deltas=Array.from({length:21},(_,step)=>{
  const day=Math.floor(step/3), time=times[step%3];
  return rates.map((rate,i)=>{
   const delivered=(d,t)=>d+(1-shares[i])+shares[i]*Math.min(1,(t-7)/awake);
   const prev=step?delivered(Math.floor((step-1)/3),times[(step-1)%3]):0;
   return rate*(delivered(day,time)-prev);
  });
 });
 // 先の見込み: 残りの食事で作れる上限（鍋の大きさ×倍率）を超える在庫は価値に数えない。
 const maxRaw=Math.max(0,...values);
 const deliveries=times.map((time,i)=>{
  const delivered=t=>sleep/24+Math.min(1,Math.max(0,(t-7)/awake))*awake/24;
  return delivered(time)-(i?delivered(times[i-1]):0);
 });
 const overnight=1-(sleep/24+Math.min(1,12/awake)*awake/24);
 const skillArrivals=Array.from({length:21},(_,s)=>deliveries[s%3]+((s||startSkillState)&&s%3===0?overnight:0));
 const stepCap=Array.from({length:21},(_,s)=>Math.floor(pot*(Math.floor(s/3)===6?2:1)+Math.min(200,extension*skillArrivals[s])));
 const initialTasty=startSkillState?.tastyStates||[[startSkillState?.tasty||0,1]];
 let tastyStates=initialTasty;
 const transitions=Array.from({length:21},()=>new Map());
 const stateKey=states=>states.key??(states.key=JSON.stringify(states));
 const transitionAt=(states,step)=>{
  const cache=transitions[step],key=stateKey(states);
  if(!cache.has(key))cache.set(key,tastyTransition(states,clean(production.extraTastyPerDay)/100*skillArrivals[step],Math.floor(step/3)===6?.3:.1));
  return cache.get(key);
 };
 // 同じ確率分布は同じ番号にする。探索の在庫キーへ長い分布全体を毎回連結しない。
 const distributionIds=new Map();
 const distributionId=states=>{const key=stateKey(states);if(!distributionIds.has(key))distributionIds.set(key,distributionIds.size);return distributionIds.get(key);};
 const stepChance=Array.from({length:21},(_,s)=>{
  const arrived=clean(production.extraTastyPerDay)/100*skillArrivals[s];
  const transition=tastyTransition(tastyStates,arrived,Math.floor(s/3)===6?.3:.1);
  tastyStates=transition.after;
  return transition.chance;
 });
 const stepFactor=stepChance.map((c,s)=>(1+bonus)*(1+c*((Math.floor(s/3)===6?3:2)-1)));
 const mealMax=cap=>Math.max(cap*maxRaw,...recipes.filter(r=>r.total<=cap).map(r=>r.baseEnergy*(1+recipeLevelBonus[r.level]/100)+(cap-r.total)*maxRaw));
 const futureCap=stepCap.map((_,s)=>{let t=0;for(let m=s+1;m<21;m++)t+=stepFactor[m]*mealMax(stepCap[m]);return t;});
 const futureFactor=stepCap.map((_,s)=>{let t=0,n=0;for(let m=s+1;m<21;m++){t+=stepFactor[m];n++;}return n?t/n:0;});
 const futureWorth=stepCap.map((_,s)=>{let t=0;for(let m=s+1;m<21;m++)for(let i=0;i<size;i++)t+=deltas[m][i]*worth[i];return t;});
 function run(start,surplus,mode=strategy){
  const strategy=mode;
  let states=[{stock:start.slice(),lostToBag:initialLost,score:0,sums:[0,0,0,0,0,0],spent:Array(size).fill(0),potCarry:startSkillState?.pot||0,tastyStates:initialTasty,parent:null,meal:null}];
  for(let step=0;step<21;step++){
   const day=Math.floor(step/3),multiplier=day===6?3:2;
   const next=new Map();
   const maximum=start.map((v,i)=>v+deltas.slice(0,step+1).reduce((s,d)=>s+d[i],0));
   const possible=recipes.filter(r=>r.slots.every(([i,n])=>maximum[i]+1e-9>=n));
   for(const state of states){
    const potCarry=Math.min(200,state.potCarry+extension*skillArrivals[step]);
    const cap=Math.floor(pot*(day===6?2:1)+potCarry);
    const tasty=transitionAt(state.tastyStates,step);
    const chance=tasty.chance;
    const cookedDistribution=distributionId(tasty.after),waitingDistribution=distributionId(tasty.before);
    const factor=(1+bonus)*(1+chance*(multiplier-1));
    const arrival=addStock(state.stock,deltas[step]),stock=arrival.stock;
    const available=possible.filter(r=>r.total<=cap&&r.slots.every(([i,n])=>stock[i]+1e-9>=n));
    // 今作れる料理と、次の食事までの産出（最低1個）で届く料理の分を残す。
    const reserve=Array(size).fill(0);
    for(const r of recipes)if(r.total<=cap&&r.slots.every(([i,n])=>stock[i]+Math.max(1,deltas[step+1]?.[i]||0)+1e-9>=n)){
     for(const [i,n] of r.slots)reserve[i]=Math.max(reserve[i],n);
    }
    // 貪欲は現在作れる最も高い基本料理を選ぶ比較用。空きを待たない。
    const candidates=strategy==='greedy'?[available.sort((a,b)=>b.baseEnergy-a.baseEnergy)[0]??null]:[false,null,...available];
    for(const recipe of candidates)for(const fill of (recipe===false?['none']:fillMode==='surplus'?['none',false]:['none',false,true,'reserve','reserve2','reserve3'])){
     const left=stock.slice(),spent=state.spent.slice();
     let count=0,base=0,lev=0,add=0,mixed=0;
     if(recipe){for(const[i,n]of recipe.slots){left[i]-=n;count+=n;}base=recipe.baseEnergy;lev=base*recipeLevelBonus[recipe.level]/100;}
     for(const i of (fill?rawPriorities:priorities)){
      if(recipe===false||fill==='none'||count===cap)break;
      const limit=typeof fill==='string'&&fill.startsWith('reserve')?Math.max(0,Math.floor(left[i]-reserve[i]*(Number(fill.slice(7))||1)+1e-9)):!fill&&isUsed[i]?Math.max(0,surplus[i]-spent[i]):cap;
      const take=Math.max(0,Math.min(cap-count,Math.floor(left[i]+1e-9),limit));
      if(take){left[i]-=take;count+=take;if(isUsed[i])spent[i]+=take;if(recipe)add+=take*values[i];else mixed+=take*values[i];}
     }
     if(recipe===null&&!count&&strategy!=='greedy')continue;
     const energy=base+lev+add+mixed,expected=energy*factor;
     const cooked=count>0;
     const result={stock:left,arrivedStock:stock,lostToBag:state.lostToBag+arrival.lost,spent,potCarry:cooked?0:potCarry,tastyStates:cooked?tasty.after:tasty.before,score:state.score+expected,parent:details?state:null,meal:details?{step,recipe,cap,chance,multiplier,energy,expected}:null};
     let stockWorth=0;
     let key='';
     for(let i=0;i<size;i++){
      stockWorth+=left[i]*worth[i];
      const integer=Math.floor(left[i]+1e-7);
      key+=integer<65535?String.fromCharCode(integer):'\uffff'+integer+',';
     }
     // 使用済み余剰も将来の追加食材の可否に影響する。
     if(extension||production.extraTastyPerDay)key+='|'+result.potCarry.toFixed(8)+','+(cooked?cookedDistribution:waitingDistribution);
     key+='|';for(let i=0;i<size;i++)if(surplus[i])key+=spent[i]<65535?String.fromCharCode(spent[i]):'\uffff'+spent[i]+',';
     result.rank=result.score+Math.min(futureFactor[step]*(stockWorth+futureWorth[step]),futureCap[step]);
     if(!next.has(key)||next.get(key).score<result.score)next.set(key,result);
    }
   }
   states=[...next.values()].sort((a,b)=>b.rank-a.rank||b.score-a.score).slice(0,Math.max(1,Math.floor(beamWidth)));
  }
  const best=states.sort((a,b)=>b.score-a.score)[0];
  const end=addStock(best.stock,rates.map((n,i)=>n*shares[i]*(1-Math.min(1,12/awake))));best.endStock=end.stock;best.lostToBag+=end.lost;
  return best;
 }
 const initial=items.map(x=>clean(startStock?.[x.key])),initialTotal=initial.reduce((a,b)=>a+b,0),initialFactor=bagLimit&&initialTotal>bagLimit?bagLimit/initialTotal:1,initialLost=initialTotal*(1-initialFactor);
 let surplus=Array(size).fill(0),result;
 // 余剰だけ足す候補の予算を、週末の在庫から更新する。
 const start=initial.map(n=>n*initialFactor);
 for(let pass=0;pass<3;pass++){
  result=run(start,surplus);
  const next=result.endStock.map((x,i)=>isUsed[i]?Math.max(0,Math.floor(x-start[i]+result.spent[i]+1e-9)):0);
  if(next.every((x,i)=>x===surplus[i]))break;
  surplus=next;
 }
 const path=[];for(let node=result;node.meal;node=node.parent)path.push(node);path.reverse();
 const sums=[0,0,0,0,0,0];
 const meals=path.map(node=>{
  const m=node.meal,base=m.recipe?.baseEnergy||0,lev=base*(recipeLevelBonus[m.recipe?.level]||0)/100;
  const extras=node.arrivedStock.map((n,i)=>n-node.stock[i]);
  for(const[i,n]of m.recipe?.slots||[])extras[i]-=n;
  const parts=[base,lev,m.recipe?m.energy-base-lev:0,m.recipe?0:m.energy,m.energy*bonus,m.energy*(1+bonus)*m.chance*(m.multiplier-1)];
  parts.forEach((v,i)=>sums[i]+=v);
  return {day:days[Math.floor(m.step/3)],time:['08:00','12:30','19:00'][m.step%3],name:m.recipe?.nameJa||'ごちゃまぜ',recipeKey:m.recipe?.key||null,level:m.recipe?m.recipe.level:null,potSize:m.cap,ingredients:Object.fromEntries((m.recipe?.slots||[]).map(([i,n])=>[items[i].key,n])),extraIngredients:Object.fromEntries(extras.map((n,i)=>[items[i].key,Math.round(n)]).filter(([,n])=>n>0)),extraTastyRate:m.chance,extraTastyMultiplier:m.multiplier,energy:m.energy,expected:m.expected};
 });
 const stockObject=arr=>Object.fromEntries(arr.map((n,i)=>[items[i].key,Math.max(0,n)]).filter(([,n])=>n>1e-9));
 const [recipeBase,levelBonus,extra,mixed,fieldBonus,extraTasty]=sums;
 const depletion=result.endStock.reduce((sum,n,i)=>sum+Math.max(0,start[i]-n)*worth[i],0);
 const declining=result.endStock.some((n,i)=>start[i]-n>.5);

 return {meals,lostToBag:result.lostToBag,totals:{recipeBase,recipeLevel:levelBonus,extra,mixed,fieldBonus,extraTasty,total:result.score,sustainable:result.score-depletion},declining,startStock:stockObject(start),endStock:stockObject(result.endStock),endSkillState:{pot:result.potCarry,tastyStates:result.tastyStates},notes:['起床7時、食事8時・12時30分・19時。睡眠中の食材は起床時、起床後の分は就寝まで等速で届く。',bagLimit?`食材の袋の上限 ${bagLimit} 個。あふれた分は数えない。`:'食材の袋の上限は数えない。']};
}

// 週初めの在庫を先に決め、探索と高い順の両方に同じ物を渡す。
function compareWeek(options) {
 // 追加食材を「余りだけ」に絞った探索も回す。候補を広げた探索は枝が増え、日曜まで良い食材を残す献立を取りこぼすことがあるため、3つの高い方を採る。
 const narrow=options.strategy==='greedy'?null:planWeekOnce({...options,fillMode:'surplus'});
 const wide=planWeekOnce(options);
 const best=narrow&&narrow.totals.total>wide.totals.total+1e-9?narrow:wide;
 const greedy=planWeekOnce({...options,beamWidth:1,strategy:'greedy'});
 const result=options.strategy==='greedy'||greedy.totals.total>best.totals.total+1e-9?greedy:best;
 result.method=result===greedy?'greedy':'beam';
 result.comparisonStartStock={beam:best.startStock,greedy:greedy.startStock};
 return result;
}
function recurringStart(options) {
 let stock={},skillState,result,converged=false;const weekly=[];
 // 袋の上限がある時は、レシピに使わない食材も袋を埋めるので、全部の食材で落ち着きを見る。
 const used=new Set(clean(options.settings?.bagLimit)?options.data.ingredients.map(x=>x.key):options.data.recipes.filter(r=>r.genre===(genres[options.settings?.genre]||options.settings?.genre||'curry')).flatMap(r=>r.ingredients.map(x=>x.key)));
 for(let week=1;week<=(options.maxWeeks||8);week++){
  result=compareWeek({...options,strategy:undefined,startStock:stock,startSkillState:skillState});
  weekly.push(result.totals.total);
  const changes=[...used].map(k=>(result.endStock[k]||0)-(stock[k]||0));
  converged=changes.every(n=>Math.abs(n)<=.5);
  const skillChange=Math.abs((result.endSkillState.pot||0)-(skillState?.pot||0));
  const oldStates=new Map(skillState?.tastyStates||[[0,1]]),newStates=new Map(result.endSkillState.tastyStates);
  const probabilityChange=[...new Set([...oldStates.keys(),...newStates.keys()])].reduce((sum,k)=>sum+Math.abs((oldStates.get(k)||0)-(newStates.get(k)||0)),0);
  converged=converged&&skillChange<.5&&probabilityChange<.001&&!result.declining;
  if(!converged&&week===(options.maxWeeks||8)){
   // 落ち着かない時（週ごとに交互に変わる等）は、最後の4週の平均を「続けられる分」の上限にする。
   const last=weekly.slice(-4),mean=last.reduce((a,b)=>a+b,0)/last.length;
   result.totals.averageOfLastWeeks=mean;
   result.totals.sustainable=Math.min(result.totals.sustainable,mean);
  }
  if(converged||week===(options.maxWeeks||8))return {stock,skillState,week,converged,changes,result};
  stock=result.endStock;skillState=result.endSkillState;
 }
}
export const greedyWeek = options => planWeek({...options,strategy:'greedy'});
export function planWeek(options) {
 const steady=(options.startMode||'steady')==='steady';
 const beginning=steady?recurringStart(options):{stock:options.startStock||{},skillState:options.startSkillState,week:1,converged:true,changes:[]};
 const result=steady&&options.strategy!=='greedy'?beginning.result:compareWeek({...options,startStock:beginning.stock,startSkillState:beginning.skillState});
 if(!steady){result.declining=false;result.totals.sustainable=result.totals.total;}
 result.week=beginning.week;result.converged=beginning.converged&&!result.declining;
 if(steady){
  result.notes.push(weekStartExplanation(result,'steady'));
  if(!result.converged&&!result.declining)result.notes.push(result.totals.averageOfLastWeeks!==undefined&&result.totals.averageOfLastWeeks<result.totals.total-1e-6?'週ごとに献立と在庫が行き来して落ち着かないので、最後の4週の平均で数えています':beginning.changes.some(n=>Math.abs(n)>.5)?'在庫が週ごとに増えていく':'持ち越しスキルがまだ落ち着いていない');
 }
 if(result.declining)result.notes.push('在庫が週ごとに減っていく（この献立は続けられない）');
 return result;
}

// 画面と計算の注記で、収束した週と途中の試算を同じ言葉で区別する。
export function weekStartExplanation(cooking,startMode='steady',hasStartStock=false) {
 if(startMode==='empty')return hasStartStock?'月曜の朝に袋にある食材と、その時刻までに集まった食材で作る1週目です。':'空の袋から始めています。その時刻までに集まった食材だけで作る1週目です。';
 if(!cooking.converged)return `${cooking.week}週目の試算（${cooking.declining?'在庫が減り続けるので、毎週は続けられません':'在庫や持ち越しスキルがまだ落ち着いていません'}）`;
 return '何週も続けて落ち着いた週です。月曜の朝は、週初めの在庫と睡眠中に集まった分を使います。';
}
