// 壊れた保存の退避の間に別の画面が正しい中身を保存した時、空で上書きしないかを WebKit で確かめる
const { webkit } = require('./browser.cjs');
const { spawn } = require('child_process');
(async () => {
  const port = 8917; const srv = spawn(process.execPath, [require('path').join(__dirname,'serve.mjs'), require('path').join(__dirname,'..'), String(port)], { cwd: require('path').join(__dirname,'..'), stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 600));
  const b = await webkit.launch(); const ctx = await b.newContext();
  const good = JSON.parse(require('fs').readFileSync(require('path').join(__dirname,'..','app','samples','sample.json'), 'utf8'));
  await ctx.addInitScript(([g]) => {
    if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
    localStorage.setItem('pokesleep-techo:v1', '{');
    // 退避（broken- のキーへの書き込み）の直後に、別の画面が正しい中身を保存したことにする
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { orig.call(this, k, v); if (k.includes(':broken-')) { orig.call(this, 'pokesleep-techo:v1', JSON.stringify(g)); Storage.prototype.setItem = orig; } };
  }, [good]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(`http://127.0.0.1:${port}/app/`); await p.waitForTimeout(1500);
  const n = await p.evaluate(() => JSON.parse(localStorage.getItem('pokesleep-techo:v1')).pokemon.length);
  const keys = await p.evaluate(() => Object.keys(localStorage));
  console.log('保存の体数', n, '見本の体数', good.pokemon.length, 'キー', keys, 'エラー', errs);
  await b.close(); srv.kill(); process.exit(n === good.pokemon.length && errs.length === 0 ? 0 : 1);
})();
