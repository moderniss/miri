// node release.js → docs/ (GitHub Pages에 올릴 파일 두 개)
// ahead.js는 원본 그대로라 길이 제한이 없고, 북마크에는 이 파일을 불러오는 짧은 코드만 들어갑니다.
const fs = require('fs');
const mark = '/*ahead*/';
const src = fs.readFileSync(__dirname + '/ahead.src.js', 'utf8').replace(/^\/\/.*\n/, '');
new Function(src);
// 버전은 올릴 파일을 만든 한국 시각입니다. 설정 창과 사용법 페이지에 똑같이 적힙니다.
const now = new Date(Date.now() + 9 * 36e5).toISOString();
const version = +now.slice(5, 7) + '월 ' + +now.slice(8, 10) + '일 ' + now.slice(11, 16);
const stamp = t => { if (t.split('{{VERSION}}').length !== 2) throw new Error('{{VERSION}}'); return t.replace('{{VERSION}}', version); };
fs.mkdirSync(__dirname + '/docs', { recursive: true });
// 파일 끝에 서명을 붙입니다. 서명하는 코드와 열쇠는 이 컴퓨터에만 있습니다.
const sign = fs.existsSync(__dirname + '/local.js') ? require('./local.js') : t => { console.warn('서명하지 않았습니다.'); return t; };
fs.writeFileSync(__dirname + '/docs/ahead.js', sign(mark + ' // 콜로모 다음 편 미리 번역\n' + stamp(src)));

// 받은 코드는 저장해 두었다가, 다음에 못 불러오면 그것을 씁니다. 엉뚱한 페이지가 오면(와이파이 로그인 등) 쓰지 않습니다.
const loader = `(async()=>{if(window.__ahead)return __ahead.open();let c,k='ah-code';try{const r=await fetch('URL',{cache:'no-cache',signal:AbortSignal.timeout(8000)});c=await r.text();if(!r.ok||!c.startsWith('${mark}'))throw 0;try{localStorage.setItem(k,c)}catch{}}catch{c=localStorage.getItem(k)}c?(0,eval)(c):alert('미리번역을 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.')})();`;
new Function(loader);

// 사용법 페이지의 글은 guide.html에서 고칩니다. 사진은 docs/img에 있습니다.
const page = fs.readFileSync(__dirname + '/guide.html', 'utf8');
if (!page.includes('{{LOADER}}')) throw new Error('guide.html: {{LOADER}}');
fs.writeFileSync(__dirname + '/docs/index.html', stamp(page).replace('{{LOADER}}', () => JSON.stringify(loader)));
console.log(version, 'loader', loader.length, 'ahead.js', fs.statSync(__dirname + '/docs/ahead.js').size);
