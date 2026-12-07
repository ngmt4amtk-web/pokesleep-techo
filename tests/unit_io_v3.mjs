import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {importJSON,importCSV,parseCSV,exportNitoyonCSV,validDate,normalize,sanitizeJSON} from '../app/js/io.js';
import {ingredientOptions} from '../app/js/ingredients.js';
const read=async name=>JSON.parse(await readFile(new URL(name,import.meta.url),'utf8'));
const data=Object.fromEntries(await Promise.all(['pokemon','meta','ingredients','fields'].map(async n=>[n,await read(`../app/data/${n}.json`)])));
const sample=await read('../app/samples/sample.json');
const empty=()=>({...structuredClone(sample),pokemon:[],logs:[]});
const incoming=(pokemon,logs=[])=>({...structuredClone(sample),pokemon,logs});
const mon=()=>structuredClone(sample.pokemon[0]);
assert.equal(validDate('2026-02-30'),false);assert.equal(validDate('2024-02-29'),true);assert.equal(validDate('2025-02-29'),false);assert.equal(validDate('0000-01-01'),false);
// Reject unsafe types and impossible values, validate every enum and reference.
const bad=mon();Object.assign(bad,{nickname:3,level:'<img src=x onerror=alert(1)>',nature:'偽物',subskills:['偽物'],ingredients:['偽物'],skillLevel:8,shiny:'true',caughtAt:'2026-02-30',island:'偽物',memo:{html:'x'},decision:'偽物',status:'偽物'});
const dirty=incoming([bad,{...mon(),uid:bad.uid}], [{uid:bad.uid,date:'2026-02-30',island:1,sleepType:'偽物',score:101,memo:false,caught:[bad.uid,'missing',3]}]);
dirty.settings={island:4,potSize:-1,genre:'偽物',lastBackupAt:'2026-02-30T00:00:00Z',randomFavorites:['electric','electric','fake']};
const cleaned=importJSON(dirty,data,empty(),'replace');const fixed=cleaned.state.pokemon[0];
for(const key of ['nickname','level','nature','skillLevel','shiny','caughtAt','island','memo','status'])assert.equal(fixed[key],'',key);
assert.equal(fixed.decision,'auto');
assert.deepEqual(fixed.subskills,['','','','','']);assert.deepEqual(fixed.ingredients,['','','']);
assert.equal(new Set([...cleaned.state.pokemon,...cleaned.state.logs].map(x=>x.uid)).size,3);
assert.deepEqual(cleaned.state.logs[0].caught,[fixed.uid]);assert.equal(cleaned.state.logs[0].date,'');assert.equal(cleaned.state.logs[0].score,null);
assert.equal(cleaned.state.settings.lastBackupAt,null);assert.deepEqual(cleaned.state.settings.randomFavorites,['electric']);assert.ok(cleaned.warnings.length>=20);assert.ok(cleaned.warnings.some(w=>w.includes('参照は最初の子へ紐付け')));
assert.deepEqual(sanitizeJSON(cleaned.state,data),{state:cleaned.state,warnings:[]});
for(const level of [0,101,1.5,null,{},true])assert.equal(importJSON(incoming([{...mon(),level}]),data,empty(),'replace').state.pokemon[0].level,'');
for(const skillLevel of [0,8,1.5,'7',true])assert.equal(importJSON(incoming([{...mon(),skillLevel}]),data,empty(),'replace').state.pokemon[0].skillLevel,'');
// UID collisions for different individuals preserve both and map references to the new UID.
const base=incoming([mon()]);assert.equal(importJSON(base,data,base).added,0);
assert.equal(importJSON(incoming([{...mon(),memo:'追記'}]),data,base).added,0);
const changed={...mon(),level:25};
const collidingImport=incoming([changed],[{...sample.logs[0],caught:[changed.uid]}]);
const collision=importJSON(collidingImport,data,base);
assert.equal(collision.added,1);assert.notEqual(collision.state.pokemon[1].uid,changed.uid);assert.deepEqual(collision.state.logs[0].caught,[collision.state.pokemon[1].uid]);
const reimport=importJSON(collidingImport,data,collision.state);
assert.equal(reimport.added,0);assert.equal(reimport.logsAdded,0);assert.deepEqual(reimport.state,collision.state);
// Different UID + identity fields equal skips, even if bookkeeping differs.
assert.equal(importJSON(incoming([{...mon(),uid:'different',nickname:'別名',memo:'メモ',status:'送った',decision:'育成',island:'ワカクサ本島'}]),data,base).added,0);
for(const patch of [{shiny:true},{skillLevel:2},{level:11},{caughtAt:'2026-11-02'},{nature:'がんばりや'},{subskills:['','','','','']},{ingredients:['','','']}])assert.equal(importJSON(incoming([{...mon(),uid:'different',...patch}]),data,base).added,1,JSON.stringify(patch));
// Preserve individual identities and caught references when fingerprints are shared.
const twinA={...mon(),uid:'twin-a'};
const twinB={...mon(),uid:'twin-b'};
const twinC={...mon(),uid:'twin-c'};
const twinLog={...sample.logs[0],caught:[twinB.uid]};
const twins=incoming([twinA,twinB],[twinLog]);
for(const pokemon of [[twinA,twinB],[twinB,twinA],[twinC,twinB],[twinB,twinC]]){
 const reimport=importJSON(JSON.stringify(incoming(pokemon,[twinLog])),data,twins);
 assert.equal(reimport.added,0);
 assert.equal(reimport.logsAdded,0);
 assert.deepEqual(reimport.state,twins);
}
const surplus=importJSON(incoming([twinC,twinB,twinA],[{...twinLog,caught:[twinC.uid,twinB.uid,twinA.uid]}]),data,twins);
assert.equal(surplus.added,1);
assert.deepEqual(surplus.state.pokemon,[twinA,twinB,twinC]);
assert.deepEqual(surplus.state.logs.at(-1).caught,[twinC.uid,twinB.uid,twinA.uid]);
const reassigned=importJSON(incoming([twinC,twinA],[{...twinLog,caught:[twinC.uid]}]),data,twins);
assert.equal(reassigned.added,0);
assert.equal(reassigned.logsAdded,0);
assert.deepEqual(reassigned.state,twins);
// Log identity includes its caught children; UID collisions do not overwrite existing logs.
const withLog=incoming([mon()],[{...sample.logs[0],caught:[mon().uid]}]);
assert.equal(importJSON({...withLog,logs:withLog.logs.map(l=>({...l,uid:'another'}))},data,withLog).logsAdded,0);
assert.equal(importJSON({...withLog,logs:withLog.logs.map(l=>({...l,uid:'another',memo:'other'}))},data,withLog).logsAdded,1);
assert.equal(importJSON({...withLog,logs:withLog.logs.map(l=>({...l,date:'2026-11-03'}))},data,withLog).logsAdded,1);
// CSV keeps the zero-individual guard. JSON also accepts records with no individuals.
for(const mode of ['add','replace']){
 const result=importCSV('ポケモン\n未知の子',data,withLog,mode);assert.equal(result.state,withLog);assert.equal(result.unchanged,true);assert.ok(result.warnings.includes('読めた子が0体でした。何も変えていません'));
 const json=importJSON(incoming([{...mon(),species:'未知'}]),data,withLog,mode);assert.equal(json.state,withLog);
 const oldLog={...sample.logs[0],uid:'old-log',date:null,caught:[]};
 const logOnly=importJSON(incoming([],[oldLog]),data,withLog,mode);
 assert.equal(logOnly.readCount,0);assert.equal(logOnly.readLogs,1);assert.equal(logOnly.logsAdded,1);
 assert.equal(logOnly.state.logs.at(-1).date,'');
}
const stored={...withLog,rev:2,settings:{...withLog.settings,selectedMembers:[mon().uid,mon().uid,'unknown']}};
const sanitized=sanitizeJSON(stored,data);
assert.equal(sanitized.state.rev,2);assert.deepEqual(sanitized.state.settings.selectedMembers,[mon().uid]);
assert.deepEqual(sanitizeJSON({...empty(),rev:3,settings:{...sample.settings,selectedMembers:[]}},data).state.pokemon,[]);
assert.equal(sanitizeJSON({...stored,rev:'2'},data).state.rev,undefined);
const csv='\uFEFFポケモン,メモ,捕まえた日,評価,スキルレベル\r\n\r\nピカチュウ,"一行目\r\n二行目",2026-02-30,ｷｰﾌﾟ,8\r\n\r\n不明,,,,';
const rows=parseCSV(csv);assert.deepEqual(rows.map(r=>r.line),[1,3,6]);
const csvResult=importCSV(csv,data,empty());assert.equal(csvResult.state.pokemon[0].caughtAt,'');assert.equal(csvResult.state.pokemon[0].decision,'キープ');assert.equal(csvResult.state.pokemon[0].skillLevel,'');assert.ok(csvResult.warnings.some(w=>w.startsWith('3行目 捕まえた日')));assert.ok(csvResult.warnings.some(w=>w.startsWith('6行目 ポケモン')));
const duplicateCSV='ポケモン,レベル\nピカチュウ,10\nピカチュウ,10\nピカチュウ,10';
const firstCSV=importCSV(duplicateCSV,data,empty());
assert.equal(firstCSV.added,3);
assert.equal(new Set(firstCSV.state.pokemon.map(p=>p.uid)).size,3);
const secondCSV=importCSV(duplicateCSV,data,firstCSV.state);
assert.equal(secondCSV.added,0);
assert.deepEqual(secondCSV.state,firstCSV.state);
assert.equal(importCSV(duplicateCSV+'\nピカチュウ,10',data,secondCSV.state).added,1);
const egg='とくせんエッグ';
const mythCSV=`ポケモン,レベル,食材1,食材2,食材3,捕まえた日,島,評価,uid\nミュウ,60,${egg},${egg},${egg},２０２６／１２／４,ワカクサ本島,不明,`;
const mythResult=importCSV(mythCSV,data,empty());
const mew=mythResult.state.pokemon[0];
assert.deepEqual(mew.ingredients,[egg,egg,egg]);assert.equal(mew.caughtAt,'2026-12-04');assert.equal(mew.decision,'auto');assert.ok(mew.uid);
assert.equal(mythResult.state.logs[0].caught[0],mew.uid);
assert.deepEqual(sanitizeJSON(incoming([mew]),data).state.pokemon[0].ingredients,[egg,egg,egg]);
const mythExport=exportNitoyonCSV(mythResult.state,data);
assert.deepEqual(importCSV(mythExport,data,empty()).state.pokemon[0].ingredients,[egg,egg,egg]);
const normalData={...data,pokemon:data.pokemon.map(p=>p.nameJa==='ピカチュウ'?{...p,ingredients:p.ingredients.map(item=>({...item,c3:0}))}:p)};
assert.equal(sanitizeJSON(incoming([{...mon(),ingredients:['','',egg]}]),normalData).state.pokemon[0].ingredients[2],'');
assert.equal(importCSV(`ポケモン,食材3\nピカチュウ,${egg}`,normalData,empty()).state.pokemon[0].ingredients[2],'');
assert.equal(parseCSV(exportNitoyonCSV(incoming([{...mon(),ingredients:['','',egg]}]),normalData))[1][6],'');
const halloween=importCSV('ポケモン\nピカチュウ (ハロウィン)',data,empty());
assert.equal(data.pokemon.find(p=>p.nameJa===halloween.state.pokemon[0].species).key,'Pikachu (Halloween)');
const lowKey=data.pokemon.find(p=>p.key==='Pikachu (Low Key)');
assert.equal(sanitizeJSON(incoming([{...mon(),species:'Pikachu（Low Key）'}]),data).state.pokemon[0].species,lowKey.nameJa);
// Compare export headings with the upstream BoxImporter translation mapping, without executing TS.
const importer=await readFile(new URL('../materials/nitoyon_src_util_Formatter_BoxImporter.ts',import.meta.url),'utf8');
const translations={...await read('../materials/nitoyon_src_i18n_ja_common.json'),...await read('../materials/nitoyon_src_i18n_ja_data.json'),...await read('../materials/nitoyon_src_i18n_ja_IvCalc.json')};
const translatedKeys=[...importer.matchAll(/labelToField\.set\(normalizeKey\(t\("([^"]+)"(?:, \{ n: (\d) \})?\)\), "([^"]+)"\);/g)];
const recognized=new Set(translatedKeys.map(m=>normalize((translations[m[1]]||m[1]).replace('{{n}}',m[2]||''))));
for(const lv of [10,25,50,70,80])recognized.add(normalize('Lv'+lv));
const names=(await read('../materials/nitoyon_src_i18n_ja_pokemons.json')).pokemons;
const roster=incoming(data.pokemon.map((s,i)=>({...mon(),uid:'m'+i,species:s.nameJa,
 ingredients:[1,2,3].map(slot=>ingredientOptions(s,slot,data)[0]?.nameJa||''),
})));
const exportedCSV=exportNitoyonCSV(roster,data);
const exported=parseCSV(exportedCSV);assert.ok(exported[0].includes('まっしろミント'));
for(const header of exported[0])assert.ok(recognized.has(normalize(header)),`BoxImporter does not recognize ${header}`);
const reverseNames=new Map();
const upstreamNormalize=name=>name.toLowerCase().replace(/\s/g,'');
for(const mon of data.pokemon){
 reverseNames.set(upstreamNormalize(mon.key),mon.key);
 if(names[mon.key])reverseNames.set(upstreamNormalize(names[mon.key]),mon.key);
}
for(let i=0;i<data.pokemon.length;i++){
 assert.equal(reverseNames.get(upstreamNormalize(exported[i+1][1])),data.pokemon[i].key);
 if(data.pokemon[i].skillKey==='Versatile')assert.equal(exported[i+1][7],'');
}
const roundtrip=importCSV(exportedCSV,data,empty(),'replace');
assert.deepEqual(roundtrip.warnings,[]);
assert.deepEqual(roundtrip.state.pokemon.map(p=>p.species),roster.pokemon.map(p=>p.species));
assert.deepEqual(roundtrip.state.pokemon.map(p=>p.ingredients),roster.pokemon.map(p=>p.ingredients));
assert.deepEqual(importJSON(sample,data,empty(),'replace').state,{...sample,app:'pokesleep-techo',settings:{...sample.settings,startMode:'empty'}});
console.log('unit_io_v3: 型・範囲・参照・衝突・0体保護・CSV物理行・にとよん見出し 全成功');

assert.deepEqual(importJSON({...sample,app:'pokesleep-nana'},data,empty(),'replace').state,{...sample,app:'pokesleep-techo',settings:{...sample.settings,startMode:'empty'}});
