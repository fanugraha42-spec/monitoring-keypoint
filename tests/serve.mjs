import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';

const files={'/':'index.html','/style.css':'style.css','/app.js':'app.js','/model.js':'model.js','/dashboard.js':'dashboard.js','/xlsx-export.js':'xlsx-export.js','/pln.svg':'pln.svg'};
const types={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',svg:'image/svg+xml'};
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/api/config'){res.writeHead(200,{'Content-Type':'application/json'}).end('{"configured":false}');return;}
  const file=files[path];
  if(!file){res.writeHead(404).end();return;}
  try{res.writeHead(200,{'Content-Type':types[file.split('.').pop()]}).end(await readFile(new URL('../public/'+file,import.meta.url)));}
  catch{res.end();}
});
server.listen(process.env.PORT||4173,'127.0.0.1',()=>console.log('Demo lokal siap.'));
