import bounds from '../data/coarse-capacity-bounds.json';
import {upperBoundDemand,clockMinute,clockLabel} from './upper-bound.mjs';
import {setupAdvancedCourseUI} from './course-ui-advanced.js';
export function setupCourseUI(api){
 const {$,show,download,apply}=api,advanced=setupAdvancedCourseUI(api);
 let selected=0,inbound=29000,outbound=1000,halfWidth=10,clearanceMinutes=20,peakTime='09:00';
 function open(){
  const q=bounds.queries[selected];
  show('千人档 · 主入口压力测试',`<p>全部到场、全部走主入口，不区分楼宇。人数集中在峰值前后到达，峰后继续观察排队消散。</p><div class="geometry-grid"><label>进楼总人数<input id="boundIn" type="number" min="0" step="1000" value="${inbound}"></label><label>出楼总人数<input id="boundOut" type="number" min="0" step="1000" value="${outbound}"></label><label>高峰时刻<input id="boundPeak" type="time" value="${peakTime}"></label><label>高峰前后各 / 分钟<input id="boundHalf" type="number" min="1" max="60" value="${halfWidth}"></label><label>峰后观察 / 分钟<input id="boundClear" type="number" min="0" max="118" value="${clearanceMinutes}"></label></div><div id="boundPreview"></div><p class="hint">人数向上取整到 1,000。到达强度先升后降，高峰中点最高；到达结束后不再新增，保留观察时间。进出同用这个峰形。默认出楼 1,000 为场景假设。</p><button id="boundApply" class="primary">载入模拟器</button> <button id="boundSave">导出人数与依据</button><p id="boundError" role="status"></p><hr><b>已采集的 AIMS 容量参考 · ${bounds.term}</b><p>周一 · 主校区 · 所有楼宇 · ${bounds.retrievedDate}</p><div class="geometry-grid">${bounds.queries.map((r,i)=>`<div><b>${r.label}：${r.roundedUpperBound.toLocaleString()} 名额</b><p class="hint">查询 ${r.queryWindow} · ${r.courseCount} 门课程<br>原始 Cap 合计 ${r.capacitySum.toLocaleString()}</p><button id="boundRef${i}">用作进楼压力上界</button></div>`).join('')}</div><p class="hint">这是命中课程的全部课节名额，包含其他时间的课节；不是 9 点或 18 点的实际人数，也不是全校时点人数的严格上界。将这些名额集中到窗口内，是刻意偏高的压力测试。来源随配置与结果一起保存。</p><details><summary>数据来源 / 高级工具</summary><p><a href="https://www.cityu.edu.hk/sgs/student/masters/coursereg/schedule" target="_blank" rel="noreferrer">Master Class 官方字段说明</a>。不采集姓名或个人课表。</p><button id="boundSource">导出容量参考与范围</button> <button id="boundAdvanced">高级课程 CSV</button></details>`);
  const read=()=>{
   inbound=Number($('boundIn').value);outbound=Number($('boundOut').value);halfWidth=Number($('boundHalf').value);clearanceMinutes=Number($('boundClear').value);peakTime=$('boundPeak').value;
   if(!$('boundIn').value||!$('boundOut').value)throw Error('请填写进出人数，零人填 0');
   if(!$('boundHalf').value||!$('boundClear').value||!Number.isInteger(halfWidth))throw Error('请填写整数分钟，观察时间可以为 0');
   return upperBoundDemand({inbound,outbound,minutes:halfWidth*2,clearanceMinutes,windowStart:clockLabel(clockMinute(peakTime)-halfWidth),source:{...bounds,selectedReference:q.id,countsMatchReference:{in:inbound===q.roundedUpperBound,out:outbound===q.roundedUpperBound},countBasis:'手动设定的场景人数；匹配参考值时按该课程池容量包络解释'}});
  };
  const preview=()=>{try{const r=read(),mid=30+440*halfWidth/r.options.minutes,end=30+440*halfWidth*2/r.options.minutes;$('boundError').textContent='';$('boundPreview').innerHTML=`<svg viewBox="0 0 500 130" role="img" aria-label="三角形到达强度：${r.options.windowStart} 开始，${peakTime} 最高，${r.options.windowEnd} 停止新增" style="width:100%;max-height:160px"><path d="M30 95 L${mid} 20 L${end} 95 L470 95" fill="none" stroke="#089d98" stroke-width="3"/><path d="M30 95 L${mid} 20 L${end} 95 Z" fill="#089d98" opacity=".12"/><g font-size="12" fill="#506b7b" text-anchor="middle"><text x="30" y="118">${r.options.windowStart}</text><text x="${mid}" y="14">${peakTime} 最高</text><text x="${end}" y="118">${r.options.windowEnd}</text>${clearanceMinutes?`<text x="470" y="118">${clockLabel(clockMinute(r.options.windowEnd)+clearanceMinutes)}</text><text x="${(end+470)/2}" y="80">观察消散</text>`:''}</g></svg><p class="hint">${r.options.arrivalMinutes} 分钟到达 + ${clearanceMinutes} 分钟观察；峰值进楼约 ${Math.round(r.totals.in/halfWidth).toLocaleString()} 人/分钟（假设）。曲线为到达强度，实际到达时刻由固定种子随机抽样。</p>`;}catch(e){$('boundError').textContent=e.message;$('boundPreview').textContent='请调整参数以预览峰形。';}};
  for(const id of ['boundIn','boundOut','boundPeak','boundHalf','boundClear'])$(id).oninput=preview;
  preview();
  const attempt=fn=>{try{$('boundError').textContent='';fn(read());}catch(e){$('boundError').textContent=e.message;}};
  $('boundApply').onclick=()=>attempt(r=>{apply(r);$('modal').close();});
  $('boundSave').onclick=()=>attempt(r=>download('coarse-demand.json',JSON.stringify(r,null,2)));
  bounds.queries.forEach((r,i)=>$('boundRef'+i).onclick=()=>{selected=i;inbound=r.roundedUpperBound;outbound=Number($('boundOut').value)||0;peakTime=i?'18:00':'09:00';open();});
  $('boundSource').onclick=()=>download('aims-capacity-reference.json',JSON.stringify(bounds,null,2));
  $('boundAdvanced').onclick=advanced;
 }
 const launch=()=>{const r=api.current?.();if(r?.kind==='coarse-upper-bound'){inbound=r.totals.in;outbound=r.totals.out;halfWidth=(r.options.arrivalMinutes??20)/2;clearanceMinutes=r.options.clearanceMinutes??20;peakTime=r.options.peakTime??'09:00';selected=peakTime.startsWith('18')?1:0;}open();};
 $('courseDemand').onclick=launch;$('courseQuick').onclick=launch;
}
