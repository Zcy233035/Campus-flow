"""Normalize read-only browser accessibility snapshots, preserving evidence paths."""
from pathlib import Path
import re, json, csv, hashlib
ROOT=Path(__file__).resolve().parents[1]
SOURCES=ROOT.parent/'sources'
index=json.loads((SOURCES/'Master-Class-2026A-Monday.json').read_text())
lookup={c['subject']+c['course']:c for c in index}
fields='term crn course section days start end date_from date_to building room cap avail enrolled source_url retrieved_at'.split()
def rows_from_ax(text):
 rows=[];row=None;cell=None;depth=0
 for line in text.splitlines():
  level=len(line)-len(line.lstrip('\t'))
  m=re.match(r'\s*\d+ row(?:\s|$)',line)
  if m:
   if row is not None:
    if cell is not None:row.append(cell.strip())
    rows.append(row)
   row=[];cell=None;depth=level
  elif row is not None and level<=depth:
   if cell is not None:row.append(cell.strip())
   rows.append(row);row=None;cell=None
  elif row is not None and re.match(r'\s*\d+ (单元格|列标题)',line):
   if cell is not None:row.append(cell.strip())
   cell=''
  elif cell is not None:
   m=re.match(r'\s*\d+ (?:文本|text) (.*)',line)
   if m:cell+=' '+m[1]
 if row is not None:
  if cell is not None:row.append(cell.strip())
  rows.append(row)
 return rows
out=[];issues=[];coverage=[]
for p in sorted((SOURCES/'monday-details').glob('*.ax.txt')):
 code=p.name.split('.')[0];text=p.read_text();course=lookup[code];rows=rows_from_ax(text)
 stamp=re.search(r'As of\s+October 19, 2026 (\d{2}:\d{2})',text)
 retrieved='2026-10-19T'+(stamp[1] if stamp else '00:00')+':00+08:00'
 found=0
 for cells in rows:
  if len(cells)<2 or not re.fullmatch(r'\d{5}',cells[0]):continue
  if len(cells)!=16:issues.append({'course':code,'reason':'unexpected column count','cells':cells});continue
  crn,section,credit,campus,web,level,avail,cap,wait,date,day,time,building,room,instructor,language=cells
  d=re.fullmatch(r'(\d{2})/(\d{2})/(\d{4}) - (\d{2})/(\d{2})/(\d{4})',date)
  t=re.fullmatch(r'(\d{2}:\d{2}) - (\d{2}:\d{2})',time)
  if not d or not t or day not in ['M','T','W','R','F','S','U']:
   issues.append({'course':code,'reason':'nonstandard meeting','cells':cells});continue
  out.append(dict(zip(fields,['Semester A 2026/27',crn,code,section,day,t[1],t[2],f'{d[3]}-{d[2]}-{d[1]}',f'{d[6]}-{d[5]}-{d[4]}',building,room,cap,avail,'',course['url'],retrieved])))
  found+=1
 coverage.append({'course':code,'parsedMeetings':found,'source':p.name,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()})
with (ROOT/'data/master-class-2026A.csv').open('w') as f:
 w=csv.DictWriter(f,fieldnames=fields);w.writeheader();w.writerows(out)
report={'scope':'Main Campus, Semester A 2026/27, courses with Monday meetings; acquisition in progress','courseIndexCount':len(index),'capturedCourses':len(coverage),'parsedMeetingRows':len(out),'issues':issues,'sources':coverage}
(ROOT/'data/master-class-coverage.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
print(json.dumps({k:v for k,v in report.items() if k!='sources'},ensure_ascii=False,indent=2))
