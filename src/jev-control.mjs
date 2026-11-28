// Only observations through sim.t enter the decision state. No future schedule.
import {PATTERNS} from './engine.mjs';
// Minimum confidence before a choice is applied. 0 = act on Jev's top choice (default since v1.6.1):
// with 7 options Jev's confidence stayed at 0.15-0.35, so the old uncalibrated 0.65 gate blocked every change.
export const JEV_WINDOW=300, JEV_INTERVAL=30, JEV_CONFIDENCE=0;
export function observationWindow(s){
 const start=Math.max(0,s.t-JEV_WINDOW),bins=Array.from({length:5},(_,i)=>({from:s.t-300+i*60,to:s.t-240+i*60,in:0,out:0}));
 for(let i=s.idx-1;i>=0;i--){const e=s.events[i];if(e.at<start)break;if(e.at>s.t)continue;const b=Math.min(4,Math.floor((e.at-(s.t-300))/60));if(b>=0)bins[b][e.dir]++;}
 const queue=(kind,i,dir)=>s.agents.filter(p=>p.dir===dir&&p[kind]===i&&(p.stalled>1||p.place==='gate')&&p.stage===(kind==='gate'?'toGate':'toEsc')).length;
 const o=s.observe();
 return {time:s.t,windowSeconds:300,observedSeconds:Math.min(300,s.t),bins,
  totals:{in:bins.reduce((a,b)=>a+b.in,0),out:bins.reduce((a,b)=>a+b.out,0)},
  queues:{in:o.queueIn,out:o.queueOut,external:o.external,buffer:o.buffer,bufferCapacity:s.c.bufferCapacity},
  constraints:{minHold:s.c.minHold,gateSwitch:s.c.gateSwitch,escalatorSwitch:s.c.escalatorSwitch,gateService:s.c.service},
  gates:s.gates.map((g,i)=>({id:`G${i+1}`,mode:g.mode,pending:g.pending,holdRemaining:Math.max(0,s.c.minHold-(s.t-g.lastChange)),queueIn:queue('gate',i,'in'),queueOut:queue('gate',i,'out'),occupied:g.occupied!==null})),
  escalators:s.escalators.map((e,i)=>({id:`E${i+1}`,mode:e.mode,pending:e.pending,holdRemaining:Math.max(0,s.c.minHold-(s.t-e.lastChange)),queueIn:queue('esc',i,'in'),queueOut:queue('esc',i,'out'),riders:e.riders.length})),
  gateTransition:Boolean(s.desiredGates),gateTargets:s.desiredGates?[...s.desiredGates]:null,dataKind:'synthetic simulation observations; not measured campus traffic'};
}
export function validateState(s){
 if(!s||!Number.isFinite(s.time)||s.time<300||s.windowSeconds!==300||s.observedSeconds!==300)throw Error('需要完整的过去300秒观测');
 if(!Array.isArray(s.bins)||s.bins.length!==5)throw Error('人流窗口必须包含5个一分钟区间');
 const nonneg=x=>Number.isFinite(x)&&x>=0;
 s.bins.forEach((b,i)=>{if(b.from!==s.time-300+i*60||b.to!==b.from+60||!['in','out'].every(k=>Number.isInteger(b[k])&&b[k]>=0))throw Error('人流区间无效');});
 for(const [key,allowed]of [['gates',['I','O','B']],['escalators',['U','D']]]){
  if(!Array.isArray(s[key])||s[key].length!==4)throw Error('必须有4台设备');
  s[key].forEach(d=>{if(!allowed.includes(d.mode)||(d.pending!==null&&!allowed.includes(d.pending))||!nonneg(d.holdRemaining)||!nonneg(d.queueIn)||!nonneg(d.queueOut))throw Error('设备状态无效');});
 }
 if(s.gateTargets!==null&&s.gateTargets!==undefined&&(!Array.isArray(s.gateTargets)||s.gateTargets.length!==4||!s.gateTargets.every(v=>['I','O','B'].includes(v))||!s.gateTargets.some(v=>v!=='O')||!s.gateTargets.some(v=>v!=='I')))throw Error('闸机目标无效');
 if(!s.queues||!['in','out','external','buffer','bufferCapacity'].every(k=>nonneg(s.queues[k])))throw Error('队列状态无效');
 return s;
}
// v1.6.1: one joint question over the same action space as strategy 4 (number of up escalators)
// plus a two-way-gates variant, i.e. at most 7 options. The earlier design (79 gate plans + 9
// escalator plans, KEEP-leaning wording) made Jev choose KEEP in every decision; see docs/JEV.md.
export const PLAN_IDS=['KEEP','UP1_FOLLOW','UP2_FOLLOW','UP3_FOLLOW','UP1_TWOWAY','UP2_TWOWAY','UP3_TWOWAY'];
const follow=esc=>esc.map(m=>m==='U'?'I':'O'),same=(a,b)=>a.every((v,i)=>v===b[i]);
export function candidatePlans(state){
 validateState(state);const keep=devices=>devices.map(d=>d.pending??d.mode);
 const gateKeep=state.gateTargets??keep(state.gates),escKeep=keep(state.escalators);
 const gatesLocked=state.gateTransition||state.gates.some(d=>d.pending),escLocked=state.escalators.some(d=>d.pending);
 const escOK=p=>['U','D'].every(dir=>state.escalators.some((e,i)=>e.mode===dir&&p[i]===dir))&&state.escalators.every((d,i)=>d.holdRemaining===0||p[i]===d.mode);
 const diff=p=>p.filter((m,i)=>m!==escKeep[i]).length;
 const plans={KEEP:{gates:gateKeep,escalators:escKeep}};
 for(const k of [1,2,3]){
  const escalators=escKeep.filter(m=>m==='U').length===k?escKeep:escLocked?null:
   (PATTERNS[k].map(p=>[...p]).filter(escOK).sort((a,b)=>diff(a)-diff(b))[0]??null);
  if(!escalators)continue;
  for(const [suffix,gates] of [['FOLLOW',follow(escalators)],['TWOWAY',['B','B','B','B']]]){
   if(gatesLocked&&!same(gates,gateKeep))continue;
   if(same(gates,gateKeep)&&same(escalators,escKeep))continue;
   plans[`UP${k}_${suffix}`]={gates,escalators};}
 }
 return plans;
}
const describePlan=({gates,escalators})=>{const up=escalators.filter(m=>m==='U').length,entry=gates.filter(m=>m==='I').length,exit=gates.filter(m=>m==='O').length;
 const esc=`Escalators ${up} up / ${4-up} down (${escalators.map((m,i)=>`E${i+1} ${m==='U'?'up':'down'}`).join(', ')})`;
 const g=gates.every(m=>m==='B')?'all four gates two-way':`gates ${entry} entry / ${exit} exit${gates.includes('B')?' / some two-way':''} (${gates.map((m,i)=>`G${i+1} ${({I:'entry',O:'exit',B:'two-way'})[m]}`).join(', ')})`;
 return `${esc}; ${g}.`;};
export function decisionRequest(state,model='typesafe/jev-1.14'){
 const plans=candidatePlans(state);
 return {model,state,questions:{plan:{type:'choice',
  instructions:'You control a campus entrance for the next 30 seconds. Inbound people queue in the ground-floor hall, pass one of four access gates (G1-G4), then ride an UP escalator to the 4/F concourse. Outbound people ride a DOWN escalator from 4/F, then pass a gate to leave. Each gate serves one person about every 1.5 s; a two-way gate loses about 0.7 s whenever the direction alternates. Each escalator carries about 43 people per minute in one direction. The state gives arrivals in each of the last five minutes (in = entering, out = leaving), the number of people waiting (including people still outside the hall), and every device\'s current direction. Choose the plan that minimises the total waiting time of everyone, in both directions, over the next few minutes. Switching a device takes time: it must empty, then pause 3 s (gate) or 12 s (escalator), and it then keeps the new direction for at least 60 s.',
  criteria:Object.fromEntries(Object.entries(plans).map(([id,p])=>[id,(id==='KEEP'?'Keep the current plan: ':'Switch to: ')+describePlan(p)]))}}};
}
export function decodeDecision(response,state,threshold=JEV_CONFIDENCE){
 const plans=candidatePlans(state),result={model:response?.model,usage:response?.usage,groups:{}};
 if(typeof result.model!=='string')throw Error('Jev 响应缺少模型名称');
 const a=response.answers?.plan;
 if(a?.type!=='choice'||!Object.hasOwn(plans,a.choice)||!Number.isFinite(a.confidence)||a.confidence<0||a.confidence>1)throw Error('Jev 返回了无效方案或置信度');
 const probabilities=a.probabilities;
 if(!probabilities||Object.keys(probabilities).length!==Object.keys(plans).length||Object.keys(plans).some(k=>!Number.isFinite(probabilities[k])||probabilities[k]<0||probabilities[k]>1)||Math.abs(Object.values(probabilities).reduce((x,y)=>x+y,0)-1)>.02)throw Error('Jev 返回了无效概率分布');
 if(probabilities[a.choice]+1e-6<Math.max(...Object.values(probabilities)))throw Error('Jev 选择与概率分布不一致');
 const low=a.confidence<threshold,plan=plans[a.choice],keep=plans.KEEP;
 for(const kind of ['gates','escalators']){const change=!same(plan[kind],keep[kind]);
  result.groups[kind]={choice:a.choice,confidence:a.confidence,probabilities,modes:plan[kind],apply:!low&&change,reason:low?'低置信度，保持原目标':change?'通过候选方案校验':'保持原目标'};}
 result.plan=a.choice;return result;
}
export function applyDecision(sim,result,state){
 if(sim.t!==state.time||JSON.stringify(observationWindow(sim))!==JSON.stringify(state))throw Error('观测已过期，未应用决策');
 const applied={};
 for(const kind of ['gates','escalators']){const g=result.groups[kind];applied[kind]=g.apply?(kind==='gates'?sim.requestGates(g.modes,'jev'):sim.requestEscalators(g.modes,'jev')):false;}
 return applied;
}
export class JevController {
 constructor(request,{threshold=JEV_CONFIDENCE}={}){this.request=request;this.threshold=threshold;this.next=300;this.pending=false;this.stopped=false;this.status='等待前5分钟观测';this.records=[];this.generation=0;}
 reset(){this.generation++;this.pending=false;this.stopped=false;this.next=300;this.status='等待前5分钟观测';this.records=[];}
 due(s){return !this.stopped&&!this.pending&&s.t>=this.next&&s.t<s.c.duration;}
 async decide(s){
  if(!this.due(s))return;const generation=this.generation,state=observationWindow(s);this.pending=true;this.status='Jev 决策中，仿真时钟暂留';
  try{const response=await this.request(state);if(generation!==this.generation)return;
   const result=decodeDecision(response,state,this.threshold),applied=applyDecision(s,result,state);
   const record={time:s.t,type:'jev-evaluation',source:'jev',window:state,result,applied};this.records.push(record);s.decisions.push(record);
   const describe=k=>`${k==='gates'?'闸机':'扶梯'} ${result.groups[k].modes.join('/')} · ${applied[k]?'请求已接受':result.groups[k].reason} · 置信度${result.groups[k].confidence.toFixed(2)}`;
   this.status=`${Math.round(s.t)}s：${describe('gates')}；${describe('escalators')}`;s.eventLog.push(this.status);
  }catch(e){if(generation!==this.generation)return;this.status=`Jev 未执行：${e.message}；保持原方向。已暂停，请检查连接后重试。`;this.stopped=true;const record={time:s.t,type:'jev-error',source:'jev',message:e.message};this.records.push(record);s.decisions.push(record);s.eventLog.push(this.status);
  }finally{if(generation===this.generation){this.next=s.t+30;this.pending=false;}}
 }
}
