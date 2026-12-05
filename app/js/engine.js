import { PokemonIv, Nature, SubSkill, SubSkillList, createStrengthParameter, pokemons } from './vendor/nitoyon-engine.js';

// 並びの空欄は計算時の仮値と区別して記録する。
export function toPokemonIv(p, data) {
 const species=data.pokemon.find(s=>s.nameJa===p.species || s.key===p.species);
 if(!species || !pokemons.some(s=>s.name===species.key)) return {iv:null,reason:'種が見つかりません',missingSlots:[]};
 if(!Number.isFinite(species.freq)||species.freq<=0) return {iv:null,reason:'おてつだい時間が不明です',missingSlots:[]};
 const options=species.ingredients || [];
 const missingSlots=[];
 const letters=[0,1,2].map(i=>{
  const n=options.findIndex(x=>x.nameJa===p.ingredients?.[i] && x[`c${i+1}`]>0);
  if(n<0 || n>2){missingSlots.push(i+1);return 'A';}
  return 'ABC'[n];
 }).join('');
 const subskills={};
 for(let i=0;i<data.meta.subskillUnlockLevels.length;i++){
  const key=data.meta.subskills.find(s=>s.nameJa===p.subskills?.[i] || s.key===p.subskills?.[i])?.key;
  if(key) subskills[`lv${data.meta.subskillUnlockLevels[i]}`]=new SubSkill(key);
 }
 const nature=data.meta.natures.find(n=>n.nameJa===p.nature || n.key===p.nature)?.key || 'Serious';
 const myth={};
 if(species.mythIng){
  for(let i=0;i<3;i++){
   const item=species.mythIng.find(x=>(x.nameJa || data.ingredients.find(y=>y.key===x.name)?.nameJa)===p.ingredients?.[i] && x[`c${i+1}`]>0);
   if(item){myth[`mythIng${i+1}`]=item.key || item.name;const pos=missingSlots.indexOf(i+1);if(pos>=0)missingSlots.splice(pos,1);}
  }
 }
 const iv=new PokemonIv({pokemonName:species.key,level:Math.max(1,Math.min(100,Math.floor(number(p.level,1)))),skillLevel:Math.max(1,Math.min(8,Math.floor(number(p.skillLevel,1)))),ingredient:letters,subSkills:new SubSkillList(subskills),nature:new Nature(nature),shiny:!!p.shiny,...myth});
 return {iv,reason:null,missingSlots};
}

export function toStrengthParameter(settings={}, data, overrides={}) {
 const field=data.fields.find(x=>x.nameJa===settings.island) || data.fields[0];
 const favorites=field.random ? (settings.randomFavorites || []) : field.favoriteTypes;
 return createStrengthParameter({fieldIndex:field.index,favoriteType:favorites,expertEffect:field.expert ? (settings.expertEffect || 'berry') : 'berry',fieldBonus:Math.min(100,Math.max(0,Math.floor(number(settings.fieldBonus)))),sleepScore:Math.min(100,Math.max(0,number(settings.sleepScore,100))),period:24,isEnergyAlwaysFull:false,helpBonusCount:0,recoveryBonusCount:0,e4eCount:0,e4eEnergy:0,addHelpingBonusEffect:false,teamMember:undefined,berryBurstTeam:{auto:false,species:0,members:[]},...overrides});
}

import { PokemonStrength, simulateTeam } from './vendor/nitoyon-engine.js';

const number = (x, fallback=0) => Number.isFinite(Number(x)) ? Number(x) : fallback;
const sum = xs => xs.reduce((a,b)=>a+b,0);
const drawIngredients = {27:['potato','corn','pumpkin'],198:['mushroom','sausage','soy','coffee'],303:['potato','oil','tomato','corn'],557:['potato','oil','avocado'],701:['herb','ginger','sausage'],742:['honey','oil','corn']};

// 模擬を同期で呼ぶ間だけ乱数を差し替え、例外でも必ず復元する。
export function withSeed(seed, fn) {
 const original=Math.random; let state=seed>>>0;
 Math.random=()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296;};
 try{return fn();}finally{Math.random=original;}
}

function prepared(p,data,param) {
 const converted=toPokemonIv(p,data);
 if(!converted.iv)return {...converted,p};
 const iv=new PokemonStrength(converted.iv,param).pokemonIv;
 // 仮のAを産出に数えない。種やvendorの共有データは書き換えない。
 for(const slot of converted.missingSlots){
  const ing=iv[`ingredient${slot}`];
  Object.defineProperty(iv,`ingredient${slot}`,{value:{...ing,count:0},configurable:true});
 }
 return {...converted,iv,p};
}

function skillParts(strength,r,data,teamSize,skillName) {
 const iv=strength.pokemonIv;
 const name=skillName||(iv.pokemon.skill==='Versatile'?iv.versatileSkill:iv.pokemon.skill);
 const ingredients={}; const add=(key,n)=>{if(n>0)ingredients[key]=(ingredients[key]||0)+n;};
 let direct=r.skillStrength+r.skillStrength2, pot=0,tasty=0,heal=0,healCount=0,extraHelp=0,selfHeal=0,selfCount=0;
 if(name.startsWith('Ingredient Magnet') || name==='Cooking Assist S (Bulk Up)'){
  for(const item of data.ingredients)add(item.key,r.skillValue/data.ingredients.length);
  if(name==='Ingredient Magnet S (Plus)')add(iv.pokemon.ing1.name,r.skillValue2);
  direct=0;
 }else if(name.startsWith('Ingredient Draw')){
  const keys=drawIngredients[name.includes('Hyper Cutter')?303:name.includes('Super Luck')?198:(iv.pokemon.ancestor??iv.pokemon.id)]||[];
  for(const key of keys)add(key,r.skillValue/keys.length);
  direct=0;
 }else if(name.startsWith('Cooking Power-Up') || name==='Cooking Advance S (Mystical Fire)'){
  pot=r.skillValue;direct=0;
 }else if(name==='Tasty Chance S'){tasty=r.skillValue;direct=0;}
 if(name==='Cooking Assist S (Bulk Up)' || name==='Cooking Advance S (Mystical Fire)')tasty=r.skillValue2;
 if(name.startsWith('Energy for Everyone')){heal=r.skillValue;healCount=r.skillCount;}
 if(name.startsWith('Energizing Cheer')){heal=r.skillValue/Math.max(1,teamSize);healCount=r.skillCount;}
 if(name==='Charge Energy S' || name==='Charge Energy S (Moonlight)'){
  selfHeal=r.skillValue/iv.nature.energyRecoveryFactor;selfCount=r.skillCount;
  if(name.includes('Moonlight')){heal=.5*r.skillValue/Math.max(1,teamSize);healCount=.5*r.skillCount;}
 }
 if(name==='Energizing Cheer S (Heal Pulse)'){extraHelp=r.skillValue2*2;direct=0;}
 if(name==='Extra Helpful S' || name==='Helper Boost'){
  extraHelp=r.skillValue*(name==='Helper Boost'?teamSize:1);direct=0;
 }
 return {ingredients,direct,pot,tasty,heal,healCount,extraHelp,selfHeal,selfCount};
}

// ゆびをふる・コピーは、実データの各スキルを同確率の期待値として合成する。
const metronomeSkills=['Berry Burst','Charge Energy S','Charge Energy S (Moonlight)','Charge Strength S','Charge Strength S (Random)','Charge Strength S (Stockpile)','Cooking Assist S (Bulk Up)','Cooking Advance S (Mystical Fire)','Cooking Power-Up S','Cooking Power-Up S (Minus)','Dream Shard Magnet S','Dream Shard Magnet S (Aura Sphere)','Dream Shard Magnet S (Random)','Energizing Cheer S','Energizing Cheer S (Nuzzle)','Energy for Everyone S','Energy for Everyone S (Lunar Blessing)','Extra Helpful S','Helper Boost','Ingredient Draw S (Hyper Cutter)','Ingredient Draw S (Super Luck)','Ingredient Magnet S','Ingredient Magnet S (Plus)','Ingredient Magnet S (Present)','Tasty Chance S'];
const nonCopyable=new Set(['Charge Strength M (Bad Dreams)','Energizing Cheer S (Heal Pulse)','Berry Burst (Draco Meteor)','Berry Zone (Psystrike)']);
function resolvedParts(strength,r,data,team,param,forcedName,depth=0,sourceIv){
 const iv=strength.pokemonIv;
 const name=forcedName||(iv.pokemon.skill==='Versatile'?iv.versatileSkill:iv.pokemon.skill);
 if(depth<2&&(name==='Metronome'||name.startsWith('Skill Copy'))){
  let targets=name==='Metronome'?metronomeSkills.map(name=>({name,iv:sourceIv})):team.filter(x=>x.iv!==iv&&!nonCopyable.has(x.iv.pokemon.skill)).map(x=>({name:x.iv.pokemon.skill.startsWith('Skill Copy')?'Charge Strength S':x.iv.pokemon.skill==='Versatile'?x.iv.versatileSkill:x.iv.pokemon.skill,iv:x.iv}));
  if(!targets.length)targets=[{name:'Charge Strength S'}];
  const parts=targets.map(target=>resolvedParts(strength,r,data,team,param,target.name,depth+1,target.iv));
  const merged={ingredients:{},direct:0,pot:0,tasty:0,heal:0,healCount:0,extraHelp:0,selfHeal:0,selfCount:0};
  for(const part of parts){for(const key of Object.keys(merged))if(key!=='ingredients')merged[key]+=part[key]/parts.length;for(const[k,n]of Object.entries(part.ingredients))merged.ingredients[k]=(merged.ingredients[k]||0)+n/parts.length;}
  return merged;
 }
 if(forcedName){
  const maximum=name.startsWith('Dream Shard')?8:(/Ingredient|Charge Strength|Cooking|Extra Helpful/.test(name)?7:6);
  const level=Math.min(maximum,strength.getSkillLevel());
  const casterIv=iv.clone();
  casterIv.pokemon={...(sourceIv?.pokemon||iv.pokemon),skill:name};
  let caster=new PokemonStrength(casterIv,param,undefined,{teamMemberPerHelp:0});
  // この二つの抽選対象は使い手の種と無関係に固定されている。
  if(name.includes('Hyper Cutter')||name.includes('Super Luck')){
   const drawIv=iv.clone({pokemonName:name.includes('Hyper Cutter')?'Mawile':'Honchkrow'});drawIv.pokemon={...drawIv.pokemon,skill:name};
   caster=new PokemonStrength(drawIv,param,undefined,{teamMemberPerHelp:0});
  }
  const values=caster.getSkillValueAndStrengthImpl(r.skillCount,param,r.bonus,name,level,0);
  return skillParts(caster,{...r,...values},data,team.length,name);
 }
 return skillParts(strength,r,data,team.length,name);
}

// dataは第2引数、またはoptions.dataに渡せる。外部取得はしない。
export function production(members, dataOrSettings, settingsOrOptions={}, options={}) {
 let data,settings;
 if(dataOrSettings?.pokemon){data=dataOrSettings;settings=settingsOrOptions;}
 else {settings=dataOrSettings||{};options=settingsOrOptions;data=options.data;}
 if(!data)throw new Error('計算用データを渡してください');
 const mode=options.mode||'fast';
 const base=toStrengthParameter(settings,data,{level:number(settings.targetLevelOverride),evolved:!!settings.evolved,isEnergyAlwaysFull:!!options.isEnergyAlwaysFull});
 const entries=members.map(p=>prepared(p,data,base));
 const valid=entries.filter(x=>x.iv);
 const zero=()=>({berry:0,skillStrength:0,ingredients:{},awakeIngredients:{},awakeShare:0,potExtendPerDay:0,extraTastyPerDay:0});
 const help=valid.filter(x=>x.iv.hasHelpingBonusInActiveSubSkills).length;
 const recovery=valid.filter(x=>x.iv.hasEnergyRecoveryBonusInActiveSubSkills).length;
 let previous=valid.map(()=>({heal:0,healCount:0})), results=[], raw=[];
 // 仲間から受ける回復を2回更新し、最後の値で産出を返す。
 for(let pass=0;pass<3;pass++){
  raw=valid.map((entry,i)=>{
   const others=valid.filter((_,j)=>j!==i);
   const healing=sum(previous.map(x=>x.heal))+(previous[i].selfHeal||0), count=sum(previous.map(x=>x.healCount))+(previous[i].selfCount||0);
   const param={...base,level:0,evolved:false,helpBonusCount:help-Number(entry.iv.hasHelpingBonusInActiveSubSkills),recoveryBonusCount:recovery-Number(entry.iv.hasEnergyRecoveryBonusInActiveSubSkills),e4eCount:Math.ceil(count),e4eEnergy:count?healing/Math.ceil(count):0,teamMember:others[0]?.iv||entry.iv,berryBurstTeam:{auto:false,species:new Set(valid.map(x=>x.iv.pokemon.name)).size,members:others.map(x=>({type:x.iv.pokemon.type,level:x.iv.level}))},helperBoostSpecies:new Set(valid.filter(x=>x.iv.pokemon.type===entry.iv.pokemon.type).map(x=>x.iv.pokemon.name)).size};
   const strength=new PokemonStrength(entry.iv,param,undefined,{teamMemberPerHelp:0});
   const r=strength.calculate();
   const parts=resolvedParts(strength,r,data,valid,param);
   const out={...zero(),uid:entry.p.uid??null,species:entry.p.species,missingSlots:entry.missingSlots,notes:entry.missingSlots.length?['並び未入力']:[],berry:r.berryTotalStrength,skillStrength:parts.direct,potExtendPerDay:parts.pot,extraTastyPerDay:parts.tasty,energyNote:{averageEfficiency:r.energy.averageEfficiency.total,recoveryPerDay:healing,skillCount:r.skillCount,skillRate:r.skillRate}};
   const share=r.total.normal>0?r.awake.normal/r.total.normal:0;
   const skillShare=r.skillCount>0?Math.max(0,1-(r.skillProbabilityAfterWakeup.once+2*r.skillProbabilityAfterWakeup.twice)/r.skillCount):0;
   for(const ing of r.ingredients){if(ing.count>0){out.ingredients[ing.name]=(out.ingredients[ing.name]||0)+ing.count;out.awakeIngredients[ing.name]=(out.awakeIngredients[ing.name]||0)+ing.count*share;}}
   for(const [key,n] of Object.entries(parts.ingredients)){out.ingredients[key]=(out.ingredients[key]||0)+n;out.awakeIngredients[key]=(out.awakeIngredients[key]||0)+n*skillShare;}
   return {out,r,parts};
  });
  previous=raw.map(x=>x.parts);
 }
 results=raw.map(x=>x.out);
 // おてつだいを増やすスキルは実際の仲間の1回分へ配分する。
 const extra=sum(raw.map(x=>x.parts.extraHelp))/Math.max(1,valid.length);
 for(let i=0;i<results.length;i++){
  const r=raw[i].r, out=results[i], scale=r.total.all?extra/r.total.all:0;
  out.berry+=out.berry*scale;
  for(const ing of r.ingredients){out.ingredients[ing.name]=(out.ingredients[ing.name]||0)+ing.count*scale;out.awakeIngredients[ing.name]=(out.awakeIngredients[ing.name]||0)+ing.count*scale;}
 }
 if(mode==='precise' && valid.length){
  const param={...base,level:0,evolved:false,recoveryBonusCount:recovery};
  let simulated;
  try{simulated=withSeed(options.seed??1,()=>simulateTeam(valid.map(x=>({iv:x.iv,sneakySnacking:false})),param,Math.max(1,Math.floor(number(options.iterations,1000)))));}
  catch(error){
   if(valid.length!==1 || valid[0].iv.pokemon.skill!=='Energizing Cheer S (Heal Pulse)')throw error;
   // 固定版は2体目の回復先が無い単独ラティアスで例外になる。
   results[0].notes.push('単独のいやしのはどうは計算元の模擬で例外になるため、fastの近似値を表示します');
  }
  if(simulated)
  results=simulated.members.filter(Boolean).map((r,i)=>{
   const out={...results[i],berry:r.berryTotalStrength,skillStrength:r.skillStrength,ingredients:{},awakeIngredients:{},potExtendPerDay:r.skillPotExtended,extraTastyPerDay:r.skillExtraTastyRate};
   const fast=results[i];const total=sum(Object.values(fast.ingredients));const share=total?sum(Object.values(fast.awakeIngredients))/total:0;
   for(const ing of r.ingredients)if(ing.count>0){out.ingredients[ing.name]=ing.count;out.awakeIngredients[ing.name]=ing.count*(fast.ingredients[ing.name]>0?(fast.awakeIngredients[ing.name]||0)/fast.ingredients[ing.name]:share);}
   out.energyNote={...out.energyNote,healingSkillAmountPerDay:r.skillEnergyForEveryone+r.skillEnergizingCheer,skillCount:r.skillCount,awakeShareEstimated:true,recoveryPerDayEstimated:true};
   return out;
  });
 }
 const total=zero();
 for(const out of results){
  const n=sum(Object.values(out.ingredients));out.awakeShare=n?Math.min(1,sum(Object.values(out.awakeIngredients))/n):0;
  for(const key of ['berry','skillStrength','potExtendPerDay','extraTastyPerDay'])total[key]+=out[key];
  for(const key of ['ingredients','awakeIngredients'])for(const [k,v]of Object.entries(out[key]))total[key][k]=(total[key][k]||0)+v;
 }
 const n=sum(Object.values(total.ingredients));total.awakeShare=n?Math.min(1,sum(Object.values(total.awakeIngredients))/n):0;
 return {...total,members:results,total,excluded:entries.filter(x=>!x.iv).map(x=>({uid:x.p.uid??null,species:x.p.species,reason:x.reason})),mode};
}
