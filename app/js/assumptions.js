import {PokemonIv,pokemons} from './vendor/nitoyon-engine.js';

const maximums=new Map();
export function skillLevelMax(species,data) {
 const mon=data.pokemon.find(x=>x.nameJa===species||x.key===species);
 if(!mon||!pokemons.some(x=>x.name===mon.key))return 8;
 if(!maximums.has(mon.key))maximums.set(mon.key,new PokemonIv({pokemonName:mon.key,skillLevel:99}).skillLevel);
 return maximums.get(mon.key);
}
export const sleepHoursFromScore = settings => Math.min(100,Math.max(0,Number.isFinite(Number(settings.sleepScore))?Number(settings.sleepScore):100))*8.5/100;
export function inputAssumptions(p,data,level=Number(p.level)||1) {
 const notes=[];
 if(!p.level)notes.push('レベル未入力（Lv1として計算）');
 if(!p.skillLevel)notes.push('スキルレベル未入力（Lv1として計算）');
 if(!data.meta.natures.some(x=>x.nameJa===p.nature||x.key===p.nature))notes.push('せいかく未入力（変化なしとして計算）');
 if(data.meta.subskillUnlockLevels.some((lv,i)=>lv<=level&&!data.meta.subskills.some(s=>s.nameJa===p.subskills?.[i]||s.key===p.subskills?.[i])))notes.push('サブスキル未入力（無しとして計算）');
 if([0,1,2].some(i=>!p.ingredients?.[i]))notes.push('並び未入力（空欄の枠の産出を除いて計算）');
 return notes;
}
