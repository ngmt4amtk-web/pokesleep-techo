import { toPokemonIv } from './engine.js';
import { fastTeamValue } from './team.js';
import { recipeLevel } from './cooking.js';
import { recipeLevelBonus } from './vendor/nitoyon-engine.js';

const genres={'カレー':'curry','サラダ':'salad','デザート':'dessert'};
export function ingredientPrices(data,settings={}) {
 const genre=genres[settings.genre]||settings.genre||'curry',pot=Number(settings.potSize)||57;
 const recipes=data.recipes.filter(r=>r.genre===genre&&r.total>0&&r.total<=pot);
 return Object.fromEntries(data.ingredients.map(item=>{
  const uses=recipes.filter(r=>r.ingredients.some(x=>x.key===item.key));
  const mean=fn=>uses.reduce((s,r)=>s+fn(r),0)/uses.length;
  return [item.key,uses.length?item.value*(1+mean(r=>(r.bonusPct||0)/100))*(1+mean(r=>recipeLevelBonus[recipeLevel(r,settings)]/100)):item.value];
 }));
}

export function referenceMembers(data,level=60) {
 return ['ライチュウ','バクフーン','カメックス','ゲンガー'].map((name,i)=>{
  const species=data.pokemon.find(x=>x.nameJa===name);
  return {uid:`参考${i+1}`,species:name,level,skillLevel:1,nature:'まじめ',subskills:[],ingredients:Array(3).fill(species.ingredients[0].nameJa)};
 });
}

export function evaluateIndividual(p,data,settings={}) {
 const converted=toPokemonIv(p,data);
 const common={decision:p.decision??'auto'};
 if(!converted.iv)return {...common,status:'unknown',label:null,reason:converted.reason};
 if(converted.missingSlots.length)return {...common,status:'needs-ingredients',label:null,missingSlots:converted.missingSlots,reason:'食材の並びを入れると判定します'};
 const species=data.pokemon.find(s=>s.nameJa===p.species||s.key===p.species);
 const level=Math.max(1,Math.min(100,Math.floor(Number(settings.targetLevel)||60)));
 const config={...settings,targetLevelOverride:level,evolved:true};
 const prices=ingredientPrices(data,settings),reference=referenceMembers(data,level);
 const baseline=fastTeamValue(reference,data,config,prices).total;
 function value(candidate){
  const team=fastTeamValue([candidate,...reference],data,config,prices);
  const own=team.values[0],support=team.values.slice(1).reduce((a,b)=>a+b,0)-baseline;
  return {value:own+support,own,support};
 }
 const options=Array.from({length:3},(_,i)=>(species.mythIng||species.ingredients).filter(x=>x[`c${i+1}`]>0).map(x=>x.nameJa||data.ingredients.find(y=>y.key===(x.key||x.name))?.nameJa).filter(Boolean));
 const patterns=[];
 for(const a of options[0])for(const b of options[1])for(const c of options[2])patterns.push([a,b,c]);
 const current=value(p);
 const ranked=patterns.map(ingredients=>({ingredients,...value({...p,ingredients})})).sort((a,b)=>b.value-a.value||a.ingredients.join().localeCompare(b.ingredients.join()));
 // 同値の並びは同順位にする。
 const patternRank=1+ranked.filter(x=>x.value>current.value+1e-8).length;
 const neutral=value({...p,nature:'まじめ',subskills:[]}).value;
 const skills={berry:['Berry Finding S','Helping Bonus','Helping Speed M','Helping Speed S'],ingredient:['Ingredient Finder M','Ingredient Finder S','Helping Speed M','Helping Speed S','Helping Bonus'],skill:['Skill Trigger M','Skill Trigger S','Helping Speed M','Helping Speed S','Helping Bonus']};
 const templates=species.specialty==='all'?Object.values(skills):[skills[species.specialty]||skills.skill];
 let upper=0;
 for(const template of templates)for(const nature of data.meta.natures)for(const ingredients of patterns){
  const subskills=template.map(key=>data.meta.subskills.find(x=>x.key===key)?.nameJa||'');
  upper=Math.max(upper,value({...p,ingredients,nature:nature.nameJa,subskills}).value);
 }
 const neutralPercent=neutral?(current.value/neutral-1)*100:0, upperPercent=upper?current.value/upper*100:0;
 const label=upperPercent>=85?'育てる価値が高い':upperPercent>=70?'ふつう':'控えめ';
 const reason=`食材の並びは${patterns.length}通り中${patternRank}位。サブスキルとせいかくで${neutralPercent>=0?'+':''}${Math.round(neutralPercent)}%。この種の上限の${Math.round(upperPercent)}%。`+(p.shiny&&label==='控えめ'?'色違いとして残すかは別に選べます。':'');
 return {...common,status:'evaluated',label,reason,targetLevel:level,patternRank,patternCount:patterns.length,neutralPercent,upperPercent,value:current.value,ownValue:current.own,supportValue:current.support,upperValue:upper};
}
