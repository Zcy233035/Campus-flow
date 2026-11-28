import {JevController,observationWindow} from './jev-control.mjs';
import {upperBoundDemand,clockMinute,clockLabel} from './upper-bound.mjs';
import bounds from '../data/coarse-capacity-bounds.json';
import {setupCourseUI} from './course-ui.js';
import * as THREE from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {Simulation,BASE,SCENARIOS,DT,CELL,arrivals,config,parseSchedule,rates,GATE_COUNT,ESC_COUNT} from './engine.mjs';
const $=id=>document.getElementById(id),fmt=t=>`${String(Math.floor(t/60)).padStart(2,'0')}:${String(Math.floor(t%60)).padStart(2,'0')}`;
const peakPreset=evening=>upperBoundDemand({inbound:evening?31000:29000,outbound:1000,windowStart:evening?'17:50':'08:50',source:{...bounds,selectedReference:bounds.queries[evening?1:0].id,countBasis:'课程池容量包络集中到20分钟；非实际时点人数；出楼1000为假设'}});
const initialPeak=peakPreset(false);
const initialConfig={schedule:initialPeak.schedule,fixedArrivals:initialPeak.fixedArrivals,demandProvenance:initialPeak,duration:initialPeak.options.minutes*60};
let sim=new Simulation(initialConfig),playing=false,acc=0,last=performance.now(),lastUI=0,custom={...initialConfig},comparing=false,densityOn=false;
const jev=new JevController(requestJev);
async function requestJev(state){
 if(location.protocol==='file:')throw Error('离线文件不能调用 Jev，请启动 npm run serve:jev 并打开 http://127.0.0.1:8890');
 const response=await fetch('/api/jev/decide',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({state}),signal:AbortSignal.timeout(15000)});
 let data;try{data=await response.json();}catch{throw Error('当前预览不是 Jev 服务，请运行 npm run serve:jev');}
 if(!response.ok)throw Error(data.error||`HTTP ${response.status}`);return data;
}
function advance(){
 if(sim.c.policy==='jev'){
  if(jev.stopped){playing=false;return false;}
  if(jev.pending)return false;
  if(jev.due(sim)){const current=sim;jev.decide(sim).then(()=>{if(current===sim){if(jev.stopped)playing=false;syncLanes();updateUI();}});return false;}
 }
 return sim.step();
}
let renderer,scene,camera,controls,architecture,peopleBody,peopleHead,gateLights=[],escLights=[],treads=[],heat;
const matrix=new THREE.Object3D(),color=new THREE.Color(),COLORS={in:0x08a6a0,out:0xf09a68};
function box(w,h,d,x,y,z,mat,parent=architecture){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),typeof mat==='number'?new THREE.MeshStandardMaterial({color:mat,roughness:.8}):mat);m.position.set(x,y,z);m.receiveShadow=true;parent.add(m);return m;}
function label(text,x,y,z,size=1.2,fg='#5c7381'){
 const can=document.createElement('canvas');can.width=512;can.height=96;const ctx=can.getContext('2d');ctx.fillStyle='rgba(255,255,255,.88)';ctx.beginPath();ctx.roundRect(0,0,512,96,20);ctx.fill();ctx.font='600 37px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=fg;ctx.fillText(text,256,50);
 const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(can),depthTest:false,toneMapped:false}));sp.position.set(x,y,z);sp.scale.set(size*5.33,size,1);architecture.add(sp);return sp;
}
function setup3d(){
 const el=$('viewport');renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setClearColor(0xe8eef2);renderer.outputColorSpace=THREE.SRGBColorSpace;el.prepend(renderer.domElement);
 scene=new THREE.Scene();scene.fog=new THREE.Fog(0xe8eef2,65,130);scene.add(new THREE.HemisphereLight(0xffffff,0x93a2ad,2.5));const light=new THREE.DirectionalLight(0xffffff,3);light.position.set(12,35,8);scene.add(light);
 camera=new THREE.PerspectiveCamera(38,1,.1,180);controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.minDistance=12;controls.maxDistance=90;controls.maxPolarAngle=Math.PI/2.04;
 const bodyGeo=new THREE.CylinderGeometry(.13,.18,.72,7);bodyGeo.translate(0,.6,0);const headGeo=new THREE.SphereGeometry(.145,7,5);headGeo.translate(0,1.12,0);
 peopleBody=new THREE.InstancedMesh(bodyGeo,new THREE.MeshStandardMaterial({roughness:.8}),20000);peopleHead=new THREE.InstancedMesh(headGeo,new THREE.MeshStandardMaterial({color:0xf4d7ba}),20000);peopleBody.instanceMatrix.setUsage(THREE.DynamicDrawUsage);peopleHead.instanceMatrix.setUsage(THREE.DynamicDrawUsage);peopleBody.frustumCulled=false;peopleHead.frustumCulled=false;scene.add(peopleBody,peopleHead);
 heat=new THREE.InstancedMesh(new THREE.PlaneGeometry(.48,.48),new THREE.MeshBasicMaterial({transparent:true,opacity:.7,depthWrite:false,side:THREE.DoubleSide}),10000);heat.frustumCulled=false;scene.add(heat);
 new ResizeObserver(()=>{let w=el.clientWidth,h=el.clientHeight;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();}).observe(el);
 buildArchitecture();view3d();
}
function view3d(){const c=sim.c,cx=(c.groundWidth-c.lobbyExtensionWidth)*CELL/2,cz=(c.upperZ+c.upperDepth-c.lobbyApproachDepth)*CELL/2;controls.target.set(cx,1,cz);camera.position.set(cx-50,55,cz-3);controls.update();}
function buildArchitecture(){
 if(architecture){scene.remove(architecture);architecture.traverse(o=>{o.geometry?.dispose();if(o.material){o.material.map?.dispose();o.material.dispose();}});}architecture=new THREE.Group();scene.add(architecture);gateLights=[];escLights=[];treads=[];
 const c=sim.c,gw=c.groundWidth*CELL,gd=c.groundDepth*CELL,wing=c.lobbyExtensionWidth*CELL,wingDepth=c.lobbyApproachDepth*CELL,uw=(c.upperMaxX-c.upperMinX)*CELL,ud=c.upperDepth*CELL;
 const floor=new THREE.MeshStandardMaterial({color:0xf9fbfc,roughness:.85});
 box(gw,.3,gd,gw/2,-.17,gd/2,floor);
 box(gw+wing,.3,wingDepth,(gw-wing)/2,-.17,-wingDepth/2,floor.clone());
 box(uw,.3,ud,(c.upperMinX+c.upperMaxX)*CELL/2,c.rise-.18,(c.upperZ+c.upperDepth/2)*CELL,floor.clone());
 const lines=[];for(let x=0;x<=gw;x++)lines.push(x,.005,0,x,.005,gd);for(let z=0;z<=gd;z++)lines.push(0,.005,z,gw,.005,z);
 for(let x=-wing;x<=gw;x++)lines.push(x,.005,-wingDepth,x,.005,0);for(let z=-wingDepth;z<=0;z++)lines.push(-wing,.005,z,gw,.005,z);
 const lineGeo=new THREE.BufferGeometry();lineGeo.setAttribute('position',new THREE.Float32BufferAttribute(lines,3));architecture.add(new THREE.LineSegments(lineGeo,new THREE.LineBasicMaterial({color:0xe2e9ee,transparent:true,opacity:.65})));
 box(.1,.5,gd+wingDepth,gw,.2,(gd-wingDepth)/2,0xccd8e0);
 box(.1,.5,gd,0,.2,gd/2,0xccd8e0);
 if(wing){box(wing,.5,.1,-wing/2,.2,0,0xccd8e0);box(gw+wing,.5,.1,(gw-wing)/2,.2,-wingDepth,0xccd8e0);}
 label('Hall → turn → gates',(gw-wing)/2,.25,-wingDepth/2,.95);
 // Gate service and stair travel both follow +Z: the gate bank FACES the stairs.
 for(let x=0;x<c.groundWidth;x++)if(!c.gateXs.includes(x))box(.49,.88,.22,(x+.5)*CELL,.44,(c.gateRow+.5)*CELL,0xa7b9c6);
 c.gateXs.forEach((x,i)=>{const xx=(x+.5)*CELL,zz=(c.gateRow+.5)*CELL;
  for(const dx of [-.35,.35])box(.18,1.05,.85,xx+dx,.525,zz,0x8d9faa);
  gateLights.push(box(.35,.06,.45,xx,1.08,zz,0x38bba5));label(`G${i+1}`,xx,1.8,zz,.5);
 });
 const dz=(c.upperZ-c.stairStartZ+1)*CELL,len=sim.escalatorLength(),angle=Math.atan2(c.rise,dz),midZ=(c.stairStartZ-.5)*CELL+dz/2;
 const glass=new THREE.MeshStandardMaterial({color:0xb4cad5,transparent:true,opacity:.38,roughness:.25,depthWrite:false});
 c.escalatorXs.forEach((x,i)=>{const xx=(x+.5)*CELL;
  const ramp=box(.95,.16,len,xx,c.rise/2-.1,midZ,0x647c8b);ramp.rotation.x=-angle;
  for(const off of [-.55,.55]){const rail=box(.07,.75,len,xx+off,c.rise/2+.38,midZ,glass.clone());rail.rotation.x=-angle;const hand=box(.09,.07,len,xx+off,c.rise/2+.8,midZ,0x526978);hand.rotation.x=-angle;}
  const items=[];for(let j=0;j<30;j++)items.push(box(.84,.055,.25,xx,0,0,0xa7b9c3));treads.push(items);
  escLights.push(box(.7,.07,.42,xx,.04,(c.stairStartZ-1)*CELL,0x2bada5));label(`E${i+1}`,xx,c.rise/2+1.45,midZ,.6);
 });
 for(const x of [c.upperMinX*CELL,c.upperMaxX*CELL])box(.08,.8,ud,x,c.rise+.4,(c.upperZ+c.upperDepth/2)*CELL,0xb6c6d0);
 label('3F  ·  Gate entrance',gw/2,.2,-1.7,.8);label('4F  ·  Classrooms',gw/2,c.rise+.3,(c.upperZ+c.upperDepth)*CELL+1.2,.8);
 $('sceneDetail').textContent=`五闸机对四扶梯 · 约 ${Math.round(gw*gd+(gw+wing)*wingDepth+uw*ud)} m² 假设平台 · 转弯大厅 · v1.7`;
}
function drawPeople(){const c=sim.c,n=Math.min(sim.agents.length,20000);peopleBody.count=peopleHead.count=n;
 for(let i=0;i<n;i++){const p=sim.agents[i],pos=sim.position(p);let x=pos.x,y=pos.y,z=pos.z;
  if(p.prevPos&&p.place==='floor'){const f=Math.min(1,(sim.t-p.movedAt+Math.min(acc,DT))/(CELL/p.speed));x=p.prevPos.x+(x-p.prevPos.x)*f;y=p.prevPos.y+(y-p.prevPos.y)*f;z=p.prevPos.z+(z-p.prevPos.z)*f;}
  matrix.position.set(x,y+(p.place==='floor'&&p.stalled===0?Math.sin(sim.t*12+p.id)*.025:0),z);matrix.rotation.set(0,0,0);matrix.scale.setScalar(1);matrix.updateMatrix();peopleBody.setMatrixAt(i,matrix.matrix);peopleHead.setMatrixAt(i,matrix.matrix);peopleBody.setColorAt(i,color.set(COLORS[p.dir]));
 }peopleBody.instanceMatrix.needsUpdate=peopleHead.instanceMatrix.needsUpdate=true;if(peopleBody.instanceColor)peopleBody.instanceColor.needsUpdate=true;
 sim.gates.forEach((g,i)=>gateLights[i].material.color.set(g.pending?0xe6b345:g.mode==='I'?COLORS.in:g.mode==='O'?COLORS.out:0x79a5b8));
 sim.escalators.forEach((e,i)=>{escLights[i].material.color.set(e.pending?0xe6b345:e.mode==='U'?COLORS.in:COLORS.out);const shift=(sim.t*c.escalatorSpeed/sim.escalatorLength())*(e.mode==='U'?1:-1);
  treads[i].forEach((m,j)=>{let f=((j/30+shift)%1+1)%1;m.position.z=(c.stairStartZ-.5)*CELL+f*(c.upperZ-c.stairStartZ+1)*CELL;m.position.y=f*c.rise+.02;});});
 heat.visible=densityOn;if(densityOn){let n=0;for(const [k,count]of sim.density){if(n>=10000)break;const[l,x,z]=k.split(':').map(Number);matrix.position.set((x+.5)*CELL,l?c.rise+.03:.03,(z+.5)*CELL);matrix.rotation.set(-Math.PI/2,0,0);matrix.scale.setScalar(1);matrix.updateMatrix();heat.setMatrixAt(n,matrix.matrix);heat.setColorAt(n++,color.setHSL(.45*(1-Math.min(1,count/Math.max(1,sim.history.length)*2)),.8,.55));}heat.count=n;heat.instanceMatrix.needsUpdate=true;if(heat.instanceColor)heat.instanceColor.needsUpdate=true;}
}
function drawChart(){const el=$('chart'),ctx=el.getContext('2d'),w=el.clientWidth,h=130,dpr=devicePixelRatio;el.width=w*dpr;el.height=h*dpr;ctx.scale(dpr,dpr);const left=30,right=w-8,top=15,bottom=108;const hist=sim.history,max=Math.max(10,...hist.map(x=>Math.max(x.queueIn,x.queueOut)));ctx.font='9px sans-serif';ctx.lineWidth=1;
 for(let i=0;i<=2;i++){const y=bottom-(bottom-top)*i/2;ctx.strokeStyle='#edf1f4';ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.stroke();ctx.fillStyle='#9babb6';ctx.fillText(Math.round(max*i/2),0,y+3);}
 for(let i=0;i<=3;i++){ctx.fillStyle='#9babb6';ctx.fillText(sim.c.demandProvenance?.options?.windowStart?clockLabel(clockMinute(sim.c.demandProvenance.options.windowStart)+sim.c.duration/60*i/3):`${Math.round(sim.c.duration/60*i/3)}′`,left+(right-left)*i/3-3,125);}
 for(const [field,col]of [['queueIn','#089d98'],['queueOut','#e58c5e']]){ctx.beginPath();ctx.strokeStyle=col;ctx.lineWidth=1.8;hist.forEach((v,i)=>{const x=left+v.time/sim.c.duration*(right-left),y=bottom-v[field]/max*(bottom-top);i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.stroke();}
}
function updateUI(){$('jevStatus').textContent=sim.c.policy==='jev'?jev.status:'Jev 未启用；在控制策略中选择后应用。';const provenance=sim.c.demandProvenance;const demandLabel=provenance?.kind==='coarse-upper-bound'?`千人档压力测试 · 计划进 ${Math.round(provenance.totals.in*sim.c.scale).toLocaleString()} / 出 ${Math.round(provenance.totals.out*sim.c.scale).toLocaleString()} · ${provenance.options.windowStart}–${provenance.options.windowEnd??clockLabel(clockMinute(provenance.options.windowStart)+provenance.options.minutes)} · 峰值 ${provenance.options.peakTime??'未指定'} · 非实测`:provenance?.kind==='course-based-estimate'?`课程估计 · ${provenance.options.date} ${provenance.options.windowStart} 起 · ${provenance.coverage.usedMeetings} 个班次 · 非实测`:(sim.c.schedule?'导入到达率 · 来源由提供者确认':'合成场景 · 非实测课程或门禁人数');$('activeDemand').textContent=demandLabel;const m=sim.metrics();$('completed').textContent=m.completed;$('completionDetail').textContent=`到达 ${m.demand} · 未完成 ${m.unfinished}`;$('queueIn').textContent=m.queueIn;$('queueOut').textContent=m.queueOut;$('meanWait').innerHTML=`${m.meanWait.toFixed(1)}<em>s</em>`;$('waitDetail').textContent=`P95 ${m.p95Wait.toFixed(1)}s · 尚未完成者未计入`;$('time').textContent=provenance?.options?.windowStart?clockLabel(clockMinute(provenance.options.windowStart)+sim.t/60):fmt(sim.t);$('timeTotal').textContent='/ '+(provenance?.options?.windowStart?clockLabel(clockMinute(provenance.options.windowStart)+sim.c.duration/60):fmt(sim.c.duration));$('progress').value=sim.t;$('progress').max=sim.c.duration;$('bufferText').textContent=`缓冲区 ${m.buffer} / ${sim.c.bufferCapacity}`;$('play').textContent=playing?'Ⅱ 暂停':sim.t>=sim.c.duration?'↺ 再次运行':'▶ 开始';$('status').textContent=sim.t>=sim.c.duration?'已完成':playing?'运行中':'已暂停';
 $('log').replaceChildren(...sim.eventLog.slice(-25).reverse().map(s=>{let d=document.createElement('div');d.textContent=s;return d;}));if(!sim.eventLog.length)$('log').textContent=`${sim.c.schedule?'自定义需求':SCENARIOS[sim.c.scenario]?.name} · 随机种子 ${sim.c.seed}\n当前控制：${{baseline:'① 固定双向',balanced:'② 固定分流（右三进 / 左两出 · 右两上 / 左两下）',jev:'③ Jev · 前5分钟决策',adaptive:'④ 动态规则 · 前5分钟人流（非 AI）'}[sim.c.policy]}`;
 for(let i=0;i<GATE_COUNT;i++){const g=sim.gates[i];$(`glabel${i}`).textContent=`G${i+1} ${g.pending?'清空':({B:'↕',I:'↑',O:'↓'}[g.mode])}`;}
 for(let i=0;i<ESC_COUNT;i++){const e=sim.escalators[i];$(`elabel${i}`).textContent=`E${i+1} ${e.pending?'清空':e.mode==='U'?'↑':'↓'}`;}
 drawChart();
}
function animate(now){requestAnimationFrame(animate);const dt=Math.min(.15,(now-last)/1000);last=now;if(playing&&!comparing){acc+=dt*Number($('speed').value);let steps=0;while(acc>=DT&&steps++<60){if(!advance()){if(sim.t>=sim.c.duration)playing=false;acc=0;break;}acc-=DT;}if(steps>=60)acc=Math.min(acc,1);}
 if(renderer){drawPeople();controls.update();renderer.render(scene,camera);}if(now-lastUI>250){updateUI();lastUI=now;}}
function tell(s){sim.eventLog.push(`${fmt(sim.t)} · ${s}`);updateUI();}
function show(title,html){$('modalTitle').textContent=title;$('modalBody').innerHTML=html;$('modal').showModal();}
function download(name,content,type='application/json'){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function uiConfig(){return config({...custom,scenario:$('scenario').value,policy:$('policy').value,duration:Number($('duration').value)*60,seed:Number($('seed').value),scale:Number($('scale').value),service:Number($('service').value),bufferCapacity:Number($('buffer').value)});}
function reset(c=uiConfig()){playing=false;acc=0;sim=new Simulation(c);jev.reset();buildArchitecture();syncLanes();$('configState').textContent='配置已应用。可开始或单步运行。';$('compareResults').replaceChildren();updateUI();}
function syncLanes(){sim.gates.forEach((g,i)=>$(`g${i}`).value=g.mode);sim.escalators.forEach((e,i)=>$(`e${i}`).value=e.mode);}
for(const [name,container,opts,count]of [['g','gateControls',[['B','双向'],['I','进'],['O','出']],GATE_COUNT],['e','escControls',[['U','上'],['D','下']],ESC_COUNT]]){for(let i=0;i<count;i++){const l=document.createElement('label');l.innerHTML=`<span id="${name}label${i}">${name.toUpperCase()}${i+1}</span><select id="${name}${i}" aria-label="${name==='g'?'闸机':'扶梯'} ${i+1} 方向">${opts.map(([v,n])=>`<option value="${v}">${n}</option>`).join('')}</select>`;$(container).append(l);}}
$('play').onclick=()=>{if(sim.t>=sim.c.duration)reset(sim.c);playing=!playing;updateUI();};$('step').onclick=()=>{playing=false;for(let i=0;i<40;i++){if(!advance())break;}updateUI();};$('reset').onclick=()=>{try{reset();}catch(e){show('参数需要调整',`<p>${e.message}</p>`);}};
$('scale').oninput=()=>{$('scaleText').textContent=Number($('scale').value).toFixed(1)+'×';};$('scenario').onchange=()=>{const v=$('scenario').value;if(v==='morning'){const r=peakPreset(false);Object.assign(custom,{schedule:r.schedule,demandProvenance:r,fixedArrivals:r.fixedArrivals});$('duration').value=r.options.minutes;$('demandSource').textContent='20 分钟集中到达，峰后观察 20 分钟；全部走主入口，非实测。';}else{delete custom.schedule;delete custom.demandProvenance;delete custom.fixedArrivals;$('duration').value=15;$('demandSource').textContent='需求来源：合成验证场景。';}};
$('applyGates').onclick=()=>{if(['adaptive','jev','balanced'].includes(sim.c.policy)){tell('当前策略会自动或固定设定方向，请切换到①固定双向并应用参数后再手动控制。');return;}const modes=Array.from({length:GATE_COUNT},(_,i)=>$(`g${i}`).value);tell(sim.requestGates(modes)?'闸机目标已设置，将在清空和最短保持条件满足后分阶段完成。':'未切换：可能已是目标方向，或未满足双向通路 / 60秒最短保持条件。');};
$('applyEsc').onclick=()=>{if(['adaptive','jev','balanced'].includes(sim.c.policy)){tell('当前策略会自动或固定设定方向，请切换到①固定双向并应用参数后再手动控制。');return;}tell(sim.requestEscalators(Array.from({length:ESC_COUNT},(_,i)=>$(`e${i}`).value))?'扶梯切换请求已接受。':'未切换：保留一台当前上行及下行扶梯，且满足60秒最短保持时间。');};
$('view3d').onclick=view3d;$('viewTop').onclick=()=>{controls.target.set((sim.c.groundWidth-sim.c.lobbyExtensionWidth)*CELL/2,0,(sim.c.upperZ+sim.c.upperDepth-sim.c.lobbyApproachDepth)*CELL/2);camera.position.set((sim.c.groundWidth-sim.c.lobbyExtensionWidth)*CELL/2,60,(sim.c.upperZ+sim.c.upperDepth-sim.c.lobbyApproachDepth)*CELL/2-.1);controls.update();};$('density').onclick=()=>{densityOn=!densityOn;$('density').textContent=densityOn?'隐藏密度':'密度层';};$('closeModal').onclick=()=>$('modal').close();
$('export').onclick=()=>download(`campus-flow-${sim.c.scenario}-${sim.c.seed}.json`,JSON.stringify(sim.export(),null,2));$('exportConfig').onclick=()=>download('campus-flow-config.json',JSON.stringify(sim.c,null,2));
function importFile(accept,fn){$('file').accept=accept;$('file').value='';$('file').onchange=async()=>{try{await fn(await $('file').files[0].text());}catch(e){show('导入失败',`<p>${e.message.replaceAll('<','&lt;')}</p>`);}};$('file').click();}
$('importDemand').onclick=()=>importFile('.csv',text=>{delete custom.fixedArrivals;custom.schedule=parseSchedule(text);custom.demandProvenance={kind:'user-imported-rates',verified:false};reset();$('demandSource').textContent='需求来源：用户导入 CSV（是否实测由提供者确认）。';});
$('sampleDemand').onclick=()=>download('arrival-example.csv','minute,in_per_min,out_per_min\n0,60,8\n3,125,12\n7,170,16\n10,105,15\n13,50,10\n','text/csv');
$('importConfig').onclick=()=>importFile('.json',text=>{const c=config(JSON.parse(text));custom=c;for(const[k,v]of Object.entries({scenario:c.scenario,policy:c.policy,duration:c.duration/60,seed:c.seed,scale:c.scale,service:c.service,buffer:c.bufferCapacity}))$(k).value=v;$('scale').oninput();reset(c);});
setupCourseUI({$,show,download,current:()=>sim.c.demandProvenance,apply:report=>{
 const next=config({...uiConfig(),schedule:report.schedule,fixedArrivals:report.fixedArrivals??null,duration:report.options.minutes*60,scale:1,demandProvenance:report});
 custom=next;$('duration').value=report.options.minutes;$('scale').value=1;$('scale').oninput();reset(next);
 $('demandSource').textContent=report.kind==='coarse-upper-bound'?`千人档：进 ${report.totals.in} / 出 ${report.totals.out}，全部走主入口，非实测。`:`课程估计：${report.options.date} ${report.options.windowStart}，${report.coverage.usedMeetings} 班次；非实测。`;
}});
$('jevInspect').onclick=()=>{const state=observationWindow(sim);show('Jev · 五分钟决策输入',`<p>只使用已发生的人流及当前设备状态。前5分钟采集观测，之后每30秒决策；等待网络时冻结仿真时钟。</p><pre id="jevState" style="font-size:11px;white-space:pre-wrap"></pre><button id="saveJevState">导出当前窗口</button>`);$('jevState').textContent=JSON.stringify(state,null,2);$('saveJevState').onclick=()=>download('jev-observation.json',JSON.stringify(state,null,2));};
$('jevConnect').onclick=async()=>{show('Jev 本地连接',`<p>运行 <code>npm run serve:jev</code> 后，通过 <a href="http://127.0.0.1:8890" target="_blank">本地 Jev 页面</a> 使用。将 OpenRouter 密钥填入项目本地 <code>.env</code> 的 <code>OPENROUTER_API_KEY</code>（默认模型 typesafe/jev-1.14；也支持 TypeSafe 直连的 <code>TYPESAFE_API_KEY</code>），不填入网页。</p><p id="jevConnection">检查中…</p><p>只向 OpenRouter Decisions 接口发送模拟的五分钟统计和设备状态。按首选方案执行并记录置信度。API异常会暂停并记录错误。</p>`);
 try{if(location.protocol==='file:')throw Error('当前是离线文件；请从上方本地服务链接打开。');const r=await fetch('/api/jev/status');const d=await r.json();$('jevConnection').textContent=d.configured?`密钥已配置 · 模型 ${d.model}（尚未验证真实调用）`:'服务已就绪，但未配置密钥；不会调用真实 Jev。';}catch{$('jevConnection').textContent='当前页面未连接 Jev 服务。离线仿真仍可运行。';}};
$('jevRetry').onclick=()=>{if(sim.c.policy!=='jev'||jev.pending)return;jev.stopped=false;jev.next=Math.max(300,sim.t);jev.status='等待重新决策';playing=true;updateUI();};
$('setupToggle').onclick=()=>document.querySelector('aside').classList.toggle('mobile');
$('editGeometry').onclick=()=>{show('可编辑的假设空间',`<p>已根据用户纠正将闸机与扶梯改为正对。参考资料能支持位置和四梯并排，尺寸仍为假设值。按用户橙色示意线建立长通道 → 转弯前厅 → 闸机 → 扶梯。默认长通道30m、宽10m均为可调假设。所有平面尺寸会对齐到 0.5 m 网格。修改后重新开始实验。</p><div class="geometry-grid">${[['groundWidth','闸机与扶梯区宽 / m'],['lobbyExtensionWidth','长通道长度 / m'],['lobbyApproachDepth','通道宽度与前厅深度 / m'],['groundDepth','三楼平台深 / m'],['upperZ','四楼平台起点 Z / m'],['upperDepth','四楼平台深 / m'],['rise','楼层高差 / m']].map(([k,n])=>`<label>${n}<input id="geo-${k}" type="number" step="0.5" value="${sim.c[k]*(k==='rise'?1:CELL)}"></label>`).join('')}</div><p class="hint">闸机与扶梯仍正对；长通道在闸机前方转弯连接，行人在长通道远端进出，不会从右侧绕过闸机；平台深度同时确定扶梯下端位置。闸机坐标和扶梯横向位置可通过配置 JSON 修改。单位见 README。</p><button id="saveGeo" class="primary">应用空间尺寸</button>`);$('saveGeo').onclick=()=>{try{const next={...sim.c};for(const k of ['groundWidth','lobbyExtensionWidth','lobbyApproachDepth','groundDepth','upperZ','upperDepth','rise'])next[k]=Number($(`geo-${k}`).value)/(k==='rise'?1:CELL);next.stairStartZ=next.groundDepth;next.upperMaxX=next.groundWidth;config(next);custom={...custom,...next};reset(next);$('modal').close();view3d();}catch(e){tell(e.message);alert(e.message);}};};
$('help').onclick=()=>show('这个模型能回答什么',`<p>这是一个可运行的微观行人仿真原型，用于探索五台闸机与四部扶梯的方向分配如何影响等待和通行。三维画面中的每个人都对应仿真中的一个独立行人。</p><h3>已知与假设</h3><p>位置和路线依据 CityU 公开入口指南及你的描述：现按用户确认建立“闸机正对扶梯”的直行拓扑，大厅按用户橙色示意线，从长通道转弯进入闸机前厅；默认30米长、10米宽为可调假设。旧版把进楼后的右转误套在过闸之后，已撤回。2025年11月报道确认闸机迁至楼内扶梯前；2014年现场照片显示四扶梯并排，但不能确认新闸机尺寸。四闸机、四扶梯及外上内下配置来自用户描述。平台尺寸、步速、刷卡时长、人流强度均为可修改假设，尚未经现场标定。</p><h3>模型机制</h3><p>平面使用 0.5 m 排他网格，步长 0.25 s；行人沿最短静态距离场前进，遇阻等待或侧移，每格最多一人。闸机有独立服务时间、反向间隔和下游容量限制；扶梯有运行速度、乘客间距和清空切换机制。它不是连续社会力模型，也不是 AnyLogic Pedestrian Library。</p><h3>指标与公平比较</h3><p>平均等待 / P95 只统计已完成行程者，可能低估高拥堵方案的影响。因此对比同时展示未完成数和全体累计等待。等待包含闸机服务、被阻挡和场外等待。排队指标是停滞超过 1 秒的人、闸机服务中人员及场外积压，不是现场队长测量。密度层为各格历史占用比例，未做真实密度标定。</p><h3>AI 的位置</h3><p>当前动态策略每 30 秒根据队列和最近 60 秒到达人数分配闸机。它是规则基线，不是机器学习。新增 Jev 控制：前5分钟保持初始配置，此后每30秒将过去300秒的五个一分钟区间、当前队列和八台设备状态经 OpenRouter 发给 Jev 1.14。每台闸机（进/出/双向）和每部扶梯（上/下）各问一个问题，再在保证双向通路的合法组合里选联合概率最高的一组执行，并记录每台设备的置信度。调用期间冻结仿真时钟，错误时暂停；所有动作仍受清空与保持时间约束。需本地服务和 API Key，未配置时不是真实 AI 运行。</p><h3>数据</h3><p>场景为分段泊松合成到达。已采集本学期 AIMS 课程容量。默认千人档模式：全部到场、全部走主入口，进出总量分别设定，固定人数在08:50–09:10按三角峰形到达，09:00最高，之后留时间观察队伍消散。课程列表 Cap 包含其他课节，只作宽松容量参考；不能作为实际时点人数。高级 CSV 工具保留用于另行整理的逐课节数据。</p><p>布局来源：<a href="https://mpgba.com/港五所大学校园管制-城大闸机迁室内/" target="_blank" rel="noreferrer">2025 闸机迁入扶梯前报道</a>；<a href="https://commons.wikimedia.org/wiki/File:EscalutorsInCityUHK20140324.jpg" target="_blank" rel="noreferrer">2014 四扶梯现场照片</a>。报道提到5组闸机，与用户给定4条通道尚未核对；本原型继续使用4条，不将报道数量擅自套入。本地无网络也能运行；所有导入文件仅在浏览器内处理。</p>`);
$('compare').onclick=async()=>{if(comparing)return;let c;try{c=uiConfig();}catch(e){tell(e.message);return;}playing=false;comparing=true;$('compare').disabled=true;const results=[],events=arrivals(c),names={baseline:'① 固定双向',balanced:'② 固定分流（右三进 / 左两出 · 右两上 / 左两下）',jev:'③ Jev · 前5分钟决策',adaptive:'④ 动态规则 · 前5分钟人流'};
 try{for(const policy of (c.policy==='jev'?['baseline','balanced','jev','adaptive']:['baseline','balanced','adaptive'])){let test=new Simulation({...c,policy},events);const controller=policy==='jev'?new JevController(requestJev):null;while(test.t<c.duration){if(controller?.due(test))await controller.decide(test);if(controller?.stopped)throw Error(controller.status);const start=performance.now();while(performance.now()-start<35&&!controller?.due(test)&&test.step());$('compareStatus').textContent=`正在计算 ${names[policy]} · ${Math.round(test.t/c.duration*100)}%`;await new Promise(r=>setTimeout(r,0));}test.check();results.push({policy,metrics:test.metrics(),decisions:test.decisions});}
 $('compareResults').innerHTML=`<table><thead><tr><th>控制方案</th><th>完成 / 到达</th><th>未完成</th><th>平均等待*</th><th>P95*</th><th>全体累计等待</th></tr></thead><tbody>${results.map(({policy,metrics:m})=>`<tr><td>${names[policy]}</td><td>${m.completed} / ${m.demand}</td><td>${m.unfinished}</td><td>${m.meanWait.toFixed(1)} s</td><td>${m.p95Wait.toFixed(1)} s</td><td>${(m.totalWaiting/60).toFixed(1)} 人·分钟</td></tr>`).join('')}</tbody></table><p class="hint">* 仅已完成者。比较时同时看未完成数与累计等待；单个种子不代表统计结论。①②方向固定；③④从相同初始配置出发，前5分钟不调整，之后每30秒依据前5分钟人流调整闸机和扶梯。③只在选择 Jev 策略且本地服务已配置密钥时运行。</p><button id="saveCompare">导出对比结果</button>`;
 $('compareStatus').textContent=`计算完成 · 共同随机种子 ${c.seed} · ${events.length} 人 · ${c.duration/60} 分钟`;$('saveCompare').onclick=()=>download('policy-comparison.json',JSON.stringify({config:c,source:c.demandProvenance||'synthetic',results},null,2));
 }catch(e){$('compareStatus').textContent='计算失败：'+e.message;}finally{comparing=false;$('compare').disabled=false;}};
try{setup3d();syncLanes();updateUI();requestAnimationFrame(animate);}catch(e){$('error').hidden=false;$('error').textContent='三维渲染初始化失败。请用支持 WebGL 的 Chrome 打开。'+e.message;console.error(e);}
