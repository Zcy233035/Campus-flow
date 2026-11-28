// Single place that talks to a Jev endpoint (used by server.mjs and experiments.mjs).
// Two routes with the same request/response contract (model, state, questions -> answers):
//   OpenRouter Decisions API (preferred, OPENROUTER_API_KEY, model e.g. typesafe/jev-1.14)
//   TypeSafe System One API (TYPESAFE_API_KEY, model e.g. jev-latest)
import {decisionRequest,decodeDecision} from './jev-control.mjs';
export const ENDPOINTS={openrouter:'https://openrouter.ai/api/alpha/decisions',typesafe:'https://api.typesafe.ai/v1/systemone'};
export function jevConfig(env=process.env){
 if(env.OPENROUTER_API_KEY)return {provider:'openrouter',key:env.OPENROUTER_API_KEY,model:env.OPENROUTER_MODEL||'typesafe/jev-1.14',endpoint:ENDPOINTS.openrouter};
 if(env.TYPESAFE_API_KEY)return {provider:'typesafe',key:env.TYPESAFE_API_KEY,model:env.JEV_MODEL||'jev-latest',endpoint:ENDPOINTS.typesafe};
 return {provider:null,key:null,model:env.OPENROUTER_MODEL||'typesafe/jev-1.14',endpoint:ENDPOINTS.openrouter};
}
export async function callJev(state,{key,model,provider='openrouter',timeout=15000,fetchImpl=fetch}={}){
 if(!key)throw Error('尚未配置 OPENROUTER_API_KEY（或 TYPESAFE_API_KEY）；没有调用真实 Jev');
 const headers={Authorization:`Bearer ${key}`,'Content-Type':'application/json'};
 if(provider==='openrouter')headers['X-Title']='Campus Flow Lab';
 const response=await fetchImpl(ENDPOINTS[provider],{method:'POST',headers,body:JSON.stringify(decisionRequest(state,model)),signal:AbortSignal.timeout(timeout),redirect:'error'});
 if(!response.ok){let detail='';try{detail=(await response.json())?.error?.message??'';}catch{}
  throw Error(`Jev 服务返回 HTTP ${response.status}${detail?`：${String(detail).slice(0,200)}`:''}；请检查密钥、余额或限流`);}
 const result=await response.json();decodeDecision(result,state);return result;
}
