// Course-based demand is an explicit scenario, never observed gate traffic.
export const COURSE_COLUMNS=['term','crn','course','section','days','start','end','date_from','date_to','building','room','cap','avail','enrolled','source_url','retrieved_at'];
export const COURSE_TEMPLATE=COURSE_COLUMNS.join(',')+'\n';
export function csvRows(text){
 const rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(!quoted&&(c===','||c==='\n'||c==='\r')){row.push(cell);cell='';if(c!==','){if(row.some(x=>x.trim()))rows.push(row);row=[];if(c==='\r'&&text[i+1]==='\n')i++;}}else cell+=c;}
 if(quoted)throw Error('CSV 引号没有闭合');row.push(cell);if(row.some(x=>x.trim()))rows.push(row);return rows;
}
export function parseCourses(text){
 const rows=csvRows(text.replace(/^\uFEFF/,''));if(!rows.length)throw Error('课程表为空');const header=rows.shift().map(x=>x.trim().toLowerCase());
 for(const key of ['term','crn','days','start','end','date_from','date_to','building'])if(!header.includes(key))throw Error(`缺少课程字段 ${key}，请使用课程模板`);
 if(new Set(header).size!==header.length)throw Error('CSV 存在重复字段');
 return rows.map((r,i)=>{if(r.length!==header.length)throw Error(`第 ${i+2} 行列数不一致`);return Object.fromEntries(header.map((k,j)=>[k,r[j].trim()]));});
}
export function clockMinute(s){if(!/^\d{2}:\d{2}$/.test(s))throw Error(`时间须为 HH:MM：${s}`);const [h,m]=s.split(':').map(Number);if(h>23||m>59)throw Error(`无效时间：${s}`);return h*60+m;}
function dateValue(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||new Date(s+'T00:00:00Z').toISOString().slice(0,10)!==s)throw Error(`无效日期：${s}`);return new Date(s+'T00:00:00Z');}
const DAY={M:1,MON:1,MONDAY:1,T:2,TUE:2,TUESDAY:2,W:3,WED:3,WEDNESDAY:3,R:4,THU:4,THURSDAY:4,F:5,FRI:5,FRIDAY:5,S:6,SAT:6,SATURDAY:6,U:0,SUN:0,SUNDAY:0};
function daysValue(s){const tokens=s.toUpperCase().split(/[\s;,/]+/).filter(Boolean);if(!tokens.length||tokens.some(x=>DAY[x]===undefined))throw Error('星期须用 Mon Tue Wed Thu Fri Sat Sun（空格分隔）');return tokens.map(x=>DAY[x]);}
function count(s){if(s===undefined||String(s).trim()==='')return null;const n=Number(s);return Number.isInteger(n)&&n>=0?n:null;}
export function courseSize(row){
 const actual=count(row.enrolled);if(actual!==null)return {size:actual,basis:'enrolled'};
 const cap=count(row.cap),avail=/^full$/i.test(row.avail||'')?0:count(row.avail);
 if(cap!==null&&avail!==null&&avail<=cap)return {size:cap-avail,basis:'cap-minus-avail'};
 return {size:null,basis:'unknown'};
}
// Integrate a triangular density over each minute: preserves total expected trips.
function triangularCDF(x,a,m,b){if(x<=a)return 0;if(x>=b)return 1;if(x<=m)return (x-a)**2/((b-a)*(m-a));return 1-(b-x)**2/((b-a)*(b-m));}
export function estimateDemand(courses,options={}){
 const o={date:'',term:'',windowStart:'08:30',minutes:60,building:'YEUNG',attendance:.8,entryShare:.35,exitShare:.25,arrivalLead:30,arrivalMode:10,departureSpread:20,departureMode:5,...options};
 const day=dateValue(o.date).getUTCDay(),start=clockMinute(o.windowStart);
 if(!o.term.trim())throw Error('必须指定学期，与课程表 term 一致');
 for(const k of ['attendance','entryShare','exitShare'])if(!Number.isFinite(o[k])||o[k]<0||o[k]>1)throw Error(`${k} 必须在 0 与 1 之间`);
 if(!Number.isInteger(o.minutes)||o.minutes<1||o.minutes>120||start+o.minutes>1440)throw Error('窗口须为 1–120 分钟且不跨日');
 for(const [span,mode] of [['arrivalLead','arrivalMode'],['departureSpread','departureMode']])if(!Number.isFinite(o[span])||o[span]<1||o[span]>180||!Number.isFinite(o[mode])||o[mode]<=0||o[mode]>=o[span])throw Error('峰值偏移必须大于 0 且小于分布时长（1–180 分钟）');
 const schedule=Array.from({length:o.minutes},(_,i)=>[i,0,0]),warnings=[],used=[],seen=new Map();let duplicateRows=0,unknownSize=0,invalidRows=0,matched=0;
 for(const [index,row] of courses.entries()){
  if(row.term!==o.term)continue;
  if(o.building.trim()&&row.building.toUpperCase()!==o.building.trim().toUpperCase())continue;
  try{
   if(!row.crn)throw Error('缺少 CRN');
   const from=dateValue(row.date_from),to=dateValue(row.date_to);if(from>to)throw Error('授课日期倒置');
   const days=daysValue(row.days),a=clockMinute(row.start),b=clockMinute(row.end);if(b<=a)throw Error('结束时间必须晚于开始时间');
   if(o.date<row.date_from||o.date>row.date_to||!days.includes(day))continue;
   const key=[row.term,row.crn,row.start,row.end,o.date].join('|'),size=courseSize(row);
   if(seen.has(key)){if(seen.get(key)!==size.size)throw Error('同一 CRN 同一时间人数冲突，需核对源数据');duplicateRows++;continue;}seen.set(key,size.size);matched++;
   if(size.size===null){unknownSize++;warnings.push(`第 ${index+2} 行 ${row.crn} 人数缺失，未计入需求`);continue;}
   const n=size.size*o.attendance;let includedIn=0,includedOut=0;
   for(const slot of schedule){const t=start+slot[0];const incoming=n*o.entryShare*(triangularCDF(t+1,a-o.arrivalLead,a-o.arrivalMode,a)-triangularCDF(t,a-o.arrivalLead,a-o.arrivalMode,a));const outgoing=n*o.exitShare*(triangularCDF(t+1,b,b+o.departureMode,b+o.departureSpread)-triangularCDF(t,b,b+o.departureMode,b+o.departureSpread));slot[1]+=incoming;slot[2]+=outgoing;includedIn+=incoming;includedOut+=outgoing;}
   used.push({crn:row.crn,course:row.course,section:row.section,start:row.start,end:row.end,building:row.building,room:row.room,...size,expectedIn:includedIn,expectedOut:includedOut,source_url:row.source_url||'',retrieved_at:row.retrieved_at||''});
  }catch(e){invalidRows++;warnings.push(`第 ${index+2} 行：${e.message}`);}
 }
 if(!used.length)throw Error('选定日期、学期及楼宇没有可用人数的课程；请检查数据及筛选条件。'+warnings.slice(0,3).join('；'));
 if(invalidRows)throw Error('课程数据存在错误，未生成需求：'+warnings.join('；'));
 if(used.some(x=>!x.source_url||!x.retrieved_at))warnings.push('部分课程缺少来源链接或采集时间，不能作为已核验的学校数据。');
 warnings.push('课程合计为班次人次，非去重学生数；入口比例包含连堂、跨楼、其他入口及留校影响。未自动识别交叉挂牌课程、假日或临时取消。');
 schedule.push([o.minutes,0,0]); // No extrapolation beyond the selected window.
 const totals={in:schedule.reduce((s,r)=>s+r[1],0),out:schedule.reduce((s,r)=>s+r[2],0)};
 return {kind:'course-based-estimate',options:o,coverage:{inputRows:courses.length,matchedMeetings:matched,usedMeetings:used.length,unknownSize,duplicateRows},totals,schedule,used,warnings,generatedAt:new Date().toISOString()};
}
export function demandCSV(report){return 'minute,in_per_min,out_per_min\n'+report.schedule.map(r=>r.map(n=>Number(n.toFixed(6))).join(',')).join('\n')+'\n';}
