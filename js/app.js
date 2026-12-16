'use strict';
/* خطب الجمعة — تطبيق ويب قابل للتثبيت */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const toAr = n => String(n).replace(/\d/g, d => AR_DIGITS[d]);
const store = {
  get(k, d) { try { const v = localStorage.getItem('khtab.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('khtab.' + k, JSON.stringify(v)); } catch (e) {} }
};
let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}
const esc = s => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* تطبيع عربي للبحث: إزالة التشكيل وتوحيد الحروف والأرقام */
function normalize(s) {
  return String(s)
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ـ/g, '')
    .replace(/[٠-٩]/g, d => AR_DIGITS.indexOf(d))
    .replace(/\s+/g, ' ').trim().toLowerCase();
}

let INDEX = [];            // فهرس الخطب الخفيف
let current = null;        // الخطبة المفتوحة في القارئ
let searchData = null;     // نصوص البحث الكاملة (تُحمَّل عند أول بحث)
const sermonCache = {};

/* ---------- التنقل ---------- */
const VIEWS = ['home', 'reader', 'search', 'bookmarks', 'about'];
function show(view) {
  VIEWS.forEach(v => { $('#view-' + v).hidden = v !== view; });
  window.scrollTo({ top: 0 });
  if (view === 'home') renderContinue();
  if (view === 'bookmarks') renderBookmarks();
}
$('#btn-home').onclick = () => show('home');
$('#btn-search').onclick = () => { show('search'); setTimeout(() => $('#search-input').focus(), 60); };
$('#btn-bookmarks').onclick = () => show('bookmarks');
$('#btn-about').onclick = () => show('about');
$('#btn-back').onclick = () => show('home');

/* ---------- الفهرس ---------- */
async function loadIndex() {
  const r = await fetch('data/index.json');
  const data = await r.json();
  INDEX = data.sermons;
  renderList(INDEX);
}
function favSet() { return new Set(store.get('favs', [])); }
function sermonCard(s) {
  const favs = favSet();
  const pos = store.get('pos.' + s.number, null);
  const btn = document.createElement('button');
  btn.className = 'sermon-card';
  btn.innerHTML =
    '<span class="sermon-num">' + toAr(s.number) + '</span>' +
    '<span class="sermon-body">' +
      '<span class="sermon-title">' + esc(s.title) + '</span>' +
      '<span class="sermon-dates" style="display:block">' + esc(s.hijri) + ' · ' + esc(s.gregorian) + '</span>' +
      '<span class="sermon-summary">' + esc(s.summary) + '</span>' +
    '</span>' +
    '<span class="sermon-side">' +
      '<svg class="fav-dot' + (favs.has(s.number) ? ' on' : '') + '" viewBox="0 0 24 24"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54z"/></svg>' +
      (pos ? '<span class="read-dot">قرئت ' + toAr(Math.round(pos.pct * 100)) + '٪</span>' : '') +
    '</span>';
  btn.onclick = () => openSermon(s.number);
  return btn;
}
function renderList(list) {
  const box = $('#sermon-list'); box.innerHTML = '';
  list.forEach(s => box.appendChild(sermonCard(s)));
  $('#index-empty').hidden = list.length > 0;
}
$('#index-filter').addEventListener('input', e => {
  const q = normalize(e.target.value);
  if (!q) return renderList(INDEX);
  renderList(INDEX.filter(s =>
    normalize(s.title + ' ' + s.hijri + ' ' + s.gregorian + ' ' + s.number).includes(q)));
});

/* متابعة القراءة */
function renderContinue() {
  const last = store.get('lastRead', null);
  const card = $('#continue-card');
  if (!last || !INDEX.length) { card.hidden = true; return; }
  const s = INDEX.find(x => x.number === last.number);
  if (!s) { card.hidden = true; return; }
  card.hidden = false;
  card.innerHTML =
    '<div style="flex:1"><div class="cc-label">متابعة القراءة</div>' +
    '<div class="cc-title">' + esc(s.title) + '</div>' +
    '<div class="cc-sub">' + esc(s.hijri) + ' · وصلت إلى ' + toAr(Math.round(last.pct * 100)) + '٪</div>' +
    '<div class="cc-bar"><i style="width:' + Math.round(last.pct * 100) + '%"></i></div></div>' +
    '<svg viewBox="0 0 24 24" style="color:var(--gold)"><path d="M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z"/></svg>';
  card.onclick = () => openSermon(s.number, { para: last.para });
}

/* ---------- القارئ ---------- */
async function fetchSermon(n) {
  if (!sermonCache[n]) {
    const r = await fetch('data/sermon-' + String(n).padStart(2, '0') + '.json');
    sermonCache[n] = await r.json();
  }
  return sermonCache[n];
}
async function openSermon(n, opts = {}) {
  const s = await fetchSermon(n);
  current = s;
  $('#reader-name').textContent = s.title;
  $('#reader-dates').textContent = s.hijri + ' · ' + s.gregorian + ' · مسجد الكوفة المعظم';
  $('#reader-summary').textContent = s.summary;
  updateFavBtn();
  const marks = new Set(store.get('marks', []).filter(m => m.number === n).map(m => m.para));
  const art = $('#reader-text'); art.innerHTML = '';
  s.paragraphs.forEach((p, i) => {
    if (p.t === 'h') {
      const h = document.createElement('h3'); h.textContent = p.x; art.appendChild(h); return;
    }
    const el = document.createElement('p');
    el.dataset.para = i;
    if (marks.has(i)) el.classList.add('marked');
    el.innerHTML = opts.highlight ? highlight(p.x, opts.highlight) : esc(p.x);
    el.onclick = () => openParaMenu(s, i, p.x);
    art.appendChild(el);
  });
  $('#btn-prev').disabled = n <= 1;
  $('#btn-next').disabled = n >= INDEX.length;
  show('reader');
  const target = opts.para != null ? opts.para
    : (store.get('pos.' + n, null) || {}).para;
  if (target != null) {
    const el = art.querySelector('[data-para="' + target + '"]');
    if (el) setTimeout(() => {
      el.scrollIntoView({ block: 'center' });
      el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1800);
    }, 80);
  }
}
function highlight(text, q) {
  const nq = normalize(q); if (!nq) return esc(text);
  /* مطابقة على النص المطبع مع الحفاظ على الأصل عبر خريطة مواضع */
  let norm = '', map = [];
  for (let i = 0; i < text.length; i++) {
    const c = normalize(text[i]);
    for (const ch of c) { norm += ch; map.push(i); }
  }
  let out = '', last = 0, idx;
  while ((idx = norm.indexOf(nq, last)) !== -1) {
    const a = map[idx], b = map[idx + nq.length - 1] + 1;
    out += esc(text.slice(last === 0 ? 0 : map[last], a)) + '<mark>' + esc(text.slice(a, b)) + '</mark>';
    last = idx + nq.length;
    if (last >= norm.length) { out += ''; return out; }
  }
  out += esc(text.slice(last === 0 ? 0 : map[last]));
  return out;
}
$('#btn-prev').onclick = () => current && openSermon(current.number - 1);
$('#btn-next').onclick = () => current && openSermon(current.number + 1);

/* حفظ موضع القراءة */
let scrollTick = false;
window.addEventListener('scroll', () => {
  if (scrollTick || $('#view-reader').hidden || !current) return;
  scrollTick = true;
  requestAnimationFrame(() => {
    scrollTick = false;
    const art = $('#reader-text');
    const total = art.offsetHeight - innerHeight + 200;
    const done = Math.min(1, Math.max(0, (scrollY - art.offsetTop + 160) / Math.max(1, total)));
    $('#reader-progress').style.width = (done * 100) + '%';
    let para = 0;
    art.querySelectorAll('p[data-para]').forEach(el => {
      if (el.getBoundingClientRect().top < innerHeight * 0.45) para = +el.dataset.para;
    });
    const rec = { number: current.number, para, pct: done };
    store.set('pos.' + current.number, rec);
    store.set('lastRead', rec);
  });
}, { passive: true });

/* المفضلة */
function updateFavBtn() {
  $('#btn-fav').classList.toggle('on', !!current && favSet().has(current.number));
}
$('#btn-fav').onclick = () => {
  if (!current) return;
  const favs = favSet();
  if (favs.has(current.number)) { favs.delete(current.number); toast('أزيلت من المفضلة'); }
  else { favs.add(current.number); toast('أضيفت إلى المفضلة'); }
  store.set('favs', [...favs]); updateFavBtn(); renderList(INDEX);
};

/* قائمة الفقرة: علامة / نسخ / مشاركة */
let paraCtx = null;
function openParaMenu(sermon, para, text) {
  paraCtx = { sermon, para, text };
  $('#para-menu-text').textContent = text;
  $('#para-menu').hidden = false;
}
function closeParaMenu() { $('#para-menu').hidden = true; }
$('#pm-cancel').onclick = closeParaMenu;
$('#para-menu').addEventListener('click', e => { if (e.target.id === 'para-menu') closeParaMenu(); });
$('#pm-bookmark').onclick = () => {
  const marks = store.get('marks', []);
  const i = marks.findIndex(m => m.number === paraCtx.sermon.number && m.para === paraCtx.para);
  if (i >= 0) { marks.splice(i, 1); toast('أزيلت العلامة'); }
  else {
    marks.push({ number: paraCtx.sermon.number, title: paraCtx.sermon.title, para: paraCtx.para, text: paraCtx.text.slice(0, 220) });
    toast('حفظت العلامة');
  }
  store.set('marks', marks); closeParaMenu();
  const el = $('#reader-text').querySelector('[data-para="' + paraCtx.para + '"]');
  if (el) el.classList.toggle('marked', i < 0);
};
function paraShareText() {
  return '«' + paraCtx.text + '»\n— ' + paraCtx.sermon.title +
    '، للشهيد السعيد السيد محمد الصدر (قدس سره)، ' + paraCtx.sermon.hijri;
}
$('#pm-copy').onclick = async () => {
  try { await navigator.clipboard.writeText(paraShareText()); toast('نسخت الفقرة'); }
  catch (e) { toast('تعذر النسخ'); }
  closeParaMenu();
};
$('#pm-share').onclick = async () => {
  closeParaMenu();
  if (navigator.share) {
    try { await navigator.share({ title: 'خطب الجمعة', text: paraShareText() }); } catch (e) {}
  } else {
    try { await navigator.clipboard.writeText(paraShareText()); toast('نسخت الفقرة للمشاركة'); }
    catch (e) { toast('المشاركة غير متاحة'); }
  }
};

/* المفضلة والعلامات */
function renderBookmarks() {
  const favs = favSet();
  const fl = $('#fav-list'); fl.innerHTML = '';
  INDEX.filter(s => favs.has(s.number)).forEach(s => fl.appendChild(sermonCard(s)));
  $('#fav-empty').hidden = favs.size > 0;
  const marks = store.get('marks', []);
  const ml = $('#mark-list'); ml.innerHTML = '';
  marks.forEach(m => {
    const b = document.createElement('button');
    b.className = 'mark-item';
    b.innerHTML = '<span class="m-title">' + esc(m.title) + '</span>' +
      '<span class="m-text" style="display:block">' + esc(m.text) + '…</span>';
    b.onclick = () => openSermon(m.number, { para: m.para });
    ml.appendChild(b);
  });
  $('#mark-empty').hidden = marks.length > 0;
}

/* ---------- البحث الكامل ---------- */
let searchTimer;
$('#search-input').addEventListener('input', e => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => runSearch(e.target.value), 220);
});
async function runSearch(qRaw) {
  const q = normalize(qRaw);
  const box = $('#search-results'), status = $('#search-status');
  if (q.length < 2) {
    box.innerHTML = '';
    status.textContent = 'يُبحث في نصوص الخطب الخمس والأربعين كلها.';
    return;
  }
  if (!searchData) {
    status.textContent = 'جارٍ تحميل نصوص الخطب للبحث…';
    const r = await fetch('data/search.json');
    searchData = await r.json();
    searchData.forEach(s => s.paragraphs.forEach(p => { p.n = normalize(p.x); }));
  }
  let total = 0; box.innerHTML = '';
  for (const s of searchData) {
    const hits = [];
    s.paragraphs.forEach((p, i) => { if (p.t === 'p' && p.n.includes(q)) hits.push(i); });
    if (!hits.length) continue;
    total += hits.length;
    const g = document.createElement('div'); g.className = 'result-group';
    g.innerHTML = '<h3 class="result-head">' + esc(s.title) +
      ' <small style="color:var(--gold);font-size:14px">(' + toAr(hits.length) + ')</small></h3>';
    hits.slice(0, 12).forEach(i => {
      const b = document.createElement('button');
      b.className = 'result-item';
      const txt = s.paragraphs[i].x;
      const at = s.paragraphs[i].n.indexOf(q);
      const from = Math.max(0, at - 90);
      b.innerHTML = (from > 0 ? '…' : '') + highlight(txt.slice(from, at + q.length + 130), qRaw) + '…';
      b.onclick = () => openSermon(s.number, { para: i, highlight: qRaw });
      g.appendChild(b);
    });
    box.appendChild(g);
  }
  status.textContent = total
    ? 'وجدت ' + toAr(total) + ' موضعًا في الخطب.'
    : 'لا نتائج عن «' + qRaw + '». جرّب كلمة أخرى.';
}

/* ---------- مشغل الصوت ---------- */
const audio = $('#audio');
let playing = null;           // بيانات الخطبة المشغلة
let sleepUntil = 0, sleepTimer = null;
const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];
let speedIdx = Math.max(0, SPEEDS.indexOf(store.get('speed', 1)));

function fmt(t) {
  if (!isFinite(t)) return '--:--';
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  return toAr(m) + ':' + toAr(String(s).padStart(2, '0'));
}
function setPlayerState(txt) { $('#player-state').textContent = txt; }
function playSermon(s) {
  playing = s;
  $('#player').hidden = false;
  document.body.style.paddingBottom = '0';
  $('#player-title').textContent = s.title + ' — ' + s.hijri;
  if (audio.dataset.number !== String(s.number)) {
    audio.dataset.number = s.number;
    audio.src = s.audio;
    const saved = store.get('audioPos.' + s.number, 0);
    audio.addEventListener('loadedmetadata', function once() {
      audio.removeEventListener('loadedmetadata', once);
      if (saved > 5 && saved < audio.duration - 10) {
        audio.currentTime = saved;
        toast('استؤنف من ' + fmt(saved));
      }
      $('#time-dur').textContent = fmt(audio.duration);
    });
  }
  audio.playbackRate = SPEEDS[speedIdx];
  audio.play().catch(() => setPlayerState('تعذر التشغيل، تحقق من الاتصال'));
  updateMediaSession(s);
}
$('#btn-listen').onclick = () => current && playSermon(current);
$('#btn-download').onclick = () => current && downloadAudio(current);
$('#btn-player-download').onclick = () => playing && downloadAudio(playing);
function downloadAudio(s) {
  const a = document.createElement('a');
  a.href = s.audio;
  a.download = s.title + '.mp3';
  document.body.appendChild(a); a.click(); a.remove();
  toast('بدأ تنزيل صوت ' + s.title);
}
$('#btn-play').onclick = () => {
  if (!playing) return;
  if (audio.paused) audio.play().catch(() => {}); else audio.pause();
};
$('#btn-back10').onclick = () => { audio.currentTime = Math.max(0, audio.currentTime - 10); };
$('#btn-fwd10').onclick = () => { audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 10); };
$('#btn-repeat').onclick = e => {
  audio.loop = !audio.loop;
  e.currentTarget.classList.toggle('on', audio.loop);
  toast(audio.loop ? 'التكرار مفعّل' : 'التكرار متوقف');
};
function renderSpeed() {
  $('#btn-speed').textContent = toAr(SPEEDS[speedIdx]) + '×';
  audio.playbackRate = SPEEDS[speedIdx];
  store.set('speed', SPEEDS[speedIdx]);
}
$('#btn-speed').onclick = () => { speedIdx = (speedIdx + 1) % SPEEDS.length; renderSpeed(); };
const SLEEPS = [0, 10, 20, 30, 45, 60];
let sleepIdx = 0;
$('#btn-sleep').onclick = () => {
  sleepIdx = (sleepIdx + 1) % SLEEPS.length;
  const mins = SLEEPS[sleepIdx];
  clearTimeout(sleepTimer);
  $('#btn-sleep').classList.toggle('on', mins > 0);
  $('#btn-sleep').textContent = mins ? toAr(mins) + 'د' : 'نوم';
  if (mins) {
    sleepUntil = Date.now() + mins * 60000;
    sleepTimer = setTimeout(() => { audio.pause(); toast('توقف التشغيل بمؤقت النوم'); }, mins * 60000);
    toast('سيتوقف التشغيل بعد ' + toAr(mins) + ' دقيقة');
  } else toast('ألغي مؤقت النوم');
};
$('#btn-player-close').onclick = () => {
  audio.pause(); $('#player').hidden = true; playing = null;
};
const seek = $('#seek');
let seeking = false;
seek.addEventListener('input', () => {
  seeking = true;
  if (audio.duration) $('#time-cur').textContent = fmt(seek.value / 1000 * audio.duration);
});
seek.addEventListener('change', () => {
  if (audio.duration) audio.currentTime = seek.value / 1000 * audio.duration;
  seeking = false;
});
let lastSave = 0;
audio.addEventListener('timeupdate', () => {
  if (!seeking && audio.duration) seek.value = Math.round(audio.currentTime / audio.duration * 1000);
  $('#time-cur').textContent = fmt(audio.currentTime);
  if (playing && Date.now() - lastSave > 4000) {
    lastSave = Date.now();
    store.set('audioPos.' + playing.number, audio.currentTime);
  }
  if ('mediaSession' in navigator && audio.duration) {
    try {
      navigator.mediaSession.setPositionState({
        duration: audio.duration, playbackRate: audio.playbackRate, position: audio.currentTime
      });
    } catch (e) {}
  }
});
audio.addEventListener('loadedmetadata', () => { $('#time-dur').textContent = fmt(audio.duration); });
audio.addEventListener('play', () => {
  $('#icon-play').hidden = true; $('#icon-pause').hidden = false;
  setPlayerState('يعمل الآن');
});
audio.addEventListener('pause', () => {
  $('#icon-play').hidden = false; $('#icon-pause').hidden = true;
  setPlayerState('متوقف عند ' + fmt(audio.currentTime));
  if (playing) store.set('audioPos.' + playing.number, audio.currentTime);
});
audio.addEventListener('waiting', () => setPlayerState('جارٍ التحميل…'));
audio.addEventListener('ended', () => {
  if (playing) store.set('audioPos.' + playing.number, 0);
  setPlayerState('انتهت الخطبة');
});
function updateMediaSession(s) {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: s.title + ' — خطب الجمعة',
    artist: 'الشهيد السعيد السيد محمد الصدر (قدس سره)',
    album: 'مسجد الكوفة المعظم · ' + s.hijri,
    artwork: [
      { src: 'assets/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: 'assets/icon-512.png', sizes: '512x512', type: 'image/png' }
    ]
  });
  const acts = {
    play: () => audio.play(), pause: () => audio.pause(),
    seekbackward: d => { audio.currentTime = Math.max(0, audio.currentTime - (d.seekOffset || 10)); },
    seekforward: d => { audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + (d.seekOffset || 10)); },
    seekto: d => { if (d.seekTime != null) audio.currentTime = d.seekTime; },
    previoustrack: () => { if (playing && playing.number > 1) fetchSermon(playing.number - 1).then(playSermon); },
    nexttrack: () => { if (playing && playing.number < INDEX.length) fetchSermon(playing.number + 1).then(playSermon); }
  };
  for (const [k, fn] of Object.entries(acts)) {
    try { navigator.mediaSession.setActionHandler(k, fn); } catch (e) {}
  }
}

/* ---------- الإعدادات والوضع الليلي ---------- */
function applySettings() {
  const fs = store.get('fontSize', 21), lh = store.get('lineHeight', 2.05);
  document.documentElement.style.setProperty('--font-size', fs + 'px');
  document.documentElement.style.setProperty('--line-height', lh);
  $('#set-font').value = fs; $('#font-size-val').textContent = toAr(fs);
  $('#set-line').value = lh; $('#line-height-val').textContent = toAr(lh);
  const dark = document.documentElement.dataset.theme === 'dark';
  $('#set-theme').checked = dark;
}
function setTheme(dark) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  try { localStorage.setItem('khtab.theme', dark ? 'dark' : 'light'); } catch (e) {}
  applySettings();
}
$('#btn-theme').onclick = () => setTheme(document.documentElement.dataset.theme !== 'dark');
$('#set-theme').onchange = e => setTheme(e.target.checked);
$('#set-font').oninput = e => { store.set('fontSize', +e.target.value); applySettings(); };
$('#set-line').oninput = e => { store.set('lineHeight', +e.target.value); applySettings(); };
$('#btn-settings').onclick = () => { applySettings(); $('#settings-sheet').hidden = false; };
$('#btn-settings-close').onclick = () => { $('#settings-sheet').hidden = true; };
$('#settings-sheet').addEventListener('click', e => {
  if (e.target.id === 'settings-sheet') e.target.hidden = true;
});

/* ---------- التثبيت وعدم الاتصال ---------- */
let installPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); installPrompt = e; $('#btn-install').hidden = false;
});
$('#btn-install').onclick = async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null; $('#btn-install').hidden = true;
};
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

/* ---------- البدء ---------- */
applySettings();
renderSpeed();
loadIndex().then(() => {
  renderContinue();
  const m = location.hash.match(/^#sermon-(\d{1,2})$/);
  if (m && +m[1] >= 1 && +m[1] <= INDEX.length) openSermon(+m[1]);
  else if (location.hash === '#search') show('search');
  else if (location.hash === '#about') show('about');
}).catch(() => {
  $('#sermon-list').innerHTML = '<p class="empty-note">تعذر تحميل فهرس الخطب. تحقق من الاتصال ثم حدّث الصفحة.</p>';
});
setTimeout(() => {
  const sp = $('#splash');
  sp.classList.add('gone');
  setTimeout(() => sp.remove(), 800);
}, 1400);
