import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation,FIXED_GATES,FIXED_ESCALATORS} from '../src/engine.mjs';
import {observationWindow,deviceOptions,decisionRequest,decodeDecision,applyDecision,JevController,validGates,validEscalators} from '../src/jev-control.mjs';
const ready=()=>{const s=new Simulation({policy:'jev',duration:600,scale:0});while(s.t<300)s.step();return s;};
// Fixture: each asked device answers with probability 1 on the given mode (or a supplied distribution).
const response=(state,choose={},confidence=.9,dists={})=>{const q=decisionRequest(state).questions,answers={};
 for(const [id,qq] of Object.entries(q)){const opts=Object.keys(qq.criteria),cur=deviceOptions(state)[id[0]==='G'?'gates':'escalators'].find(d=>d.id===id).current;
  const probabilities=dists[id]??Object.fromEntries(opts.map(o=>[o,o===(choose[id]??cur)?1:0]));
  const choice=Object.entries(probabilities).sort((a,b)=>b[1]-a[1])[0][0];answers[id]={type:'choice',choice,confidence,probabilities};}
 return {model:'test-fixture-not-real-jev',answers,usage:{input_tokens:0,output_tokens:0}};};
test('five-minute rolling observation excludes future arrivals; one question per changeable device',()=>{
 const s=ready();assert.deepEqual(s.gates.map(g=>g.mode),FIXED_GATES);assert.deepEqual(s.escalators.map(e=>e.mode),FIXED_ESCALATORS);
 s.t=360;s.events=[{at:59,dir:'in'},{at:60,dir:'in'},{at:119,dir:'out'},{at:120,dir:'in'},{at:359,dir:'out'},{at:361,dir:'in'}];s.idx=5;
 const state=observationWindow(s);assert.deepEqual(state.totals,{in:2,out:2});assert.deepEqual(state.bins.map(b=>[b.in,b.out]),[[1,1],[1,0],[0,0],[0,0],[0,1]]);
 const request=decisionRequest(state);assert.deepEqual(Object.keys(request.questions),['G1','G2','G3','G4','G5','E1','E2','E3','E4']);
 assert.deepEqual(Object.keys(request.questions.G3.criteria),['I','O','B']);assert.deepEqual(Object.keys(request.questions.E1.criteria),['U','D']);
 assert.match(request.questions.G3.instructions,/gate G3/);assert.doesNotMatch(request.questions.G3.instructions,/prefer KEEP/i);
 assert.equal(JSON.stringify(request).includes('fixedArrivals'),false);assert.equal(JSON.stringify(request).includes('schedule'),false);
});
test('devices that are switching or holding are not asked and cannot change',()=>{
 const s=ready(),state=observationWindow(s);
 state.escalators[1].holdRemaining=20;assert.equal(decisionRequest(state).questions.E2,undefined);
 state.gateTransition=true;state.gateTargets=['O','O','I','I','I'];assert.ok(Object.keys(decisionRequest(state).questions).every(k=>k[0]==='E'));
 state.escalators[0].pending='U';const o=deviceOptions(state).escalators[0];assert.deepEqual(o.options,['U']);
});
test('per-device answers are combined into the most probable legal combination',()=>{
 const s=ready(),state=observationWindow(s),gO={O:.6,I:.3,B:.1},gO2={O:.6,I:.35,B:.05};
 // Every gate prefers exit and every escalator prefers up: illegal, so the decoder repairs it.
 const r=decodeDecision(response(state,{},.9,{G1:gO,G2:gO,G3:gO,G4:gO2,G5:gO,E1:{U:.7,D:.3},E2:{U:.8,D:.2},E3:{U:.9,D:.1},E4:{U:.9,D:.1}}),state);
 assert.ok(validGates(r.groups.gates.modes));assert.deepEqual(r.groups.gates.modes,['O','O','O','I','O']);assert.equal(r.groups.gates.repaired,true);
 assert.ok(validEscalators(r.groups.escalators.modes,state));assert.deepEqual(r.groups.escalators.modes,['D','U','U','U']);
});
test('decoded per-device directions reach each device through the switching constraints',()=>{
 const s=ready(),state=observationWindow(s),r=decodeDecision(response(state,{G1:'O',G2:'I',G3:'I',G4:'I',G5:'B',E2:'U'}),state);
 assert.deepEqual(applyDecision(s,r,state),{gates:true,escalators:true});
 while(s.t<400){s.step();s.check();for(const d of ['in','out'])assert.ok(s.gates.some(g=>s.gateAllowed(g,d)));for(const d of ['U','D'])assert.ok(s.escalators.some(e=>!e.pending&&e.mode===d));}
 assert.deepEqual(s.gates.map(g=>g.mode),['O','I','I','I','B']);assert.deepEqual(s.escalators.map(e=>e.mode),['D','U','U','U']);
 assert.ok(s.decisions.filter(d=>d.type==='escalator').every(d=>d.source==='jev'));
});
test('confidence gate (when set) keeps directions; default acts; malformed answers are rejected',()=>{
 const s=ready(),state=observationWindow(s),low=decodeDecision(response(state,{G1:'I'},.2),state,.65);assert.deepEqual(applyDecision(s,low,state),{gates:false,escalators:false});
 assert.equal(decodeDecision(response(state,{G1:'I'},.2),state).groups.gates.apply,true,'default acts on the choice');
 const bad=response(state);bad.answers.G2.choice='X';assert.throws(()=>decodeDecision(bad,state));
 const nan=response(state);nan.answers.E1.probabilities.U=NaN;assert.throws(()=>decodeDecision(nan,state));
 const missing=response(state);delete missing.answers.G5;assert.throws(()=>decodeDecision(missing,state));
 const stale=response(state);s.step();assert.throws(()=>applyDecision(s,decodeDecision(stale,state),state));
});
test('controller warms up 300 s, never uses rules on failure, skips the call when nothing can change',async()=>{
 const s=new Simulation({policy:'jev',duration:600,scale:0});let calls=0;const c=new JevController(async state=>{calls++;return response(state,{G1:'I'});});
 assert.equal(c.due(s),false);while(s.t<300)s.step();assert.equal(c.due(s),true);await c.decide(s);assert.equal(calls,1);assert.equal(c.next,330);assert.equal(c.records[0].result.model,'test-fixture-not-real-jev');
 const failed=new JevController(async()=>{throw Error('missing key');});const untouched=ready();await failed.decide(untouched);assert.equal(failed.stopped,true);assert.deepEqual(untouched.gates.map(g=>g.mode),FIXED_GATES);assert.equal(untouched.decisions[0].type,'jev-error');
 const busy=ready();busy.gates.forEach(g=>g.lastChange=busy.t);busy.escalators.forEach(e=>e.lastChange=busy.t);let n=0;const skip=new JevController(async()=>{n++;});await skip.decide(busy);assert.equal(n,0);assert.equal(skip.records[0].type,'jev-skip');
});
test('reset discards in-flight response and its actions',async()=>{
 const s=ready();let release;const c=new JevController(state=>new Promise(resolve=>{release=()=>resolve(response(state,{G1:'I'}));}));const pending=c.decide(s);assert.equal(c.pending,true);c.reset();release();await pending;assert.equal(s.decisions.length,0);assert.equal(c.records.length,0);assert.equal(c.pending,false);
});
test('local bridge exposes no secrets, rejects foreign origins, and reports missing credentials',async()=>{
 delete process.env.TYPESAFE_API_KEY;delete process.env.OPENROUTER_API_KEY;const {createServer}=await import('node:net');const probe=createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));process.env.JEV_PORT=String(port);const {server}=await import('../server.mjs');await new Promise(resolve=>server.listen(port,'127.0.0.1',resolve));
 const url=`http://127.0.0.1:${server.address().port}`;const headers={'Content-Type':'application/json',Origin:url};
 try{const st=await fetch(url+'/api/jev/status',{headers});assert.deepEqual((await st.json()).configured,false);
  assert.equal((await fetch(url+'/.env',{headers})).status,404);
  assert.equal((await fetch(url+'/api/jev/decide',{method:'POST',headers:{...headers,Origin:'https://evil.example'},body:'{}'})).status,403);
  const noKey=await fetch(url+'/api/jev/decide',{method:'POST',headers,body:'{}'});assert.equal(noKey.status,503);assert.match((await noKey.json()).error,/没有调用真实 Jev/);
 }finally{await new Promise(resolve=>server.close(resolve));}
});

test('OpenRouter route: key/model selection, request envelope and response validation', async()=>{
 const {callJev,jevConfig,ENDPOINTS}=await import('../src/jev-api.mjs');
 assert.equal(jevConfig({OPENROUTER_API_KEY:'k',TYPESAFE_API_KEY:'t'}).provider,'openrouter');
 assert.equal(jevConfig({OPENROUTER_API_KEY:'k'}).model,'typesafe/jev-1.14');
 assert.equal(jevConfig({TYPESAFE_API_KEY:'t'}).provider,'typesafe');
 assert.equal(jevConfig({}).key,null);
 const s=ready(),state=observationWindow(s);let seen;
 const fetchImpl=async(url,init)=>{seen={url,init,body:JSON.parse(init.body)};return {ok:true,json:async()=>response(state)};};
 const out=await callJev(state,{key:'test-key',model:'typesafe/jev-1.14',provider:'openrouter',fetchImpl});
 assert.equal(seen.url,ENDPOINTS.openrouter);assert.equal(seen.init.headers.Authorization,'Bearer test-key');
 assert.equal(seen.body.model,'typesafe/jev-1.14');assert.equal(Object.keys(seen.body.questions).length,9);
 assert.equal(seen.body.state.time,300);assert.ok(out.answers.G1);
 await assert.rejects(callJev(state,{key:'x',provider:'openrouter',fetchImpl:async()=>({ok:false,status:402,json:async()=>({error:{message:'Insufficient credits'}})})}),/402.*Insufficient credits/);
 await assert.rejects(callJev(state,{key:null}),/OPENROUTER_API_KEY/);
});
