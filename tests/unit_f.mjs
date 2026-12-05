import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {planWeek} from '../app/js/cooking.js';
const data=Object.fromEntries(await Promise.all(['pokemon','meta','ingredients','recipes','fields','skills_energy'].map(async n=>[n,JSON.parse(await readFile(new URL(`../app/data/${n}.json`,import.meta.url)))])));
// 4回目の点検1: 週ごとに864と1,926.8を交互に返す例は、最後の4週の平均（1,395.4）で数える。
const pr={ingredients:{apple:6.5/7},awakeIngredients:{apple:0},potExtendPerDay:0,extraTastyPerDay:0};
const r=planWeek({production:pr,data,settings:{genre:'カレー',potSize:7,recipeLevel:30},startMode:'steady'});
assert.equal(r.converged,false);
assert.ok(Math.abs(r.totals.sustainable-1395.424)<0.5,`続けられる分 ${r.totals.sustainable}`);
assert.ok(r.notes.some(n=>n.includes('最後の4週の平均')));
// 4回目の点検2: 先の料理2回分を残して追加する候補（A12・B18で1,483.2）。
const d2={...data,ingredients:[{key:'a',nameJa:'A',value:29},{key:'b',nameJa:'B',value:12}],recipes:[{key:'R1',genre:'curry',nameJa:'料理1',ingredients:[{key:'a',amount:4},{key:'b',amount:1}],total:5,baseEnergy:132,bonusPct:0},{key:'R2',genre:'curry',nameJa:'料理2',ingredients:[{key:'a',amount:4}],total:4,baseEnergy:237,bonusPct:0}]};
const total=st=>planWeek({production:{ingredients:{},awakeIngredients:{}},data:d2,settings:{genre:'カレー',potSize:5,recipeLevel:1},startMode:'empty',startStock:st}).totals.total;
assert.ok(total({a:11,b:14})>=1166.4-1e-6);
assert.ok(total({a:12,b:18})>=1483.2-1e-6,`A12・B18 ${total({a:12,b:18})}`);
console.log('unit_f: 交互の週は平均1,395.4で数える・先の料理2回分を残す追加で1,483.2 成功');
