// node release.js → docs/ (GitHub Pages에 올릴 파일 두 개)
// ahead.js는 원본 그대로라 길이 제한이 없고, 북마크에는 이 파일을 불러오는 짧은 코드만 들어갑니다.
const fs = require('fs');
const mark = '/*ahead*/';
const src = fs.readFileSync(__dirname + '/ahead.src.js', 'utf8').replace(/^\/\/.*\n/, '');
new Function(src);
fs.mkdirSync(__dirname + '/docs', { recursive: true });
fs.writeFileSync(__dirname + '/docs/ahead.js', mark + ' // 콜로모 다음 편 미리 번역\n' + src);

// 받은 코드는 저장해 두었다가, 다음에 못 불러오면 그것을 씁니다. 엉뚱한 페이지가 오면(와이파이 로그인 등) 쓰지 않습니다.
const loader = `(async()=>{if(window.__ahead)return __ahead.open();let c,k='ah-code';try{const r=await fetch('URL',{cache:'no-cache',signal:AbortSignal.timeout(8000)});c=await r.text();if(!r.ok||!c.startsWith('${mark}'))throw 0;try{localStorage.setItem(k,c)}catch{}}catch{c=localStorage.getItem(k)}c?(0,eval)(c):alert('미리번역을 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.')})();`;
new Function(loader);

let h = fs.readFileSync(__dirname + '/install/index.html', 'utf8');
const rep = (a, b) => { const n = h.replace(a, () => b); if (n === h) throw new Error('match: ' + a); h = n; };
rep(/<meta name="claude:search"[^>]*>\n/, '');
rep(/(?<=aria-label="북마클릿 코드">)[^]*?(?=<\/textarea>)/, '');
rep('<p>코드가 한자처럼 보이는 것이 정상입니다. 짧게 압축한 것이라 그대로 붙여 넣으면 됩니다.</p>',
  '<p>한 번만 등록하면 됩니다. 북마크를 누를 때마다 최신 버전을 불러오므로, 업데이트할 때 다시 붙여 넣지 않아도 됩니다.</p>\n<p>이 기능은 콜로모에 저장된 API 키로 번역을 요청합니다. 키는 번역 서버로만 보냅니다. <a href="ahead.js">코드 보기</a></p>');
rep('<li><b>⚠ 사이트 변경 확인</b>', '<li><b>작품 노트 · 이름 검사:</b> 작품마다 번역 노트를 따로 저장합니다. 몇 편 번역한 뒤 <b>이름 검사</b>를 누르면 Helium이 번역된 편(최대 10편)을 읽고 표기가 갈린 이름을 찾아 줍니다. 고른 것만 노트에 들어가며, 검사 한 번에 Helium 요청을 1번 씁니다(거절되면 최대 3번).</li><li><b>오늘 보낸 요청:</b> 키마다 보낸 횟수를 보여 줍니다. 이 기능이 보낸 것만 세므로 실제 사용량보다 적을 수 있습니다.</li><li><b>⚠ 사이트 변경 확인</b>');
rep('textarea{width', 'a{color:inherit}\ntextarea{width');
rep("<script>{\n", `<script>{
const loader=${JSON.stringify(loader)};
`);
rep("b.addEventListener('click'", `const web=/^http/.test(location.protocol);
if(web)c.value='javascript:'+loader.replace('URL',new URL('ahead.js',location.href).href).replace(/ /g,'%20');
else{b.disabled=true;b.textContent='GitHub에 올린 뒤 그 주소로 열어 주세요';}
b.addEventListener('click'`);
fs.writeFileSync(__dirname + '/docs/index.html', h);
console.log('loader', loader.length, 'ahead.js', fs.statSync(__dirname + '/docs/ahead.js').size);
