// Strategy 3: Jev decides the direction of every gate and escalator individually (v1.7).
// One request per decision, one Choice question per device that may change. The per-device
// probabilities are then combined: among all combinations that keep a path in each direction, the
// one with the highest joint probability is applied. Only observations up to sim.t are sent.
import {GATE_COUNT,ESC_COUNT,CELL} from './engine.mjs';
// Minimum per-device confidence before Jev may change that device. 0 = act on Jev's choice
// (v1.6.1 showed that the old, uncalibrated 0.65 gate blocked every change).
export const JEV_WINDOW=300, JEV_INTERVAL=30, JEV_CONFIDENCE=0;
const GATE_MODES={I:'entry only (people coming in)',O:'exit only (people leaving)',B:'two-way (serves both directions, alternating)'};
const ESC_MODES={U:'up (carries people who entered to 4/F)',D:'down (carries people leaving from 4/F)'};
export function observationWindow(s){
 const start=Math.max(0,s.t-JEV_WINDOW),bins=Array.from({length:5},(_,i)=>({from:s.t-300+i*60,to:s.t-240+i*60,in:0,out:0}));
 for(let i=s.idx-1;i>=0;i--){const e=s.events[i];if(e.at<start)break;if(e.at>s.t)continue;const b=Math.min(4,Math.floor((e.at-(s.t-300))/60));if(b>=0)bins[b][e.dir]++;}
 const queue=(kind,i,dir)=>s.agents.filter(p=>p.dir===dir&&p[kind]===i&&(p.stalled>1||p.place==='gate')&&p.stage===(kind==='gate'?'toGate':'toEsc')).length;
 const o=s.observe(),m=x=>+((x+.5)*CELL).toFixed(2);
 return {time:s.t,windowSeconds:300,observedSeconds:Math.min(300,s.t),bins,
  totals:{in:bins.reduce((a,b)=>a+b.in,0),out:bins.reduce((a,b)=>a+b.out,0)},
  queues:{in:o.queueIn,out:o.queueOut,external:o.external,buffer:o.buffer,bufferCapacity:s.c.bufferCapacity},
  constraints:{minHold:s.c.minHold,gateSwitch:s.c.gateSwitch,escalatorSwitch:s.c.escalatorSwitch,gateService:s.c.service},
  gates:s.gates.map((g,i)=>({id:`G${i+1}`,xMetres:m(s.c.gateXs[i]),mode:g.mode,pending:g.pending,holdRemaining:Math.max(0,s.c.minHold-(s.t-g.lastChange)),queueIn:queue('gate',i,'in'),queueOut:queue('gate',i,'out'),occupied:g.occupied!==null})),
  escalators:s.escalators.map((e,i)=>({id:`E${i+1}`,xMetres:m(s.c.escalatorXs[i]),mode:e.mode,pending:e.pending,holdRemaining:Math.max(0,s.c.minHold-(s.t-e.lastChange)),queueIn:queue('esc',i,'in'),queueOut:queue('esc',i,'out'),riders:e.riders.length})),
  gateTransition:Boolean(s.desiredGates),gateTargets:s.desiredGates?[...s.desiredGates]:null,dataKind:'synthetic simulation observations; not measured campus traffic'};
}
export function validateState(s){
 if(!s||!Number.isFinite(s.time)||s.time<300||s.windowSeconds!==300||s.observedSeconds!==300)throw Error('需要完整的过去300秒观测');
 if(!Array.isArray(s.bins)||s.bins.length!==5)throw Error('人流窗口必须包含5个一分钟区间');
 const nonneg=x=>Number.isFinite(x)&&x>=0;
 s.bins.forEach((b,i)=>{if(b.from!==s.time-300+i*60||b.to!==b.from+60||!['in','out'].every(k=>Number.isInteger(b[k])&&b[k]>=0))throw Error('人流区间无效');});
 for(const [key,allowed,count] of [['gates',['I','O','B'],GATE_COUNT],['escalators',['U','D'],ESC_COUNT]]){
  if(!Array.isArray(s[key])||s[key].length!==count)throw Error(`必须有 ${count} 台设备`);
  s[key].forEach(d=>{if(!allowed.includes(d.mode)||(d.pending!==null&&!allowed.includes(d.pending))||!nonneg(d.holdRemaining)||!nonneg(d.queueIn)||!nonneg(d.queueOut))throw Error('设备状态无效');});
 }
 if(s.gateTargets!==null&&s.gateTargets!==undefined&&(!Array.isArray(s.gateTargets)||s.gateTargets.length!==GATE_COUNT||!s.gateTargets.every(v=>['I','O','B'].includes(v))||!s.gateTargets.some(v=>v!=='O')||!s.gateTargets.some(v=>v!=='I')))throw Error('闸机目标无效');
 if(!s.queues||!['in','out','external','buffer','bufferCapacity'].every(k=>nonneg(s.queues[k])))throw Error('队列状态无效');
 return s;
}
// Per-device options: a device that is switching, holding a recent change, or part of a staged gate
// transition can only keep its current target; the others may take any mode.
export function deviceOptions(state){
 validateState(state);
 const gates=state.gates.map((d,i)=>{const target=state.gateTargets?.[i]??d.pending??d.mode;
  return {id:d.id,current:target,options:state.gateTransition||d.pending||d.holdRemaining>0?[target]:['I','O','B']};});
 const escalators=state.escalators.map(d=>{const target=d.pending??d.mode;return {id:d.id,current:target,options:d.pending||d.holdRemaining>0?[target]:['U','D']};});
 return {gates,escalators};
}
const product=lists=>lists.reduce((rows,l)=>rows.flatMap(r=>l.map(v=>[...r,v])),[[]]);
export const validGates=p=>p.some(v=>v!=='O')&&p.some(v=>v!=='I');
// Same rule the engine enforces: each direction keeps a currently running, unchanged escalator.
export const validEscalators=(p,state)=>['U','D'].every(dir=>state.escalators.some((e,i)=>!e.pending&&e.mode===dir&&p[i]===dir));
export function decisionRequest(state,model='typesafe/jev-1.14'){
 const devices=deviceOptions(state),questions={};
 const gx=state.gates.map(g=>`${g.id} ${g.xMetres} m`).join(', '),ex=state.escalators.map(e=>`${e.id} ${e.xMetres} m`).join(', ');
 const context=`You operate a campus entrance. Inbound people queue in the ground-floor hall, pass one of ${GATE_COUNT} access gates, then ride an UP escalator to the 4/F concourse. Outbound people ride a DOWN escalator from 4/F, then pass a gate to leave. Positions across the hall, left to right as seen by someone entering: gates ${gx}; escalators ${ex}. Each gate serves one person about every 1.5 s; a two-way gate loses about 0.7 s whenever the direction alternates. Each escalator carries about 43 people per minute. The state gives arrivals in each of the last five minutes (in = entering, out = leaving), people waiting (including people still outside the hall) and every device's current direction and local queue. The goal is the lowest total waiting time of everyone, in both directions, over the next few minutes. Changing a device costs time (it must empty, then pause 3 s for a gate or 12 s for an escalator) and it then keeps the new direction for at least 60 s. At least one gate must serve each direction and at least one escalator must run each way.`;
 for(const [kind,labels] of [['gates',GATE_MODES],['escalators',ESC_MODES]])for(const d of devices[kind]){
  if(d.options.length<2)continue;
  const noun=kind==='gates'?'gate':'escalator';
  questions[d.id]={type:'choice',instructions:`${context}\n\nQuestion: which direction should ${noun} ${d.id} have for the next 30 seconds? It is currently ${labels[d.current].split(' (')[0]}.`,
   criteria:Object.fromEntries(d.options.map(m=>[m,labels[m]]))};
 }
 return {model,state,questions};
}
function checkAnswer(a,options,id){
 if(a?.type!=='choice'||!options.includes(a.choice)||!Number.isFinite(a.confidence)||a.confidence<0||a.confidence>1)throw Error(`Jev 对 ${id} 返回了无效方向或置信度`);
 const p=a.probabilities;
 if(!p||Object.keys(p).length!==options.length||options.some(k=>!Number.isFinite(p[k])||p[k]<0||p[k]>1)||Math.abs(options.reduce((s,k)=>s+p[k],0)-1)>.02)throw Error(`Jev 对 ${id} 返回了无效概率分布`);
 if(p[a.choice]+1e-6<Math.max(...options.map(k=>p[k])))throw Error(`Jev 对 ${id} 的选择与概率分布不一致`);
 return a;
}
export function decodeDecision(response,state,threshold=JEV_CONFIDENCE){
 const devices=deviceOptions(state),asked=decisionRequest(state).questions,result={model:response?.model,usage:response?.usage,groups:{},devices:{}};
 if(typeof result.model!=='string')throw Error('Jev 响应缺少模型名称');
 for(const [kind,valid] of [['gates',validGates],['escalators',p=>validEscalators(p,state)]]){
  const per=devices[kind].map(d=>{
   if(!asked[d.id])return {id:d.id,options:d.options,prob:{[d.current]:1},choice:d.current,confidence:null,locked:true};
   const a=checkAnswer(response.answers?.[d.id],d.options,d.id);
   // Below the confidence threshold a device keeps its current direction.
   const options=a.confidence<threshold?[d.current]:d.options;
   return {id:d.id,options,prob:a.probabilities,choice:a.choice,confidence:a.confidence,locked:false};
  });
  let best=null,bestScore=-Infinity;
  for(const combo of product(per.map(d=>d.options))){if(!valid(combo))continue;
   const score=combo.reduce((s,m,i)=>s+Math.log(Math.max(per[i].prob[m]??0,1e-9)),0);if(score>bestScore){best=combo;bestScore=score;}}
  if(!best)throw Error(`没有满足约束的${kind==='gates'?'闸机':'扶梯'}组合`);
  const current=devices[kind].map(d=>d.current),raw=per.map(d=>d.choice),confs=per.filter(d=>!d.locked).map(d=>d.confidence);
  const change=best.some((m,i)=>m!==current[i]);
  per.forEach(d=>{if(!d.locked)result.devices[d.id]={choice:d.choice,confidence:d.confidence,probabilities:d.prob};});
  result.groups[kind]={modes:best,raw,repaired:best.some((m,i)=>m!==raw[i]),confidence:confs.length?confs.reduce((s,c)=>s+c,0)/confs.length:1,
   jointProbability:Math.exp(bestScore),apply:change,reason:change?(best.some((m,i)=>m!==raw[i])?'按联合概率修正为合法组合':'通过约束校验'):'保持原方向'};
 }
 result.plan=`${result.groups.gates.modes.join('')}/${result.groups.escalators.modes.join('')}`;
 return result;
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
  if(!this.due(s))return;const generation=this.generation,state=observationWindow(s);
  // Every device is switching or holding: nothing to decide, so no paid call is made.
  if(!Object.keys(decisionRequest(state).questions).length){const record={time:s.t,type:'jev-skip',source:'jev'};this.records.push(record);s.decisions.push(record);this.next=s.t+JEV_INTERVAL;this.status=`${Math.round(s.t)}s：所有设备正在切换或保持，本轮不询问 Jev`;return;}
  this.pending=true;this.status='Jev 决策中，仿真时钟暂留';
  try{const response=await this.request(state);if(generation!==this.generation)return;
   const result=decodeDecision(response,state,this.threshold),applied=applyDecision(s,result,state);
   const record={time:s.t,type:'jev-evaluation',source:'jev',window:state,result,applied};this.records.push(record);s.decisions.push(record);
   const describe=k=>`${k==='gates'?'闸机':'扶梯'} ${result.groups[k].modes.join('/')} · ${applied[k]?'请求已接受':result.groups[k].reason} · 平均置信度${result.groups[k].confidence.toFixed(2)}`;
   this.status=`${Math.round(s.t)}s：${describe('gates')}；${describe('escalators')}`;s.eventLog.push(this.status);
  }catch(e){if(generation!==this.generation)return;this.status=`Jev 未执行：${e.message}；保持原方向。已暂停，请检查连接后重试。`;this.stopped=true;const record={time:s.t,type:'jev-error',source:'jev',message:e.message};this.records.push(record);s.decisions.push(record);s.eventLog.push(this.status);
  }finally{if(generation===this.generation){this.next=s.t+JEV_INTERVAL;this.pending=false;}}
 }
}
