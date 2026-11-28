// Campus Flow Lab — deterministic, exclusion-based microscopic simulation.
// Units: metres, seconds, people/minute. Geometry is a configurable hypothesis.
export const VERSION = '1.7.0';
export const DT = 0.25;
export const CELL = 0.5;
export const BASE = {seed:2340, duration:900, scenario:'morning', scale:1, service:1.5,
  clearance:0.7, walkSpeed:1.25, escalatorSpeed:0.5, bufferCapacity:100,
  gateSwitch:3, escalatorSwitch:12, minHold:60, policy:'baseline', platformFill:0.6,
  layoutVersion:5, lobbyExtensionWidth:60, lobbyApproachDepth:20, gateXs:[6,10,14,18,22], gateRow:10, escalatorXs:[8,12,16,20],
  groundWidth:28, groundDepth:24, upperZ:40, upperDepth:12, upperMinX:0, upperMaxX:28,
  stairStartZ:24, rise:4.2, gates:['B','B','B','B','B'], escalators:['U','D','D','U']};
export const GATE_COUNT=5, ESC_COUNT=4;
export const SCENARIOS = {
  morning:{name:'早高峰',description:'进楼主导，先上升后回落（合成需求）',segments:[[0,60,8],[3,125,12],[7,170,16],[10,105,15],[13,50,10]]},
  evening:{name:'晚高峰疏散',description:'下课出楼主导，进楼几乎为零（合成需求）',segments:[[0,6,45],[3,8,130],[5,10,170],[9,10,140],[12,8,55]]},
  noon:{name:'午间双向',description:'进出需求同时上升，出略多（合成需求）',segments:[[0,35,45],[3,80,90],[7,100,115],[11,65,85],[13,30,50]]},
  pulse:{name:'集中到达',description:'短时突发流量及恢复（合成需求）',segments:[[0,25,15],[3,200,25],[5,35,20],[9,30,175],[11,30,35]]},
  quiet:{name:'平峰',description:'低需求，用于检查基本通行（合成需求）',segments:[[0,15,12]]},
};
export function random(seed){let s=seed>>>0;return ()=>{s+=0x6D2B79F5;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
const key=(l,x,z)=>`${l}:${x}:${z}`;
const quantile=(a,q)=>a.length?[...a].sort((x,y)=>x-y)[Math.floor((a.length-1)*q)]:0;
export function validateConfig(c){
  for(const k of ['duration','service','walkSpeed','escalatorSpeed','bufferCapacity','gateSwitch','escalatorSwitch','minHold'])
    if(!Number.isFinite(c[k])||c[k]<=0)throw Error(`${k} 必须为正数`);
  if(!Number.isFinite(c.scale)||!['baseline','balanced','adaptive','jev'].includes(c.policy))throw Error('需求倍率或控制策略无效');
  if(c.layoutVersion!==5)throw Error('布局版本不兼容，请使用五闸机对四扶梯的 v5 配置');
  if(!Number.isInteger(c.lobbyApproachDepth)||c.lobbyApproachDepth<4||c.lobbyApproachDepth>80)throw Error('转弯通道宽度须为 4–80 的整数网格');
  if(!Number.isInteger(c.lobbyExtensionWidth)||c.lobbyExtensionWidth<0||c.lobbyExtensionWidth>120)throw Error('右侧大厅延伸须为 0–120 的整数网格');
  for(const k of ['groundWidth','groundDepth','upperZ','upperDepth','upperMinX','upperMaxX','stairStartZ','gateRow'])if(!Number.isInteger(c[k])||c[k]<0||c[k]>160)throw Error('空间坐标须为 0–160 的整数网格');
  if(c.groundWidth<12||c.groundDepth!==c.stairStartZ||c.stairStartZ<=c.gateRow+4||c.upperDepth<4||c.upperMaxX>c.groundWidth||c.upperMinX<0||c.upperMaxX-c.upperMinX<8)throw Error('平台尺寸不能容纳当前闸机和扶梯');
  if(!Number.isFinite(c.rise)||!Number.isFinite(c.clearance)||c.clearance<0)throw Error('高差或反向间隔无效');
  if(c.schedule&&(!Array.isArray(c.schedule)||!c.schedule.length||c.schedule[0][0]!==0||c.schedule.some((s,i)=>!Array.isArray(s)||s.length!==3||s.some(x=>!Number.isFinite(x)||x<0)||s[1]>(c.fixedArrivals?144000:600)||s[2]>(c.fixedArrivals?144000:600)||(i&&s[0]<=c.schedule[i-1][0]))))throw Error('需求时序无效');
  if(c.fixedArrivals){const f=c.fixedArrivals;if(!['in','out'].every(k=>Number.isInteger(f[k])&&f[k]>=0&&f[k]<=72000)||!Number.isFinite(f.minutes)||f.minutes<=0||f.minutes>120||!['uniform','triangular'].includes(f.profile??'uniform'))throw Error('固定人数或到达窗口无效');}
  if(!Number.isFinite(c.platformFill)||c.platformFill<0.2||c.platformFill>1)throw Error('平台进入密度须在 0.2–1 之间');
  if(c.duration>7200||c.bufferCapacity>1000||c.scale<0||c.scale>5)throw Error('时长、人数或需求倍率超出允许范围');
  if(c.service<0.25||c.walkSpeed>2||c.escalatorSpeed>1.2)throw Error('服务/速度参数超出模型支持范围');
  if(!Number.isInteger(c.seed))throw Error('随机种子必须为整数');
  if(c.gateXs.length!==GATE_COUNT||new Set(c.gateXs).size!==GATE_COUNT||c.escalatorXs.length!==ESC_COUNT||new Set(c.escalatorXs).size!==ESC_COUNT)throw Error('必须有五座闸机和四座扶梯，且各自互不重叠');
  if(c.gateXs.some(x=>!Number.isInteger(x)||x<2||x>c.groundWidth-2))throw Error('闸机位置超出平面');
  if(c.gateXs.some((x,i)=>i&&x-c.gateXs[i-1]<2))throw Error('闸机必须按位置排序，间距至少 1 米');
  if(c.gateRow<4||c.gateRow>=c.stairStartZ-3)throw Error('闸机与扶梯缓冲区过短');
  if(c.escalatorXs.some((z,i)=>!Number.isInteger(z)||z<c.upperMinX+1||z>=c.upperMaxX-1||(i&&z-c.escalatorXs[i-1]<3)))throw Error('扶梯位置或间距无效');
  if(c.upperZ<=c.stairStartZ||c.rise<=0||c.rise>8)throw Error('楼层高差/扶梯长度无效');
  if(c.gates.length!==GATE_COUNT||!c.gates.every(v=>['I','O','B'].includes(v))||!c.gates.some(v=>v!=='O')||!c.gates.some(v=>v!=='I'))throw Error('闸机配置必须保留双向通路');
  if(c.escalators.length!==ESC_COUNT||!c.escalators.every(v=>['U','D'].includes(v))||!c.escalators.includes('U')||!c.escalators.includes('D'))throw Error('扶梯配置必须保留上下行');
  return c;
}
export function config(overrides={}){if(['upperX','stairStartX','escalatorRows'].some(k=>k in overrides))throw Error('旧版侧向布局已撤回，请重新导出 v2 正对布局配置');return validateConfig({...structuredClone(BASE),...structuredClone(overrides)});}
export function rates(c,t){const seg=c.schedule||SCENARIOS[c.scenario]?.segments||SCENARIOS.morning.segments;let v=seg[0];for(const s of seg)if(s[0]*60<=t)v=s;return [v[1]*c.scale,v[2]*c.scale];}
export function arrivals(c){
  const rng=random(c.seed),list=[];let id=0;
  if(c.fixedArrivals){
    const f=c.fixedArrivals;
    for(const dir of ['in','out'])for(let i=0;i<Math.round(f[dir]*c.scale);i++){
      const q=rng(),fraction=f.profile==='triangular'?(q<.5?Math.sqrt(q/2):1-Math.sqrt((1-q)/2)):q;
      const at=fraction*f.minutes*60,u=rng(),speed=0.85+0.3*rng();
      const event={id:id++,at,dir,u,speed};if(at<c.duration)list.push(event);
    }
    return list.sort((a,b)=>a.at-b.at||a.id-b.id);
  }
  // Poisson arrivals per one-second constant-rate interval; timestamps within it.
  for(let s=0;s<c.duration;s++)for(let d=0;d<2;d++){
    let [rin,rout]=rates(c,s),lambda=(d===0?rin:rout)/60;if(!lambda)continue;
    for(let t=-Math.log(Math.max(1e-12,rng()))/lambda;t<1;t+=-Math.log(Math.max(1e-12,rng()))/lambda)
      list.push({id:id++,at:s+t,dir:d===0?'in':'out',u:rng(),speed:0.85+0.3*rng()});
  }return list.sort((a,b)=>a.at-b.at||a.id-b.id);
}
export const FIXED_SPLIT=['U','D','D','U'];
// Strategies 2/3/4 start from the fixed layout: left two gates exit, the three right-hand gates
// enter (right = entering students' right, +x); left pair of escalators down, right pair up.
export const FIXED_ESCALATORS=['D','D','U','U'], FIXED_GATES=['O','O','I','I','I'];
export const FLOW_WINDOW=300, FLOW_INTERVAL=30, FLOW_HYSTERESIS=0.65, FLOW_MIN_SAMPLE=20;
// Escalator patterns per number of up units, in preference order (ties broken by fewest changes first).
export const PATTERNS={1:['UDDD','DDDU','DUDD','DDUD'],2:['UDDU','UUDD','DDUU','UDUD','DUDU','DUUD'],3:['UUDU','UDUU','UUUD','DUUU']};
export function flowPlan(inCount,outCount,current,currentGates=null){
  // Strategy 4: share of arrivals in the last five minutes sets two independent splits — the number
  // of up escalators (1-3 of four) and the number of entry gates (1-4 of five). Five gates do not
  // map onto four escalators, so a gate never "follows" an escalator: the entry block is always the
  // right-hand block, which is also how the fixed layout is defined. Hysteresis avoids flapping at
  // bucket boundaries; tiny samples (e.g. after the peak) never trigger a change.
  const total=inCount+outCount,now=current.filter(m=>m==='U').length;if(total<FLOW_MIN_SAMPLE)return null;
  const share=inCount/total,want=Math.min(3,Math.max(1,Math.round(share*4)));
  const keep=want===now||Math.abs(share*4-now)<=FLOW_HYSTERESIS,diff=p=>p.filter((m,i)=>m!==current[i]).length;
  const escalators=keep?[...current]:PATTERNS[want].map(p=>[...p]).sort((a,b)=>diff(a)-diff(b))[0];
  const wantIn=Math.min(GATE_COUNT-1,Math.max(1,Math.round(share*GATE_COUNT)));
  const nowIn=currentGates?currentGates.filter(m=>m==='I').length:0;
  const keepGates=Boolean(currentGates)&&!currentGates.includes('B')&&
    (wantIn===nowIn||Math.abs(share*GATE_COUNT-nowIn)<=FLOW_HYSTERESIS);
  const gates=keepGates?[...currentGates]:Array.from({length:GATE_COUNT},(_,i)=>i>=GATE_COUNT-wantIn?'I':'O');
  const escChanged=Boolean(diff(escalators)),gateChanged=!currentGates||gates.some((m,i)=>m!==currentGates[i]);
  if(!escChanged&&!gateChanged)return null;
  return {share,up:keep?now:want,gatesIn:keepGates?nowIn:wantIn,escalators,gates};
}
export class Simulation {
  constructor(overrides={},events=null){
    this.c=config(overrides);this.rng=random(this.c.seed+713);this.events=events||arrivals(this.c);
    this.t=0;this.idx=0;this.agents=[];this.external=[];this.done=[];this.history=[];this.decisions=[];this.eventLog=[];
    this.nextId=0;this.occupancy=new Map();this.fields=new Map();this.lastControl=-1000;this.switches=0;this.maxBuffer=0;
    this.maxQueues={in:0,out:0};this.totalWaiting=0;this.nextSample=0;this.density=new Map();
    this.gates=this.c.gates.map((mode,i)=>({i,mode,pending:null,occupied:null,until:0,lastDir:null,lastRelease:-100,lastChange:-1000,count:0}));
    this.escalators=this.c.escalators.map((mode,i)=>({i,mode,pending:null,until:0,riders:[],lastChange:-1000,count:0}));
    this.byId=new Map();this.gateAtX=new Map(this.c.gateXs.map((x,i)=>[x,i]));this.escAtX=new Map(this.c.escalatorXs.map((x,i)=>[x,i]));
    // Strategy 1 (baseline): five bidirectional gates; escalators keep the original
    // outer-up / inner-down split. Strategies 2/3/4 start from the fixed split (left two gates exit,
    // right three enter; left pair down, right pair up) and may only change directions afterwards.
    if(this.c.policy==='baseline'){this.gates.forEach(g=>g.mode='B');FIXED_SPLIT.forEach((m,i)=>this.escalators[i].mode=m);}
    if(this.c.policy!=='baseline'){FIXED_GATES.forEach((m,i)=>this.gates[i].mode=m);FIXED_ESCALATORS.forEach((m,i)=>this.escalators[i].mode=m);}
  }
  cellOK(l,x,z){const c=this.c;
    if(l===1)return x>=c.upperMinX&&x<c.upperMaxX&&z>=c.upperZ&&z<c.upperZ+c.upperDepth;
    // L-shaped public hall: the right wing joins only the pre-gate side.
    if(x>=-c.lobbyExtensionWidth&&x<c.groundWidth&&z>=-c.lobbyApproachDepth&&z<0)return true;
    if(x<0||x>=c.groundWidth||z<0||z>=c.groundDepth||z===c.gateRow)return false;
    return true;
  }
  free(l,x,z){return this.cellOK(l,x,z)&&!this.occupancy.has(key(l,x,z));}
  // Device mouths are kept clear: only a person who will use that gate/escalator may step
  // onto its waiting cell, and nobody may stand on an escalator's alighting cell.
  mayEnter(p,l,x,z){const c=this.c;
    if(l===0&&(z===c.gateRow-1||z===c.gateRow+1)&&this.gateAtX.has(x)){const dir=z<c.gateRow?'in':'out';return p.dir===dir&&p.stage==='toGate'&&this.gateAllowed(this.gates[this.gateAtX.get(x)],dir);}
    if(l===0&&z===c.stairStartZ-1&&this.escAtX.has(x)){const e=this.escalators[this.escAtX.get(x)];return p.dir==='in'&&p.stage==='toEsc'&&!e.pending&&e.mode==='U';}
    if(l===1&&z===c.upperZ&&this.escAtX.has(x)){const e=this.escalators[this.escAtX.get(x)];return p.dir==='out'&&p.stage==='toEsc'&&!e.pending&&e.mode==='D';}
    return true;
  }
  enterable(p,l,x,z){return this.free(l,x,z)&&this.mayEnter(p,l,x,z);}
  put(p,l,x,z){
    if(p.place==='floor'||p.place==='gate')this.occupancy.delete(key(p.level,p.x,p.z));
    p.prevPos=this.position(p);p.level=l;p.x=x;p.z=z;p.place='floor';p.movedAt=this.t;
    this.occupancy.set(key(l,x,z),p.id);
  }
  position(p){const c=this.c;
    if(p.place==='escalator'){
      const e=this.escalators[p.esc],r=p.progress/this.escalatorLength(),f=e.mode==='U'?r:1-r;
      return {x:(c.escalatorXs[p.esc]+.5)*CELL,y:c.rise*f,z:(c.stairStartZ-.5)*CELL+f*(c.upperZ-c.stairStartZ+1)*CELL};
    }
    return {x:(p.x+.5)*CELL,y:p.level===1?c.rise:0,z:(p.z+.5)*CELL};
  }
  escalatorLength(){return Math.hypot((this.c.upperZ-this.c.stairStartZ+1)*CELL,this.c.rise);}
  bufferCount(){return this.agents.filter(p=>p.dir==='in'&&p.place==='floor'&&p.stage==='toEsc').length;}
  // Outbound people between the down escalators and the gates (incl. riders already descending).
  outBufferCount(){return this.agents.filter(p=>p.dir==='out'&&(p.place==='escalator'||(p.place==='floor'&&p.level===0&&p.z>this.c.gateRow&&p.stage==='toGate'))).length;}
  inboundInGates(except=null){return this.gates.filter(g=>g.i!==except&&g.occupied!==null&&this.byId.get(g.occupied)?.dir==='in').length;}
  zoneCells(){if(!this._zones){let lower=0,upper=0;const c=this.c;
    for(let x=-c.lobbyExtensionWidth;x<c.groundWidth;x++)for(let z=-c.lobbyApproachDepth;z<c.gateRow;z++)if(this.cellOK(0,x,z))lower++;
    for(let x=c.upperMinX;x<c.upperMaxX;x++)for(let z=c.upperZ;z<c.upperZ+c.upperDepth;z++)if(this.cellOK(1,x,z))upper++;
    this._zones={lower,upper};}return this._zones;}
  field(level,tx,tz){const id=key(level,tx,tz);if(this.fields.has(id))return this.fields.get(id);
    const dist=new Map([[`${tx},${tz}`,0]]),q=[[tx,tz]];
    for(let head=0;head<q.length;head++){let [x,z]=q[head],n=dist.get(`${x},${z}`)+1;
      for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){const nx=x+dx,nz=z+dz,k=`${nx},${nz}`;
        if(this.cellOK(level,nx,nz)&&!dist.has(k)){dist.set(k,n);q.push([nx,nz]);}}
    }this.fields.set(id,dist);return dist;
  }
  gateAllowed(g,dir){return !g.pending&&(g.mode==='B'||g.mode===(dir==='in'?'I':'O'));}
  chooseGate(p){let best=null,cost=Infinity;for(const g of this.gates){if(!this.gateAllowed(g,p.dir))continue;
    const q=this.agents.filter(a=>a.gate===g.i&&(a.stage==='toGate'||a.place==='gate')).length;
    const d=Math.abs(p.x-this.c.gateXs[g.i])+Math.abs(p.z-this.c.gateRow);
    const n=d*CELL/this.c.walkSpeed+q*this.c.service+(g.occupied!==null?this.c.service:0);
    if(n<cost){cost=n;best=g.i;}}return best;
  }
  chooseEsc(p){let best=null,cost=Infinity;for(const e of this.escalators){if(e.pending||e.mode!==(p.dir==='in'?'U':'D'))continue;
    const q=this.agents.filter(a=>a.esc===e.i&&a.stage==='toEsc').length;
    const targetZ=p.dir==='in'?this.c.stairStartZ-1:this.c.upperZ;
    const n=(Math.abs(p.x-this.c.escalatorXs[e.i])+Math.abs(p.z-targetZ))*CELL/this.c.walkSpeed+q*.7/this.c.escalatorSpeed;
    if(n<cost){cost=n;best=e.i;}}return best;
  }
  targets(p){const c=this.c;
    if(p.stage==='toGate'){
      // Whoever reaches the mouth of an open gate uses it instead of pushing on to another one.
      const here=this.gateAtX.get(p.x);if(p.level===0&&here!==undefined&&p.z===c.gateRow+(p.dir==='in'?-1:1)&&this.gateAllowed(this.gates[here],p.dir))p.gate=here;
      if(p.gate===null||!this.gateAllowed(this.gates[p.gate],p.dir))p.gate=this.chooseGate(p);
      return p.gate===null?null:[0,c.gateXs[p.gate],c.gateRow+(p.dir==='in'?-1:1)];
    }
    if(p.stage==='toEsc'){
      const here=this.escAtX.get(p.x),mode=p.dir==='in'?'U':'D';
      if(here!==undefined&&p.level===(p.dir==='in'?0:1)&&p.z===(p.dir==='in'?c.stairStartZ-1:c.upperZ)&&!this.escalators[here].pending&&this.escalators[here].mode===mode)p.esc=here;
      if(p.esc===null||this.escalators[p.esc].pending||this.escalators[p.esc].mode!==(p.dir==='in'?'U':'D'))p.esc=this.chooseEsc(p);
      return p.esc===null?null:[p.dir==='in'?0:1,c.escalatorXs[p.esc],p.dir==='in'?c.stairStartZ-1:c.upperZ];
    }
    return null;
  }
  requestGates(modes,source='manual'){
    if(modes.length!==GATE_COUNT||!modes.every(v=>['I','O','B'].includes(v))||!modes.some(v=>v!=='O')||!modes.some(v=>v!=='I'))return false;
    if(this.gates.every((g,i)=>g.mode===modes[i]&&!g.pending))return false;
    this.desiredGates=[...modes];this.stageGates();
    this.decisions.push({time:this.t,type:'gate',source,modes:[...modes]});this.eventLog.push(`${Math.round(this.t)}s · 闸机目标 ${modes.join('/')}，分阶段清空切换`);return true;
  }
  stageGates(){
    const modes=this.desiredGates;if(!modes)return;
    // Convert the rarer target direction first. Keep requests pending until all
    // can complete without temporarily removing either direction's last lane.
    const order=[...this.gates].sort((a,b)=>modes.filter(v=>v===modes[a.i]).length-modes.filter(v=>v===modes[b.i]).length);
    for(const g of order){if(g.mode===modes[g.i]||g.pending||this.t-g.lastChange<this.c.minHold)continue;
      if(['in','out'].every(d=>this.gates.some(h=>h.i!==g.i&&this.gateAllowed(h,d)))){g.pending=modes[g.i];if(g.occupied===null)g.until=Infinity;}
    }
    if(this.gates.every((g,i)=>g.mode===modes[i]&&!g.pending))this.desiredGates=null;
  }
  requestEscalators(modes,source='manual'){
    if(modes.length!==ESC_COUNT||!modes.every(v=>['U','D'].includes(v))||!modes.includes('U')||!modes.includes('D'))return false;
    for(const dir of ['U','D'])if(!this.escalators.some((e,i)=>!e.pending&&e.mode===dir&&modes[i]===dir))return false;
    let changed=false;this.escalators.forEach((e,i)=>{if(e.mode!==modes[i]&&!e.pending&&this.t-e.lastChange>=this.c.minHold){e.pending=modes[i];e.until=Infinity;changed=true;}});
    if(changed){this.decisions.push({time:this.t,type:'escalator',source,modes:[...modes]});this.eventLog.push(`${Math.round(this.t)}s · 扶梯停止接客，清空后切换`);}return changed;
  }
  windowCounts(seconds=FLOW_WINDOW){const n={in:0,out:0};for(let i=this.idx-1;i>=0&&this.events[i].at>=this.t-seconds;i--)n[this.events[i].dir]++;return n;}
  control(){
    // Strategy 4: same information and cadence as Jev (last 300 s of arrivals, every 30 s after a
    // 300 s warm-up). Transparent rule, not a trained model.
    if(this.c.policy!=='adaptive'||this.t<FLOW_WINDOW||this.t-this.lastControl<FLOW_INTERVAL)return;
    this.lastControl=this.t;const n=this.windowCounts(),current=this.escalators.map(e=>e.pending??e.mode);
    const plan=flowPlan(n.in,n.out,current,this.desiredGates??this.gates.map(g=>g.pending??g.mode));if(!plan)return;
    const escOK=this.requestEscalators(plan.escalators,'flow-window-rule');
    if(escOK||this.escalators.every((e,i)=>(e.pending??e.mode)===plan.escalators[i]))this.requestGates(plan.gates,'flow-window-rule');
    this.eventLog.push(`${Math.round(this.t)}s · 前5分钟 进${n.in}/出${n.out}（进占${Math.round(plan.share*100)}%）→ ${plan.up} 部上行${escOK?'':'（等待保持时间/清空）'}`);
  }
  spawn(){
    while(this.idx<this.events.length&&this.events[this.idx].at<=this.t){this.external.push({...this.events[this.idx++]});}
    const blocked=new Set(),c=this.c,zones=this.zoneCells();
    // Arrivals step onto a platform only while it is below platformFill occupancy; the rest queue
    // outside the modelled area (still counted as backlog). An exclusion grid cannot compress a
    // crowd, so letting a platform fill to 100% would create artificial permanent gridlock.
    const room={in:Math.floor(zones.lower*c.platformFill)-this.agents.filter(p=>p.place==='floor'&&p.level===0&&p.z<c.gateRow).length,
      out:Math.floor(zones.upper*c.platformFill)-this.agents.filter(p=>p.place==='floor'&&p.level===1).length};
    for(let n=0;n<this.external.length;){const ev=this.external[n];
      if(blocked.has(ev.dir)){n++;continue;}let spots=[];
      if(room[ev.dir]<=0){blocked.add(ev.dir);if(blocked.size===2)break;n++;continue;}
      if(ev.dir==='in'){
        if(c.lobbyExtensionWidth){const x=-c.lobbyExtensionWidth;for(let z=-c.lobbyApproachDepth;z<0;z++)if(this.free(0,x,z))spots.push([0,x,z]);}
        else for(let x=2;x<c.groundWidth-2;x++)if(this.free(0,x,-c.lobbyApproachDepth))spots.push([0,x,-c.lobbyApproachDepth]);
      }
      else for(let x=c.upperMinX+1;x<c.upperMaxX-1;x++)if(this.free(1,x,c.upperZ+c.upperDepth-1))spots.push([1,x,c.upperZ+c.upperDepth-1]);
      if(!spots.length){blocked.add(ev.dir);if(blocked.size===2)break;n++;continue;}
      const [level,x,z]=spots[Math.floor(ev.u*spots.length)%spots.length];
      const p={id:ev.id,born:ev.at,dir:ev.dir,level,x,z,place:'new',stage:ev.dir==='in'?'toGate':'toEsc',gate:null,esc:null,
        speed:c.walkSpeed*ev.speed,budget:0,wait:Math.max(0,this.t-ev.at),stalled:0,movedAt:this.t};
      this.put(p,level,x,z);p.prevPos=this.position(p);this.agents.push(p);this.byId.set(p.id,p);this.external.splice(n,1);room[ev.dir]--;
    }
  }
  finish(p){this.occupancy.delete(key(p.level,p.x,p.z));this.byId.delete(p.id);p.place='done';this.done.push({id:p.id,dir:p.dir,born:p.born,finished:this.t,journey:this.t-p.born,wait:p.wait});}
  serviceGates(){const c=this.c;for(const g of this.gates){
    if(g.occupied!==null){const p=this.byId.get(g.occupied);p.wait+=DT;
      if(this.t>=g.until){const z=c.gateRow+(p.dir==='in'?1:-1),x=c.gateXs[g.i],bufferOK=p.dir!=='in'||this.bufferCount()<c.bufferCapacity;
        const q=this.byId.get(this.occupancy.get(key(0,x,z)));
        const release=()=>{if(p.dir==='out')this.finish(p);else {this.put(p,0,x,z);p.stage='toEsc';p.stalled=0;}
          g.occupied=null;g.lastDir=p.dir;g.lastRelease=this.t;g.count++;g.until=g.pending?Infinity:0;};
        // System boundary: outbound trips end on passing the gate into the public hall; inbound trips
        // end at the 4/F landing. The modelled section is gate -> escalator, where control acts.
        if(p.dir==='out'||(!q&&bufferOK))release();
        // Bidirectional gate: the person waiting on the far side steps aside as the crossing person
        // exits, then enters the gate after the reversal clearance (no deadlock at the gate mouth).
        else if(q&&q.dir!==p.dir&&q.stage==='toGate'&&q.gate===g.i&&!g.pending&&this.gateAllowed(g,q.dir)&&bufferOK&&
          (q.dir!=='in'||this.bufferCount()+this.inboundInGates(g.i)<c.bufferCapacity)){
          this.occupancy.delete(key(0,x,z));release();
          q.prevPos=this.position(q);q.x=x;q.z=c.gateRow;q.place='gate';q.movedAt=this.t;this.occupancy.set(key(0,x,c.gateRow),q.id);
          g.occupied=q.id;g.until=this.t+c.clearance+c.service;q.stalled=0;q.budget=0;
        }}
    }
    if(g.pending&&g.occupied===null){if(g.until===Infinity)g.until=this.t+c.gateSwitch;
      if(this.t>=g.until){g.mode=g.pending;g.pending=null;g.lastChange=this.t;g.lastDir=null;this.switches++;}}
  }}
  serviceEscalators(){const c=this.c,len=this.escalatorLength();for(const e of this.escalators){
    e.riders.sort((a,b)=>b.progress-a.progress);let ahead=len+.7;
    for(const p of [...e.riders]){
      p.prevPos=this.position(p);const target=Math.min(len,p.progress+c.escalatorSpeed*DT,ahead-.7);
      if(target-p.progress<1e-6)p.wait+=DT;p.progress=Math.max(p.progress,target);ahead=p.progress;
      if(p.progress>=len-1e-8){const l=e.mode==='U'?1:0,x=c.escalatorXs[e.i],z=e.mode==='U'?c.upperZ:c.stairStartZ-1;
        // Inbound trips end on reaching 4/F: from the landing people disperse into the building, so
        // they never compete with the down-escalator queue for the landing cell.
        if(p.dir==='in'){e.riders.splice(e.riders.indexOf(p),1);e.count++;p.level=1;p.x=x;p.z=z;this.byId.delete(p.id);p.place='done';
          this.done.push({id:p.id,dir:p.dir,born:p.born,finished:this.t,journey:this.t-p.born,wait:p.wait});continue;}
        if(this.free(l,x,z)){this.put(p,l,x,z);p.stage='toGate';p.stalled=0;p.budget=0;e.riders.splice(e.riders.indexOf(p),1);e.count++;}}
    }
    if(e.pending&&!e.riders.length){if(e.until===Infinity)e.until=this.t+c.escalatorSwitch;
      if(this.t>=e.until){e.mode=e.pending;e.pending=null;e.lastChange=this.t;this.switches++;}}
  }}
  atTarget(p){const c=this.c;
    if(p.stage==='toGate'){
      const g=this.gates[p.gate];
      if(this.gateAllowed(g,p.dir)&&g.occupied===null&&this.t-g.lastRelease>=(g.lastDir&&g.lastDir!==p.dir?c.clearance:0)&&
        (p.dir!=='in'||this.bufferCount()+this.inboundInGates()<c.bufferCapacity)){
        this.occupancy.delete(key(p.level,p.x,p.z));p.prevPos=this.position(p);p.x=c.gateXs[g.i];p.z=c.gateRow;p.place='gate';p.movedAt=this.t;
        this.occupancy.set(key(0,p.x,p.z),p.id);g.occupied=p.id;g.until=this.t+c.service;p.stalled=0;p.budget=0;return true;
      }
    }else if(p.stage==='toEsc'){
      const e=this.escalators[p.esc];
      if(!e.pending&&(!e.riders.length||Math.min(...e.riders.map(a=>a.progress))>=.7)&&(p.dir!=='out'||this.outBufferCount()<this.c.bufferCapacity)){
        this.occupancy.delete(key(p.level,p.x,p.z));p.prevPos=this.position(p);p.place='escalator';p.progress=0;e.riders.push(p);p.stalled=0;return true;
      }
    }return false;
  }
  move(){const c=this.c;let list=this.agents.filter(p=>p.place==='floor');
    // Random sequential exclusion update: no swaps, one pedestrian per 0.5m cell.
    for(let i=list.length-1;i>0;i--){let j=Math.floor(this.rng()*(i+1));[list[i],list[j]]=[list[j],list[i]];}
    for(const p of list){let goal=this.targets(p);if(!goal){p.wait+=DT;p.stalled+=DT;continue;}
      const [level,tx,tz]=goal;
      if(p.x===tx&&p.z===tz){if(!this.atTarget(p)){p.wait+=DT;p.stalled+=DT;}continue;}
      p.budget=Math.min(CELL,p.budget+p.speed*DT);if(p.budget<CELL)continue;
      const field=this.field(level,tx,tz),cur=field.get(`${p.x},${p.z}`)??Infinity;let choices=[];
      for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){let x=p.x+dx,z=p.z+dz;
        if(!this.enterable(p,level,x,z))continue;let d=field.get(`${x},${z}`)??Infinity;
        // Limited sidestep/backstep prevents head-on deadlocks without teleportation.
        if(d<cur||(p.stalled>1.5&&d<=cur+1))choices.push({x,z,d,cost:d+this.rng()*.45+((x===p.lastX&&z===p.lastZ)?1.2:0)});
      }
      if(choices.length){choices.sort((a,b)=>a.cost-b.cost);p.lastX=p.x;p.lastZ=p.z;this.put(p,level,choices[0].x,choices[0].z);p.budget=0;p.stalled=0;}
      else if(!this.exchange(p,level,field,cur)){p.wait+=DT;p.stalled+=DT;}
    }
  }
  // Counter-flow passing: a blocked person may swap cells with an opposite-direction neighbour
  // when the swap brings p closer and does not set the neighbour back. Neighbours already
  // queued at their own device mouth are never displaced. Strict/weak progress rules out
  // immediate swap-back oscillation.
  exchange(p,level,field,cur){
    if(p.stalled<0.5)return false;
    for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){const x=p.x+dx,z=p.z+dz;
      if(!((field.get(`${x},${z}`)??Infinity)<cur))continue;
      const q=this.byId.get(this.occupancy.get(key(level,x,z)));if(!q||q.place!=='floor'||q.dir===p.dir)continue;
      if(!this.mayEnter(p,level,x,z)||!this.mayEnter(q,level,p.x,p.z))continue;
      const goal=this.targets(q);if(!goal||goal[0]!==level||(q.x===goal[1]&&q.z===goal[2]))continue;
      const qf=this.field(...goal);if(!((qf.get(`${p.x},${p.z}`)??Infinity)<=(qf.get(`${q.x},${q.z}`)??Infinity)))continue;
      const px=p.x,pz=p.z;p.prevPos=this.position(p);q.prevPos=this.position(q);
      p.lastX=px;p.lastZ=pz;p.x=x;p.z=z;q.x=px;q.z=pz;p.movedAt=q.movedAt=this.t;
      this.occupancy.set(key(level,x,z),p.id);this.occupancy.set(key(level,px,pz),q.id);
      p.budget=0;q.budget=0;p.stalled=0;q.stalled=0;this.exchanges=(this.exchanges||0)+1;return true;
    }return false;
  }
  observe(){const waiting=this.agents.filter(p=>p.stalled>1||p.place==='gate'),extIn=this.external.filter(p=>p.dir==='in').length;
    let recentStart=this.idx;while(recentStart>0&&this.events[recentStart-1].at>=this.t-60)recentStart--;
    const recent=this.events.slice(recentStart,this.idx);
    return {time:this.t,queueIn:waiting.filter(p=>p.dir==='in').length+extIn,queueOut:waiting.filter(p=>p.dir==='out').length+this.external.length-extIn,
      recentIn:recent.filter(p=>p.dir==='in').length,recentOut:recent.filter(p=>p.dir==='out').length,buffer:this.bufferCount(),
      gateModes:this.gates.map(g=>g.mode),gatePending:this.gates.map(g=>g.pending),escalatorModes:this.escalators.map(e=>e.mode),
      active:this.agents.length,external:this.external.length,completed:this.done.length};
  }
  metrics(){const inDone=this.done.filter(p=>p.dir==='in'),outDone=this.done.filter(p=>p.dir==='out');
    const avg=a=>a.length?a.reduce((s,p)=>s+p,0)/a.length:0;
    return {...this.observe(),demand:this.idx,planned:this.events.length,completeIn:inDone.length,completeOut:outDone.length,
      meanWait:avg(this.done.map(p=>p.wait)),p95Wait:quantile(this.done.map(p=>p.wait),.95),meanJourney:avg(this.done.map(p=>p.journey)),
      meanWaitIn:avg(inDone.map(p=>p.wait)),meanWaitOut:avg(outDone.map(p=>p.wait)),totalWaiting:this.totalWaiting,
      maxBuffer:this.maxBuffer,maxQueueIn:this.maxQueues.in,maxQueueOut:this.maxQueues.out,switches:this.switches,
      completionRate:this.idx?this.done.length/this.idx:0,unfinished:this.agents.length+this.external.length};
  }
  step(){if(this.t>=this.c.duration)return false;
    this.spawn();this.control();this.stageGates();this.serviceEscalators();this.serviceGates();this.move();this.agents=this.agents.filter(p=>p.place!=='done');
    const o=this.observe();this.maxBuffer=Math.max(this.maxBuffer,o.buffer);this.maxQueues.in=Math.max(this.maxQueues.in,o.queueIn);this.maxQueues.out=Math.max(this.maxQueues.out,o.queueOut);
    this.totalWaiting=this.done.reduce((a,p)=>a+p.wait,0)+this.agents.reduce((a,p)=>a+p.wait,0)+this.external.reduce((a,p)=>a+this.t-p.at,0);
    if(this.t>=this.nextSample){this.history.push(this.metrics());for(const p of this.agents){if(p.place==='floor'){const k=key(p.level,p.x,p.z);this.density.set(k,(this.density.get(k)||0)+1);}}this.nextSample+=5;}
    this.t=Math.min(this.c.duration,this.t+DT);if(this.t>=this.c.duration)this.spawn();return true;
  }
  run(){while(this.step());return this.metrics();}
  export(){return {version:VERSION,source:this.c.demandProvenance||'Synthetic demand; assumed editable geometry; not field-calibrated',config:this.c,metrics:this.metrics(),decisions:this.decisions,history:this.history,completed:this.done,arrivals:this.events};}
  check(){
    const set=new Set();for(const p of this.agents){if(['floor','gate'].includes(p.place)){let k=key(p.level,p.x,p.z);if(set.has(k))throw Error('Occupancy collision '+k);set.add(k);
      if(p.place==='floor'&&!this.cellOK(p.level,p.x,p.z))throw Error('Agent outside walkable geometry');}}
    if(this.idx!==this.done.length+this.agents.length+this.external.length)throw Error('Population conservation failed');
    if(set.size!==this.occupancy.size)throw Error('Occupancy index mismatch');
    for(const e of this.escalators){const a=e.riders.map(p=>p.progress).sort((a,b)=>a-b);for(let i=1;i<a.length;i++)if(a[i]-a[i-1]<.69999)throw Error('Escalator spacing violation');}
    return true;
  }
}
export function parseSchedule(csv){
  const lines=csv.trim().split(/\r?\n/).filter(l=>l.trim()&&!l.startsWith('#'));
  if(lines.shift()?.replace(/\s/g,'')!=='minute,in_per_min,out_per_min')throw Error('CSV 表头应为 minute,in_per_min,out_per_min');
  const a=lines.map(l=>l.split(',').map(v=>Number(v.trim())));
  if(!a.length||a.some(r=>r.length!==3||r.some(v=>!Number.isFinite(v)||v<0)||r[1]>600||r[2]>600)||a[0][0]!==0||a.some((r,i)=>i&&r[0]<=a[i-1][0]))throw Error('时间必须从0递增，流量须为0–600人/分钟');
  return a;
}
