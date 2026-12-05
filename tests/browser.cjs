// 通常はこの試験のPlaywrightを使う。未導入なら端末にあるCodex同梱版を使う。
const fs=require('node:fs');const path=require('node:path');const os=require('node:os');
let playwright;
try{playwright=require('playwright');}catch{playwright=require(path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));}
const originalLaunch=playwright.webkit.launch.bind(playwright.webkit);
playwright.webkit.launch=(options={})=>{
 let executablePath=options.executablePath;
 if(!executablePath&&!fs.existsSync(playwright.webkit.executablePath())){
  const cache=path.join(os.homedir(),'Library/Caches/ms-playwright');
  const installed=fs.existsSync(cache)?fs.readdirSync(cache).filter(n=>/^webkit-\d+$/.test(n)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1])):[];
  executablePath=installed.map(n=>path.join(cache,n,'pw_run.sh')).find(p=>fs.existsSync(p));
 }
 return originalLaunch({...options,...(executablePath?{executablePath}:{})});
};
module.exports=playwright;
