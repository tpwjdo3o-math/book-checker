from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import PatternFill
root=Path(__file__).resolve().parents[1]
(root/'tmp').mkdir(exist_ok=True)
w=Workbook();s=w.active;s.title='도서목록'
for address,text in {'B1':'번호','D1':'과목 또는 영역','G1':'학년','I1':'독서활동 상황'}.items():s[address]=text
rows=[('1','공통','1','별을 세는 교실(김탐구)'),('1','국어','1','별을 새는 교실(김탐구)'),('1','공통','2','별을 세는 교실(김탐구)'),('2','공통','1','별을 세는 교실(김탐구)'),('3','국어','1','숲에서 찾은 질문(이관찰)'),('3','과학','1','숲에서 찾은 질문(이관찰)')]
for r,(student,subject,grade,book) in enumerate(rows,2):
 for col,value in [(2,student),(4,subject),(7,grade),(9,book)]:s.cell(r,col,value)
 s.merge_cells(start_row=r,start_column=9,end_row=r,end_column=15)
s['I3'].fill=PatternFill('solid',fgColor='FFF0CC');w.save(root/'tmp'/'duplicates-input.xlsx')
