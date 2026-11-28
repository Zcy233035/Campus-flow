// Only observations through sim.t enter the decision state. No future schedule.
import {GATE_COUNT,ESC_COUNT,PATTERNS} from './engine.mjs';
export const JEV_WINDOW=300, JEV_INTERVAL=30, JEV_CONFIDENCE=.65;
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
 for(const [key,allowed,count]of [['gates',['I','O','B'],GATE_COUNT],['escalators',['U','D'],ESC_COUNT]]){
  if(!Array.isArray(s[key])||s[key].length!==count)throw Error(`必须有 ${count} 台设备`);
  s[key].forEach(d=>{if(!allowed.includes(d.mode)||(d.pending!==null&&!allowed.includes(d.pending))||!nonneg(d.holdRemaining)||!nonneg(d.queueIn)||!nonneg(d.queueOut))throw Error('设备状态无效');});
 }
 if(s.gateTargets!==null&&s.gateTargets!==undefined&&(!Array.isArray(s.gateTargets)||s.gateTargets.length!==GATE_COUNT||!s.gateTargets.every(v=>['I','O','B'].includes(v))||!s.gateTargets.some(v=>v!=='O')||!s.gateTargets.some(v=>v!=='I')))throw Error('闸机目标无效');
 if(!s.queues||!['in','out','external','buffer','bufferCapacity'].every(k=>nonneg(s.queues[k])))throw Error('队列状态无效');
 return s;
}
const blockPlan=n=>Array.from({length:GATE_COUNT},(_,i)=>i>=GATE_COUNT-n?'I':'O');
const distance=(a,b)=>a.filter((v,i)=>v!==b[i]).length;
export function candidatePlans(state){
 validateState(state);const keep=devices=>devices.map(d=>d.pending??d.mode);
 const gateKeep=state.gateTargets??keep(state.gates),escKeep=keep(state.escalators);
 const available=(ds,plan)=>ds.every((d,i)=>(!d.pending&&d.holdRemaining===0)||plan[i]===(d.pending??d.mode));
 const gates={KEEP:gateKeep},escalators={KEEP:escKeep};
 // Two integers instead of two mode vectors: how many of the five gates open for entry (1-4, always
 // the right-hand block) and how many of the four escalators run up (1-3, best-matching pattern).
 // 3^5 x 3^4 raw combinations cannot fit in one request, and this is the same action space as
 // strategy 4, so "AI vs rule" stays like-for-like.
 if(!state.gateTransition&&!state.gates.some(d=>d.pending))for(const n of [1,2,3,4]){
  const plan=blockPlan(n);
  if(available(state.gates,plan)&&plan.join('')!==gateKeep.join(''))gates[`IN${n}`]=plan;
 }
 if(!state.escalators.some(d=>d.pending))for(const up of [1,2,3]){
  const plan=PATTERNS[up].map(p=>[...p]).sort((a,b)=>distance(a,escKeep)-distance(b,escKeep))[0];
  if(['U','D'].every(dir=>state.escalators.some((e,i)=>e.mode===dir&&plan[i]===dir))&&available(state.escalators,plan)&&plan.join('')!==escKeep.join(''))escalators[`UP${up}`]=plan;
 }
 return {gates,escalators};
}
export function decisionRequest(state,model='jev-latest'){
 const plans=candidatePlans(state);
 const describe=(kind,p)=>p.map((v,i)=>`${kind==='gates'?'G':'E'}${i+1}=${({I:'entry',O:'exit',B:'bidirectional',U:'up/entry',D:'down/exit'})[v]}`).join(', ');
 const question=kind=>({type:'choice',instructions:`Choose the next ${kind} direction plan (${kind==='gates'?GATE_COUNT:ESC_COUNT} devices) for this simulated campus entrance, using ONLY the last five 60-second arrival bins and present queues. Minimize total waiting and unfinished demand in BOTH directions. Look at rising/falling recent demand, per-device queues and downstream buffer pressure. A reversal costs time to empty and stop; prefer KEEP if benefit is unclear. A high arrival count is not proof that gate capacity should exceed downstream escalator capacity. Options already respect switching constraints. This is an experimental controller, not an optimality claim.`,criteria:Object.fromEntries(Object.entries(plans[kind]).map(([id,p])=>[id,(id==='KEEP'?'Keep current or already pending targets. ':'Request ')+describe(kind,p)]))});
 return {model,state,questions:{gates:question('gates'),escalators:question('escalators')}};
}
export function decodeDecision(response,state,threshold=JEV_CONFIDENCE){
 const plans=candidatePlans(state),result={model:response?.model,usage:response?.usage,groups:{}};
 if(typeof result.model!=='string')throw Error('Jev 响应缺少模型名称');
 for(const kind of ['gates','escalators']){
  const a=response.answers?.[kind],options=plans[kind];
  if(a?.type!=='choice'||!Object.hasOwn(options,a.choice)||!Number.isFinite(a.confidence)||a.confidence<0||a.confidence>1)throw Error('Jev 返回了无效方向或置信度');
  const probabilities=a.probabilities;
  if(!probabilities||Object.keys(probabilities).length!==Object.keys(options).length||Object.keys(options).some(k=>!Number.isFinite(probabilities[k])||probabilities[k]<0||probabilities[k]>1)||Math.abs(Object.values(probabilities).reduce((a,b)=>a+b,0)-1)>.02)throw Error('Jev 返回了无效概率分布');
  if(probabilities[a.choice]+1e-6<Math.max(...Object.values(probabilities)))throw Error('Jev 选择与概率分布不一致');
  const low=a.confidence<threshold;
  result.groups[kind]={choice:a.choice,confidence:a.confidence,probabilities,modes:options[a.choice],apply:!low&&a.choice!=='KEEP',reason:low?'低置信度，保持原目标':a.choice==='KEEP'?'保持原目标':'通过候选方案校验'};
 }
 return result;
}
export function applyDecision(sim,result,state){
 if(sim.t!==state.time||JSON.stringify(observationWindow(sim))!==JSON.stringify(state))throw Error('观测已过期，未应用决策');
 const applied={};
 for(const kind of ['gates','escalators']){const g=result.groups[kind];applied[kind]=g.apply?(kind==='gates'?sim.requestGates(g.modes,'jev'):sim.requestEscalators(g.modes,'jev')):false;}
 return applied;
}
export class JevController {
 constructor(request){this.request=request;this.next=300;this.pending=false;this.stopped=false;this.status='等待前5分钟观测';this.records=[];this.generation=0;}
 reset(){this.generation++;this.pending=false;this.stopped=false;this.next=300;this.status='等待前5分钟观测';this.records=[];}
 due(s){return !this.stopped&&!this.pending&&s.t>=this.next&&s.t<s.c.duration;}
 async decide(s){
  if(!this.due(s))return;const generation=this.generation,state=observationWindow(s);this.pending=true;this.status='Jev 决策中，仿真时钟暂留';
  try{const response=await this.request(state);if(generation!==this.generation)return;
   const result=decodeDecision(response,state),applied=applyDecision(s,result,state);
   const record={time:s.t,type:'jev-evaluation',source:'jev',window:state,result,applied};this.records.push(record);s.decisions.push(record);
   const describe=k=>`${k==='gates'?'闸机':'扶梯'} ${result.groups[k].modes.join('/')} · ${applied[k]?'请求已接受':result.groups[k].reason} · 置信度${result.groups[k].confidence.toFixed(2)}`;
   this.status=`${Math.round(s.t)}s：${describe('gates')}；${describe('escalators')}`;s.eventLog.push(this.status);
  }catch(e){if(generation!==this.generation)return;this.status=`Jev 未执行：${e.message}；保持原方向。已暂停，请检查连接后重试。`;this.stopped=true;const record={time:s.t,type:'jev-error',source:'jev',message:e.message};this.records.push(record);s.decisions.push(record);s.eventLog.push(this.status);
  }finally{if(generation===this.generation){this.next=s.t+30;this.pending=false;}}
 }
}
