// node build.js → bookmarklet.txt
// 안드로이드 크롬의 북마크 URL 입력칸은 5,000자까지만 받으므로 압축해서 담고, 실행할 때 풉니다.
const fs = require('fs'), zlib = require('zlib');
const raw = fs.readFileSync(__dirname + '/ahead.src.js', 'utf8');

// 내부 변수 이름만 짧게 바꿉니다. 속성 이름(.x)과 문자열은 건드리지 않습니다.
const names = ('push repl cur busy out snaps live oldOut expecting want err noNext stopped wasBusy selfNav retried lock locking ' +
  'purging restore css row view holder end endNext ui panel pill navRow again power status text render store ' +
  'mode run purge hit remember clearFlags hide leave cutOff show reveal fire go retry goNext goPrev toggle mount copy swap ' +
  'from last wake need guard editing finished stallAt options home stale redoing typedAt redoBtn redo reload healedAt ready keep typing typed next clamp failedAt label depth count setDepth less more rawFetch stall arm timer kill btn nextBtn slot cap slowAt slower sleepers tickAt beat cutting rawPut changed lost odd askedAt emptyAt firstOut notice inspect tick errAt tries triedUrl failText broken good jobs resting ahead liveJob scouting scoutUrl scoutErr scoutAt navs hooked running keyList parCount parLabel parRow fillPar jump force room scout until after behind start asked tried finish choose forget gone hold quit prevBtn navBox el tag').split(' ');
const uses = n => raw.match(new RegExp('\\b' + n + '\\b', 'g'))?.length || 0;
names.sort((a, b) => uses(b) - uses(a));
const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const short = new Map(names.map((n, i) => [n, i < 26 ? abc[i] : '$' + (i < 52 ? abc[i - 26] : abc[i - 52]?.toLowerCase() ?? '$' + i)]));
const token = /\/\/[^\n]*|'(?:\\.|[^'\\\n])*'|`[^`]*`|[\p{L}_$][\p{L}\p{N}_$]*|\d[\w.]*|\.{3}|\?\.|=>|\s+|[^]/gu;
let src = '', prev = '', gap = false;
const word = /[\p{L}\p{N}_$]/u;
for (token.lastIndex = 0; token.lastIndex < raw.length;) {
  let t = token.exec(raw)[0];
  if (/^\s/.test(t) || t.startsWith('//')) { gap = true; continue; }
  if (t === '/' && /^[(,=:[!&|?{};]$/.test(prev)) {
    const m = /^\/(?:\\.|\[[^\]]*\]|[^/\\\n])+\/[a-z]*/.exec(raw.slice(token.lastIndex - 1))[0];
    token.lastIndex += m.length - 1;
    t = m;
  } else if (t[0] === '`') t = t.replace(/\n/g, '');
  else if (t === 'const') t = 'let';
  else if (short.has(t) && !/^\??\.$/.test(prev) && !(/^[{,]$/.test(prev) && /^\s*:/.test(raw.slice(token.lastIndex)))) t = short.get(t);
  if (gap && word.test(src.slice(-1)) && word.test(t[0])) src += ' ';
  src += t; prev = t; gap = false;
}
src = src.replace(/;}/g, '}');
new Function(src);
if (process.argv[2]) fs.writeFileSync(process.argv[2], src);
let best = null;
for (const memLevel of [8, 9]) for (const strategy of [0, 1]) {
  const z = zlib.deflateRawSync(src, { level: 9, memLevel, strategy });
  if (!best || z.length < best.length) best = z;
}
// 입력칸은 글자 수로 세므로, 한자 한 글자에 14비트씩 담습니다.
const bits = [...best].map(x => x.toString(2).padStart(8, '0')).join('');
const data = bits.match(/.{1,14}/g).map(x => String.fromCharCode(0x4E00 + parseInt(x.padEnd(14, '0'), 2))).join('');
const run = `(async()=>{try{(0,eval)(await new Response(new Blob([Uint8Array.from([...'${data}'].map(c=>(c.charCodeAt()-19968).toString(2).padStart(14,0)).join('').slice(0,${bits.length}).match(/.{8}/g),b=>parseInt(b,2))]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text())}catch(e){alert('미리번역 오류: '+e)}})();`;
const out = 'javascript:' + run.replace(/ /g, '%20');
fs.writeFileSync(__dirname + '/bookmarklet.txt', out);
console.log('bookmarklet.txt', out.length, 'chars (source', src.length + ')');
if (out.length > 4960) throw new Error('too long for Android Chrome');
