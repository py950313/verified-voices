// Page chrome shared by every route: the language popover, the mobile menu, the motion switch,
// the header shadow, the computer-needed notice and the slow WebGL background.
import { LANGS, HOME, FAQ, APP } from './i18n.js';

const $ = (id) => document.getElementById(id);
export const RTL = new Set(['ar']);
// A language counts as fully translated only when every string of every page exists in it.
const complete = (l) => [HOME, APP].every((set) => set[l] && Object.keys(set.en).every((k) => k in set[l])) && !!FAQ[l];
export const FULL = new Set(LANGS.map(([c]) => c).filter(complete));

/** Home and header strings in `lang`, English where missing. */
export const homeStrings = (lang) => ({ ...HOME.en, ...HOME[lang] });

/** Writes every [data-i] string under `root`; a string that fell back to English is marked lang="en". */
export function applyStrings(root, lang) {
  const t = homeStrings(lang);
  root.querySelectorAll('[data-i]').forEach((el) => {
    const k = el.dataset.i, v = t[k];
    if (v == null) return;
    if (!(HOME[lang] && k in HOME[lang])) el.setAttribute('lang', 'en'); else el.removeAttribute('lang');
    if ('html' in el.dataset) el.innerHTML = v; else el.textContent = v;
  });
}

export function pickLang() {
  for (const x of (navigator.languages || [navigator.language]).map((x) => String(x).toLowerCase())) {
    if (x.startsWith('zh')) return /tw|hk|mo|hant/.test(x) ? 'zh-TW' : 'zh-CN';
    const b = x.split('-')[0];
    if (HOME[b]) return b;
  }
  return 'en';
}

// ---- motion: follows the OS setting; the switch (header popover, mobile menu, footer) overrides it ----
let calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
try { const v = localStorage.getItem('vv-calm'); if (v !== null) calm = v === '1'; } catch {}
const calmListeners = new Set();
export const isCalm = () => calm;
export const onCalm = (f) => (calmListeners.add(f), () => calmListeners.delete(f));
function setCalm(v, save = true) {
  calm = v;
  document.documentElement.classList.toggle('calm', v);
  document.querySelectorAll('[data-calm]').forEach((s) => s.setAttribute('aria-checked', String(v)));
  if (save) try { localStorage.setItem('vv-calm', v ? '1' : '0'); } catch {}
  if (v) still(); else if (!running) { running = true; requestAnimationFrame(frame); }
  calmListeners.forEach((f) => f(v));
}

// ---- background: one slow, low-contrast colour drift, no pointer warp, about 30 fps ----
const cv = $('fluid');
const gl = cv.getContext('webgl', { antialias: false, premultipliedAlpha: false });
let U = null;
if (!gl) document.documentElement.classList.add('nogl');
else {
  const vs = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const fs = `precision mediump float;uniform vec2 r;uniform float t;
  float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
  float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return s;}
  void main(){vec2 uv=gl_FragCoord.xy/r;vec2 p=vec2(uv.x*r.x/r.y,uv.y)*.9;
    vec2 q=vec2(fbm(p+vec2(0.,t*.012)),fbm(p+vec2(5.2,1.3)-vec2(t*.010,0.)));
    float f=fbm(p+1.1*q);
    vec3 c=vec3(.98,.976,.992);
    c=mix(c,vec3(.83,.78,.99),smoothstep(.30,.80,f)*.85);
    c=mix(c,vec3(.98,.80,.90),smoothstep(.45,.85,q.x)*.55);
    c=mix(c,vec3(.80,.95,.99),smoothstep(.50,.90,q.y)*.40);
    gl_FragColor=vec4(c,1.);}`;
  const sh = (type, s) => { const o = gl.createShader(type); gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) document.documentElement.classList.add('nogl');
  else {
    gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    U = { r: gl.getUniformLocation(pr, 'r'), t: gl.getUniformLocation(pr, 't') };
  }
}
function size() { if (!U) return; cv.width = Math.round(cv.clientWidth * .5); cv.height = Math.round(cv.clientHeight * .5); gl.viewport(0, 0, cv.width, cv.height); }
let visible = true;
new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(cv);
const T0 = performance.now();
let last = 0, running = false;
function draw(t) { if (U) { gl.uniform2f(U.r, cv.width, cv.height); gl.uniform1f(U.t, t); gl.drawArrays(gl.TRIANGLES, 0, 3); } }
function still() { draw(20); }
// One loop at most: it stops by itself when motion is reduced and is restarted by setCalm.
function frame(now) {
  if (calm) { running = false; return; }
  if (visible && !document.hidden && now - last > 33) { last = now; draw(20 + (now - T0) / 1000); }
  requestAnimationFrame(frame);
}

// ---- popovers: closed ones are inert, so Tab never lands inside them ----
const pop = $('langpop'), btn = $('langbtn'), q = $('langq'), grid = $('langgrid'), sheet = $('sheet'), mb = $('menubtn');
pop.inert = true; sheet.inert = true;
let current = 'en';
let onPick = () => {};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function renderLangs() {
  const s = q.value.trim().toLowerCase(), t = homeStrings(current);
  const list = LANGS.filter(([c, n, e]) => !s || (c + n + e).toLowerCase().includes(s));
  grid.innerHTML = list.map(([c, n, e]) => `<button type="button" role="option" lang="${c}" data-code="${c}" aria-current="${c === current}" aria-selected="${c === current}"><b>${esc(n)}</b><small>${esc(e)}${FULL.has(c) ? '' : `<em lang="${current}">${esc(t.partial)}</em>`}</small></button>`).join('')
    || `<div class="none">${esc(t.none)}</div>`;
}
function openLang(v) {
  pop.classList.toggle('open', v); pop.inert = !v; btn.setAttribute('aria-expanded', String(v));
  if (v) { const t = homeStrings(current); q.value = ''; q.placeholder = t.search; q.setAttribute('aria-label', t.search); renderLangs(); setTimeout(() => q.focus(), 60); }
}
function menu(v) { sheet.classList.toggle('open', v); sheet.inert = !v; mb.setAttribute('aria-expanded', String(v)); }

export function initChrome({ lang, onLang }) {
  current = lang;
  onPick = onLang;
  btn.onclick = (e) => { e.stopPropagation(); menu(false); openLang(!pop.classList.contains('open')); };
  q.oninput = renderLangs;
  q.onkeydown = (e) => {
    if (e.key === 'Enter') grid.querySelector('button')?.click();
    if (e.key === 'ArrowDown') { e.preventDefault(); grid.querySelector('button')?.focus(); }
  };
  grid.onkeydown = (e) => {
    const bs = [...grid.querySelectorAll('button')], i = bs.indexOf(document.activeElement), cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    const mv = { ArrowDown: cols, ArrowUp: -cols, ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (mv) { e.preventDefault(); (bs[i + (RTL.has(current) && Math.abs(mv) === 1 ? -mv : mv)] || (mv < 0 ? q : bs[i]))?.focus(); }
  };
  grid.onclick = (e) => { const b = e.target.closest('button'); if (b) { openLang(false); btn.focus(); onPick(b.dataset.code); } };
  pop.onclick = (e) => e.stopPropagation();
  mb.onclick = (e) => { e.stopPropagation(); openLang(false); menu(mb.getAttribute('aria-expanded') !== 'true'); };
  sheet.onclick = (e) => { e.stopPropagation(); if (e.target.closest('a')) menu(false); };
  addEventListener('click', () => { openLang(false); menu(false); });
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (pop.classList.contains('open')) btn.focus();
    if (mb.getAttribute('aria-expanded') === 'true') mb.focus();
    openLang(false); menu(false);
  });
  document.querySelectorAll('[data-calm]').forEach((s) => (s.onclick = (e) => { e.stopPropagation(); setCalm(!calm); }));
  addEventListener('scroll', () => $('hdr').classList.toggle('scrolled', scrollY > 8), { passive: true });
  addEventListener('resize', () => { size(); if (calm) still(); });
  size();
  setCalm(calm, false);

  // ME Pass is a desktop browser extension for now: touch devices without it are told up front.
  if ((matchMedia('(pointer: coarse)').matches && !window.meWallet) || /[#&?]notice=1/.test(location.hash)) $('notice').classList.add('show');
  $('copylink').onclick = (e) => copyText(location.href, e.currentTarget);
  if (/[#&?]open=lang/.test(location.hash)) setTimeout(() => openLang(true), 300);
  if (/[#&?]open=menu/.test(location.hash)) setTimeout(() => menu(true), 300);
}

/** Header, menu and footer strings, the language name and the document language and direction. */
export function setChromeLang(lang) {
  current = lang;
  document.documentElement.lang = lang;
  document.documentElement.dir = RTL.has(lang) ? 'rtl' : 'ltr';
  applyStrings(document.body, lang);
  $('langname').textContent = LANGS.find((x) => x[0] === lang)?.[1] || lang;
}

export async function copyText(text, b) {
  try {
    await navigator.clipboard.writeText(text);
    const o = b.textContent;
    b.textContent = homeStrings(current).copied;
    setTimeout(() => (b.textContent = o), 1600);
  } catch {}
}
