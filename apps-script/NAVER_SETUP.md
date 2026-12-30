# 네이버 도서 자동 보완 검색 연결

현재 공개 화면의 네이버·예스24 직접 검색 버튼은 별도 키 없이 사용할 수 있습니다. **네이버 자동 일괄 보완 검색은 키 등록과 검색 서버 코드 업데이트를 마쳐야 활성화됩니다.** 예스24 자동 API는 아직 연결하지 않았습니다.

1. [네이버 개발자센터](https://developers.naver.com/)에서 애플리케이션을 등록하고 **검색 API**를 선택합니다. 약관 동의와 키 발급은 소유자가 직접 진행합니다. 서비스 주소를 묻는 경우 `https://tpwjdo3o-math.github.io/book-checker/`를 사용합니다.
2. 발급된 Client ID와 Client Secret은 채팅·GitHub·구글 시트 셀에 보내지 않습니다.
3. 기존 [책맞춤 검색 서버](https://script.google.com/u/0/home/projects/1jisHYFZZ99dFB_nuksW8TSI6AFCNl6Zc7Fbr2MGbTV5RRfk2DdpFtYJa/edit)의 **프로젝트 설정 → 스크립트 속성**에 `NAVER_CLIENT_ID`, `NAVER_CLIENT_SECRET`을 추가합니다. 기존 `NL_SERVICE_KEY`는 유지합니다. 선택 사항인 `NAVER_DAILY_LIMIT`의 기본값은 1000입니다.
4. 이 폴더의 최신 [Code.gs](Code.gs)로 서버 코드를 교체하고 저장합니다. 키는 이 코드에 직접 쓰지 않습니다. **배포 → 배포 관리 → 기존 웹 앱 수정 → 새 버전**으로 반영하면 기존 `/exec` 주소를 유지할 수 있습니다. 기존 실행 사용자와 접근 범위는 바꿀 필요가 없습니다.
5. `/exec?action=status`에서 `providers.naver`가 `true`인지 확인합니다. 상태 응답에는 키가 포함되지 않습니다. 웹앱을 새로고침한 뒤 파일을 다시 올리면 도서관에서 확인하지 못한 책만 네이버로 보완 검색합니다.

화면에는 네이버 검색 결과임을 구분해서 표시합니다. API로 받은 제목·저자·출판사·ISBN·출처 링크만 이용하고, 책 소개와 표지 이미지는 수집하지 않습니다. 검색어는 책 제목과 부분 제목이며 학생 번호·이름·전체 파일은 전송하지 않습니다.

공식 규격: [네이버 책 검색 API](https://developers.naver.com/docs/serviceapi/search/book/book.md). `https://openapi.naver.com/v1/search/book.json`을 서버에서 호출하고, 두 인증 값은 HTTP 헤더로만 전달합니다. 네이버 또는 Google 할당량과 앱의 공유 요청 제한이 적용됩니다.
