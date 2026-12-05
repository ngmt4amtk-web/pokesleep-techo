import http from 'node:http'; import {readFile} from 'node:fs/promises'; import path from 'node:path';
const root=process.argv[2], port=Number(process.argv[3]);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript','.json':'application/json','.css':'text/css','.png':'image/png','.csv':'text/csv; charset=utf-8','.txt':'text/plain; charset=utf-8'};
http.createServer(async(q,s)=>{let u=decodeURIComponent(new URL(q.url,'http://x').pathname);if(u.endsWith('/'))u+='index.html';const f=path.join(root,u);if(!f.startsWith(root)){s.writeHead(403);return s.end();}
try{const b=await readFile(f);s.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream','cache-control':'no-store'});s.end(b);}catch{s.writeHead(404);s.end('nf');}}).listen(port,'127.0.0.1',()=>console.log('ready',port));
