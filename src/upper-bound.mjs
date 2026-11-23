// Fixed-count demand with an explicit peak shape, independent of capacity evidence.
export function ceilThousand(n){
 if(!Number.isFinite(n)||n<0)throw Error('人数必须为非负数');
 return Math.ceil(n/1000)*1000;
}
export function clockMinute(value){
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))throw Error('时间须为 HH:MM');
 return Number(value.slice(0,2))*60+Number(value.slice(3));
}
export function clockLabel(m){m=((Math.floor(m)%1440)+1440)%1440;return `${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;}
export function triangleCDF(t,width){const x=Math.max(0,Math.min(1,t/width));return x<=.5?2*x*x:1-2*(1-x)*(1-x);}
export function upperBoundDemand({inbound,outbound,minutes=20,clearanceMinutes=20,windowStart='08:50',source=null}){
 const totals={in:ceilThousand(inbound),out:ceilThousand(outbound)};
 if(!Number.isInteger(minutes)||minutes<2||minutes>120)throw Error('到达窗口须为 2–120 分钟');
 if(!Number.isInteger(clearanceMinutes)||clearanceMinutes<0||minutes+clearanceMinutes>120)throw Error('到达窗口加消散观察时间须不超过 120 分钟');
 if(Math.max(totals.in,totals.out)>72000)throw Error('单个方向最多支持 72,000 人');
 const start=clockMinute(windowStart),schedule=[];
 for(let i=0;i<minutes;i++){const share=triangleCDF(i+1,minutes)-triangleCDF(i,minutes);schedule.push([i,totals.in*share,totals.out*share]);}
 schedule.push([minutes,0,0]);
 return {kind:'coarse-upper-bound',verified:false,source,options:{minutes:minutes+clearanceMinutes,arrivalMinutes:minutes,clearanceMinutes,windowStart,windowEnd:clockLabel(start+minutes),peakTime:clockLabel(start+minutes/2),profile:'triangular',attendance:1,entryShare:1,exitShare:1,building:null,rounding:1000},totals,
  fixedArrivals:{in:totals.in,out:totals.out,minutes,profile:'triangular'},schedule,
  assumptions:['千人向上取整；全部到场、全部通过主入口。','固定总人数按对称三角分布到达：窗口中点最高，结束后无新增到达。','峰后时间仅观察消散；分布和人数都是压力场景假设，不是实测高峰。']};
}
