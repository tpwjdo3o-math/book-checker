from pathlib import Path
from openpyxl import load_workbook
from zipfile import ZipFile
p=Path('tmp');a=load_workbook(p/'batch-input.xlsx');b=load_workbook(p/'batch-corrected.xlsx')
for s in a:
 t=b[s.title]
 assert t['I3'].value=='기준밖(미확인), 아몬드(손원평)'
 assert str(s.merged_cells)==str(t.merged_cells)
 for row in s:
  for c in row:
   if c.coordinate!='I3': assert c.value==t[c.coordinate].value
   assert c.style_id==t[c.coordinate].style_id
with ZipFile(p/'batch-input.xlsx') as x, ZipFile(p/'batch-corrected.xlsx') as y:
 changed=[n for n in x.namelist() if x.read(n)!=y.read(n)]
 assert set(changed)=={'xl/worksheets/sheet1.xml','xl/worksheets/sheet2.xml'},changed
print('MULTI-SHEET XLSX PRESERVATION PASSED: only intended cells changed; other values, styles and merges preserved')
