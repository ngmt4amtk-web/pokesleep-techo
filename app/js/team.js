import {inputAssumptions} from './assumptions.js';
import { production, toPokemonIv } from './engine.js';
import { planWeek } from './cooking.js';

// おすすめの一次探索は同じ料理候補を、幅2・最大2週で比べる。最終8組は通常の精度で再計算する。
export const recommendationCookingOptions={beamWidth:2,maxWeeks:2};

export function weekTotal(members,data,settings={}, {mode='fast',beamWidth=48,maxWeeks=8,iterations=1000,seed=1,isEnergyAlwaysFull=false}={}) {
 const output=production(members,data,settings,{mode,iterations,seed,isEnergyAlwaysFull});
 const cooking=planWeek({production:output,data,settings,beamWidth,maxWeeks,startMode:settings.startMode||'empty',...((settings.startMode||'empty')==='empty'?{startStock:settings.startStock}:{})});
 const berry=output.berry*7,skillStrength=output.skillStrength*7;
 return {total:berry+skillStrength+cooking.totals.sustainable,berry,skillStrength,cookingEnergy:cooking.totals.sustainable,production:output,cooking,mode};
}

// 全候補を使い、評価した組を共有する。小さい手持ちは全組も確かめる。
export function recommendTeams(box,data,settings={}, {timeBudgetMs=2500,seed=1,onProgress}={}) {
 seed=Number.isFinite(Number(seed))?Number(seed)>>>0:1;
 timeBudgetMs=Number.isFinite(Number(timeBudgetMs))?Math.max(0,Number(timeBudgetMs)):2500;
 const candidates=box.filter(p=>toPokemonIv(p,data).iv);
 const count=candidates.length,size=Math.min(5,count);
 if(!size)return [];
 const cache=new Map(),pool=[],equivalentScores=new Map();
 const signatures=candidates.map(p=>{
  const c=toPokemonIv(p,data);
  return JSON.stringify([c.iv.serialize(),c.missingSlots]);
 });
 let rng=seed>>>0;
 const random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
 // 実時間で途中終了すると同じseedでも答えが変わるため、予算を評価回数に換算する。
 const budget=Math.max(1,Math.floor(timeBudgetMs/32));
 const keyOf=ids=>[...ids].sort((a,b)=>a-b).join(',');
 function score(ids){
  const key=keyOf(ids);
  if(cache.has(key))return cache.get(key);
  const arr=key.split(',').map(Number),members=arr.map(i=>candidates[i]);
  const signature=arr.map(i=>signatures[i]).sort().join('|');
  if(!equivalentScores.has(signature)){
   const output=production(members,data,settings,{mode:'fast'});
   const cooking=planWeek({production:output,data,settings,...recommendationCookingOptions,startMode:settings.startMode||'empty',...((settings.startMode||'empty')==='empty'?{startStock:settings.startStock}:{}),details:false});
   equivalentScores.set(signature,7*(output.berry+output.skillStrength)+cooking.totals.sustainable);
  }
  const result={ids:arr,members,fastTotal:equivalentScores.get(signature)};cache.set(key,result);
  if(cache.size%25===0)onProgress?.(`手持ち${count}体全員から${cache.size}組を比較しました`);
  if(arr.length===size)pool.push(result);
  return result;
 }
 function best(xs){return xs.sort((a,b)=>b.fastTotal-a.fastTotal||keyOf(a.ids).localeCompare(keyOf(b.ids)))[0];}
 // 各段で全員を試す。単体上位による足切りはしない。
 let greedy=[];
 while(greedy.length<size){greedy=best(candidates.flatMap((_,i)=>greedy.includes(i)?[]:[score([...greedy,i])])).ids;}
 const candidateOrder=candidates.map((_,i)=>score([i])).sort((a,b)=>b.fastTotal-a.fastTotal||a.ids[0]-b.ids[0]).map(x=>x.ids[0]);
 function climb(start){
  let current=score(start);
  for(;;){
   let next=current;
   const slots=current.ids.map((id,slot)=>({slot,value:score([id]).fastTotal})).sort((a,b)=>a.value-b.value||a.slot-b.slot);
   search:for(const {slot} of slots)for(const i of candidateOrder){
    if(current.ids.includes(i))continue;
    const ids=current.ids.slice();ids[slot]=i;const trial=score(ids);
    if(trial.fastTotal>current.fastTotal+1e-8){next=trial;break search;}
   }
   if(next===current)return current;
   current=next;
  }
 }
 climb(greedy);
 if(count<=10){
  function choose(ids,start){if(ids.length===size){score(ids);return;}for(let i=start;i<=count-size+ids.length;i++)choose([...ids,i],i+1);}
  choose([],0);
 }else{
  const singles=candidates.map((_,i)=>score([i])).sort((a,b)=>b.fastTotal-a.fastTotal||a.ids[0]-b.ids[0]);
  const starts=[singles.slice(0,size).map(x=>x.ids[0])];
  for(const specialty of ['berry','ingredient','skill','all']){
   const preferred=singles.filter(x=>data.pokemon.find(p=>p.nameJa===candidates[x.ids[0]].species||p.key===candidates[x.ids[0]].species)?.specialty===specialty);
   const ids=[...new Set([...preferred,...singles].map(x=>x.ids[0]))].slice(0,size);starts.push(ids);
  }
  for(let i=0;i<2;i++)starts.push(candidates.map((_,j)=>({i:j,r:random()})).sort((a,b)=>a.r-b.r).slice(0,size).map(x=>x.i));
  // 再開点自体は全種類を比べ、残りの評価枠で山登りする。
  for(const start of starts)score(start);
  let restart=0;
  while(cache.size<budget){
   const start=starts[restart++]||candidates.map((_,i)=>({i,r:random()})).sort((a,b)=>a.r-b.r).slice(0,size).map(x=>x.i);
   const before=cache.size;climb(start);
   if(cache.size===before&&restart>starts.length+4)break;
  }
 }
 // 中身が同じ編成（同じ種・並び・サブスキルの子の入れ替えだけ）は1つにまとめる。
 const seenTeams=new Set();
 const finalists=pool.sort((a,b)=>b.fastTotal-a.fastTotal||keyOf(a.ids).localeCompare(keyOf(b.ids))).filter(x=>{const sig=x.ids.map(i=>signatures[i]).sort().join('|');if(seenTeams.has(sig))return false;seenTeams.add(sig);return true;}).slice(0,8);
 // 上位8組の最終値を同じseedで求め、precise順位で返す。
 const results=finalists.map((x,i)=>{
  onProgress?.(`有力な編成を詳しく計算しています（${i+1}／${finalists.length}組）`);
  const t=weekTotal(x.members,data,settings,{mode:'precise',beamWidth:48,iterations:1000,seed});
  return {...x,arr:x.members,t,total:t.total,assumptions:x.members.flatMap(p=>inputAssumptions(p,data).map(note=>({uid:p.uid,species:p.species,note}))),missingIngredients:x.members.filter(p=>toPokemonIv(p,data).missingSlots.length).map(p=>({uid:p.uid??null,label:'並び未入力'})),candidateCount:count,candidateUids:candidates.map(p=>p.uid??null),evaluatedTeams:pool.length,seed};
 });
 return rankFinalists(results);
}

// 個体比較では料理を直接選ばず、同じ単価で仲間の増分を比べる。
export function fastTeamValue(members,data,settings,prices) {
 const output=production(members,data,settings,{mode:'fast'});
 const values=output.members.map(p=>p.berry+p.skillStrength+Object.entries(p.ingredients).reduce((s,[key,n])=>s+n*(prices[key]||0),0));
 return {values,total:values.reduce((a,b)=>a+b,0),production:output};
}

export const rankFinalists = results => results.sort((a,b)=>b.total-a.total||a.ids.join(",").localeCompare(b.ids.join(","))).slice(0,3);
