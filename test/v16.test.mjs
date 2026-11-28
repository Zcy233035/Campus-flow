// v1.6: gridlock regressions and the four control strategies.
import test from 'node:test';
import assert from 'node:assert/strict';
import {config,arrivals,Simulation,flowPlan,FLOW_WINDOW} from '../src/engine.mjs';
import {upperBoundDemand} from '../src/upper-bound.mjs';
const peakRun=(inbound,outbound,policy='baseline',minutes=10,clearanceMinutes=10)=>{
 const r=upperBoundDemand({inbound,outbound,minutes,clearanceMinutes});
 const c=config({duration:(minutes+clearanceMinutes)*60,schedule:r.schedule,fixedArrivals:r.fixedArrivals,policy});
 const s=new Simulation(c,arrivals(c));while(s.step())if(Math.round(s.t*4)%240===0)s.check();s.check();return s;
};
test('throughput no longer collapses as demand grows (v1.5 dropped from 1000 to 235 completions)',()=>{
 const done=[1000,3000,6000].map(n=>peakRun(n,0).done.length);
 assert.equal(done[0],1000);for(let i=1;i<done.length;i++)assert.ok(done[i]>=done[i-1]*0.97,`completions ${done}`);
 assert.ok(done[2]>1300,`saturated throughput too low: ${done}`);
});
test('moderate two-way demand fully clears under every fixed and rule strategy',()=>{
 for(const policy of ['baseline','balanced','adaptive']){const s=peakRun(1000,1000,policy);assert.equal(s.done.length,2000,policy);assert.equal(s.metrics().unfinished,0,policy);}
});
test('heavy counter-flow keeps moving until the end of the run (no permanent gridlock)',()=>{
 const s=peakRun(3000,3000,'baseline');const tail=s.history.filter(h=>h.time>=s.c.duration-300);
 assert.ok(tail.at(-1).completed>tail[0].completed,'no completions in the last five minutes');
});
test('strategy 1 keeps five bidirectional gates; 2/3/4 all start from the fixed split',()=>{
 const a=new Simulation({policy:'baseline',gates:['I','O','I','O','I'],duration:60,scale:0});assert.deepEqual(a.gates.map(g=>g.mode),['B','B','B','B','B']);assert.deepEqual(a.escalators.map(e=>e.mode),['U','D','D','U']);
 for(const policy of ['balanced','jev','adaptive']){const b=new Simulation({policy,duration:60,scale:0});
  assert.deepEqual(b.gates.map(g=>g.mode),['O','O','I','I','I'],policy);assert.deepEqual(b.escalators.map(e=>e.mode),['D','D','U','U'],policy);}
});
test('strategy 4 plan: the window share sets up-escalators and entry gates independently',()=>{
 assert.equal(flowPlan(5,5,['U','D','D','U']),null,'too few arrivals');
 const heavy=flowPlan(970,30,['U','D','D','U'],['B','B','B','B','B']);assert.equal(heavy.up,3);assert.equal(heavy.gatesIn,4);
 assert.deepEqual(heavy.escalators,['U','U','D','U']);assert.deepEqual(heavy.gates,['O','I','I','I','I']);
 const split=flowPlan(420,580,['U','D','D','U'],['O','O','I','I','I']);
 assert.deepEqual(split.escalators,['U','D','D','U'],'escalators keep 2 up');assert.deepEqual(split.gates,['O','O','O','I','I'],'gates move without any escalator');
 assert.equal(flowPlan(600,400,['U','D','D','U'],['O','O','I','I','I']),null,'hysteresis keeps 2 up and 3 entry gates');
 assert.equal(flowPlan(100,900,['U','D','D','U'],['O','O','I','I','I']).up,1);
});
test('strategy 4 waits for 300 s of history and only counts past arrivals',()=>{
 const events=Array.from({length:400},(_,i)=>({id:i,at:i<200?10+i:FLOW_WINDOW+5+i,dir:'in',u:.5,speed:1}));
 const s=new Simulation({policy:'adaptive',duration:700},events);
 while(s.t<FLOW_WINDOW){s.step();assert.equal(s.decisions.length,0);}
 assert.equal(s.windowCounts().in,200,'future arrivals must not be visible');
 while(s.t<FLOW_WINDOW+1)s.step();assert.ok(s.decisions.some(d=>d.source==='flow-window-rule'));
});
