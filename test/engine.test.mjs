import test from 'node:test';import assert from 'node:assert/strict';
import {Simulation,config,arrivals,parseSchedule,DT,GATE_COUNT,ESC_COUNT} from '../src/engine.mjs';
const runChecked=c=>{const s=new Simulation(c);while(s.step())if(Math.round(s.t/DT)%40===0)s.check();s.check();return s;};
test('identical seeds reproduce arrivals and complete trajectories',()=>{const a=runChecked({duration:180}),b=runChecked({duration:180});assert.deepEqual(a.export(),b.export());assert.notDeepEqual(arrivals(config({seed:2,duration:60})),arrivals(config({seed:3,duration:60})));});
test('zero demand has zero agents and zero waiting',()=>{const s=runChecked({duration:60,scale:0});assert.equal(s.metrics().demand,0);assert.equal(s.metrics().totalWaiting,0);});
test('morning and evening conservation, floor occupancy, escalator spacing',()=>{for(const scenario of ['morning','evening','pulse'])for(const policy of ['baseline','balanced','adaptive']){const s=runChecked({scenario,policy,duration:900});assert.ok(s.done.some(p=>p.dir==='in'));assert.ok(s.done.some(p=>p.dir==='out'));assert.equal(s.idx,s.events.length);assert.ok(s.metrics().maxBuffer<=s.c.bufferCapacity);console.log(scenario,policy,s.metrics().completed,s.metrics().unfinished);}});
test('reversal drains riders before reversing and preserves a path',()=>{const s=new Simulation({duration:300,scenario:'quiet'});while(s.t<60)s.step();assert.ok(s.escalators[1].riders.length>0);assert.equal(s.requestEscalators(['U','U','D','U']),true);assert.equal(s.escalators[1].mode,'D');while(s.t<150){s.step();s.check();}assert.equal(s.escalators[1].mode,'U');assert.equal(s.escalators[1].pending,null);assert.equal(s.requestEscalators(['U','U','U','U']),false);});
test('gates reject loss of a direction and drain safely',()=>{const s=new Simulation({duration:120});assert.equal(s.requestGates(['I','I','I','I','I']),false);assert.equal(s.requestGates(['I','I','I','I','O']),true);while(s.t<10){s.step();s.check();}s.requestGates(['I','I','I','I','O']);while(s.t<20)s.step();assert.deepEqual(s.gates.map(g=>g.mode),['I','I','I','I','O']);});
test('high demand backs up outside without destroying agents',()=>{const s=runChecked({duration:300,scale:3,scenario:'morning',bufferCapacity:10});assert.ok(s.metrics().unfinished>100);assert.ok(s.metrics().maxBuffer<=10);});
test('CSV validates time and values',()=>{assert.deepEqual(parseSchedule('minute,in_per_min,out_per_min\n0,12,5\n2,30,7'),[[0,12,5],[2,30,7]]);for(const csv of ['bad','minute,in_per_min,out_per_min\n0,-1,2','minute,in_per_min,out_per_min\n1,1,2'])assert.throws(()=>parseSchedule(csv));});
test('configuration rejects impossible geometry and values',()=>{for(const c of [{scale:NaN},{groundWidth:0},{groundDepth:10},{upperX:22},{gateRow:10.5},{service:0},{policy:'fake'},{escalators:['U','U','U','U']}])assert.throws(()=>config(c));});
test('staged changes always preserve a usable ingress and egress',()=>{const s=new Simulation({duration:150,scenario:'quiet'});s.requestGates(['I','I','I','I','O']);while(s.t<70){s.step();for(const d of ['in','out'])assert.ok(s.gates.some(g=>s.gateAllowed(g,d)));}s.requestGates(['I','O','O','O','O']);while(s.t<150){s.step();s.check();for(const d of ['in','out'])assert.ok(s.gates.some(g=>s.gateAllowed(g,d)));}assert.deepEqual(s.gates.map(g=>g.mode),['I','O','O','O','O']);});
test('external controller advances, exports transitions and terminates',async()=>{const {ControlEnvironment}=await import('../src/control-environment.mjs');const e=new ControlEnvironment({duration:60});const a=e.step({gates:['I','I','I','O']});assert.equal(a.done,false);assert.equal(a.observation.time,30);const b=e.step({});assert.equal(b.done,true);assert.ok(Number.isFinite(b.reward));assert.equal(e.transitions.length,2);});
test('geometry: five gates, four escalators, both endpoints meet walkable landings',()=>{const s=new Simulation();assert.equal(s.c.layoutVersion,5);assert.equal(s.c.gateXs.length,GATE_COUNT);assert.equal(s.c.escalatorXs.length,ESC_COUNT);assert.equal(s.gates.length,GATE_COUNT);assert.equal(s.escalators.length,ESC_COUNT);
 for(const x of s.c.gateXs){assert.ok(s.cellOK(0,x,s.c.gateRow-1));assert.ok(s.cellOK(0,x,s.c.gateRow+1));}
 for(let i=0;i<ESC_COUNT;i++){const p={place:'escalator',esc:i,progress:0},a=s.position(p);p.progress=s.escalatorLength();const b=s.position(p);assert.equal(a.x,b.x);assert.ok(Math.abs(b.z-a.z)>0);assert.equal(a.x,(s.c.escalatorXs[i]+.5)*.5);assert.ok(s.cellOK(0,s.c.escalatorXs[i],s.c.stairStartZ-1));assert.ok(s.cellOK(1,s.c.escalatorXs[i],s.c.upperZ));}
 assert.throws(()=>config({layoutVersion:1}));assert.throws(()=>config({escalatorRows:[20,24,28,32]}));assert.throws(()=>config({gateXs:[6,10,14,18]}));});
test('turning hall is connected to public side but cannot bypass gate barrier',()=>{
 const s=new Simulation({duration:60,scale:0}),c=s.c;
 assert.ok(s.cellOK(0,-1,-2));assert.ok(s.cellOK(0,-c.lobbyExtensionWidth,-2));
 assert.equal(s.cellOK(0,-c.lobbyExtensionWidth-1,-2),false);
 assert.equal(s.cellOK(0,-1,1),false);assert.ok(s.cellOK(0,0,-1));assert.ok(s.cellOK(0,0,0));
 const publicField=s.field(0,c.gateXs[0],c.gateRow-1);
 assert.ok(publicField.has(`${-c.lobbyExtensionWidth},-2`));
 for(let x=-c.lobbyExtensionWidth;x<c.groundWidth;x++)assert.equal(s.cellOK(0,x,c.gateRow),false);
 assert.equal(publicField.has(`${c.escalatorXs[0]},${c.stairStartZ-1}`),false);
 assert.equal(s.cellOK(0,-1,c.gateRow+1),false);
 assert.throws(()=>config({lobbyExtensionWidth:-1}));assert.throws(()=>config({layoutVersion:2}));
});
test('arrival starts at far end of turning hall; trips end at the gate (out) and the 4/F landing (in)',()=>{
 const s=new Simulation({duration:60},[{id:0,at:0,dir:'in',u:.5,speed:1}]);s.spawn();
 const c=s.c,p=s.agents[0];assert.equal(p.x,-c.lobbyExtensionWidth);assert.ok(p.z<0&&p.z>=-c.lobbyApproachDepth);
 const t=runChecked({duration:600,schedule:[[0,6,6],[2,0,0]]});
 assert.equal(t.done.length,t.events.length);assert.ok(t.done.some(d=>d.dir==='in')&&t.done.some(d=>d.dir==='out'));
 assert.equal(t.agents.length,0);
});

test('low-demand pedestrians complete through gates and the extended hall',()=>{
 const s=runChecked({duration:600,schedule:[[0,10,10],[2,0,0]]});
 assert.ok(s.events.length>0);assert.equal(s.done.length,s.events.length);
 assert.equal(s.gates.reduce((n,g)=>n+g.count,0),s.done.length);
});
