import {COURSE_TEMPLATE,parseCourses,estimateDemand,demandCSV} from './course-demand.mjs';
export function setupAdvancedCourseUI({$,show,download,apply}){
 let text='',report;
 function open(){
 show('Master Class → 每分钟人流估计',`<p>导入规范化课程 CSV。使用选课人数；没有该字段时用 Cap − Avail 推算，Full 按剩余 0。缺失人数会列出，不补成零。高级 CSV 模式；默认请使用千人档压力测试。</p><button id="courseLoad">选择课程 CSV</button> <button id="courseTemplate">下载空白模板</button><label>课程 CSV（也可直接粘贴）<textarea id="courseText" rows="5" spellcheck="false" style="width:100%;font:11px monospace"></textarea></label><div class="geometry-grid">${[['term','学期（与 CSV 一致）','text',''],['date','模拟日期','date','2026-10-19'],['windowStart','开始时间','time','08:30'],['minutes','窗口 / 分钟','number','60'],['building','楼宇（留空包括所有）','text',''],['attendance','到课率 0–1','number','1'],['entryShare','经过本闸机并上扶梯的比例','number','1'],['exitShare','下课后下扶梯并出闸比例','number','1'],['arrivalLead','最早提前 / 分钟','number','30'],['arrivalMode','到达峰值提前 / 分钟','number','10'],['departureSpread','下课后离开窗口 / 分钟','number','20'],['departureMode','离开峰值延迟 / 分钟','number','5']].map(([k,n,type,v])=>`<label>${n}<input id="course-${k}" type="${type}" value="${v}" ${type==='number'?'step="any"':''}></label>`).join('')}</div><p class="hint">比例为待校准假设。进楼与出楼分别估计，避免假定每次上课都从校外来、每次下课都出校。人数是班次人次，不是去重人数；需另行核对连堂、合班与停课。</p><button id="coursePreview" class="primary">计算并预览</button><p id="courseError" role="status"></p><div id="courseReport"></div>`);
 $('courseText').value=text;
 const invalidate=()=>{report=null;$('courseReport').replaceChildren();};
 $('modalBody').querySelectorAll('input,textarea').forEach(el=>el.addEventListener('input',invalidate));
 $('courseLoad').onclick=()=>{const f=document.createElement('input');f.type='file';f.accept='.csv';f.onchange=async()=>{if(f.files[0]){text=await f.files[0].text();$('courseText').value=text;invalidate();}};f.click();};
 $('courseTemplate').onclick=()=>download('master-class-template.csv',COURSE_TEMPLATE,'text/csv');
 $('coursePreview').onclick=()=>{try{
 text=$('courseText').value;const options={};for(const k of ['term','date','windowStart','building'])options[k]=$('course-'+k).value.trim();for(const k of ['minutes','attendance','entryShare','exitShare','arrivalLead','arrivalMode','departureSpread','departureMode'])options[k]=Number($('course-'+k).value);
 report=estimateDemand(parseCourses(text),options);$('courseError').textContent='';const c=report.coverage;
 $('courseReport').innerHTML=`<p><b>预计窗口内进 ${report.totals.in.toFixed(1)} 人次 / 出 ${report.totals.out.toFixed(1)} 人次</b><br>使用 ${c.usedMeetings} 个班次；人数未知 ${c.unknownSize}；去除重复行 ${c.duplicateRows}。这是期望需求，仿真将随机生成行人。</p><canvas id="courseChart" width="650" height="150" style="width:100%;height:150px"></canvas><p class="hint">青色：进 / 橙色：出 · 每分钟期望人次</p><div id="courseWarnings"></div><button id="courseApply" class="primary">将该时段载入模拟器</button> <button id="courseSave">导出需求 CSV</button> <button id="courseAudit">导出估算依据 JSON</button>`;
 $('courseWarnings').textContent=report.warnings.join(' ');$('courseWarnings').className='hint';
 const ctx=$('courseChart').getContext('2d'),max=Math.max(1,...report.schedule.flatMap(r=>r.slice(1)));ctx.clearRect(0,0,650,150);ctx.font='11px sans-serif';ctx.fillStyle='#647682';ctx.fillText(max.toFixed(1)+' 人/分钟',4,12);ctx.fillText(options.windowStart,4,148);ctx.fillText('+'+options.minutes+' 分钟',580,148);
 for(const [col,color]of [[1,'#087f80'],[2,'#c8663d']]){ctx.strokeStyle=color;ctx.lineWidth=2;ctx.beginPath();report.schedule.forEach((r,i)=>{const x=10+i*630/Math.max(1,report.schedule.length-1),y=130-r[col]/max*108;i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.stroke();}
 $('courseSave').onclick=()=>download('course-demand.csv',demandCSV(report),'text/csv');$('courseAudit').onclick=()=>download('course-demand-audit.json',JSON.stringify(report,null,2));$('courseApply').onclick=()=>{try{apply(report);$('modal').close();}catch(e){$('courseError').textContent=e.message;}};
 }catch(e){report=null;$('courseReport').replaceChildren();$('courseError').textContent=e.message;}};
 }
 return open;
}
