import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {toPokemonIv,toStrengthParameter,production} from '../app/js/engine.js';
import {planWeek,greedyWeek} from '../app/js/cooking.js';
import {weekTotal,recommendTeams} from '../app/js/team.js';
import {evaluateIndividual} from '../app/js/evaluate.js';
import {fields,recipeLevelBonus,PokemonStrength} from '../app/js/vendor/nitoyon-engine.js';
const data=Object.fromEntries(await Promise.all(['pokemon','meta','ingredients','recipes','fields','skills_energy'].map(async n=>[n,JSON.parse(await readFile(new URL(`../app/data/${n}.json`,import.meta.url)))])));
const results=[];const outputs=[];
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} と ${b} が一致しません`);
function check(n,text){results.push(`${n}. 通った: ${text}`);}
function mon(name,extra={}){const s=data.pokemon.find(x=>x.nameJa===name);return {uid:name,species:name,level:60,skillLevel:6,nature:'まじめ',subskills:[],ingredients:Array(3).fill(s.ingredients[0]?.nameJa||''),...extra};}
const settings={island:'ワカクサ本島',potSize:57,genre:'カレー',randomFavorites:['electric','fire','water']};
const p=mon('フシギダネ',{ingredients:['あまいミツ','あまいミツ','あんみんトマト'],subskills:['おてつだいボーナス']});
const converted=toPokemonIv(p,data);
assert.equal(converted.iv.ingredient,'AAB');assert.equal(converted.iv.nature.name,'Serious');assert.equal(converted.iv.subSkills.lv10.name,'Helping Bonus');assert.equal(toPokemonIv({...p,nature:'ひかえめ'},data).iv.nature.name,'Modest');
assert.deepEqual(toPokemonIv({...p,ingredients:['あまいミツ','','']},data).missingSlots,[2,3]);
assert.equal(toPokemonIv({...p,species:'存在しない'},data).iv,null);
for(const s of data.pokemon.filter(x=>!x.freq))assert.equal(toPokemonIv({species:s.nameJa},data).iv,null);
for(const f of data.fields){assert.equal(fields[f.index].index,f.index);assert.equal(fields[f.index].expert,f.expert);}
const param=toStrengthParameter({island:'シアンの砂浜'},data);
assert.deepEqual(param.favoriteType,['water','fairy','flying']);for(const k of ['e4eCount','e4eEnergy','recoveryBonusCount','helpBonusCount'])assert.equal(param[k],0);
assert.equal(param.period,24);assert.equal(param.isEnergyAlwaysFull,false);assert.equal(param.teamMember,undefined);
const raw=new PokemonStrength(converted.iv,param).calculate();
assert.ok(raw.skillStrength>0);const prod=production([p],data,{island:'シアンの砂浜'});assert.equal(prod.skillStrength,0);assert.ok(Object.keys(prod.ingredients).length>3);
const missing=production([{...p,ingredients:['','','']}],data,{});assert.deepEqual(missing.members[0].missingSlots,[1,2,3]);
const randomBefore=Math.random;
const precise=production([p],data,{}, {mode:'precise',seed:42});
assert.equal(precise.skillStrength,0);assert.equal(Math.random,randomBefore);
assert.deepEqual(precise,production([p],data,{}, {mode:'precise',seed:42}));
const blank=production([mon('ライチュウ',{ingredients:[]})],data,{}, {mode:'precise',iterations:20});assert.deepEqual(blank.ingredients,{});
const copy=production([mon('メタモン'),mon('サンド')],data,{});assert.ok(copy.members[0].ingredients.potato>0);
const fallback=production([mon('ラティアス')],data,{}, {mode:'precise',iterations:10});assert.ok(fallback.members[0].notes.some(n=>n.includes('fast')));
assert.deepEqual(recommendTeams([],data,settings),[]);
const zero=weekTotal([],data,settings);assert.equal(zero.total,0);
outputs.push(converted,param,prod,missing,precise,blank,copy,fallback,zero);check(1,'AAB・未入力・英語名・全9島のindex・食材スキルの二重計上防止');

// 同じ有限の在庫を1品で使い切るより、2品に分ける方が高い。
const fake={ingredients:[{key:'a',value:1},{key:'b',value:1}],recipes:[
 {key:'高い一品',nameJa:'高い一品',genre:'curry',total:4,baseEnergy:2020/1.1,ingredients:[{key:'a',amount:2},{key:'b',amount:2}]},
 {key:'分ける一品',nameJa:'分ける一品',genre:'curry',total:2,baseEnergy:1810/1.6,ingredients:[{key:'a',amount:1},{key:'b',amount:1}]}]};
const args={production:{ingredients:{},awakeShare:0},data:fake,settings:{potSize:4,recipeLevel:1},startMode:'empty',startStock:{a:2,b:2}};
const greedy=greedyWeek(args),beam=planWeek(args);close(greedy.totals.total,2020);close(beam.totals.total,3620);assert.ok(beam.totals.total>greedy.totals.total);outputs.push(greedy,beam);check(2,`貪欲の期待値2020 < 探索3620（期待値${beam.totals.total.toFixed(0)}）`);
const timed={ingredients:[{key:'a',value:1}],recipes:[{key:'朝は無理',nameJa:'朝は無理',genre:'curry',total:20,baseEnergy:2000,ingredients:[{key:'a',amount:20}]}]};
const week=planWeek({production:{ingredients:{a:30},awakeShare:.8},data:timed,settings:{potSize:57},startMode:'empty'});
assert.equal(week.meals[0].recipeKey,null);assert.ok(week.meals.some(m=>m.recipeKey));
close((week.endStock.a||0)+week.meals.reduce((s,m)=>s+(m.ingredients.a||0)+(m.extraIngredients.a||0),0),210);
assert.ok((week.meals[0].extraIngredients.a||0)<=Math.floor(30*(.2+.8/15.5)));outputs.push(week);check(3,'月曜朝の到着は7.548個、20個の料理は作らない。週の食材収支210個');
const extras={ingredients:[{key:'a',value:100},{key:'b',value:140},{key:'c',value:150}],recipes:[{key:'二十個',nameJa:'二十個',genre:'curry',total:20,baseEnergy:3000,ingredients:[{key:'a',amount:20}]}]};
const filled=planWeek({production:{ingredients:{a:100,b:300,c:300},awakeShare:0},data:extras,settings:{potSize:57,recipeLevel:30},startMode:'empty'});
const meal=filled.meals.find(m=>m.recipeKey);assert.ok(meal);assert.equal(meal.extraIngredients.c,37);assert.equal(meal.extraIngredients.a||0,0);assert.ok(meal.energy>3000*1.61);const surplusData={...extras,ingredients:extras.ingredients.map(x=>({...x,value:x.key==='a'?1000:x.value})),recipes:extras.recipes.map(r=>({...r,baseEnergy:30000}))};
const surplusWeek=planWeek({production:{ingredients:{a:100,c:1},awakeShare:0},data:surplusData,settings:{potSize:57},startMode:'empty'});
assert.ok(surplusWeek.meals.some(m=>(m.extraIngredients.a||0)>0));
const unusedFirst=planWeek({production:{ingredients:{a:100,c:300},awakeShare:0},data:surplusData,settings:{potSize:57},startMode:'empty'}).meals.find(m=>m.recipeKey);
assert.equal(unusedFirst.extraIngredients.c,37);assert.equal(unusedFirst.extraIngredients.a||0,0);
outputs.push(filled,surplusWeek);check(4,`鍋57・基本20個に未使用のcを37個追加、料理エナジー${meal.energy}`);
assert.equal(recipeLevelBonus[30],61);
const correction=planWeek({production:{ingredients:{a:60},awakeShare:0},data:extras,settings:{potSize:20,recipeLevel:30,fieldBonus:50},startMode:'empty'});
const weekday=correction.meals.find(m=>m.recipeKey&&m.day!=='日'),sunday=correction.meals.find(m=>m.recipeKey&&m.day==='日');assert.ok(sunday);
close(weekday.energy,4830);close(weekday.expected,4830*1.5*1.1);assert.equal(sunday.potSize,40);close(sunday.expected,sunday.energy*1.5*1.6);
close(Object.entries(correction.totals).filter(([k])=>k!=='total').reduce((s,[,v])=>s+v,0),correction.totals.total);outputs.push(correction);check(5,'Lv30=1.61、日曜の鍋2倍・期待1.6、平日期待1.1、島50%が手計算と一致');

const attacker=mon('ライチュウ',{subskills:['きのみの数S','おてつだいスピードM','おてつだいボーナス']});
const healer=mon('サーナイト',{nature:'しんちょう',subskills:['スキル確率アップM','スキル確率アップS','おてつだいスピードM']});
const allies=Array.from({length:4},(_,i)=>({...attacker,uid:`仲間${i}`}));
const alone=weekTotal(allies,data,settings,{beamWidth:12}),healed=weekTotal([...allies,healer],data,settings,{beamWidth:12});
const ownBefore=alone.production.members.reduce((s,x)=>s+x.berry,0),ownAfter=healed.production.members.slice(0,4).reduce((s,x)=>s+x.berry,0);assert.ok(ownAfter>ownBefore);
const fullNo=weekTotal(allies,data,settings,{beamWidth:12,isEnergyAlwaysFull:true}),fullYes=weekTotal([...allies,healer],data,settings,{beamWidth:12,isEnergyAlwaysFull:true});
close(fullNo.production.berry,fullYes.production.members.slice(0,4).reduce((s,x)=>s+x.berry,0));outputs.push(alone,healed,fullNo,fullYes);check(6,`回復役で仲間のきのみ/日 ${ownBefore.toFixed(1)} → ${ownAfter.toFixed(1)}。げんき固定時の増分0`);
const normal=production([attacker],data,settings),exsettings={...settings,island:'ワカクサ本島 EX'};
const exBerry=production([attacker],data,{...exsettings,expertEffect:'berry'}),exSkill=production([attacker],data,{...exsettings,expertEffect:'skill'}),exIng=production([attacker],data,{...exsettings,expertEffect:'ing'});
const exParam=toStrengthParameter({...exsettings,expertEffect:'berry'},data);
close(new PokemonStrength(toPokemonIv(attacker,data).iv,exParam).berryStrengthBonus,2.4);
assert.ok(exBerry.berry>normal.berry);assert.notEqual(exBerry.berry,exIng.berry);assert.ok(exSkill.members[0].energyNote.skillRate>exBerry.members[0].energyNote.skillRate);assert.ok(Object.values(exIng.ingredients).reduce((a,b)=>a+b,0)>Object.values(exBerry.ingredients).reduce((a,b)=>a+b,0));
outputs.push(normal,exBerry,exSkill,exIng);check(7,`EXのきのみ比 ${(exBerry.berry/normal.berry).toFixed(3)}、skill率・ing産出の増加を確認`);

const box=[...Array.from({length:5},(_,i)=>({...attacker,uid:`攻撃${i}`})),healer,...Array.from({length:4},(_,i)=>mon('ピチュー',{uid:`控え${i}`,level:10,skillLevel:1}))];
let exhaustive=-1,bestIds=[];function combinations(start,chosen){if(chosen.length===5){const t=weekTotal(chosen,data,settings,{mode:'fast',beamWidth:12});if(t.total>exhaustive){exhaustive=t.total;bestIds=chosen.map(x=>x.uid);}return;}for(let i=start;i<=box.length-5+chosen.length;i++)combinations(i+1,[...chosen,box[i]]);}
combinations(0,[]);const recommended=recommendTeams(box,data,settings,{seed:12});close(recommended[0].fastTotal,exhaustive);assert.ok(recommended[0].members.includes(healer));
const soloHealer=weekTotal([healer],data,settings,{beamWidth:12}).total,soloAttacker=weekTotal([attacker],data,settings,{beamWidth:12}).total;assert.ok(soloHealer<soloAttacker);
const box40=[...Array.from({length:39},(_,i)=>({...attacker,uid:`候補${i}`})),healer];
const r40=recommendTeams(box40,data,settings,{timeBudgetMs:1,seed:3});assert.equal(r40[0].candidateCount,40);assert.equal(new Set(r40[0].candidateUids).size,40);assert.ok(r40[0].members.includes(healer));
const repeat=recommendTeams(box,data,settings,{seed:12});assert.deepEqual(recommended,repeat);outputs.push(recommended,r40);check(8,`10体252組の最良${exhaustive.toFixed(1)}と一致。単体6位/40位の回復役を採用。40体全員候補。同seedで一致`);
const a=evaluateIndividual(p,data,settings),b=evaluateIndividual({...p,ingredients:['あまいミツ','あんみんトマト','ほっこりポテト']},data,settings);
assert.notEqual(a.reason,b.reason);assert.equal(evaluateIndividual({...p,ingredients:[]},data,settings).label,null);assert.equal(evaluateIndividual({...p,species:'不明'},data,settings).status,'unknown');assert.equal(evaluateIndividual({...p,decision:'残す'},data,settings).decision,'残す');assert.ok(/食材の並びは.*通り中.*位。サブスキルとせいかくで.*%。この種の上限の.*%/.test(a.reason));
const shiny=evaluateIndividual({...p,shiny:true},data,settings);assert.equal(shiny.label,a.label);
outputs.push(a,b,shiny);check(9,`並び変更で理由が変化（${a.patternRank}位/${b.patternRank}位）。未入力は目安なし、本人評価を保存`);
const box60=data.pokemon.filter(s=>s.freq).slice(0,60).map((s,i)=>mon(s.nameJa,{uid:`速度${i}`,level:30,skillLevel:1}));
const start=performance.now(),r60=recommendTeams(box60,data,settings,{seed:7});const elapsed=performance.now()-start;assert.ok(elapsed<8000,`60体の計算が${elapsed.toFixed(0)}ms`);assert.equal(r60[0].candidateCount,60);outputs.push(r60);check(10,`異なる60種・Lv30 ${elapsed.toFixed(0)}ms < 8000ms`);
function finite(x,path='返り値'){if(typeof x==='number')assert.ok(Number.isFinite(x),path);else if(x&&typeof x==='object')for(const[k,v]of Object.entries(x))finite(v,`${path}.${k}`);}
let speciesCount=0;
for(const species of data.pokemon.filter(s=>s.freq)){
 const sample=mon(species.nameJa,{skillLevel:8});
 for(const mode of ['fast','precise'])finite(production([sample],data,{}, {mode,iterations:2}));
 speciesCount++;
}
outputs.forEach(x=>finite(x));check(11,`${speciesCount}種のfast/preciseを含め、変換・産出・料理・編成・個体の返り値にNaN/Infinityなし`);
console.log(results.join('\n'));
