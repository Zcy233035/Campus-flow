import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {callJev,jevConfig} from './src/jev-api.mjs';
const host='127.0.0.1',port=Number(process.env.JEV_PORT||8890),jev=jevConfig(),key=jev.key,model=jev.model;
const allowed=new Set([`http://127.0.0.1:${port}`,`http://localhost:${port}`]);
let busy=false;
export const server=http.createServer(async(req,res)=>{
 const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
 if(![`127.0.0.1:${port}`,`localhost:${port}`].includes(req.headers.host)){send(403,{error:'仅接受本机访问'});return;}
 if(req.url==='/'||req.url==='/Campus-Flow-Lab.html'){
  if(req.method!=='GET'){send(405,{error:'Method not allowed'});return;}
  try{const html=await readFile(new URL('./dist/Campus-Flow-Lab.html',import.meta.url));res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end(html);}catch{send(500,{error:'请先运行 npm run build'});}return;
 }
 if(req.url==='/api/jev/status'&&req.method==='GET'){send(200,{configured:Boolean(key),provider:jev.provider,model,endpoint:jev.endpoint});return;}
 if(req.url!=='/api/jev/decide'||req.method!=='POST'){send(404,{error:'Not found'});return;}
 if(!allowed.has(req.headers.origin)||!req.headers['content-type']?.startsWith('application/json')){send(403,{error:'请通过本地服务页面使用 Jev'});return;}
 if(!key){send(503,{error:'尚未配置 OPENROUTER_API_KEY（或 TYPESAFE_API_KEY）；没有调用真实 Jev'});return;}
 if(busy){send(429,{error:'上一条决策尚未完成'});return;}
 busy=true;
 try{
  let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>32768)throw Error('输入过大');}
  const state=JSON.parse(body).state;send(200,await callJev(state,jev));
 }catch(e){const upstream=e.message?.startsWith('Jev 服务返回');send(upstream?502:400,{error:e.name==='TimeoutError'?'Jev 请求超时':e.message==='输入过大'?'输入过大':upstream?e.message:'请求或模型响应无效，请检查本地配置'});}finally{busy=false;}
});
if(process.argv[1]===fileURLToPath(import.meta.url))server.listen(port,host,()=>console.log(`Campus Flow Lab: http://${host}:${port} · Jev ${key?`已配置（${jev.provider} · ${model}）`:'未配置密钥（不会调用模型）'}`));
