from pathlib import Path
import csv
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader
from openpyxl import Workbook
from openpyxl.styles import PatternFill,Font,Alignment

ROOT=Path(__file__).resolve().parent
OUT=ROOT/'output'/'pdf';OUT.mkdir(parents=True,exist_ok=True)
(ROOT/'samples').mkdir(exist_ok=True);(ROOT/'tmp').mkdir(exist_ok=True)
pdfmetrics.registerFont(TTFont('Korean','C:/Windows/Fonts/malgun.ttf'))
pdfmetrics.registerFont(TTFont('KoreanBold','C:/Windows/Fonts/malgunbd.ttf'))
W,H=595.28,841.89
GREEN=HexColor('#205c49');INK=HexColor('#20352f');MUTED=HexColor('#63746a')
def base(c,n,label):
 c.setFillColor(HexColor('#f4f5ef'));c.rect(0,0,W,H,fill=1,stroke=0)
 c.setFillColor(GREEN);c.setFont('KoreanBold',12);c.drawString(42,H-42,'책맞춤 | Open API 활용 계획서')
 c.setFillColor(MUTED);c.setFont('Korean',8);c.drawRightString(W-42,H-42,label)
 c.setStrokeColor(HexColor('#d5dfd0'));c.line(42,45,W-42,45)
 c.setFillColor(MUTED);c.drawString(42,29,'제작: 갓세정선생님  |  실제 학생 정보 미포함');c.drawRightString(W-42,29,str(n))
def text(c,x,y,s,size=10,color=INK,bold=False):
 c.setFont('KoreanBold' if bold else 'Korean',size);c.setFillColor(color);c.drawString(x,y,s)
def lines(c,y,items,size=10,leading=19):
 for s in items:text(c,42,y,s,size);y-=leading
 return y
def heading(c,y,num,title):
 text(c,42,y,num,10,GREEN,True);text(c,70,y,title,14,INK,True);return y-28

books=[('별을 새는 교실','김탐구'),('숲에서 찾은 질문','이관찰'),('내일의 작은 도서관','박기럭')]
wb=Workbook();ws=wb.active;ws.title='도서목록';ws.append(['순번','독서 목록']);
for i,(t,a) in enumerate(books,1):ws.append([i,f'{t}({a})'])
ws.column_dimensions['B'].width=48;wb.save(ROOT/'samples'/'도서목록_연습.xlsx')
wf=Workbook();sf=wf.active;sf.title='도서목록';sf['B1']='독서 목록';sf['B2']='별을 새는 교실(김탐구), 숲에서 찾은 질문(이관찰)';sf['B3']='내일의 작은 도서관(박기럭)';sf['C2']='다른 열의 내용';sf['B4']='=1+2';sf.column_dimensions['B'].width=65;sf.row_dimensions[2].height=45;sf['B2'].fill=PatternFill('solid',fgColor='FFF0CC');sf['B2'].font=Font(name='맑은 고딕',bold=True,size=12);sf['B2'].alignment=Alignment(wrap_text=True);sf.freeze_panes='B2';sf.merge_cells('D1:E1');sf['D1']='병합 유지';other=wf.create_sheet('다른시트');other['A1']='변경하지 않을 시트';other['B2']='=SUM(1,2)';wf.save(ROOT/'samples'/'양식보존_연습.xlsx')
cp=canvas.Canvas(str(ROOT/'samples'/'도서목록_연습.pdf'),pagesize=(W,H));cp.setFont('Korean',12)
for i,(t,a) in enumerate(books):cp.drawString(45,H-60-i*30,f'{t}({a})')
cp.save()
with (ROOT/'samples'/'기준목록_연습.csv').open('w',encoding='utf-8-sig',newline='') as f:
 writer=csv.writer(f);writer.writerow(['title','author','publisher','isbn'])
 writer.writerows([['별을 세는 교실','김탐구','연습용 출판사',''],['숲에서 찾은 질문','이관찰','연습용 출판사',''],['내일의 작은 도서관','박기록','연습용 출판사','']])

c=canvas.Canvas(str(OUT/'책맞춤_API활용계획서.pdf'),pagesize=(W,H));c.setTitle('책맞춤 - 서지 정보 제공 서비스 활용 계획서');c.setAuthor('갓세정선생님')
base(c,1,'개발계정 신청 첨부용 · 개발 중')
text(c,42,746,'독서 목록의 표기 오류를 줄이는',17,INK,True)
text(c,42,710,'책맞춤',32,GREEN,True)
text(c,42,681,'생활기록부 도서명·저자명 확인 및 유사 도서 후보 추천',12)
y=heading(c,635,'01','개발 목적 및 대상')
y=lines(c,y,['교사가 생활기록부 독서 목록의 책이름과 저자명을 확인할 수 있도록 돕는',
'업무 보조 웹앱을 개발합니다. 책이름(저자) 형식으로 입력된 항목을 분리하고,',
'국립중앙도서관 서지정보와 비교해 표기 차이와 검토할 후보를 제시합니다.',
'책 이름과 저자에 오타가 있어도 후보를 찾아 교사가 최종 판단하도록 합니다.'])
y=heading(c,y-24,'02','신청 서비스 및 활용 데이터')
y=lines(c,y,['신청 서비스: 문화체육관광부 국립중앙도서관_서지 정보 제공 서비스',
'공공데이터포털 목록 식별자: 15154402',
'활용 예정: 도서 정보 서비스의 표제명(label)·ISBN(isbn) 검색,',
'도서와 저자의 관계 정보 및 응답에서 확인할 수 있는 서지 항목',
'대조 항목: 도서명, 저자명, ISBN, 출판사, 판본·권차 등 식별 보조 정보',
'저자명이 식별자나 연결값으로 제공되면 관계 조회와 추가 데이터가 필요한지',
'활용가이드 및 실제 응답으로 확인하고, 저자명이 확인된 후보만 제시합니다.'])
y=heading(c,y-24,'03','현재 개발 상태')
y=lines(c,y,['파일 가져오기, 괄호 형식 분리, 수동 수정, 글자 유사도에 따른 후보 비교,',
'후보 선택·원문 유지·판단 보류, 검토 CSV 및 원본 양식의 수정본 XLSX를 제공합니다.',
'현재 비교는 가상 예시 또는 사용자가 제공한 기준 목록으로 수행합니다.',
'API 인증키 발급 전으로 실제 국립중앙도서관 조회·정확도 검증은 미수행입니다.',
'스캔 PDF의 OCR과 구형 XLS 파일은 현재 지원하지 않습니다.'])
c.showPage();base(c,2,'서비스 흐름 및 개인정보 처리')
text(c,42,748,'확인 과정은 선생님이 결정합니다.',21,GREEN,True)
y=heading(c,700,'04','서비스 처리 흐름')
steps=[('파일 불러오기','XLSX·CSV·텍스트 PDF 또는 직접 붙여넣기'),('도서 항목 확인','책이름(저자) 분리 후 원문과 비교·수정'),('서지정보 조회 예정','제목·ISBN 및 필요한 저자 관계 정보로 후보 수집'),('유사 후보 비교','제목·저자 유사도, 출판사·ISBN 등 확인'),('교사 검토 및 내보내기','후보 선택 / 원문 유지 / 판단 보류 → CSV 저장')]
for i,(t,d) in enumerate(steps,1):
 c.setFillColor(HexColor('#e7eddf'));c.roundRect(42,y-46,W-84,55,7,fill=1,stroke=0)
 text(c,55,y-10,f'{i:02d}',11,GREEN,True);text(c,88,y-9,t,11,INK,True);text(c,88,y-29,d,9)
 y-=67
y=heading(c,y-9,'05','오타 후보를 추천하는 방법')
y=lines(c,y,['띄어쓰기·문장부호를 정규화하고 편집 거리와 한글 자모 유사도를 비교합니다.',
'현재 점수는 제목 75%, 저자 25%를 조합한 휴리스틱이며 정답 확률이 아닙니다.',
'API 연결 후에는 검색 결과가 적을 때 제목 일부 등으로 검색을 넓힐 예정입니다.',
'유사 후보가 없거나 동명 도서·판본을 구분하기 어려우면 미확인으로 남깁니다.',
'자료에 없는 책을 생성하지 않으며, 자동으로 생활기록부를 수정하지 않습니다.'],9,17)
y=heading(c,y-18,'06','개인정보 처리 및 API 이용 계획')
y=lines(c,y,['학생 이름·학번을 지운 파일을 올리도록 업로드 영역에 빨간 안내를 표시합니다.',
'연결 후에는 교사가 확인한 도서 검색어와 식별값만 API로 전송할 계획입니다.',
'성명·학번·생활기록부 원문·파일은 검색 요청에 포함하지 않도록 설계합니다.',
'인증키는 공개 코드에 포함하지 않고, 운영 시 서버의 비밀 설정으로 보호합니다.',
'동일 검색어 중복 조회 방지, 호출 간격·한도 관리 및 오류·재시도를 구현할 예정입니다.'],9,17)
c.showPage();base(c,3,'화면 및 기대 효과')
text(c,42,746,'교사가 검토하는 도서 목록 화면',20,GREEN,True)
shot=ROOT/'tmp'/'screen-1280.png'
if shot.exists():
 from PIL import Image
 im=Image.open(shot);im=im.crop((0,0,im.width,min(im.height,900)));img=ImageReader(im)
 width=W-84;height=width*im.height/im.width;c.drawImage(img,42,725-height,width,height)
 y=725-height-24
 text(c,42,y,'개발 중인 웹앱 캡처 · 연습용 가상 도서 데이터',8,MUTED);y-=30
else:
 y=heading(c,702,'07','화면 구성 및 예시')
 y=lines(c,y,['1단계: 파일을 고르고 엑셀의 시트·도서 목록 열을 선택합니다.',
'2단계: 추출된 제목과 저자를 원문과 대조하며 수정합니다.',
'3단계: 비교 후보의 제목·저자·출판사·ISBN을 확인하고 선택합니다.'])
 c.setFillColor(HexColor('#e7eddf'));c.roundRect(42,y-125,W-84,115,8,fill=1,stroke=0)
 text(c,58,y-31,'입력: 별을 새는 교실(김탐구)',12,INK,True)
 text(c,58,y-61,'혹시 이 책일까요? → 별을 세는 교실(김탐구)',11,GREEN,True)
 text(c,58,y-87,'[이 책으로 선택]   [원문 유지]   [판단 보류]',10)
 text(c,42,y-148,'위 제목과 저자는 설명을 위한 가상 예시입니다. 실제 서지정보가 아닙니다.',8,MUTED);y-=185
y=heading(c,y,'08','기대 효과 및 검증 계획')
y=lines(c,y,['반복적인 도서명·저자명 대조 시간을 줄이고 오타 의심 항목을 먼저 살핍니다.',
'검토자가 원문과 후보를 함께 확인해 잘못된 자동 정정을 예방합니다.',
'승인 후 API 응답, 저자 관계, 동명 도서·번역서·공저·판본을 사례별 검증하고,',
'원본 서식이 다른 XLSX·PDF와 실제 기기에서도 입력 및 결과를 확인할 예정입니다.'],9,17)
y=heading(c,y-18,'09','서비스 안내 및 참고 출처')
y=lines(c,y,['개발 서비스명: 책맞춤 | 현재 로컬 개발 버전, 공개 서비스 URL 없음',
'자료 출처: 국립중앙도서관 / 공공데이터포털 서지 정보 제공 서비스',
'https://www.data.go.kr/data/15154402/openapi.do',
'제공처에 표시된 이용허락범위: 제한 없음. 연결 시 제공처 출처를 표기합니다.',
'본 문서는 활용 목적을 설명하는 개발 계획서이며 승인·서비스 완료 증명이 아닙니다.'],8,16)
c.save()
print(OUT/'책맞춤_API활용계획서.pdf')
