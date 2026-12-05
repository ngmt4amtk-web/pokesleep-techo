import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {planWeek,weekStartExplanation} from '../app/js/cooking.js';
import {weekTotal,recommendTeams,recommendationCookingOptions} from '../app/js/team.js';
const data={};for(const n of ['pokemon','meta','ingredients','recipes','fields'])data[n]=JSON.parse(await readFile(new URL(`../app/data/${n}.json`,import.meta.url)));
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
// 点検全文には5体の入力が無いため、既存の実データ試験（seed 7）の最初の5体を固定。
const inputs=[['ガラガラ',66,['あったかジンジャー','リラックスカカオ','あったかジンジャー']],['パンプジン（おおだましゅ）',44,['ずっしりカボチャ','ずっしりカボチャ','ほっこりポテト']],['パーモット',51,['リラックスカカオ','モーモーミルク','モーモーミルク']],['ムシャーナ',61,['モーモーミルク','モーモーミルク','めざましコーヒー']],['ネイティ',49,['とくせんエッグ','リラックスカカオ','とくせんリンゴ']]];
const team=inputs.map(([species,level,ingredients],i)=>({uid:`実データ${i}`,species,level,ingredients,nature:'まじめ',subskills:[],skillLevel:3}));
const settings={island:'シアンの砂浜',genre:'カレー',potSize:30,recipeLevel:10,fieldBonus:0};
for(const mode of ['fast','precise']){
 const t=weekTotal(team,data,settings,{mode});
 assert.equal(t.cooking.converged,false);assert.equal(t.cooking.week,8);
 close(t.cookingEnergy,t.cooking.totals.sustainable);close(t.total,t.berry+t.skillStrength+t.cooking.totals.sustainable);
 assert.match(weekStartExplanation(t.cooking),/^8週目の試算/);assert.doesNotMatch(t.cooking.notes.join(''),/落ち着いた週/);
 if(t.cooking.declining)assert.equal(weekStartExplanation(t.cooking),'8週目の試算（在庫が減り続けるので、毎週は続けられません）');
}
assert.match(weekStartExplanation({converged:true}),/何週も続けて落ち着いた週です/);
assert.match(weekStartExplanation({converged:false},'empty'),/空の袋から/);
const ranked=recommendTeams(team,data,settings,{seed:1,timeBudgetMs:1});
assert.equal(ranked.length,1);
close(ranked[0].fastTotal,weekTotal(team,data,settings,{mode:'fast',...recommendationCookingOptions}).total);
close(ranked[0].total,ranked[0].t.berry+ranked[0].t.skillStrength+ranked[0].t.cooking.totals.sustainable);
console.log('依頼E 1: 実データ5体 fast/precise・おすすめの一次/最終値がsustainableと一致、未収束は8週目の試算');
const example={ingredients:[{key:'a',value:29},{key:'b',value:12}],recipes:[{key:'ab',nameJa:'AB料理',genre:'curry',total:5,baseEnergy:132,ingredients:[{key:'a',amount:4},{key:'b',amount:1}]},{key:'a',nameJa:'A料理',genre:'curry',total:4,baseEnergy:237,ingredients:[{key:'a',amount:4}]}]};
for(const recipes of [example.recipes,[]]){
 const options={production:{ingredients:{}},data:{...example,recipes},settings:{potSize:5,recipeLevel:1},startMode:'empty',startStock:{a:11,b:14}};
 const t=planWeek(options),quick=planWeek({...options,details:false});close(t.totals.total,quick.totals.total);
 if(recipes.length){assert.ok(t.totals.total>=1166.4-1e-6);assert.ok(t.meals.some(m=>m.recipeKey==='a'&&m.extraIngredients.a===3&&m.extraIngredients.b===3));console.log(`依頼E 2: A11・B14の料理期待値 ${t.totals.total.toFixed(1)} >= 1166.4`);}
}
