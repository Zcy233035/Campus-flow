// Single place that talks to the TypeSafe System One endpoint (used by server.mjs and experiments.mjs).
import {decisionRequest,decodeDecision} from './jev-control.mjs';
export const JEV_ENDPOINT='https://api.typesafe.ai/v1/systemone';
export async function callJev(state,{key,model='jev-latest',timeout=12000}={}){
 if(!key)throw Error('尚未配置 TYPESAFE_API_KEY；没有调用真实 Jev');
 const response=await fetch(JEV_ENDPOINT,{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},
  body:JSON.stringify(decisionRequest(state,model)),signal:AbortSignal.timeout(timeout),redirect:'error'});
 if(!response.ok)throw Error(`Jev 服务返回 HTTP ${response.status}；请检查密钥、余额或限流`);
 const result=await response.json();decodeDecision(result,state);return result;
}
