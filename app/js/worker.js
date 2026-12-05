import {evaluateIndividual} from './evaluate.js';
import {weekTotal,recommendTeams} from './team.js';
import {production,toPokemonIv} from './engine.js';
let calculationData;
self.onmessage=({data:{id,type,box,data:incomingData,settings}})=>{
 const data=calculationData??=incomingData;
 try{
  if(type==='evaluate'){
   for(const p of box)self.postMessage({id,type:'individual',uid:p.uid,result:evaluateIndividual(p,data,settings)});
   self.postMessage({id,type:'done'});return;
  }
  if(type==='recommend'){
   self.postMessage({id,type:'progress',text:'手持ち全員の組み合わせを比較しています'});
   const result=recommendTeams(box,data,settings,{onProgress:progress=>self.postMessage({id,type:'progress',text:progress})});
   self.postMessage({id,type:'result',result});return;
  }
  const t=weekTotal(box,data,settings,{mode:'precise'});
  const supportOutput=production(box,data,settings);
  t.support=box.map((p,i)=>{
   const peers=box.filter((_,j)=>i!==j),before=production(peers,data,settings),ids=new Set(peers.map(p=>p.uid));
   const after=supportOutput.members.filter(m=>ids.has(m.uid));
   const delta=7*(after.reduce((s,m)=>s+m.berry+m.skillStrength,0)-before.berry-before.skillStrength);
   const c=toPokemonIv(p,data),bonus=!!c.iv?.hasHelpingBonusInActiveSubSkills;
   const healing=/げんきオール|げんきエール|いやしのはどう/.test(data.pokemon.find(s=>s.nameJa===p.species)?.skillJa||'');
   return {uid:p.uid,delta:Math.max(0,delta),bonus,healing};
  });
  self.postMessage({id,type:'result',result:t});
 }catch(e){self.postMessage({id,type:'error',message:'計算できませんでした：'+e.message});}
};
