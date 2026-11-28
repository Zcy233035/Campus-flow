import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation} from '../src/engine.mjs';
import {observationWindow,candidatePlans,decisionRequest,decodeDecision,applyDecision,JevController} from '../src/jev-control.mjs';
const ready=()=>{const s=new Simulation({policy:'jev',duration:600,scale:0});while(s.t<300)s.step();return s;};
const response=(state,choices={gates:'IN2',escalators:'UP1'},confidence=.9)=>({model:'test-fixture-not-real-jev',answers:Object.fromEntries(Object.entries(candidatePlans(state)).map(([k,ps])=>{const choice=choices[k];return [k,{type:'choice',choice,confidence,probabilities:Object.fromEntries(Object.keys(ps).map(p=>[p,p===choice?1:0]))}];})),usage:{input_tokens:0,output_tokens:0}});
test('five-minute rolling observation excludes future arrivals and schedule',()=>{
 const s=ready();s.t=360;s.events=[{at:59,dir:'in'},{at:60,dir:'in'},{at:119,dir:'out'},{at:120,dir:'in'},{at:359,dir:'out'},{at:361,dir:'in'}];s.idx=5;
 const state=observationWindow(s);assert.deepEqual(state.totals,{in:2,out:2});assert.deepEqual(state.bins.map(b=>[b.in,b.out]),[[1,1],[1,0],[0,0],[0,0],[0,1]]);
 const request=decisionRequest(state);assert.equal(Object.keys(request.questions).length,2);assert.equal(JSON.stringify(request).includes('fixedArrivals'),false);assert.equal(JSON.stringify(request).includes('schedule'),false);
});
test('candidate combinations preserve both paths and respect holds and pending transitions',()=>{
 const s=ready(),state=observationWindow(s),plans=candidatePlans(state);
 for(const p of Object.values(plans.gates)){assert.ok(p.some(v=>v!=='O'));assert.ok(p.some(v=>v!=='I'));}
 for(const p of Object.values(plans.escalators))for(const dir of ['U','D'])assert.ok(state.escalators.some((e,i)=>e.mode===dir&&p[i]===dir));
 assert.ok(Object.keys(plans.gates).length<=255);
 state.escalators[0].holdRemaining=20;for(const p of Object.values(candidatePlans(state).escalators))assert.equal(p[0],'D');
 state.gateTransition=true;assert.deepEqual(Object.keys(candidatePlans(state).gates),['KEEP']);
 state.escalators[1].pending='U';assert.deepEqual(Object.keys(candidatePlans(state).escalators),['KEEP']);
});
test('decoded Jev choices reach each device through existing switching constraints',()=>{
 const s=ready(),state=observationWindow(s),r=decodeDecision(response(state),state);assert.deepEqual(applyDecision(s,r,state),{gates:true,escalators:true});
 while(s.t<400){s.step();s.check();for(const d of ['in','out'])assert.ok(s.gates.some(g=>s.gateAllowed(g,d)));for(const d of ['U','D'])assert.ok(s.escalators.some(e=>!e.pending&&e.mode===d));}
 assert.deepEqual(s.gates.map(g=>g.mode),['O','O','O','I','I']);assert.deepEqual(s.escalators.map(e=>e.mode),['D','D','D','U']);
 assert.ok(s.decisions.filter(d=>d.type==='escalator').every(d=>d.source==='jev'));
});
test('low confidence keeps directions; malformed probabilities and unavailable choices are rejected',()=>{
 const s=ready(),state=observationWindow(s),low=decodeDecision(response(state,undefined,.2),state);assert.deepEqual(applyDecision(s,low,state),{gates:false,escalators:false});
 const bad=response(state);bad.answers.gates.choice='NOPE';assert.throws(()=>decodeDecision(bad,state));
 const nan=response(state);nan.answers.gates.probabilities.IN2=NaN;assert.throws(()=>decodeDecision(nan,state));
 const stale=response(state);s.step();assert.throws(()=>applyDecision(s,decodeDecision(stale,state),state));
});
test('controller warms up 300s, never uses rules on failure, and logs genuine model identity',async()=>{
 const s=new Simulation({policy:'jev',duration:600,scale:0});let calls=0;const c=new JevController(async state=>{calls++;return response(state);});
 assert.equal(c.due(s),false);while(s.t<300)s.step();assert.equal(c.due(s),true);await c.decide(s);assert.equal(calls,1);assert.equal(c.next,330);assert.equal(c.records[0].result.model,'test-fixture-not-real-jev');
 const failed=new JevController(async()=>{throw Error('missing key');});const untouched=ready();await failed.decide(untouched);assert.equal(failed.stopped,true);assert.deepEqual(untouched.gates.map(g=>g.mode),['O','O','I','I','I']);assert.equal(untouched.decisions[0].type,'jev-error');
});
test('reset discards in-flight response and its actions',async()=>{
 const s=ready();let release;const c=new JevController(state=>new Promise(resolve=>{release=()=>resolve(response(state));}));const pending=c.decide(s);assert.equal(c.pending,true);c.reset();release();await pending;assert.equal(s.decisions.length,0);assert.equal(c.records.length,0);assert.equal(c.pending,false);
});
test('local bridge exposes no secrets, rejects foreign origins, and reports missing credentials',async()=>{
 delete process.env.TYPESAFE_API_KEY;const {createServer}=await import('node:net');const probe=createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));process.env.JEV_PORT=String(port);const {server}=await import('../server.mjs');await new Promise(resolve=>server.listen(port,'127.0.0.1',resolve));
 const url=`http://127.0.0.1:${server.address().port}`;const headers={'Content-Type':'application/json',Origin:url};
 try{const st=await fetch(url+'/api/jev/status',{headers});assert.deepEqual((await st.json()).configured,false);
  assert.equal((await fetch(url+'/.env',{headers})).status,404);
  assert.equal((await fetch(url+'/api/jev/decide',{method:'POST',headers:{...headers,Origin:'https://evil.example'},body:'{}'})).status,403);
  const noKey=await fetch(url+'/api/jev/decide',{method:'POST',headers,body:'{}'});assert.equal(noKey.status,503);assert.match((await noKey.json()).error,/没有调用真实 Jev/);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
