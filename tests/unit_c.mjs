import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {production,toPokemonIv,toStrengthParameter} from '../app/js/engine.js';
import {PokemonStrength} from '../app/js/vendor/nitoyon-engine.js';
import {planWeek} from '../app/js/cooking.js';
import {rankFinalists} from '../app/js/team.js';
import {skillLevelMax,inputAssumptions,sleepHoursFromScore} from '../app/js/assumptions.js';
import {sanitizeJSON,importCSV} from '../app/js/io.js';
const data=Object.fromEntries(await Promise.all(['pokemon','meta','ingredients','recipes','fields'].map(async n=>[n,JSON.parse(await readFile(new URL(`../app/data/${n}.json`,import.meta.url)))])));
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} と ${b} が一致しません`);
const mon=(name,extra={})=>{const s=data.pokemon.find(x=>x.nameJa===name);return {uid:name,species:name,level:60,skillLevel:6,nature:'まじめ',subskills:['','','','',''],ingredients:Array(3).fill(s.ingredients[0].nameJa),...extra};};
// 1: 同じ抽選・同じ容量で、第1枠の個数を水増ししない。
for(const [name,settings] of [['ライチュウ',{}],['ライチュウ',{island:'ワカクサ本島 EX',randomFavorites:['electric','water','fire'],expertEffect:'ing'}],['ミュウ',{}]]){
 const complete=mon(name);if(name==='ミュウ'){const sp=data.pokemon.find(x=>x.nameJa===name);complete.ingredients=[1,2,3].map(i=>{const first=sp.mythIng.find(x=>x[`c${i}`]>0);return first.nameJa||data.ingredients.find(x=>x.key===(first.key||first.name)).nameJa;});}
 const partial={...complete,ingredients:[complete.ingredients[0],'','']};
 const raw=new PokemonStrength(toPokemonIv(complete,data).iv,toStrengthParameter(settings,data)).calculate();
 const full=production([complete],data,settings),part=production([partial],data,settings);
 const removed=[raw.ing2,raw.ing3].reduce((s,x)=>s+(x.produced||0),0);
 if(name!=='ミュウ')close(Object.values(full.ingredients).reduce((a,b)=>a+b,0)-Object.values(part.ingredients).reduce((a,b)=>a+b,0),removed);
 for(const mode of ['fast','precise']){
  const p=production([partial],data,settings,{mode,iterations:2000,seed:4});
  const f=production([complete],data,settings,{mode,iterations:2000,seed:4});
  close(p.berry,f.berry);close(p.members[0].normalSlots[0],f.members[0].normalSlots[0]);
  assert.ok(Object.values(p.ingredients).reduce((a,b)=>a+b,0)<Object.values(f.ingredients).reduce((a,b)=>a+b,0));
 }
}
console.log('依頼C 1: 通常・EX食材・ミュウの部分入力と通常枠の確率保持が通った');
// 2: 相方有無・2体回復・あく以外へのげんき減少。仲間4体の素材換算を含めた合計。
const value=members=>members.reduce((s,x)=>s+x.berry+x.skillStrength+Object.entries(x.ingredients).reduce((t,[k,n])=>t+n*data.ingredients.find(i=>i.key===k).value,0),0);
for(const names of [['プラスル'],['プラスル','マイナン'],['ラティアス'],['ラティアス','ラティオス'],['ダークライ']]){
 const team=[...names.map(n=>mon(n)),...Array.from({length:5-names.length},(_,i)=>mon('ライチュウ',{uid:`仲間${i}`}))];
 const fast=production(team,data,{}),precise=production(team,data,{}, {mode:'precise',iterations:2000,seed:3});
 const a=value(fast.members.slice(1)),b=value(precise.members.slice(1)),gap=Math.abs(a/b-1);
 assert.ok(gap<=.05,`${names.join('・')}の仲間合計の差 ${(gap*100).toFixed(2)}%`);
 console.log(`依頼C 2: ${names.join('・')}の速い計算と模擬2000回の仲間合計差 ${(gap*100).toFixed(2)}%`);
}
// 3: 速い順位の4番目も最終順位で採用する。
assert.deepEqual(rankFinalists(Array.from({length:5},(_,i)=>({ids:[i],fastTotal:5-i,total:i+1}))).map(x=>x.ids[0]),[4,3,2]);
console.log('依頼C 3: 速い順位と逆の最終順位で上位3組を返した');
const fake={ingredients:[{key:'a',value:1}],recipes:[{key:'十個',nameJa:'十個',genre:'curry',total:10,baseEnergy:1000,ingredients:[{key:'a',amount:10}]}]};
const steady=planWeek({production:{ingredients:{a:1},awakeShare:0},data:fake,settings:{potSize:10,recipeLevel:1},startMode:'steady'});
assert.ok(steady.week<=8);
assert.deepEqual(steady.comparisonStartStock.beam,steady.comparisonStartStock.greedy);
assert.ok(steady.meals.filter(m=>m.recipeKey).length<=1,'毎日1個では10個の料理を毎週続けられない');
if(!steady.converged)assert.match(steady.notes.join(' '),/在庫が週ごとに.*(減って|増えて)/);
const growing=planWeek({production:{ingredients:{a:10},awakeShare:0},data:fake,settings:{potSize:1},startMode:'steady'});
assert.equal(growing.week,8);assert.equal(growing.converged,false);assert.match(growing.notes.join(' '),/増えていく/);
console.log(`依頼C 4: 最大8週・${steady.week}週目、10個料理${steady.meals.filter(m=>m.recipeKey).length}食、比較開始在庫一致`);
const extras={ingredients:[{key:'a',value:1},{key:'b',value:2},{key:'c',value:3}],recipes:[{key:'A料理',nameJa:'A料理',genre:'curry',total:20,baseEnergy:10000,ingredients:[{key:'a',amount:20}]},{key:'作れない',nameJa:'作れない',genre:'curry',total:40,baseEnergy:100000,ingredients:[{key:'b',amount:20},{key:'c',amount:20}]}]};
const filled=planWeek({production:{ingredients:{}},data:extras,settings:{potSize:30,recipeLevel:1},startMode:'empty',startStock:{a:20,b:10}});
assert.equal(filled.meals.find(m=>m.recipeKey==='A料理').extraIngredients.b,10);
console.log('依頼C 5: 開始在庫B10をA20の料理に追加した');
const daily={ingredients:{a:1000},awakeShare:0,potExtendPerDay:240,extraTastyPerDay:24};
const skills=planWeek({production:daily,data:fake,settings:{potSize:10,recipeLevel:1,sleepScore:100},startMode:'empty'});
let branches=[[0,1]];const parts=[9.5/24,4.5/24,6.5/24];
for(let i=0;i<3;i++){
 const m=skills.meals[i];assert.equal(m.potSize,10+Math.floor(240*parts[i]));
 const arrived=branches.map(([v,p])=>[Math.min(.7,v+.24*parts[i]),p]);const chance=arrived.reduce((sum,[v,p])=>sum+p*(.1+v),0);close(m.extraTastyRate,chance);branches=arrived.flatMap(([v,p])=>[[0,p*(.1+v)],[v,p*(.9-v)]]);
}
assert.ok(skills.meals[0].potSize>=skills.meals[2].potSize);
console.log('依頼C 6: 朝昼夜の到着量・鍋使い切り・大成功率の期待持ち越しが手計算と一致');
assert.ok(inputAssumptions(mon('ライチュウ',{level:'',skillLevel:'',nature:''}),data).some(n=>n==='せいかく未入力（変化なしとして計算）'));
assert.ok(inputAssumptions(mon('ライチュウ'),data).some(n=>n==='サブスキル未入力（無しとして計算）'));
const unknownCSV=importCSV('ポケモン,レベル,スキルレベル\nライチュウ,,\n',data,{pokemon:[],logs:[],settings:{}}).state.pokemon[0];
assert.equal(unknownCSV.level,'');assert.equal(unknownCSV.skillLevel,'');
assert.ok(inputAssumptions(unknownCSV,data).includes('レベル未入力（Lv1として計算）'));
console.log('依頼C 9: 未入力の各項目に置いた仮定を返した');
close(sleepHoursFromScore({sleepScore:100}),8.5);close(sleepHoursFromScore({sleepScore:50}),4.25);
assert.deepEqual(planWeek({production:daily,data:fake,settings:{sleepScore:50,sleepHours:1},startMode:'empty'}),planWeek({production:daily,data:fake,settings:{sleepScore:50,sleepHours:24},startMode:'empty'}));
console.log('依頼C 10: スコア100で8.5時間、旧睡眠時間設定に依存しない');
const sample=JSON.parse(await readFile(new URL('../app/samples/sample.json',import.meta.url)));
assert.equal(skillLevelMax('ミュウ',data),8);
const mew={...sample.pokemon[0],...mon('ミュウ',{skillLevel:8}),status:'手持ち'};
const round=sanitizeJSON(JSON.stringify({...sample,pokemon:[mew],logs:[]}),data).state;
assert.equal(round.pokemon[0].skillLevel,8);assert.equal(sanitizeJSON(JSON.stringify(round),data).state.pokemon[0].skillLevel,8);
const csv=importCSV('ポケモン,スキルレベル\nミュウ,8\n',data,{...sample,pokemon:[],logs:[]});assert.equal(csv.state.pokemon[0].skillLevel,8);
assert.equal(toPokemonIv(mew,data).iv.skillLevel,8);
console.log('依頼C 12: ミュウLv8のJSON往復・CSV・計算が通った');
