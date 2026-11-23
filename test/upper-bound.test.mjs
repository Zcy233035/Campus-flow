import test from 'node:test';
import assert from 'node:assert/strict';
import {ceilThousand,upperBoundDemand,triangleCDF} from '../src/upper-bound.mjs';
import {config,arrivals,Simulation} from '../src/engine.mjs';
test('coarse counts round upward without inventing precision',()=>{
 assert.equal(ceilThousand(28463),29000);assert.equal(ceilThousand(1000),1000);assert.equal(ceilThousand(0),0);
 assert.throws(()=>ceilThousand(NaN));assert.throws(()=>ceilThousand(-1));
});
test('fixed arrival totals remain exact and comparable across policies and seeds',()=>{
 const r=upperBoundDemand({inbound:2100,outbound:600,minutes:60});
 for(const seed of [1,2340,42]){
  const c=config({duration:3600,seed,schedule:r.schedule,fixedArrivals:r.fixedArrivals,demandProvenance:r});
  const a=arrivals(c);assert.equal(a.filter(p=>p.dir==='in').length,3000);assert.equal(a.filter(p=>p.dir==='out').length,1000);
  assert.ok(a.every(p=>p.at>=0&&p.at<3600));assert.deepEqual(a,arrivals({...c,policy:'adaptive'}));
  assert.equal(new Simulation(c).export().config.demandProvenance.kind,'coarse-upper-bound');
 }
});
test('extending simulation adds no arrivals; shorter windows retain only arrivals in range',()=>{
 const r=upperBoundDemand({inbound:1000,outbound:0,minutes:10});
 const c=config({duration:600,schedule:r.schedule,fixedArrivals:r.fixedArrivals});
 assert.deepEqual(arrivals(c),arrivals({...c,duration:1200}));
 assert.deepEqual(arrivals({...c,duration:300}),arrivals(c).filter(p=>p.at<300));
});
test('overload and malformed demand are rejected',()=>{
 assert.throws(()=>upperBoundDemand({inbound:73000,outbound:0,minutes:30}));
 assert.throws(()=>upperBoundDemand({inbound:1000,outbound:0,minutes:0}));
 assert.throws(()=>config({fixedArrivals:{in:-1,out:0,minutes:60}}));
});

test('20 minute peak concentrates around 09:00, with exact totals and zero new arrivals after 09:10',()=>{
 const r=upperBoundDemand({inbound:29000,outbound:1000});
 assert.equal(r.options.windowStart,'08:50');assert.equal(r.options.peakTime,'09:00');assert.equal(r.options.windowEnd,'09:10');assert.equal(r.options.minutes,40);
 assert.equal(triangleCDF(15,20)-triangleCDF(5,20),.75);
 assert.ok(Math.abs(r.schedule.reduce((n,s)=>n+s[1],0)-29000)<1e-8);
 assert.deepEqual(r.schedule.at(-1),[20,0,0]);
 const c=config({duration:2400,schedule:r.schedule,fixedArrivals:r.fixedArrivals});const events=arrivals(c);
 assert.equal(events.length,30000);assert.ok(events.every(e=>e.at<1200));
 const central=events.filter(e=>e.at>=300&&e.at<900).length/events.length;assert.ok(central>.72&&central<.78);
 assert.throws(()=>config({schedule:r.schedule}));
 assert.throws(()=>upperBoundDemand({inbound:1000,outbound:0,minutes:120,clearanceMinutes:20}));
});
