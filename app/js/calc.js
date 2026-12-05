import {skillLevelMax} from './assumptions.js';
import {ingredientOptions} from './ingredients.js';

export const UNLOCK = [10, 25, 50, 70, 80];
const common = {'ゆめのかけらボーナス':1.5,'げんき回復ボーナス':1.5,'リサーチEXPボーナス':1,'睡眠EXPボーナス':0.5};
export const POINTS = {
 berry:{'きのみの数S':3,'おてつだいボーナス':3,'おてつだいスピードM':2.5,'おてつだいスピードS':1.2,'スキルレベルアップM':1,'最大所持数アップL':0.8,'最大所持数アップM':0.5,'最大所持数アップS':0.3,...common},
 ingredient:{'食材確率アップM':3,'食材確率アップS':1.5,'おてつだいボーナス':2.5,'おてつだいスピードM':2,'おてつだいスピードS':1,'最大所持数アップL':1,'最大所持数アップM':0.7,'最大所持数アップS':0.4,'きのみの数S':0.5,...common},
 skill:{'スキル確率アップM':3,'スキルレベルアップM':3,'スキル確率アップS':1.5,'スキルレベルアップS':1.5,'おてつだいボーナス':2,'おてつだいスピードM':1.5,'おてつだいスピードS':0.8,...common}
};
POINTS.all = Object.fromEntries([...new Set(Object.values(POINTS).flatMap(Object.keys))].map(k=>[k,Math.max(...Object.values(POINTS).map(x=>x[k]||0))]));
export const specialtyJa = {berry:'きのみ',ingredient:'食材',skill:'スキル',all:'オール'};
const NAMES = {speed:'おてつだい速度',ingredient:'食材確率',skill:'スキル確率',energy:'げんき回復',exp:'経験値'};
export const natureText = n => n ? `${n.up ? (NAMES[n.up] || n.up)+'↑' : '上昇なし'}・${n.down ? (NAMES[n.down] || n.down)+'↓' : '下降なし'}` : '分からない';
export const helpTime = (freq, level, natureFactor=1, speedS=0, speedM=0, bonusCount=0) => freq*(501-level)/500*natureFactor*(1-Math.min(.35,.07*speedS+.14*speedM+.05*bonusCount));
export const rate = (base, natureFactor=1, s=0, m=0) => Math.min(1,base/100*natureFactor*(1+.18*s+.36*m));
export const berryStrength = (base,level) => Math.max(base+level-1,Math.round(Math.pow(1.025,level-1)*base));
const speciesOf = (p,d) => d.pokemon.find(x=>x.nameJa===p.species);
const active = (p,name) => (p.subskills||[]).some((s,i)=>s===name && Number(p.level)>=UNLOCK[i]);
const getNature = (p,d) => d.meta.natures.find(x=>x.nameJa===p.nature);
export function evaluate(p,d) {
 const s=speciesOf(p,d), points=POINTS[s?.specialty]||POINTS.all, terms=[]; let score=0;
 (p.subskills||[]).forEach((name,i)=>{const v=(points[name]||0)*(i>=3?.5:1); if(v){score+=v;terms.push({name,level:UNLOCK[i],points:v});}});
 const n=getNature(p,d), match={berry:['speed'],ingredient:['ingredient','speed'],skill:['skill','speed'],all:[]}[s?.specialty]||[];
 const effect=(v)=>match.includes(v)?2:v==='speed'?1:0;
 const ns=n ? effect(n.up)-effect(n.down):0; score+=ns;
 const auto=score>=6?'育成':score>=2.5?'キープ':'送る候補'; const adjusted=p.shiny&&auto==='送る候補'?'キープ':auto;
 const reason=(terms.sort((a,b)=>b.points-a.points).slice(0,2).map(t=>`${t.name}（Lv${t.level}）`).join('と') || '得点になるサブスキルはまだありません')+(ns?`。せいかくは${natureText(n)}で${ns>0?'合っています':'少し苦手です'}`:'')+(p.shiny&&auto==='送る候補'?'。色違いなのでキープ':'')+'。';
 return {score, auto:adjusted, decision:p.decision&&p.decision!=='auto'?(p.decision==='送る'?'送る候補':p.decision):adjusted, reason, terms, natureScore:ns};
}
export const calculable = (p,d) => { const s=speciesOf(p,d); return !!s && Number.isFinite(s.freq) && s.freq>0; };
export function daily(p,d,island='',bonusCount,randomFavorites=[]) {
 const s=speciesOf(p,d); if(!calculable(p,d))return null;
 const lv=Math.max(1,Number(p.level)||1), n=getNature(p,d), factor=(kind,up,down)=>n?.up===kind?up:n?.down===kind?down:1;
 const a=name=>Number(active(p,name)); const ownBonus=a('おてつだいボーナス');
 const interval=helpTime(s.freq,lv,factor('speed',.9,1.075),a('おてつだいスピードS'),a('おてつだいスピードM'),bonusCount??ownBonus)*.45;
 const ingRate=rate(s.ingRate,factor('ingredient',1.2,.8),a('食材確率アップS'),a('食材確率アップM'));
 const skillRate=rate(s.skillRate,factor('skill',1.2,.8),a('スキル確率アップS'),a('スキル確率アップM'));
 const slots=lv>=60?3:lv>=30?2:1, directIngredients={}, missing=[]; let avgIngredients=0;
 for(let i=0;i<slots;i++){
  const name=p.ingredients?.[i];
  const item=ingredientOptions(s,i+1,d).find(x=>x.nameJa===name);
  if(!item){missing.push(i+1);continue;}
  directIngredients[name]=(directIngredients[name]||0)+item.count/slots;
  avgIngredients+=item.count/slots;
 }
 const berriesPerHelp=1+(['berry','all'].includes(s.specialty)?1:0)+a('きのみの数S');
 const carry=s.carryLimit+5*Math.max(0,s.evolutionCount)+6*(a('最大所持数アップS')+2*a('最大所持数アップM')+3*a('最大所持数アップL'));
 const awake=15.5*3600/interval, sleeping=8.5*3600/interval;
 const holding=ingRate*avgIngredients+(1-ingRate)*berriesPerHelp;
 const normalNight=Math.min(sleeping,holding>0?carry/holding:sleeping), normal=awake+normalNight, after=sleeping-normalNight;
 const berries=normal*(1-ingRate)*berriesPerHelp+after*berriesPerHelp;
 const field=d.fields.find(x=>x.nameJa===island);
 const favorite=(field?.random?randomFavorites:field?.favoriteTypes)?.includes(s.type)||false;
 const berryEnergy=berries*berryStrength(d.meta.berryBaseStrength[s.type]||0,lv)*(favorite?2:1);
 const skillCount=awake*skillRate+Math.min(s.specialty==='skill'||s.specialty==='all'?2:1,normalNight*skillRate);
 const skillLevel=Math.max(1,Math.min(skillLevelMax(p.species,d),Number(p.skillLevel)||1));
 const skillValues=d.skills_energy?.values||d.skills_energy||{};
 const defaults={'Charge Strength S':[400,569,785,1083,1496,2066,3212], 'Charge Strength M':[880,1251,1726,2383,3290,4546,6858], 'Charge Strength S (Random)':[500,711.5,981.5,1354,1870,2582.5,4015], 'Charge Strength S Range':[500,711.5,981.5,1354,1870,2582.5,4015], 'Ingredient Magnet S':[6,8,11,14,17,21,24]};
 const val=(skillValues[s.skillKey]||defaults[s.skillKey]||[])[skillLevel-1]||0;
 const skillEnergy=s.skillKey?.startsWith('Charge Strength')?skillCount*val:0;
 for(const k of Object.keys(directIngredients)) directIngredients[k]*=normal*ingRate;
 const ingredients={...directIngredients};
 const isMagnet=s.skillKey==='Ingredient Magnet S' && val;
 const magnetIngredients=isMagnet?skillCount*val:0;
 if(isMagnet){for(const item of d.ingredients)ingredients[item.nameJa]=(ingredients[item.nameJa]||0)+magnetIngredients/d.ingredients.length;}
 return {interval, helpCount:awake+sleeping, normalHelpCount:normal, ingRate,skillRate,carry,berries,berryEnergy,ingredients,directIngredients,magnetIngredients,missing,skillCount,skillEnergy,skillName:s.skillJa,skillKey:s.skillKey,favorite};
}
function cookingSetup(d,settings) {
 const items=Object.fromEntries(d.ingredients.map(x=>[x.key,x]));
 const genre={'カレー':'curry','サラダ':'salad','デザート':'dessert'}[settings.genre]||settings.genre; const pot=Math.max(1,Number(settings.potSize)||57);
 const recipes=d.recipes.filter(r=>r.genre===genre && r.total>0 && r.total<=pot).sort((a,b)=>b.baseEnergy-a.baseEnergy)
  .map(r=>({...r,ingredients:r.ingredients.map(ing=>({...ing,name:items[ing.key]?.nameJa}))}));
 return {pot,recipes,ingredients:[...d.ingredients].sort((a,b)=>b.value-a.value)};
}
function teamResult(members,{pot,recipes,ingredients}) {
 const weekly={}, directIngredients={};
 let berryEnergy=0,skillEnergy=0,magnetIngredients=0;
 for(const member of members){
  berryEnergy+=member.berryEnergy*7;
  skillEnergy+=member.skillEnergy*7;
  magnetIngredients+=member.magnetIngredients*7;
  for(const [name,n] of Object.entries(member.ingredients)) weekly[name]=(weekly[name]||0)+n*7;
  for(const [name,n] of Object.entries(member.directIngredients)) directIngredients[name]=(directIngredients[name]||0)+n*7;
 }
 const remaining=Object.fromEntries(Object.entries(weekly).map(([k,v])=>[k,Math.floor(v+1e-9)]));
 const meals=[]; let cookingEnergy=0;
 for(let i=0;i<21;i++){
  const recipe=recipes.find(r=>r.ingredients.every(ing=>(remaining[ing.name]||0)>=ing.amount));
  if(recipe){for(const ing of recipe.ingredients)remaining[ing.name]-=ing.amount;meals.push({name:recipe.nameJa,energy:recipe.baseEnergy});cookingEnergy+=recipe.baseEnergy;}
  else {let space=pot, energy=0;for(const item of ingredients){const take=Math.min(space,remaining[item.nameJa]||0);remaining[item.nameJa]=(remaining[item.nameJa]||0)-take;space-=take;energy+=take*item.value;if(!space)break;}meals.push({name:'ごちゃまぜ',energy});cookingEnergy+=energy;}
 }
 return {members, ingredients:weekly, directIngredients,magnetIngredients,dailyIngredients:Object.fromEntries(Object.entries(weekly).map(([k,v])=>[k,v/7])),remaining,meals,berryEnergy,skillEnergy,cookingEnergy,total:berryEnergy+skillEnergy+cookingEnergy};
}
export function team(pokemon,d,settings) {
 const valid=pokemon.filter(p=>calculable(p,d));
 const bonusCount=valid.filter(p=>active(p,'おてつだいボーナス')).length;
 const members=valid.map(p=>daily(p,d,settings.island||'',bonusCount,settings.randomFavorites)).filter(Boolean);
 return teamResult(members,cookingSetup(d,settings));
}

export function recommend(pokemon,d,settings) {
 if(!pokemon.length) return [];
 const cooking=cookingSetup(d,settings), island=settings.island||'';
 const candidates=pokemon.filter(p=>calculable(p,d)).map(p=>({p,bonus:Number(active(p,'おてつだいボーナス')),dailyByBonus:new Map()}));
 const resultFor=(entries,bonusCount)=>teamResult(entries.map(entry=>{
  if(!entry.dailyByBonus.has(bonusCount)) entry.dailyByBonus.set(bonusCount,daily(entry.p,d,island,bonusCount,settings.randomFavorites));
  return entry.dailyByBonus.get(bonusCount);
 }).filter(Boolean),cooking);
 const ranked=candidates.map(entry=>({entry,score:resultFor([entry],entry.bonus).total}))
  .sort((a,b)=>b.score-a.score);
 // 上位12体を必ず残し、その外のおてつだいボーナス持ちを個体点順に足す。
 const top=ranked.slice(0,12).map(x=>x.entry);
 const pool=[...top,...ranked.slice(12).filter(x=>x.entry.bonus).map(x=>x.entry)].slice(0,16);
 if(!pool.length) return [];
 const size=Math.min(5,pool.length), selected=[], best=[];
 function choose(start,bonusCount){
  if(selected.length===size){
   const t=resultFor(selected,bonusCount);
   const position=best.findIndex(x=>t.total>x.t.total);
   if(position>=0) best.splice(position,0,{arr:selected.map(x=>x.p),t});
   else if(best.length<3) best.push({arr:selected.map(x=>x.p),t});
   if(best.length>3) best.pop();
   return;
  }
  for(let i=start;i<=pool.length-(size-selected.length);i++){
   selected.push(pool[i]);
   choose(i+1,bonusCount+pool[i].bonus);
   selected.pop();
  }
 }
 choose(0,0);
 return best;
}
