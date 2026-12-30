from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import PatternFill
root=Path(__file__).resolve().parents[1]
(root/'tmp').mkdir(exist_ok=True)
w=Workbook()
def sheet(s,name):
 s.title=name
 for a,v in {'B1':'번호','D1':'과목 또는 영역','G1':'학년','I1':'독서활동 상황'}.items():s[a]=v
 for r,values in enumerate([('1','공통','1','아몬드(손원평)'),('1','국어','1','기준밖(미확인), 아몬트(손원펑)'),('1','과학','2','아몬드(손원평)'),('2','국어','1','아몬드(손원평), 미완성(저자')],2):
  for c,v in zip([2,4,7,9],values):s.cell(r,c,v)
  s.merge_cells(start_row=r,start_column=9,end_row=r,end_column=15)
 s['I3'].fill=PatternFill('solid',fgColor='FFF0CC')
sheet(w.active,'학급A');sheet(w.create_sheet(),'학급B')
w.save(root/'tmp'/'batch-input.xlsx')
