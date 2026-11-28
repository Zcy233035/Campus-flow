// Batch comparison of the four control strategies on identical seeded arrivals.
//   node experiments.mjs            -> strategies 1, 2, 4 (no network)
//   npm run experiments:jev  -> also strategy 3 (Jev via OpenRouter or TypeSafe; key read from .env; paid API calls)
// Options: --quick (1 seed, for smoke tests)
import {Simulation,arrivals,config,VERSION} from './src/engine.mjs';
import {upperBoundDemand} from './src/upper-bound.mjs';
import {JevController} from './src/jev-control.mjs';
import {callJev,jevConfig} from './src/jev-api.mjs';
import {writeFile,mkdir} from 'node:fs/promises';

const quick=process.argv.includes('--quick'),jev=jevConfig(),key=jev.key,model=jev.model;
const STRATEGIES=[['baseline','1 Fixed bidirectional'],['balanced','2 Fixed half split'],['jev','3 Jev (5-min window)'],['adaptive','4 Flow rule (5-min window)']]
 .filter(([id])=>id!=='jev'||key);
const peak=(inbound,outbound)=>{const r=upperBoundDemand({inbound,outbound});return {duration:2400,schedule:r.schedule,fixedArrivals:r.fixedArrivals,demandProvenance:r};};
const SCENARIOS=[
 {id:'morning',label:'Synthetic morning (15 min, inbound-heavy)',cfg:{scenario:'morning',duration:900}},
 {id:'evening',label:'Synthetic evening (15 min, two-way)',cfg:{scenario:'evening',duration:900}},
 {id:'pulse',label:'Synthetic pulse (15 min, in-surge then out-surge)',cfg:{scenario:'pulse',duration:900}},
 {id:'two-way-3k',label:'Peak 3,000 in / 3,000 out (20 + 20 min)',cfg:peak(3000,3000)},
 {id:'peak-am',label:'Peak 29,000 in / 1,000 out (20 + 20 min, stress)',cfg:peak(29000,1000)},
];
const SEEDS=quick?[2340]:[2340,2341,2342,2343,2344],JEV_CONCURRENCY=Number(process.env.JEV_CONCURRENCY||5),JEV_THRESHOLD=Number(process.env.JEV_MIN_CONFIDENCE||0);

async function runOne(cfg,policy,events){
 const s=new Simulation({...cfg,policy},events);
 if(policy==='jev'){const ctl=new JevController(state=>callJev(state,jev),{threshold:JEV_THRESHOLD});
  while(s.t<s.c.duration){if(ctl.due(s))await ctl.decide(s);if(ctl.stopped)throw Error(ctl.status);s.step();}}
 else s.run();
 s.check();return s;
}
await mkdir('results',{recursive:true});const rows=[],t0=Date.now(),jevRuns=[];
const record=(sc,seed,policy,label,s,extra={})=>{const m=s.metrics();
 rows.push({scenario:sc.id,seed,policy,label,demand:m.demand,completed:m.completed,completeIn:m.completeIn,completeOut:m.completeOut,unfinished:m.unfinished,
  meanWait:+m.meanWait.toFixed(2),p95Wait:+m.p95Wait.toFixed(2),totalWaitingPersonMin:+(m.totalWaiting/60).toFixed(1),switches:m.switches,exchanges:s.exchanges||0,...extra});
 console.log(sc.id.padEnd(11),seed,label.padEnd(28),`done ${m.completed}/${m.demand}`,`unfinished ${m.unfinished}`,`wait ${(m.totalWaiting/60).toFixed(0)} p·min`,`switches ${m.switches}`);};
const jevStats=s=>{const d=s.decisions.filter(x=>x.type==='jev-evaluation');return {jevDecisions:d.length,jevApplied:d.filter(x=>x.applied.gates||x.applied.escalators).length,
 jevCostUSD:+d.reduce((a,x)=>a+(x.result.usage?.cost||0),0).toFixed(5),jevMeanConfidence:d.length?+(d.reduce((a,x)=>a+x.result.groups.gates.confidence,0)/d.length).toFixed(3):null,
 jevChoices:Object.entries(d.reduce((m,x)=>(m[x.result.plan]=(m[x.result.plan]||0)+1,m),{})).map(([k,v])=>`${k}:${v}`).join(' ')};};
for(const sc of SCENARIOS)for(const seed of SEEDS){const cfg=config({...sc.cfg,seed}),events=arrivals(cfg);
 for(const [policy,label] of STRATEGIES){
  // Jev runs wait on the network most of the time, so they run concurrently (see below).
  if(policy==='jev'){jevRuns.push({sc,seed,label,cfg,events});continue;}
  record(sc,seed,policy,label,await runOne(cfg,policy,events));}}
for(let i=0;i<jevRuns.length;i+=JEV_CONCURRENCY)
 await Promise.all(jevRuns.slice(i,i+JEV_CONCURRENCY).map(async j=>{const s=await runOne(j.cfg,'jev',j.events);record(j.sc,j.seed,'jev',j.label,s,jevStats(s));}));
const order=Object.fromEntries(STRATEGIES.map(([id],i)=>[id,i])),scOrder=Object.fromEntries(SCENARIOS.map((x,i)=>[x.id,i]));
rows.sort((a,b)=>scOrder[a.scenario]-scOrder[b.scenario]||a.seed-b.seed||order[a.policy]-order[b.policy]);
const keys=[...new Set(rows.flatMap(r=>Object.keys(r)))];
await writeFile('results/experiments.csv',keys.join(',')+'\n'+rows.map(r=>keys.map(k=>JSON.stringify(r[k]??'')).join(',')).join('\n')+'\n');
// Mean over seeds per scenario x strategy.
const summary=[];for(const sc of SCENARIOS)for(const [policy,label] of STRATEGIES){const g=rows.filter(r=>r.scenario===sc.id&&r.policy===policy),avg=k=>g.reduce((a,r)=>a+r[k],0)/g.length;
 summary.push({scenario:sc.id,scenarioLabel:sc.label,policy,label,seeds:g.length,demand:avg('demand'),completed:avg('completed'),unfinished:avg('unfinished'),totalWaitingPersonMin:avg('totalWaitingPersonMin'),meanWait:avg('meanWait'),switches:avg('switches')});}
await writeFile('results/experiments.json',JSON.stringify({version:VERSION,generatedAt:new Date().toISOString(),jevIncluded:Boolean(key),jevModel:key?model:null,jevProvider:jev.provider,jevMinConfidence:JEV_THRESHOLD,
 source:'Synthetic / stress scenarios on an assumed, uncalibrated geometry; not CityU measurements',seeds:SEEDS,scenarios:SCENARIOS.map(({id,label})=>({id,label})),summary,runs:rows},null,2));
let md=`# Strategy comparison (engine ${VERSION})\n\nMean over ${SEEDS.length} seed(s). Jev ${key?`included (${model} via ${jev.provider}, acts when confidence ≥ ${JEV_THRESHOLD})`:'not included (no OPENROUTER_API_KEY / TYPESAFE_API_KEY)'}. Runtime ${((Date.now()-t0)/1000).toFixed(0)} s.\n`;
for(const sc of SCENARIOS){md+=`\n## ${sc.label}\n\n| Strategy | Completed / arrived | Unfinished | Total waiting (person-min) | Mean wait of completers (s) | Switches |\n|---|---:|---:|---:|---:|---:|\n`;
 for(const r of summary.filter(r=>r.scenario===sc.id))md+=`| ${r.label} | ${r.completed.toFixed(0)} / ${r.demand.toFixed(0)} | ${r.unfinished.toFixed(0)} | ${r.totalWaitingPersonMin.toFixed(0)} | ${r.meanWait.toFixed(1)} | ${r.switches.toFixed(1)} |\n`;}
await writeFile('results/SUMMARY.md',md);console.log(`\nwrote results/experiments.{csv,json} and results/SUMMARY.md in ${((Date.now()-t0)/1000).toFixed(0)} s`);
