"""Aggregate saved, visible AIMS course-index rows; no network or student data."""
from pathlib import Path
import json, hashlib, math
root=Path(__file__).resolve().parents[2]
sources=root/'sources'; data=root/'simulator/data'
queries=[('morning','周一上午查询','0900-1200','09:00–12:00',116),('evening','周一下午至晚间查询','1600-2300','16:00–23:00',141)]
records=[]
for id,label,suffix,window,expected in queries:
 p=sources/f'Master-Class-2026A-Monday-{suffix}{'.ax' if id=='evening' else ''}.json'; rows=json.loads(p.read_text())
 assert len(rows)==expected and len({(r['subject'],r['course']) for r in rows})==len(rows)
 total=sum(int(r['cap']) for r in rows)
 clean=[{k:r[k] for k in ['subject','course','title','cap']} for r in rows]
 (data/f'aims-{id}-course-capacities.json').write_text(json.dumps(clean,ensure_ascii=False,indent=2))
 records.append(dict(id=id,label=label,queryWindow=window,courseCount=len(rows),capacitySum=total,roundedUpperBound=math.ceil(total/1000)*1000,sourceFile=p.name,sha256=hashlib.sha256(p.read_bytes()).hexdigest()))
result=dict(kind='course-capacity-envelope',term='Semester A 2026/27',retrievedDate='2026-10-19',campus='Main Campus',day='Monday',buildingFilter=None,source='CityU AIMS Master Class Schedule',sourceUrl='https://banweb.cityu.edu.hk/pls/PROD/hwscrssh_cityu.P_SelTerm',queries=records,
 limitation='Cap 为命中课程全部课节的名额合计。查询用于选择课程池，未验证筛选对时间相交课程的完整性；不是指定时刻/全校去重人数的严格上界。仅作该课程池在满额、全部走主入口假设下的宽松容量包络。将其集中到仿真窗口是压力测试假设。')
(data/'coarse-capacity-bounds.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(records,ensure_ascii=False,indent=2))
