// node page.js → install/index.html
const fs = require('fs');
const code = fs.readFileSync(__dirname + '/bookmarklet.txt', 'utf8').replace(/&/g, '&amp;').replace(/</g, '&lt;');
fs.mkdirSync(__dirname + '/install', { recursive: true });
fs.writeFileSync(__dirname + '/install/index.html', `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8">
<title>다음 편 미리 번역</title>
<meta name="claude:search" content="콜로모 번역기에서 다음 편을 미리 번역하는 북마클릿 설치 페이지. 버튼으로 코드를 복사해 휴대폰 북마크 주소에 붙여 넣는다. 안드로이드 크롬과 아이폰 사파리 설치 순서, 사용법이 있는 초록색 단일 페이지.">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{color-scheme:light dark;--bg:light-dark(#f5f7f2,#121611);--ink:light-dark(#10240f,#e9f0e6);--top:light-dark(#add8a8,#234a22);--line:light-dark(#9db59a,#3d5a3b);--btn:light-dark(#163d15,#c9eec4);--btnink:light-dark(#fff,#10240f)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 Pretendard,"Apple SD Gothic Neo","Noto Sans KR",system-ui,sans-serif;word-break:keep-all;overflow-wrap:anywhere}
header,main{padding:clamp(28px,6vw,56px) max(5vw,16px)}
header{background:var(--top)}
header>*,main>*{max-width:42rem;margin-inline:auto}
h1{font-size:clamp(32px,8vw,46px);line-height:1.1;margin-block:0 .75rem;letter-spacing:-.03em}
h2{font-size:22px;line-height:1.3;margin-block:2.25rem .5rem}
main>h2:first-child{margin-top:0}
p{margin-block:0 1rem}
button{display:block;width:100%;min-height:60px;border:0;border-radius:8px;background:var(--btn);color:var(--btnink);font:inherit;font-size:18px;font-weight:600;cursor:pointer}
button:focus-visible,textarea:focus-visible,summary:focus-visible{outline:3px solid var(--ink);outline-offset:3px}
ol,ul{padding-left:1.4rem;margin-block:0 1rem}li{margin-block:.4rem}
summary{min-height:44px;padding-block:.6rem;cursor:pointer}
header details{margin-top:.5rem}
textarea{width:100%;height:9rem;font:13px/1.4 monospace;word-break:break-all;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:.75rem}
</style></head><body>
<header>
<h1>다음 편 미리 번역</h1>
<p>콜로모 번역기에서 지금 편을 읽는 동안 다음 편을 번역해 둡니다. 이 페이지를 휴대폰에서 열고 코드를 복사하세요.</p>
<p>코드가 한자처럼 보이는 것이 정상입니다. 짧게 압축한 것이라 그대로 붙여 넣으면 됩니다.</p>
<button id="copy" type="button" aria-live="polite">코드 복사</button>
<details id="manual"><summary>복사가 안 되면 직접 선택하기</summary><textarea id="code" readonly spellcheck="false" aria-label="북마클릿 코드">${code}</textarea></details>
</header>
<main>
<h2>안드로이드 크롬에 설치</h2>
<ol><li>아무 페이지나 북마크에 추가합니다.</li><li>북마크 목록에서 방금 추가한 북마크의 <b>수정</b>을 엽니다.</li><li>이름을 <b>미리번역</b>으로 바꿉니다.</li><li>URL을 모두 지우고, 복사한 코드를 붙여 넣습니다.</li></ol>
<p><b>실행:</b> 콜로모 페이지에서 주소창에 “미리번역”을 입력하고, 목록에 나온 북마크를 누릅니다. 북마크 목록에서 바로 누르면 작동하지 않을 수 있습니다.</p>
<h2>아이폰 사파리에 설치</h2>
<ol><li>아무 페이지나 북마크에 추가합니다.</li><li>책갈피 목록에서 <b>편집</b>을 누르고 그 북마크를 엽니다.</li><li>이름을 <b>미리번역</b>으로 바꿉니다.</li><li>주소를 모두 지우고, 복사한 코드를 붙여 넣습니다.</li></ol>
<p><b>실행:</b> 콜로모 페이지를 연 상태에서 책갈피 목록의 “미리번역”을 누릅니다.</p>
<h2>사용하기</h2>
<ul><li>콜로모에서 소설을 열고 한 번만 실행합니다. 새로고침하거나 탭을 다시 열면 또 실행해야 합니다.</li><li>오른쪽 아래 표시가 “1편 준비됨”이 되면 바로 넘길 수 있습니다. 그 전에 넘겨도 됩니다.</li><li>표시를 누르면 <b>미리 번역할 편 수</b>(1~100편, 최신화까지)와 <b>동시에 번역할 편 수</b>(API 키 개수까지)를 고를 수 있습니다. 동시에 번역할 편 수는 키가 2개 이상일 때 나오며, 서버가 느리면 자동으로 줄었다가 빨라지면 고른 수까지 다시 늘어납니다.</li><li>읽는 화면 맨 위에서 번역 노트를 고치고 <b>이 편 다시 번역</b>을 누르면 새 설정으로 다시 번역합니다.</li><li>번역 서버가 5분 동안 응답하지 않으면 다음 API 키로 넘어가고, 실패하면 최대 3번 자동으로 다시 시도합니다.</li><li><b>⚠ 사이트 변경 확인</b>이 나오면 콜로모가 업데이트되어 이 기능이 맞지 않게 된 것일 수 있습니다.</li><li>번역 중에는 다른 앱으로 가거나 화면을 끄지 마세요.</li><li>콜로모의 다운로드 버튼을 쓰려면 미리 번역을 먼저 끄세요.</li></ul>
</main>
<script>{
const b=document.getElementById('copy'),c=document.getElementById('code'),m=document.getElementById('manual');
b.addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText(c.value);b.textContent='복사했습니다';}
  catch{m.open=true;c.focus();c.select();b.textContent='아래 코드를 길게 눌러 복사하세요';}
  setTimeout(()=>{b.textContent='코드 복사'},4000);
});
}</script></body></html>`);
