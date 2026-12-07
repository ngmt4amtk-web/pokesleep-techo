import {skillLevelMax} from './assumptions.js';
import {ingredientOptions} from './ingredients.js';

// 入出力は通信を行わず、この端末の中で処理します。
export const normalize = s => String(s ?? '').normalize('NFKC').replace(/\s+/g, '').replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60)).toLowerCase();
const uid = () => globalThis.crypto?.randomUUID?.() || `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const copy = x => JSON.parse(JSON.stringify(x));
export function parseCSV(text) {
 const rows=[]; let row=[],field='',quoted=false,line=1,startLine=1;
 text=String(text).replace(/^\uFEFF/,'');
 const finish=()=>{row.push(field); if(row.some(x=>x.trim())){Object.defineProperty(row,'line',{value:startLine});rows.push(row);}row=[];field='';startLine=line+1;};
 for(let i=0;i<text.length;i++) {const c=text[i],newline=c==='\n'||c==='\r';
  if(quoted){if(c==='"'&&text[i+1]==='"'){field+='"';i++;}else if(c==='"')quoted=false;else {field+=c;if(newline){line++;if(c==='\r'&&text[i+1]==='\n'){field+='\n';i++;}}}}
  else if(c==='"'&&field==='')quoted=true;
  else if(c===','){row.push(field);field='';}
  else if(newline){finish();line++;if(c==='\r'&&text[i+1]==='\n')i++;}
  else field+=c;
 }
 if(quoted)throw new Error('CSV の引用符が閉じられていません。');
 if(field||row.length)finish();return rows;
}
const aliases={
 'おてスピS':'おてつだいスピードS','おてスピM':'おてつだいスピードM','食材確率S':'食材確率アップS','食材確率M':'食材確率アップM',
 'スキル確率S':'スキル確率アップS','スキル確率M':'スキル確率アップM','スキルLvS':'スキルレベルアップS','スキルLvM':'スキルレベルアップM',
 '所持数S':'最大所持数アップS','所持数M':'最大所持数アップM','所持数L':'最大所持数アップL','おてボ':'おてつだいボーナス',
 'げんき回復B':'げんき回復ボーナス','かけらB':'ゆめのかけらボーナス','リサーチEXP':'リサーチEXPボーナス','睡眠EXP':'睡眠EXPボーナス','きのみS':'きのみの数S'
};
function canonical(value, options, alias={}) { const key=normalize(value); if(!key) return ''; const aliased=Object.entries(alias).find(([k])=>normalize(k)===key)?.[1] || value; return options.find(x=>normalize(x)===normalize(aliased)) || ''; }
function findSpecies(value, data) {
 const key=normalize(value);
 if(!key)return undefined;
 return data.pokemon.find(mon=>normalize(mon.nameJa)===key)
  ?? data.pokemon.find(mon=>normalize(mon.key)===key);
}
export const validDate = s => {
 if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)||s.startsWith('0000'))return false;
 const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;
};
const fingerprint = p => JSON.stringify([p.species,p.level,p.nature,p.subskills,p.ingredients,p.skillLevel,p.shiny,p.caughtAt]);
const logFingerprint = l => JSON.stringify([l.date,l.island,l.sleepType,l.score,l.memo,[...l.caught].sort()]);
function merge(current,incoming,mode) {
 if(mode==='replace')return copy(incoming);
 const result=copy(current),mapping=new Map();
 const currentIdentities=new Map(current.pokemon.map(p=>[p.uid,fingerprint(p)]));
 const incomingIdentities=incoming.pokemon.map(p=>[p,fingerprint(p)]);
 const matched=new Set();
 // 同じ uid の個体を先に確保し、取り込み順で別の個体に割り当てられるのを防ぐ。
 for(const [p,identity] of incomingIdentities){
  if(currentIdentities.get(p.uid)!==identity)continue;
  mapping.set(p.uid,p.uid);
  matched.add(p.uid);
 }
 for(const [p,identity] of incomingIdentities){
  if(mapping.has(p.uid))continue;
  const sameContent=current.pokemon.find(x=>!matched.has(x.uid)&&currentIdentities.get(x.uid)===identity);
  if(sameContent){
   mapping.set(p.uid,sameContent.uid);
   matched.add(sameContent.uid);
   continue;
  }
  const fresh=copy(p);
  if(result.pokemon.some(x=>x.uid===fresh.uid))fresh.uid=uid();
  result.pokemon.push(fresh);mapping.set(p.uid,fresh.uid);
 }
 for(const log of incoming.logs){
  const mapped={...copy(log),caught:[...new Set(log.caught.map(id=>mapping.get(id)||id))]};
  if(result.logs.some(x=>logFingerprint(x)===logFingerprint(mapped)))continue;
  if(result.logs.some(x=>x.uid===mapped.uid))mapped.uid=uid();
  result.logs.push(mapped);
 }
 return result;
}
function importResult(state,incoming,mode,warnings,kind){
 const readCount=incoming.pokemon.length,readLogs=incoming.logs.length;
 const readable=readCount+(kind==='json'?readLogs:0);
 if(!readable){warnings.push(kind==='json'?'読めた子と朝の記録が0件でした。何も変えていません':'読めた子が0体でした。何も変えていません');return {state,added:0,logsAdded:0,warnings,readCount,readLogs,unchanged:true};}
 const result=merge(state,incoming,mode);
 return {state:result,added:mode==='replace'?result.pokemon.length:result.pokemon.length-state.pokemon.length,logsAdded:mode==='replace'?result.logs.length:result.logs.length-state.logs.length,warnings,readCount,readLogs,unchanged:false};
}
export function importCSV(text,data,state,mode='add') {
 const rows=parseCSV(text); if(!rows.length) throw new Error('CSV が空です。');
 const headers=rows[0].map(normalize); const get=(row,...names)=>{const i=names.map(normalize).map(n=>headers.indexOf(n)).find(i=>i>=0);return i===undefined?'':String(row[i]||'').trim();};
 if(!headers.includes(normalize('ポケモン'))) throw new Error('CSV の見出しに「ポケモン」がありません。');
 const incoming={...copy(state),pokemon:[],logs:[]}, warnings=[], ids=new Set();
 for(let n=1;n<rows.length;n++) {const row=rows[n];const read=(...a)=>get(row,...a); const warn=(label,v)=>{if(v) warnings.push(`${row.line}行目 ${label}「${v}」`);};
 const speciesText=read('ポケモン'), mon=findSpecies(speciesText,data); if(!mon){warn('ポケモン',speciesText||'空欄');continue;}
 const species=mon.nameJa, natText=read('せいかく','性格'), nature=canonical(natText,data.meta.natures.map(x=>x.nameJa));if(natText&&!nature)warn('せいかく',natText);
 const subs=[10,25,50,70,80].map((lv,i)=>{let v=read(`サブスキル${i+1}`,`Lv${lv}`);let x=canonical(v,data.meta.subskills.map(x=>x.nameJa),aliases);if(v&&!x)warn(`サブスキル${i+1}`,v);return x;});
 const ingredients=[1,2,3].map(i=>{let v=read(`食材${i}`,`食材 ${i}`), x=canonical(v,ingredientOptions(mon,i,data).map(q=>q.nameJa));if(v&&!x)warn(`食材${i}`,v);return x;});
 const dateText=read('捕まえた日');
 let date=dateText.normalize('NFKC').replace(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/,(_,year,month,day)=>`${year}-${month.padStart(2,'0')}-${day.padStart(2,'0')}`);
 if(date&&!validDate(date)){warn('捕まえた日',dateText);date='';} const islandText=read('島');const island=canonical(islandText,data.fields.map(x=>x.nameJa));if(islandText&&!island)warn('島',islandText);
 const shinyText=read('色違い'); const shiny=['1','はい','○','〇','true'].map(normalize).includes(normalize(shinyText)); if(shinyText&&!shiny&&!['0','イイエ','false'].map(normalize).includes(normalize(shinyText))) warn('色違い',shinyText);
 let rawDec=read('評価'),dec=canonical(rawDec,['育成','キープ','送る候補'],{'送る':'送る候補'});if(rawDec&&!dec)warn('評価',rawDec);
 const numeric=(v,def,min,max,label)=>{if(!v)return def;let x=Number(v.normalize('NFKC'));if(!Number.isInteger(x)||x<min||x>max){warn(label,v);return '';}return x;};
 let id=read('uid');
 if(ids.has(id)){warn('重複した uid',id);id='';}
 id=id||uid();ids.add(id);
 const p={uid:id,species,nickname:read('ニックネーム'),level:numeric(read('レベル'),'',1,100,'レベル'),nature,subskills:subs,ingredients,skillLevel:numeric(read('スキルレベル'),'',1,skillLevelMax(species,data),'スキルレベル'),shiny,caughtAt:date,island,memo:read('メモ'),decision:dec||'auto',status:'手持ち'}; incoming.pokemon.push(p);
 if(date&&island){let log=incoming.logs.find(x=>x.date===date&&x.island===island);if(!log){log={uid:uid(),date,island,sleepType:'',score:null,memo:'',caught:[]};incoming.logs.push(log);}log.caught.push(p.uid);}
 }
 if(mode==='replace'&&Array.isArray(incoming.settings.selectedMembers))incoming.settings.selectedMembers=incoming.settings.selectedMembers.filter(id=>ids.has(id));
 return importResult(state,incoming,mode,warnings,'csv');
}
export function sanitizeJSON(text,data) {
 let obj;try{obj=typeof text==='string'?JSON.parse(text):copy(text);}catch{throw new Error('JSON を読めません。ファイルの中身を確かめてください。');}
 if(!obj||!['pokesleep-techo','pokesleep-nana'].includes(obj.app))throw new Error('この手帳の JSON ではありません。');
 if(obj.version!==1)throw new Error('この JSON の版には対応していません。');
 if(!Array.isArray(obj.pokemon)||!Array.isArray(obj.logs))throw new Error('JSON の形が違います。');
 const warnings=[],warn=label=>warnings.push(`${label}：正しくない値を空欄にしました`);
 const str=(v,label)=>{if(typeof v==='string')return v;if(v!==undefined)warn(label);return '';};
 const number=(v,min,max,label,nullable=false)=>{if(v===''||nullable&&v===null)return nullable?null:'';if(typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max)return v;warn(label);return nullable?null:'';};
 const choice=(v,options,label)=>{if(v===''||v===undefined)return '';const found=typeof v==='string'&&canonical(v,options);if(found)return found;warn(label);return '';};
 const date=(v,label)=>{if(v===''||v==null)return '';if(validDate(v))return v;warn(label);return '';};
 const stamp=(v,label)=>{if(v==null)return null;if(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(v)&&validDate(v.slice(0,10))&&Number.isFinite(Date.parse(v)))return v;warn(label);return null;};
 const islands=data.fields.map(x=>x.nameJa),ids=new Set(),mapping=new Map();
 const identifier=(v,label)=>{let id=str(v,label);if(!id.trim()||ids.has(id)){warnings.push(`${label}：空欄または重複した uid を付け直しました`);id=uid();}ids.add(id);return id;};
 const rawSettings=obj.settings&&typeof obj.settings==='object'&&!Array.isArray(obj.settings)?obj.settings:{};
 if(rawSettings!==obj.settings)warn('設定');
 const settings={island:choice(rawSettings.island,islands,'設定の島'),potSize:number(rawSettings.potSize,1,999,'鍋の大きさ'),genre:choice(rawSettings.genre,['カレー','サラダ','デザート'],'ジャンル'),lastBackupAt:stamp(rawSettings.lastBackupAt,'控えの日時')};
 if(rawSettings.randomFavorites!==undefined){
  const types=Object.keys(data.meta.berryBaseStrength);
  if(!Array.isArray(rawSettings.randomFavorites)){warn('好きなタイプ');settings.randomFavorites=[];}
  else{settings.randomFavorites=[...new Set(rawSettings.randomFavorites.map(v=>choice(v,types,'好きなタイプ')).filter(Boolean))].slice(0,3);if(rawSettings.randomFavorites.length>3)warn('好きなタイプは3つまで');}
 }
 for(const [name,min,max,def] of [['fieldBonus',0,100,0],['recipeLevel',1,70,30],['sleepScore',0,100,100],['targetLevel',1,100,60]])if(rawSettings[name]!==undefined){settings[name]=number(rawSettings[name],min,max,name);if(settings[name]==='')settings[name]=def;}
 for(const [name,choices] of [['expertEffect',['berry','ing','skill']],['startMode',['empty','steady']]])if(rawSettings[name]!==undefined)settings[name]=choice(rawSettings[name],choices,name)||choices[0];
 if(rawSettings.startMode===undefined)settings.startMode='empty';
 if(rawSettings.bagLimit!==undefined)settings.bagLimit=rawSettings.bagLimit===0?0:number(rawSettings.bagLimit,1,9999,'食材の袋の上限');
 if(rawSettings.startStock!==undefined){settings.startStock={};const stock=rawSettings.startStock;if(!stock||typeof stock!=='object'||Array.isArray(stock))warn('月曜の食材');else for(const [key,value] of Object.entries(stock)){if(!data.ingredients.some(x=>x.key===key)){warn('知らない食材');continue;}const n=number(value,0,9999,'月曜の食材');if(n!=='')settings.startStock[key]=n;}}
 if(rawSettings.recipeLevels!==undefined){settings.recipeLevels={};for(const r of data.recipes){const v=rawSettings.recipeLevels?.[r.key];if(v!==undefined){const n=number(v,1,70,'料理ごとのレベル');if(n)settings.recipeLevels[r.key]=n;}}}
 const pokemon=[];
 for(const [i,p] of obj.pokemon.entries()){
  const label=`${i+1}体目`;if(!p||typeof p!=='object'||Array.isArray(p)){warn(label);continue;}
  const mon=typeof p.species==='string'&&findSpecies(p.species,data);
  if(!mon){warn(label+'の種');continue;}
  const species=mon.nameJa,id=identifier(p.uid,label);
  if(typeof p.uid==='string'&&p.uid.trim()){if(mapping.has(p.uid))warnings.push(`${label}：重複した uid の朝の記録の参照は最初の子へ紐付けました`);else mapping.set(p.uid,id);}
  const list=(v,length,options,label)=>{if(!Array.isArray(v)||v.length!==length)warn(label);return Array.from({length},(_,j)=>choice(Array.isArray(v)?v[j]:undefined,options(j),`${label}${j+1}`));};
  let shiny='';if(typeof p.shiny==='boolean')shiny=p.shiny;else if(p.shiny!=='')warn(label+'の色違い');
  let decision=choice(p.decision,['auto','育成','キープ','送る候補','送る'],label+'の評価')||'auto';if(decision==='送る')decision='送る候補';
  pokemon.push({uid:id,species,nickname:str(p.nickname,label+'の名前'),level:number(p.level,1,100,label+'のレベル'),nature:choice(p.nature,data.meta.natures.map(x=>x.nameJa),label+'のせいかく'),subskills:list(p.subskills,5,()=>data.meta.subskills.map(x=>x.nameJa),label+'のサブスキル'),ingredients:list(p.ingredients,3,j=>ingredientOptions(mon,j+1,data).map(x=>x.nameJa),label+'の食材'),skillLevel:number(p.skillLevel,1,skillLevelMax(species,data),label+'のスキルレベル'),shiny,caughtAt:date(p.caughtAt,label+'の捕まえた日'),island:choice(p.island,islands,label+'の島'),memo:str(p.memo,label+'のメモ'),decision,status:choice(p.status,['手持ち','送った'],label+'の状態')});
 }
 if(rawSettings.selectedMembers!==undefined){
  const held=new Set(pokemon.filter(p=>p.status!=='送った').map(p=>p.uid));
  settings.selectedMembers=[];
  if(!Array.isArray(rawSettings.selectedMembers))warn('編成メンバー');
  else for(const id of rawSettings.selectedMembers){
   const mapped=mapping.get(id);
   if(!held.has(mapped)){warn('編成メンバー');continue;}
   if(settings.selectedMembers.includes(mapped))continue;
   if(settings.selectedMembers.length===5){warn('編成メンバーは5体まで');break;}
   settings.selectedMembers.push(mapped);
  }
 }
 const logs=[];
 for(const [i,l] of obj.logs.entries()){
  const label=`${i+1}件目の記録`;if(!l||typeof l!=='object'||Array.isArray(l)){warn(label);continue;}
  const caught=[];if(!Array.isArray(l.caught))warn(label+'の捕まえた子');else for(const id of l.caught){if(typeof id==='string'&&mapping.has(id))caught.push(mapping.get(id));else warn(label+'の捕まえた子の参照');}
  logs.push({uid:identifier(l.uid,label),date:date(l.date,label+'の日付'),island:choice(l.island,islands,label+'の島'),sleepType:choice(l.sleepType,['うとうと','すやすや','ぐっすり'],label+'のねむりのタイプ'),score:number(l.score,0,100,label+'のスコア',true),memo:str(l.memo,label+'のメモ'),caught:[...new Set(caught)]});
 }
 const state={app:'pokesleep-techo',version:1,exportedAt:stamp(obj.exportedAt,'書き出し日時'),settings,pokemon,logs};
 if(Number.isSafeInteger(obj.rev)&&obj.rev>=0)state.rev=obj.rev;
 else if(obj.rev!==undefined)warn('保存の版番号');
 return {state,warnings};
}
export function importJSON(text,data,state,mode='add') {
 const {state:incoming,warnings}=sanitizeJSON(text,data);
 return importResult(state,incoming,mode,warnings,'json');
}
const csvCell = v => '"'+String(v??'').replace(/"/g,'""')+'"';
// にとよんでは2つのハロウィンが同じ日本語名なので、両方に固有の英語名を使います。
const nitoyonFormNames = {"Pikachu (Low Key)":"Pikachu (Low Key)","Pikachu (Holiday)": "ピカチュウ (ホリデー)", "Pikachu (Halloween)": "Pikachu (Halloween)", "Pikachu (Halloween2)": "Pikachu (Halloween2)", "Pikachu (Captain)": "ピカチュウ (キャプテン)", "Vulpix (Alola)": "ロコン (アローラ)", "Ninetales (Alola)": "キュウコン (アローラ)", "Growlithe (Hisui)": "ガーディ (ヒスイ)", "Arcanine (Hisui)": "ウインディ (ヒスイ)", "Eevee (Halloween)": "Eevee (Halloween)", "Eevee (Halloween2)": "Eevee (Halloween2)", "Eevee (Holiday)": "イーブイ (ホリデー)", "Wooper (Paldea)": "ウパー (パルデア)", "Spheal (Holiday)": "タマザラシ (ホリデー)", "Pumpkaboo (Small)": "バケッチャ (こだましゅ)", "Pumpkaboo (Medium)": "バケッチャ (ちゅうだましゅ)", "Pumpkaboo (Large)": "バケッチャ (おおだましゅ)", "Pumpkaboo (Jumbo)": "バケッチャ (ギガだましゅ)", "Gourgeist (Small)": "パンプジン (こだましゅ)", "Gourgeist (Medium)": "パンプジン (ちゅうだましゅ)", "Gourgeist (Large)": "パンプジン (おおだましゅ)", "Gourgeist (Jumbo)": "パンプジン (ギガだましゅ)", "Toxtricity (Amped)": "ストリンダー (ハイ)", "Toxtricity (Low Key)": "ストリンダー (ロー)"};
export function exportNitoyonCSV(state,data) {
 const rows=[['ニックネーム','ポケモン','レベル','スキルレベル','食材1','食材2','食材3','メインスキル','せいかく','まっしろミント','Lv10','Lv25','Lv50','Lv70','Lv80','一緒に眠った時間','色違い','お気に入り']];
 for(const p of state.pokemon){
  const mon=data.pokemon.find(x=>x.nameJa===p.species);
  const ingredients=[1,2,3].map(slot=>canonical(p.ingredients?.[slot-1],ingredientOptions(mon,slot,data).map(x=>x.nameJa)));
  rows.push([p.nickname,nitoyonFormNames[mon?.key]||p.species,p.level,p.skillLevel,...ingredients,mon?.skillKey==='Versatile'?'':mon?.skillJa||'',p.nature,'0',...p.subskills,'0',p.shiny?'1':'0','']);
 }
 return rows.map(r=>r.map(csvCell).join(',')).join('\r\n');
}
