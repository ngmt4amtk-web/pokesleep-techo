import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { helpTime, rate, berryStrength, evaluate, daily, team, recommend } from '../app/js/calc.js';
import { importCSV, importJSON } from '../app/js/io.js';
const data = Object.fromEntries(await Promise.all(['pokemon','meta','ingredients','recipes','fields'].map(async n => [n, JSON.parse(await readFile(new URL(`../app/data/${n}.json`, import.meta.url)))])));
const empty = () => ({app:'pokesleep-techo', version:1, exportedAt:'2026-01-01T00:00:00.000Z', settings:{island:'ワカクサ本島',potSize:57,genre:'カレー',lastBackupAt:null},pokemon:[],logs:[]});
const close = (a,b) => assert.ok(Math.abs(a-b)<1e-8, `${a} != ${b}`);
try {
  // 4,000 × 451/500 × 0.9 × (1 − 0.07 − 0.14 − 0.05) = 2402.928 秒
  close(helpTime(4000,50,0.9,1,1,1), 2402.928);
  // 25% × 1.2 × (1 + 0.18 + 0.36) = 46.2%
  close(rate(25,1.2,1,1), 0.462);
  assert.equal(berryStrength(25, 50), 84); // max(74, round(25 × 1.025^49))
  const csv = 'ポケモン,ニックネーム,レベル,せいかく,サブスキル1,サブスキル2,食材1,メモ\nふしぎだね,"なな,ちゃん",10,ひかえめ,食材確率M,おてボ,,"やさしい"\nぴかちゅう,,5,,,,,\n';
  const imported = importCSV(csv, data, empty());
  assert.equal(imported.added,2);
  assert.equal(imported.state.pokemon[0].species,'フシギダネ');
  assert.equal(imported.state.pokemon[0].nickname,'なな,ちゃん');
  assert.equal(imported.state.pokemon[0].subskills[0],'食材確率アップM');
  assert.equal(imported.state.pokemon[0].subskills[1],'おてつだいボーナス');
  assert.equal(imported.state.pokemon[0].ingredients[0],'');
  const base={species:'フシギダネ',level:10,nature:'',subskills:['食材確率アップM','おてつだいボーナス','','',''],ingredients:['','',''],decision:'auto',shiny:false};
  const a=evaluate(base,data), b=evaluate({...base,subskills:[],shiny:false},data);
  assert.equal(a.score,5.5);
  assert.equal(b.score,0);
  const settings=empty().settings;
  const bulbasaur={...base,ingredients:['あまいミツ']};
  const day=daily(bulbasaur,data,settings.island);
  close(day.directIngredients['あまいミツ'],day.normalHelpCount*day.ingRate*2);
  close(day.magnetIngredients,day.skillCount*6);
  close(Object.values(day.ingredients).reduce((sum,n)=>sum+n,0),day.directIngredients['あまいミツ']+day.magnetIngredients);
  const week=team([bulbasaur],data,settings);
  close(week.directIngredients['あまいミツ'],day.directIngredients['あまいミツ']*7);
  close(week.magnetIngredients,day.magnetIngredients*7);
  close(week.ingredients['あまいミツ'],day.ingredients['あまいミツ']*7);

  const roster=data.pokemon.slice(0,60).map((species,i)=>({
    ...base,uid:String(i),species:species.nameJa,level:60,
    ingredients:[1,2,3].map(slot=>species.ingredients.find(item=>item[`c${slot}`])?.nameJa||''),
    subskills:i<16?['おてつだいボーナス']:[],
  }));
  const started=performance.now();
  const best=recommend(roster,data,settings);
  const elapsed=performance.now()-started;
  assert.ok(elapsed<1000,`60体のおすすめ編成に ${elapsed.toFixed(1)} ms`);
  assert.equal(best.length,3);
  const ranked=roster.map(p=>({p,score:team([p],data,settings).total})).sort((a,b)=>b.score-a.score);
  const allowed=[...ranked.slice(0,12),...ranked.slice(12).filter(x=>x.p.subskills.includes('おてつだいボーナス'))].slice(0,16).map(x=>x.p);
  for(const {arr,t} of best){
    assert.equal(arr.length,5);
    assert.ok(arr.every(p=>allowed.includes(p)));
    assert.deepEqual(t,team(arr,data,settings));
  }
  assert.ok(best[0].t.total>=best[1].t.total && best[1].t.total>=best[2].t.total);
  console.log(`unit: 60体のおすすめ編成 ${elapsed.toFixed(1)} ms`);
  const original=imported.state;
  const roundtrip=importJSON(JSON.stringify(original),data,empty(),'replace').state;
  assert.deepEqual(roundtrip,{...original,settings:{...original.settings,startMode:'empty'}});
  console.log('unit: 全項目成功');
} catch(e) { console.error('unit: 失敗:', e.stack || e); process.exitCode=1; }
