import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {planWeek,tastyTransition} from '../app/js/cooking.js';
import {production} from '../app/js/engine.js';
import {inputAssumptions} from '../app/js/assumptions.js';
import {evaluateIndividual} from '../app/js/evaluate.js';
const data=Object.fromEntries(await Promise.all(['pokemon','meta','ingredients','recipes','fields'].map(async n=>[n,JSON.parse(await readFile(new URL(`../app/data/${n}.json`,import.meta.url)))])));
const close=(a,b,epsilon=1e-6)=>assert.ok(Math.abs(a-b)<=epsilon,`${a} != ${b}`);
const fake={ingredients:[{key:'a',value:1},{key:'b',value:2}],recipes:[{key:'a20',nameJa:'A20',genre:'curry',total:20,baseEnergy:10000,ingredients:[{key:'a',amount:20}]},{key:'ab',nameJa:'AB',genre:'curry',total:20,baseEnergy:12000,ingredients:[{key:'a',amount:10},{key:'b',amount:10}]}]};
const steadyOptions={production:{ingredients:{a:16,b:11},awakeShare:.2},data:fake,settings:{potSize:20,recipeLevel:1},startMode:'steady'};
const steady=planWeek(steadyOptions);
const balanced=['a','b'].every(k=>(steady.startStock[k]||0)-(steady.endStock[k]||0)<=.5);
assert.ok(!steady.converged||balanced);
if(steady.declining){assert.match(steady.notes.join(''),/在庫が週ごとに減っていく（この献立は続けられない）/);assert.ok(steady.totals.sustainable<steady.totals.total);}
const exact=planWeek({...steadyOptions,startMode:'empty',startStock:steady.startStock,startSkillState:undefined});
// 最終週自身の開始在庫から再計算し、在庫収支による持続値を独立に求める（この例はスキルなし）。
close(exact.totals.total,steady.totals.total);
const penalty=Math.max(0,(steady.startStock.a||0)-(steady.endStock.a||0))*500+Math.max(0,(steady.startStock.b||0)-(steady.endStock.b||0))*800;
close(steady.totals.sustainable,steady.totals.total-penalty);
const declining=planWeek({production:{ingredients:{}},data:fake,settings:{potSize:30,recipeLevel:1},startMode:'empty',startStock:{a:20,b:10}});
assert.equal(declining.converged,false);assert.equal(declining.declining,true);assert.match(declining.notes.join(''),/在庫が週ごとに減っていく/);
close(declining.totals.sustainable,declining.totals.total-20*500-10*800);
console.log(`依頼D 1: A16・B11・昼20%・鍋20: converged=${steady.converged}、開始/終了 ${JSON.stringify(steady.startStock)}/${JSON.stringify(steady.endStock)}`);
const extras={...fake,recipes:[fake.recipes[0],{key:'b40',genre:'curry',total:40,baseEnergy:100000,ingredients:[{key:'b',amount:40}]}]};
for(const startMode of ['empty','steady']){
 const opts={production:{ingredients:{}},data:extras,settings:{potSize:30,recipeLevel:1},startMode,startStock:{a:20,b:10}};
 const quick=planWeek({...opts,details:false}),display=planWeek({...opts,details:true});close(quick.totals.total,display.totals.total);if(startMode==='empty')close(display.totals.total,16032);
}
console.log('依頼D 2: A20・B10で履歴有無の料理合計が一致');
// 平日の追加なら281.6。追加せず残し、日曜に同じBを使うと286.2。
const saving={ingredients:[{key:'a',value:.001},{key:'b',value:9.2}],recipes:[{key:'small',nameJa:'小料理',genre:'curry',total:1,baseEnergy:271.48/24.6,ingredients:[{key:'a',amount:1}]}]};
const saved=planWeek({production:{ingredients:{}},data:saving,settings:{potSize:2,recipeLevel:1},startMode:'empty',startStock:{a:21,b:1},beamWidth:100});
close(271.48+9.2*1.1,281.6);assert.ok(saved.totals.total>=286.2-1e-6);
assert.ok(saved.meals.some(m=>m.day!=='日'&&m.recipeKey&&Object.keys(m.extraIngredients).length===0));
const mixed=planWeek({production:{ingredients:{}},data:{...saving,recipes:[]},settings:{potSize:2},startMode:'empty',startStock:{b:1}});
close(mixed.totals.total,9.2*1.6);assert.equal(mixed.converged,false,'追加専用の食材を取り崩しても継続不可');
console.log(`依頼D 3: 追加なしで日曜へ残す ${saved.totals.total.toFixed(1)} >= 286.2、ごちゃまぜも日曜まで保存`);
close(tastyTransition([[.7,1]],1,.1).chance,.8);close(tastyTransition([[.7,1]],1,.3).chance,1);
console.log('依頼D 4: 上乗せ上限で平日0.8・日曜1.0');
const single={ingredients:[{key:'a',value:1}],recipes:[{key:'ten',nameJa:'十個',genre:'curry',total:10,baseEnergy:1000,ingredients:[{key:'a',amount:10}]}]};
const lucky=planWeek({production:{ingredients:{a:1000},awakeShare:0,extraTastyPerDay:24},data:single,settings:{potSize:10,recipeLevel:1},startMode:'empty'});
// 独立な手計算: 最後に成功した食事ごとの状態を、各食で成功/失敗に分ける。
let branches=[{carry:0,p:1}],expected=0;
for(let step=0;step<21;step++){
 const fraction=[9.5/24,4.5/24,6.5/24][step%3]+(step>0&&step%3===0?3.5/24:0),sunday=step>=18;
 const next=new Map();
 for(const {carry,p} of branches){const v=Math.min(.7,carry+.24*fraction),c=(sunday?.3:.1)+v;expected+=(sunday?1010:1000)*p*(1+c*(sunday?2:1));next.set(0,(next.get(0)||0)+p*c);next.set(v,(next.get(v)||0)+p*(1-c));}
 branches=[...next].map(([carry,p])=>({carry,p}));
}
close(expected,29163.9288,.01);close(lucky.totals.total,expected,expected*.001);
console.log(`依頼D 5: 24ポイント/日・21食 ${lucky.totals.total.toFixed(5)}、独立な成功/失敗の手計算と一致`);
for(const startMode of ['empty','steady']){
 const expanded=planWeek({production:{ingredients:{a:1000},awakeShare:0,potExtendPerDay:600},data:single,settings:{potSize:57,recipeLevel:1},startMode});
 assert.ok(expanded.meals[0].potSize<=257);assert.ok(expanded.meals.every(m=>m.potSize<=(m.day==='日'?314:257)));assert.ok(expanded.endSkillState.pot<=200);
}
const skipped=planWeek({production:{ingredients:{},potExtendPerDay:600},data:single,settings:{potSize:57},startMode:'steady'});assert.ok(skipped.endSkillState.pot<=200);assert.ok(skipped.meals.every(m=>m.potSize<=(m.day==='日'?314:257)));
console.log('依頼D 6: 日600の鍋拡張・見送り・週またぎで上限200（月曜257・日曜314以内）');
const umbreon=data.pokemon.find(x=>x.nameJa==='ブラッキー');
for(const nature of ['ずぶとい','おとなしい']){
 const p={uid:'moon',species:'ブラッキー',level:60,skillLevel:6,nature,subskills:['スキル確率アップM','スキル確率アップS','おてつだいスピードM'],ingredients:Array(3).fill(umbreon.ingredients[0].nameJa)};
 const fast=production([p],data,{}),precise=production([p],data,{}, {mode:'precise',iterations:2000,seed:3});
 const value=x=>x.berry+x.skillStrength+Object.entries(x.ingredients).reduce((s,[k,n])=>s+n*data.ingredients.find(i=>i.key===k).value,0);
 const gap=Math.abs(value(fast)/value(precise)-1);assert.ok(gap<=.05,`${nature}: ${gap}`);console.log(`依頼D 7: ブラッキー・${nature} fast/precise2000回 差${(gap*100).toFixed(2)}%`);
}
const complete={uid:'lv60',species:'ブラッキー',level:60,skillLevel:6,nature:'まじめ',ingredients:Array(3).fill(umbreon.ingredients[0].nameJa),subskills:['スキル確率アップM','スキル確率アップS','おてつだいスピードM','','']};
assert.deepEqual(inputAssumptions(complete,data),[]);assert.ok(inputAssumptions(complete,data,100).some(n=>n.startsWith('サブスキル未入力')));
assert.notEqual(evaluateIndividual(complete,data,{targetLevel:60}).status,'needs-subskills');assert.equal(evaluateIndividual(complete,data,{targetLevel:100}).status,'needs-subskills');
console.log('依頼D 9: Lv60の解放3枠のみで入力不足なし、目標Lv100では不足扱い');
