import { recipeLevelBonus } from './vendor/nitoyon-engine.js';

const genres = {'カレー':'curry','サラダ':'salad','デザート':'dessert'};
const days = ['月','火','水','木','金','土','日'];
const times = [8,12.5,19];
const clean = n => Number.isFinite(Number(n)) ? Math.max(0, Number(n)) : 0;
export const recipeLevel = (r,s={}) => {
 const n=Number(s.recipeLevels?.[r.key]??s.recipeLevel??30);
 return Number.isFinite(n)?Math.min(70,Math.max(1,Math.floor(n))):30;
};

// 食材の期待個数は小数のまま保存し、使用個数だけ整数にする。
function planWeekOnce({production, data, settings={}, beamWidth=48, startMode='steady', startStock, strategy='beam', details=true}) {
 beamWidth=Math.max(1,Math.floor(clean(beamWidth)||48));
 const items=data.ingredients.filter(x=>clean(production.ingredients?.[x.key])>0||clean(startStock?.[x.key])>0), size=items.length;
 const rates=items.map(x=>clean(production.ingredients?.[x.key]));
 const shares=items.map((x,i)=>Math.min(1,production.awakeIngredients && rates[i]>0 ? clean(production.awakeIngredients[x.key])/rates[i] : clean(production.awakeShare??.65)));
 const sleep=Math.min(23,Math.max(1,clean(settings.sleepHours??8.5))), awake=24-sleep;
 const pot=Math.max(1,Math.floor(clean(settings.potSize??57))), extension=clean(production.potExtendPerDay)/3;
 const bonus=Math.min(100,Math.floor(clean(settings.fieldBonus)))/100;
 const genre=genres[settings.genre]||settings.genre||'curry';
 const indexes=new Map(items.map((x,i)=>[x.key,i]));
 const values=items.map(x=>clean(x.value));
 const recipes=data.recipes.filter(r=>r.genre===genre&&r.total>0&&r.total<=pot*2+extension).map(r=>({...r,slots:r.ingredients.map(x=>[indexes.get(x.key),x.amount]),level:recipeLevel(r,settings)})).filter(r=>r.slots.every(([i])=>i!==undefined));
 const used=new Set(data.recipes.filter(r=>r.genre===genre&&r.total>0&&r.total<=pot*2+extension).flatMap(r=>r.ingredients.map(x=>indexes.get(x.key))).filter(i=>i!==undefined));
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
 const stepCap=Array.from({length:21},(_,s)=>Math.floor(pot*(Math.floor(s/3)===6?2:1)+extension));
 const stepFactor=Array.from({length:21},(_,s)=>{const d=Math.floor(s/3);const c=Math.min(.7,(d===6?.3:.1)+clean(production.extraTastyPerDay)/300);return (1+bonus)*(1+c*((d===6?3:2)-1));});
 const mealMax=cap=>Math.max(cap*maxRaw,...recipes.filter(r=>r.total<=cap).map(r=>r.baseEnergy*(1+recipeLevelBonus[r.level]/100)+(cap-r.total)*maxRaw));
 const futureCap=stepCap.map((_,s)=>{let t=0;for(let m=s+1;m<21;m++)t+=stepFactor[m]*mealMax(stepCap[m]);return t;});
 const futureFactor=stepCap.map((_,s)=>{let t=0,n=0;for(let m=s+1;m<21;m++){t+=stepFactor[m];n++;}return n?t/n:0;});
 const futureWorth=stepCap.map((_,s)=>{let t=0;for(let m=s+1;m<21;m++)for(let i=0;i<size;i++)t+=deltas[m][i]*worth[i];return t;});
 function run(start,surplus,mode=strategy){
  const strategy=mode;
  let states=[{stock:start.slice(),score:0,sums:[0,0,0,0,0,0],spent:Array(size).fill(0),parent:null,meal:null}];
  for(let step=0;step<21;step++){
   const day=Math.floor(step/3),cap=Math.floor(pot*(day===6?2:1)+extension);
   const chance=Math.min(.7,(day===6?.3:.1)+clean(production.extraTastyPerDay)/300), multiplier=day===6?3:2;
   const factor=(1+bonus)*(1+chance*(multiplier-1));
   const next=new Map();
   const maximum=start.map((v,i)=>v+deltas.slice(0,step+1).reduce((s,d)=>s+d[i],0));
   const possible=recipes.filter(r=>r.total<=cap&&r.slots.every(([i,n])=>maximum[i]+1e-9>=n));
   for(const state of states){
    const stock=state.stock.map((v,i)=>v+deltas[step][i]);
    const available=possible.filter(r=>r.slots.every(([i,n])=>stock[i]+1e-9>=n));
    // 貪欲は現在作れる最も高い基本料理を選ぶ比較用。空きを待たない。
    const candidates=strategy==='greedy'?[available.sort((a,b)=>b.baseEnergy-a.baseEnergy)[0]??null]:[false,null,...available];
    for(const recipe of candidates){
     const left=stock.slice(),spent=state.spent.slice();
     let count=0,base=0,lev=0,add=0,mixed=0;
     if(recipe){for(const[i,n]of recipe.slots){left[i]-=n;count+=n;}base=recipe.baseEnergy;lev=base*recipeLevelBonus[recipe.level]/100;}
     for(const i of priorities){
      if(recipe===false||count===cap)break;
      const limit=isUsed[i]?Math.max(0,surplus[i]-spent[i]):cap;
      const take=Math.max(0,Math.min(cap-count,Math.floor(left[i]+1e-9),limit));
      if(take){left[i]-=take;count+=take;if(isUsed[i])spent[i]+=take;if(recipe)add+=take*values[i];else mixed+=take*values[i];}
     }
     if(recipe===null&&!count&&strategy!=='greedy')continue;
     const energy=base+lev+add+mixed,expected=energy*factor;
     const result={stock:left,spent,score:state.score+expected,parent:details?state:null,meal:details?{step,recipe,cap,chance,multiplier,energy,expected}:null};
     let stockWorth=0;
     let key='';
     for(let i=0;i<size;i++){
      stockWorth+=left[i]*worth[i];
      const integer=Math.floor(left[i]+1e-7);
      key+=integer<65535?String.fromCharCode(integer):'\uffff'+integer+',';
     }
     // 使用済み余剰も将来の追加食材の可否に影響する。
     key+='|';for(let i=0;i<size;i++)if(surplus[i])key+=spent[i]<65535?String.fromCharCode(spent[i]):'\uffff'+spent[i]+',';
     result.rank=result.score+Math.min(futureFactor[step]*(stockWorth+futureWorth[step]),futureCap[step]);
     if(!next.has(key)||next.get(key).score<result.score)next.set(key,result);
    }
   }
   states=[...next.values()].sort((a,b)=>b.rank-a.rank||b.score-a.score).slice(0,Math.max(1,Math.floor(beamWidth)));
  }
  const best=states.sort((a,b)=>b.score-a.score)[0];
  best.endStock=best.stock.map((n,i)=>n+rates[i]*shares[i]*(1-Math.min(1,12/awake)));
  return best;
 }
 const initial=items.map(x=>clean(startStock?.[x.key]));
 let surplus=Array(size).fill(0),result;
 // 立ち上げ週では定常の余剰量がまだ無いため、種類外の食材だけを追加する。
 const start=startMode==='empty'?initial:run(initial,surplus).endStock;
 for(let pass=0;pass<3;pass++){
  result=run(start,surplus);
  // 探索が「高い順」より下回る時は、そちらを採る（下回らないことを保証する）。
  if(strategy!=='greedy'){const g=run(start,surplus,'greedy');if(g.score>result.score)result=g;}
  const next=result.endStock.map((x,i)=>isUsed[i]?Math.max(0,Math.floor(x-start[i]+result.spent[i]+1e-9)):0);
  if(next.every((x,i)=>x===surplus[i]))break;
  surplus=next;
 }
 const path=[];for(let node=result;node.meal;node=node.parent)path.push(node);path.reverse();
 const sums=[0,0,0,0,0,0];
 const meals=path.map(node=>{
  const m=node.meal,base=m.recipe?.baseEnergy||0,lev=base*(recipeLevelBonus[m.recipe?.level]||0)/100;
  const extras=node.parent.stock.map((n,i)=>n+deltas[m.step][i]-node.stock[i]);
  for(const[i,n]of m.recipe?.slots||[])extras[i]-=n;
  const parts=[base,lev,m.recipe?m.energy-base-lev:0,m.recipe?0:m.energy,m.energy*bonus,m.energy*(1+bonus)*m.chance*(m.multiplier-1)];
  parts.forEach((v,i)=>sums[i]+=v);
  return {day:days[Math.floor(m.step/3)],time:['08:00','12:30','19:00'][m.step%3],name:m.recipe?.nameJa||'ごちゃまぜ',recipeKey:m.recipe?.key||null,level:m.recipe?m.recipe.level:null,potSize:m.cap,ingredients:Object.fromEntries((m.recipe?.slots||[]).map(([i,n])=>[items[i].key,n])),extraIngredients:Object.fromEntries(extras.map((n,i)=>[items[i].key,Math.round(n)]).filter(([,n])=>n>0)),extraTastyRate:m.chance,extraTastyMultiplier:m.multiplier,energy:m.energy,expected:m.expected};
 });
 const stockObject=arr=>Object.fromEntries(arr.map((n,i)=>[items[i].key,Math.max(0,n)]).filter(([,n])=>n>1e-9));
 const [recipeBase,levelBonus,extra,mixed,fieldBonus,extraTasty]=sums;
 return {meals,totals:{recipeBase,recipeLevel:levelBonus,extra,mixed,fieldBonus,extraTasty,total:result.score},startStock:stockObject(start),endStock:stockObject(result.endStock),notes:['起床7時、食事8時・12時30分・19時。睡眠中の食材は起床時、起床後の分は就寝まで等速で届く。','定常は空からの1週目の在庫を引き継ぐ2週目。余剰の推定は最大3回。食材の袋の上限は数えない。']};
}

export const greedyWeek = options => planWeekOnce({...options,beamWidth:1,strategy:'greedy'});

// 探索の答えと「高い順」の答えを両方作り、高い方を返す（探索が下回らないことを保証する）。
export function planWeek(options) {
 const best=planWeekOnce(options);
 if(options.strategy==='greedy')return best;
 const greedy=greedyWeek(options);
 if(greedy.totals.total>best.totals.total+1e-9){greedy.notes=[...greedy.notes,'この条件では、高い料理から順に作る方が探索より良かったので、そちらを出しています。'];greedy.method='greedy';return greedy;}
 best.method='beam';return best;
}
