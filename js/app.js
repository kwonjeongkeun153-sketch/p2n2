/* P2N2 — Push To Next, Push To New
 * 미니멀 운동 기록 PWA (로컬 저장 · 계정 없음)
 * 화면: 홈 / 루틴 / 운동 실행 / 완료 요약 / 기록 / 설정
 */
(function () {
  const DB = window.P2.DB;
  const CAT = window.P2.Catalog;
  const $ = function (sel, root) { return (root || document).querySelector(sel); };
  const $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  const state = {
    exerciseById: {},
    routines: [],
    session: null,
    sessionExercises: [],
    setsBySE: {},
    prevByExercise: {},
    memos: {},
    timer: { endsAt: null, raf: null, interval: null },
    screen: 'home',
    draftRoutine: null,
    picker: null,
    progressCache: null,
    progressRange: 0,   // 0 = 전체, 30, 90 (일)
    focusAfterRender: null,
  };

  /* ---------------- utils ---------------- */
  function fmtNum(n) {
    if (n === null || n === undefined || n === '') return '';
    const v = Math.round(n * 100) / 100;
    return String(v);
  }
  function fmtWeight(n) { return n ? fmtNum(n) : ''; }
  function mmss(sec) {
    sec = Math.max(0, Math.ceil(sec));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function durText(ms) {
    const total = Math.max(0, Math.round(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }
  function dayKey(ts) {
    const d = new Date(ts);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function md(ts) {
    const d = new Date(ts);
    return (d.getMonth() + 1) + '.' + d.getDate();
  }
  function startOfDay(ts) {
    const d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }
  function escapeHtml(s) {
    return String(s == null ? '' : s
    ).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  /* 추정 1RM (Epley): 무게 × (1 + 횟수/30). 실제 1회 최대가 아니라 "추정"값이다. */
  function e1rm(weight, reps) {
    if (!weight || !reps) return 0;
    return weight * (1 + reps / 30);
  }
  function fmtE1(v) { return v ? String(Math.round(v * 10) / 10) : '—'; }
  function isWarmup(set) { return !!set && set.setType === 'WARMUP'; }
  let toastTimer = null;
  function toast(msg) {
    let t = $('#toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'toast';
      t.className = 'toast';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 1900);
  }
  function haptic(ms) {
    if (navigator.vibrate) { try { navigator.vibrate(ms || 12); } catch (e) {} }
  }

  const ICON = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 7h10M4 12h10M4 17h6"/><path d="M18 7v10M15 14l3 3 3-3"/></svg>',
    chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3.2"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 13 4.5 4.5L19 7"/></svg>',
    more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
    swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 8h13l-3-3M20 16H7l3 3"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 5l-7 7 7 7"/></svg>',
    grip: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.7"/><circle cx="15" cy="6" r="1.7"/><circle cx="9" cy="12" r="1.7"/><circle cx="15" cy="12" r="1.7"/><circle cx="9" cy="18" r="1.7"/><circle cx="15" cy="18" r="1.7"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.2c0-.8.9-1.3 1.6-.9l9 6.8c.6.5.6 1.4 0 1.8l-9 6.8c-.7.4-1.6-.1-1.6-.9z"/></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V6M6 12l6-6 6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v13M6 12l6 6 6-6"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.2"/></svg>',
    memo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 3.5h9l4 4v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-16a1 1 0 0 1 1-1z"/><path d="M14.5 3.5V8H19M8.5 12.5h7M8.5 16h4.5"/></svg>',
    timer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="13" r="7.5"/><path d="M12 9.5V13l2.5 1.5M9.5 3h5"/></svg>',
  };

  /* ---------------- boot ---------------- */
  async function boot() {
    await DB.open();
    await DB.Maintenance.seedIfEmpty();
    await refreshCatalog();
    await refreshMemos();
    await refreshRoutines();
    state.session = await DB.Sessions.active();
    if (state.session) await loadSession(state.session.id);
    render();
    startElapsedTicker();
    resumeRestTimer();
  }

  async function refreshCatalog() {
    const rows = await DB.Exercises.all();
    state.exerciseById = {};
    rows.forEach(function (r) { state.exerciseById[r.id] = r; });
  }
  async function refreshMemos() {
    const rows = await DB.Memos.all();
    state.memos = {};
    rows.forEach(function (r) { state.memos[r.exerciseId] = r.pinnedNote; });
  }
  async function refreshRoutines() { state.routines = await DB.Routines.all(); }

  async function loadSession(sessionId) {
    const s = await DB.Sessions.get(sessionId);
    if (!s) { state.session = null; state.sessionExercises = []; return; }
    state.session = s;
    state.sessionExercises = await DB.Sessions.exercises(sessionId);
    state.setsBySE = {};
    const all = await DB.Sets.forSession(sessionId);
    all.forEach(function (set) {
      (state.setsBySE[set.sessionExerciseId] = state.setsBySE[set.sessionExerciseId] || {})[set.setIndex] = set;
    });
    for (const se of state.sessionExercises) {
      state.prevByExercise[se.exerciseId] = await DB.Sets.previousBySetIndex(se.exerciseId);
    }
  }

  function exName(id) {
    const ex = state.exerciseById[id];
    return ex ? ex.name : '(삭제된 종목)';
  }
  function exRegion(id) {
    const ex = state.exerciseById[id];
    return ex ? CAT.REGION_LABEL[ex.region] : '';
  }
  function exRegionKey(id) {
    const ex = state.exerciseById[id];
    return ex && ex.region ? ex.region : 'core';
  }

  /* ---------------- router ---------------- */
  const routes = {
    '': renderHome,
    home: renderHome,
    routines: renderRoutines,
    routine: renderRoutineEdit,
    session: renderSession,
    summary: renderSummary,
    history: renderHistory,
    progress: renderProgress,
    settings: renderSettings,
  };

  function currentRoute() {
    const h = location.hash.replace(/^#\/?/, '');
    const parts = h.split('/');
    return { name: parts[0] || '', arg: parts[1] || '' };
  }

  function go(hash) {
    if (('#' + hash) === location.hash) render();
    else location.hash = hash;
  }

  function render() {
    const r = currentRoute();
    const fn = routes[r.name] || renderHome;
    const root = $('#app');
    root.innerHTML = fn(r.arg) + navHtml(r.name);
    bindScreen(r.name, r.arg);
    window.scrollTo({ top: 0 });
    state.screen = r.name;
    if (r.name !== 'session') stopRestTimer();
    updateTimerBar();
    if (r.name === 'session') updateElapsed();
    if (r.name === 'routine') enableRoutineSortable();
    if (r.name === 'session') enableSessionSortable();
    restoreFocus();
  }

  /* 드래그·키보드로 순서를 바꾼 뒤 같은 손잡이로 초점을 돌려준다. */
  function restoreFocus() {
    const sel = state.focusAfterRender;
    state.focusAfterRender = null;
    if (!sel) return;
    const el = document.querySelector(sel);
    if (el) { try { el.focus({ preventScroll: false }); } catch (e) {} }
  }

  function announce(msg) {
    const el = $('#sr-status');
    if (!el) return;
    el.textContent = '';
    setTimeout(function () { el.textContent = msg; }, 40);
  }

  function navHtml(name) {
    const items = [
      ['home', '오늘', 'home'],
      ['routines', '루틴', 'list'],
      ['history', '기록', 'chart'],
      ['settings', '설정', 'gear'],
    ];
    const current = name === '' ? 'home' : name === 'routine' ? 'routines' : name === 'session' ? 'home' : name === 'summary' ? 'history' : name === 'progress' ? 'history' : name;
    return '<nav class="nav">' + items.map(function (it) {
      const on = it[0] === current ? ' on' : '';
      return '<button class="' + on.trim() + '" data-nav="' + it[0] + '" aria-label="' + it[1] + '">' + ICON[it[2]] +
        '<span>' + it[1] + '</span><i class="dot"></i></button>';
    }).join('') + '</nav>';
  }

  document.addEventListener('click', function (e) {
    const navBtn = e.target.closest('[data-nav]');
    if (navBtn) {
      const target = navBtn.getAttribute('data-nav');
      go('/' + (target === 'home' ? '' : target));
    }
  });

  window.addEventListener('hashchange', render);

  /* ---------------- home ---------------- */
  function lastVolumes(n) {
    return (state.completedCacheList || []).slice(0, n || 6).slice().reverse().map(function (s) { return s.totalVolumeKg || 0; });
  }

  /* 히어로 상단 유리 패널: 최근 볼륨 추이를 빛나는 라인으로 (iconlypro 톤) */
  function heroGlassHtml() {
    const vals = lastVolumes(6);
    if (vals.length < 2) {
      return '<div class="hero-glass"><span class="hg-empty"><b>준비 완료</b>첫 세트를 기록하면 추이가 여기 보여</span></div>';
    }
    const W = 104, H = 34;
    const max = Math.max.apply(null, vals);
    const min = Math.min.apply(null, vals);
    const span = Math.max(1, max - min);
    const x = function (i) { return 5 + (i / (vals.length - 1)) * (W - 10); };
    const y = function (v) { return H - 7 - ((v - min) / span) * (H - 16); };
    const d = vals.map(function (v, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); }).join(' ');
    const first = vals[0] || 1;
    const delta = Math.round(((vals[vals.length - 1] - first) / first) * 100);
    const cx = x(vals.length - 1).toFixed(1);
    const cy = y(vals[vals.length - 1]).toFixed(1);
    return '<div class="hero-glass">' +
      '<svg class="hero-spark" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" aria-hidden="true">' +
      '<path d="' + d + '" fill="none" stroke="rgba(255,255,255,.92)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="9" fill="rgba(255,255,255,.22)"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="3.6" fill="#fff"/>' +
      '</svg>' +
      '<div class="hg-text"><b class="num">' + (delta > 0 ? '+' : '') + delta + '%</b><span>최근 ' + vals.length + '회 볼륨 추세</span></div>' +
      '</div>';
  }

  let ringSeq = 0;
  function ringSvg(pct, size) {
    const S = size || 80;
    const R = (S - 12) / 2;
    const C = 2 * Math.PI * R;
    const p = Math.min(100, Math.max(0, pct));
    const off = C * (1 - p / 100);
    const id = 'cr' + (++ringSeq);
    return '<svg class="cap-ring" viewBox="0 0 ' + S + ' ' + S + '" width="' + S + '" height="' + S + '" aria-hidden="true">' +
      '<defs>' +
      '<linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0%" stop-color="#ffc08a"/><stop offset="52%" stop-color="#ff6b4a"/><stop offset="100%" stop-color="#5be3ce"/>' +
      '</linearGradient>' +
      '<filter id="' + id + 'f" x="-60%" y="-60%" width="220%" height="220%">' +
      '<feGaussianBlur stdDeviation="2.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
      '</defs>' +
      '<circle cx="' + (S / 2) + '" cy="' + (S / 2) + '" r="' + R + '" fill="none" stroke="rgba(255,255,255,.10)" stroke-width="7"/>' +
      '<circle cx="' + (S / 2) + '" cy="' + (S / 2) + '" r="' + R + '" fill="none" stroke="url(#' + id + ')" stroke-width="7" stroke-linecap="round" ' +
      'stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '" transform="rotate(-90 ' + (S / 2) + ' ' + (S / 2) + ')" filter="url(#' + id + 'f)"/>' +
      '<text x="' + (S / 2) + '" y="' + (S / 2 + 4) + '" text-anchor="middle" font-size="19" font-weight="800" fill="#ffffff" letter-spacing="-0.6">' + Math.round(p) + '</text>' +
      '<text x="' + (S / 2) + '" y="' + (S / 2 + 17) + '" text-anchor="middle" font-size="8.5" font-weight="700" fill="rgba(255,255,255,.42)" letter-spacing="0.8">%</text>' +
      '</svg>';
  }

  /* 이번 주 — 3D 다크 캡슐 위젯(글로우 링 + 통계 + 요일) */
  function capsuleHtml(stats) {
    const goal = 4;
    const pct = Math.min(100, Math.round((stats.sessions / goal) * 100));
    const big = stats.volume >= 1000;
    return '<div class="section-title"><span>이번 주</span><span class="sec-note">목표 ' + goal + '회 · ' + stats.sessions + '회 완료</span></div>' +
      '<div class="capsule" data-testid="week-capsule">' +
      '<span class="cap-blob"></span>' +
      '<div class="cap-top">' + ringSvg(pct) +
      '<div class="cap-stats">' +
      '<div class="cap-stat"><span class="k">운동</span><b class="num">' + stats.sessions + '<i>회</i></b></div>' +
      '<div class="cap-stat"><span class="k">볼륨</span><b class="num">' + (big ? (stats.volume / 1000).toFixed(1) : stats.volume) + '<i>' + (big ? 't' : 'kg') + '</i></b></div>' +
      '<div class="cap-stat"><span class="k">세트</span><b class="num">' + stats.sets + '<i>개</i></b></div>' +
      '</div></div>' +
      weekStripHtml() +
      '</div>';
  }

  function renderHome() {
    const active = state.session;
    const stats = homeStats();
    const next = state.routines[0];
    const dateLine = new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' });
    const recent = (state.completedCacheList || []).slice(0, 3);
    return '<div class="screen home">' +
      '<header class="topbar home-top"><div class="grow">' +
      '<span class="label">' + dateLine + '</span><h1>오늘</h1></div>' +
      '<div class="topbar-actions"><button class="icon-btn glass" data-act="open-settings" aria-label="설정">' + ICON.gear + '</button></div></header>' +
      (active ? resumeBannerHtml(active) : '') +
      heroHtml(next, active) +
      capsuleHtml(stats) +
      '<div class="section-title"><span>빠른 시작</span></div>' +
      '<button class="btn ghost block quick-free" data-act="free-workout"><span class="quick-ico">' + ICON.plus + '</span><span class="grow" style="text-align:left">자유 운동 시작<span class="quick-sub">종목을 골라 바로 기록</span></span>' + ICON.chevron + '</button>' +
      (recent.length ? '<div class="section-title"><span>최근 운동</span><span class="sec-note">' + (state.completedCacheList || []).length + '회 기록</span></div>' +
        '<div class="list-card">' + recent.map(function (s) {
          return '<button class="log-item" data-act="open-summary" data-id="' + s.id + '">' +
            '<div class="grow"><div class="t">' + escapeHtml(s.title) + '</div>' +
            '<div class="m">' + md(s.startedAt) + ' · ' + (s.totalSets || 0) + '세트</div></div>' +
            '<div class="num small dim">' + ((s.totalVolumeKg || 0) / 1000).toFixed(1) + 't</div>' + ICON.chevron + '</button>';
        }).join('') + '</div>' : '') +
      '</div>';
  }

  function resumeBannerHtml(session) {
    return '<button class="race-banner" data-act="resume-session">' +
      '<span class="pulse"></span>' +
      '<span class="grow rb-text"><span class="rb-k">진행 중인 운동</span>' +
      '<b class="rb-title">' + escapeHtml(session.title) + '</b>' +
      '<span class="rb-sub num">' + durText(Date.now() - session.startedAt) + ' 경과</span></span>' +
      '<span class="go">이어서</span>' +
      '</button>';
  }

  function estimateMinutes(exs) {
    let sec = 0;
    exs.forEach(function (e) { const n = e.targetSets || 3; sec += n * ((e.restSec || 90) + 45); });
    return Math.max(10, Math.round(sec / 60 / 5) * 5);
  }

  function heroHtml(routine, active) {
    if (active) return ''; // 진행 중일 때는 상단 복구 배너가 그 역할을 한다
    if (!routine) {
      return '<section class="hero mt">' +
        '<div class="hero-art">' +
        '<span class="hero-chip">START</span>' +
        '<h2>첫 루틴을 만들어보자</h2>' +
        '<div class="hero-meta">종목 3개만 골라도 바로 오늘 운동이 된다</div>' +
        '<div class="hero-glass"><span class="hg-empty"><b>샘플 3분할</b>을 불러오면 바로 시작할 수 있어</span></div>' +
        '</div>' +
        '<div class="hero-body"><button class="btn primary pill block" data-act="new-routine">' + ICON.play + '루틴 만들기</button></div>' +
        '</section>';
    }
    const exs = routine.exercises || [];
    const totalSets = exs.reduce(function (a, b) { return a + (b.targetSets || 0); }, 0);
    const exLine = exs.length ? exs.slice(0, 3).map(function (e) { return exName(e.exerciseId); }).join(' · ') + (exs.length > 3 ? ' 외 ' + (exs.length - 3) + '개' : '') : '';
    return '<section class="hero mt">' +
      '<div class="hero-art">' +
      '<span class="hero-chip">NEXT UP</span>' +
      '<h2>' + escapeHtml(routine.title) + '</h2>' +
      '<div class="hero-meta"><span>' + exs.length + '종목</span><i class="sep"></i><span>' + totalSets + '세트</span><i class="sep"></i><span>약 ' + estimateMinutes(exs) + '분</span></div>' +
      heroGlassHtml() +
      '</div>' +
      '<div class="hero-body">' +
      (exLine ? '<div class="hero-ex">' + escapeHtml(exLine) + '</div>' : '') +
      '<button class="btn primary pill block" data-act="start-routine" data-id="' + routine.id + '">' + ICON.play + '운동 시작</button>' +
      '</div></section>';
  }

  function weekStripHtml() {
    const today = startOfDay(Date.now());
    const days = [];
    for (let i = 6; i >= 0; i--) days.push(today - i * 86400000);
    const doneMap = state.completedCache || {};
    return '<div class="week-strip">' + days.map(function (d) {
      const k = dayKey(d);
      const isToday = d === today;
      const isFuture = d > today;
      const cls = 'day' + ((doneMap[k] || 0) > 0 ? ' done' : '') + (isToday ? ' today' : '') + (isFuture ? ' future' : '');
      return '<div class="' + cls + '"><span>' + new Date(d).toLocaleDateString('ko-KR', { weekday: 'short' }) + '</span>' +
        '<span class="num">' + new Date(d).getDate() + '</span></div>';
    }).join('') + '</div>';
  }

  function homeStats() {
    const list = (state.completedCacheList || []).filter(function (s) { return s.startedAt >= startOfDay(Date.now()) - 6 * 86400000; });
    return {
      sessions: list.length,
      volume: Math.round(list.reduce(function (a, b) { return a + (b.totalVolumeKg || 0); }, 0)),
      sets: list.reduce(function (a, b) { return a + (b.totalSets || 0); }, 0),
    };
  }

  /* ---------------- routines ---------------- */
  function renderRoutines() {
    const list = state.routines;
    return '<div class="screen">' +
      '<div class="topbar"><div class="grow"><span class="label">Templates</span><h1>루틴</h1>' +
      '<div class="sub">템플릿 ' + list.length + '개 · 종목을 골라 두면 오늘 바로 시작</div></div>' +
      '<div class="topbar-actions"><button class="icon-btn" data-act="new-routine" data-testid="new-routine" aria-label="새 루틴">' + ICON.plus + '</button></div></div>' +
      (list.length
        ? '<div class="rt-list">' + list.map(function (r) {
          const exs = r.exercises || [];
          return '<div class="rt-item">' +
            '<button class="rt-main" data-act="open-routine" data-id="' + r.id + '">' +
            '<span class="rt-badge">' + escapeHtml(String(r.title || '?').trim().charAt(0)) + '</span>' +
            '<span class="grow" style="min-width:0">' +
            '<span class="title">' + escapeHtml(r.title) + '</span>' +
            '<span class="meta">' + exs.length + '종목 · ' + exs.reduce(function (a, b) { return a + (b.targetSets || 0); }, 0) + '세트 · 약 ' + estimateMinutes(exs) + '분</span></span>' +
            '</button>' +
            '<button class="btn small start-mini" data-act="start-routine" data-id="' + r.id + '" data-testid="start-routine">' + ICON.play + '시작</button>' +
            '</div>';
        }).join('') + '</div>'
        : '<div class="empty"><strong>아직 루틴이 없어</strong>샘플 3분할을 불러오거나 직접 만들어봐' +
          '<div class="mt"><button class="btn small primary" data-act="load-samples">샘플 3분할 불러오기</button></div></div>') +
      '<button class="btn ghost block mt" data-act="new-routine">' + ICON.plus + ' 새 루틴 만들기</button>' +
      '<div class="section-title"><span>자유 운동</span></div>' +
      '<button class="btn ghost block quick-free" data-act="free-workout"><span class="quick-ico">' + ICON.plus + '</span>' +
      '<span class="grow" style="text-align:left">종목 골라서 바로 시작<span class="quick-sub">루틴 없이 오늘 할 운동만</span></span>' + ICON.chevron + '</button>' +
      '</div>';
  }

  function renderRoutineEdit(id) {
    const draft = state.draftRoutine && state.draftRoutine.id === id ? state.draftRoutine : null;
    const routine = draft || state.routines.find(function (r) { return r.id === id; });
    if (!routine) return '<div class="screen"><div class="empty">루틴을 찾을 수 없어</div></div>';
    if (!state.draftRoutine || state.draftRoutine.id !== id) {
      state.draftRoutine = JSON.parse(JSON.stringify(routine));
    }
    const d = state.draftRoutine;
    // 순서 변경 중에도 같은 종목을 따라갈 수 있게 편집 중에만 쓰는 키를 붙인다(저장 시 제거).
    (d.exercises || []).forEach(function (e, i) {
      if (!e.key) e.key = 'rx' + i + '_' + Math.random().toString(36).slice(2, 7);
    });
    const exs = d.exercises || [];
    const totalSets = exs.reduce(function (a, b) { return a + (b.targetSets || 0); }, 0);
    return '<div class="screen">' +
      '<div class="edit-hero">' +
      '<div class="eh-top">' +
      '<button class="icon-btn eh-back" data-nav="routines" aria-label="루틴 목록으로">' + ICON.back + '</button>' +
      '<span class="eh-kicker">루틴 편집</span>' +
      '<button class="btn small eh-save" data-act="save-routine" data-testid="save-routine">저장</button>' +
      '</div>' +
      '<input id="routine-title" class="title-input" data-testid="routine-title" value="' + escapeHtml(d.title) + '" placeholder="루틴 이름" />' +
      '<div class="eh-pills">' +
      '<span class="eh-pill"><b>' + exs.length + '</b>&nbsp;종목</span>' +
      '<span class="eh-pill"><b>' + totalSets + '</b>&nbsp;세트</span>' +
      '<span class="eh-pill">약&nbsp;<b>' + estimateMinutes(exs) + '</b>분</span>' +
      '</div></div>' +
      '<div class="hint-row">' + ICON.grip + ' 손잡이를 잡고 끌거나 ↑↓ 버튼으로 순서를 바꿔</div>' +
      ((d.exercises || []).length
        ? '<div class="sortable" data-sortable="routine">' + d.exercises.map(function (e, i) { return routineExerciseCard(e, i, d.exercises.length); }).join('') + '</div>'
        : '<div class="empty"><strong>종목이 비어 있어</strong>아래에서 종목을 골라 추가해봐</div>') +
      '<button class="btn ghost block mt" data-act="add-exercise" data-testid="add-exercise">' + ICON.plus + ' 종목 추가</button>' +
      '<div class="mt-lg"><button class="link-danger" data-act="delete-routine" data-id="' + d.id + '">루틴 삭제</button></div>' +
      '</div>';
  }

  function routineExerciseCard(e, i, n) {
    const name = exName(e.exerciseId);
    const regionKey = exRegionKey(e.exerciseId);
    return '<div class="card tight ex-edit-card" data-sort-id="' + e.key + '" data-key="' + e.key + '">' +
      '<div class="ex-edit-top">' +
      '<button class="drag-handle" data-drag-handle data-key="' + e.key + '" aria-label="' + escapeHtml(name) + ' 순서 변경. 잡고 끌거나 위아래 화살표 키로 이동" title="잡아서 순서 변경">' + ICON.grip + '</button>' +
      '<span class="region-badge" data-region="' + regionKey + '">' + (CAT.REGION_LABEL[regionKey] || '') + '</span>' +
      '<div class="ex-edit-name"><span class="ex-name-sm">' + escapeHtml(name) + '</span>' +
      '<span class="ex-edit-sub">' + (e.targetSets || 3) + '세트 · ' + (e.targetRepMin || 8) + '–' + (e.targetRepMax || 12) + '회 · 휴식 ' + (e.restSec || 90) + '초</span></div>' +
      '<div class="ex-edit-tools">' +
      '<button class="mini-btn" data-act="move-exercise" data-key="' + e.key + '" data-dir="-1" data-testid="move-up-' + i + '" aria-label="위로 이동"' + (i === 0 ? ' disabled' : '') + '>' + ICON.up + '</button>' +
      '<button class="mini-btn" data-act="move-exercise" data-key="' + e.key + '" data-dir="1" data-testid="move-down-' + i + '" aria-label="아래로 이동"' + (i === n - 1 ? ' disabled' : '') + '>' + ICON.down + '</button>' +
      '<button class="mini-btn danger" data-act="remove-exercise" data-key="' + e.key + '" aria-label="' + escapeHtml(name) + ' 삭제" title="종목 삭제">' + ICON.close + '</button>' +
      '</div></div>' +
      '<div class="field-grid">' +
      '<label class="field"><span>세트</span><input data-tfield="targetSets" data-idx="' + i + '" type="number" inputmode="numeric" value="' + (e.targetSets || 3) + '" /></label>' +
      '<label class="field"><span>최소 회</span><input data-tfield="targetRepMin" data-idx="' + i + '" type="number" inputmode="numeric" value="' + (e.targetRepMin || 8) + '" /></label>' +
      '<label class="field"><span>최대 회</span><input data-tfield="targetRepMax" data-idx="' + i + '" type="number" inputmode="numeric" value="' + (e.targetRepMax || 12) + '" /></label>' +
      '<label class="field"><span>휴식 초</span><input data-tfield="restSec" data-idx="' + i + '" type="number" inputmode="numeric" value="' + (e.restSec || 90) + '" /></label>' +
      '</div></div>';
  }

  /* ---------------- session ---------------- */
  function completedSetCount() {
    return Object.keys(state.setsBySE).reduce(function (acc, seId) {
      const map = state.setsBySE[seId] || {};
      return acc + Object.values(map).filter(function (x) { return x.isCompleted; }).length;
    }, 0);
  }
  function plannedSetCount() {
    return state.sessionExercises.reduce(function (a, se) { return a + (se.targetSets || 3); }, 0);
  }

  function renderSession() {
    if (!state.session) return '<div class="screen"><div class="empty">진행 중인 운동이 없어</div></div>';
    const s = state.session;
    const done = completedSetCount();
    const planned = plannedSetCount() || 0;
    const pct = planned ? Math.min(100, Math.round((done / planned) * 100)) : 0;
    return '<div class="exercise-screen"><div class="screen">' +
      '<div class="session-head"><div class="sh-card">' +
      '<div class="sh-top">' +
      '<div class="sh-left">' +
      '<div class="sh-title">' + escapeHtml(s.title) + '</div>' +
      '<div class="sh-time"><i class="live-dot"></i><span id="elapsed" class="num">' + durText(Date.now() - s.startedAt) + '</span><span class="sh-unit">경과</span></div></div>' +
      '<button class="btn small sh-finish" data-act="finish-workout" data-testid="finish-workout">' + ICON.check + '운동 완료</button>' +
      '</div>' +
      '<div class="sh-foot"><span class="sh-k">세트 진행</span>' +
      '<span class="sh-progress"><b id="set-progress" class="num">' + done + ' / ' + planned + '</b><span>세트</span></span></div>' +
      '<div class="sh-bar"><i id="session-progress-bar" style="width:' + pct + '%"></i></div>' +
      '</div></div>' +
      state.sessionExercises.map(function (se, i) { return exerciseCardHtml(se, i); }).join('') +
      '<button class="btn ghost block mt" data-act="add-session-exercise">' + ICON.plus + ' 종목 추가</button>' +
      '<div class="mt-lg center small dim">모든 입력은 저장 즉시 기기에 기록돼</div>' +
      '</div></div>';
  }

  function exerciseCardHtml(se, index) {
    const ex = state.exerciseById[se.exerciseId] || { name: '(삭제된 종목)', region: 'core' };
    const sets = state.setsBySE[se.id] || {};
    const prevList = state.prevByExercise[se.exerciseId] || [];
    const prevByIndex = {};
    prevList.forEach(function (p) { prevByIndex[p.setIndex] = p; });
    const rowCount = Math.max(se.targetSets || 3, Object.keys(sets).length);
    const rows = [];
    for (let i = 0; i < rowCount; i++) rows.push(setRowHtml(se, i, sets[i], prevByIndex[i]));
    const note = state.memos[se.exerciseId];
    return '<div class="exercise-card" data-se="' + se.id + '" data-sort-id="' + se.id + '">' +
      '<div class="ex-head">' +
      '<button class="drag-handle" data-drag-handle data-se="' + se.id + '" aria-label="' + escapeHtml(ex.name) + ' 순서 변경. 잡고 끌거나 위아래 화살표 키로 이동" title="잡아서 순서 변경">' + ICON.grip + '</button>' +
      '<div class="region-blk region-badge" data-region="' + (ex.region || 'core') + '">' + (CAT.REGION_LABEL[ex.region] || '') + '</div>' +
      '<div class="grow"><div class="ex-name">' + escapeHtml(ex.name) + (se.replacedFrom ? ' <span class="small dim">(교체)</span>' : '') + '</div>' +
      '<div class="ex-sub">목표 ' + (se.targetSets || 3) + '세트 · ' + (se.targetRepMin || 8) + '–' + (se.targetRepMax || 12) + '회 · 휴식 ' + se.restSec + '초</div></div>' +
      '<button class="icon-btn" data-act="exercise-menu" data-se="' + se.id + '" data-testid="exercise-menu" aria-label="종목 메뉴">' + ICON.more + '</button>' +
      '</div>' +
      (note ? '<div class="pin-note">' + escapeHtml(note) + '</div>' : '') +
      '<table class="set-table"><thead><tr><th>세트</th><th>직전</th><th>kg</th><th>회</th><th>RPE</th><th></th></tr></thead><tbody>' +
      rows.join('') +
      '</tbody></table>' +
      '<div class="ex-foot"><button class="btn small grow" data-act="add-set" data-se="' + se.id + '">' + ICON.plus + ' 세트</button>' +
      '<button class="btn small grow" data-act="replace-exercise" data-se="' + se.id + '" data-testid="replace-exercise">' + ICON.swap + ' 종목 교체</button></div>' +
      '</div>';
  }

  function setRowHtml(se, index, set, prev) {
    const w = set ? fmtWeight(set.weightKg) : '';
    const r = set ? (set.reps || '') : '';
    const rpe = set ? (set.rpe || '') : '';
    const done = !!(set && set.isCompleted);
    const prevText = prev ? (fmtWeight(prev.weightKg) + '×' + prev.reps) : '—';
    return '<tr class="' + (done ? 'done' : '') + (isWarmup(set) ? ' warmup' : '') + '" data-row="' + index + '" data-se="' + se.id + '">' +
      '<td class="set-idx"><button class="idx-btn" data-act="toggle-warmup" data-se="' + se.id + '" data-idx="' + index + '" data-testid="warmup-' + index + '" aria-label="' + (index + 1) + '세트 웜업 표시 전환" title="누르면 웜업/작업 세트 전환">' + (index + 1) + '</button>' +
      (isWarmup(set) ? '<span class="type">W</span>' : '') + '</td>' +
      '<td class="prev ' + (prev ? 'has' : '') + '" data-testid="prev-' + se.id + '-' + index + '">' + prevText + '</td>' +
      '<td><input class="cell-input" data-f="weight" data-se="' + se.id + '" data-idx="' + index + '" inputmode="decimal" value="' + w + '" aria-label="무게" data-testid="weight-' + index + '"></td>' +
      '<td><input class="cell-input" data-f="reps" data-se="' + se.id + '" data-idx="' + index + '" inputmode="numeric" value="' + r + '" aria-label="횟수" data-testid="reps-' + index + '"></td>' +
      '<td><input class="cell-input" data-f="rpe" data-se="' + se.id + '" data-idx="' + index + '" inputmode="decimal" value="' + rpe + '" aria-label="RPE" data-testid="rpe-' + index + '"></td>' +
      '<td><button class="set-check ' + (done ? 'on' : '') + '" data-act="toggle-set" data-se="' + se.id + '" data-idx="' + index + '" data-testid="check-' + index + '" aria-label="' + (index + 1) + '세트 완료">' + ICON.check + '</button></td>' +
      '</tr>';
  }

  /* ---------------- set editing ---------------- */
  function makeSet(seId, index) {
    return {
      id: DB.uid('ls'),
      sessionId: state.session.id,
      sessionExerciseId: seId,
      exerciseId: (state.sessionExercises.find(function (x) { return x.id === seId; }) || {}).exerciseId,
      setIndex: index,
      setType: 'WORKING',
      weightKg: null,
      reps: null,
      rpe: null,
      isCompleted: false,
      completedAt: null,
      historyAt: 0,
    };
  }

  async function getOrCreateSet(seId, index) {
    const map = state.setsBySE[seId] || (state.setsBySE[seId] = {});
    if (map[index]) return map[index];
    const set = makeSet(seId, index);
    map[index] = set;
    return set;
  }

  async function onSetInput(input) {
    const seId = input.getAttribute('data-se');
    const index = Number(input.getAttribute('data-idx'));
    const field = input.getAttribute('data-f');
    const set = await getOrCreateSet(seId, index);
    const raw = input.value.trim();
    if (field === 'weight') set.weightKg = raw === '' ? null : Number(raw);
    if (field === 'reps') set.reps = raw === '' ? null : Math.round(Number(raw));
    if (field === 'rpe') set.rpe = raw === '' ? null : Number(raw);
    if (set.weightKg === null && set.reps === null && set.rpe === null && !set.isCompleted) {
      return; // 아무것도 입력하지 않은 행은 저장하지 않는다
    }
    await DB.Sets.upsert(set);
  }

  async function toggleSet(seId, index) {
    const se = state.sessionExercises.find(function (x) { return x.id === seId; });
    if (!se) return;
    const card = $('.exercise-card[data-se="' + seId + '"]');
    const row = card ? card.querySelector('tr[data-row="' + index + '"]') : null;
    const set = (state.setsBySE[seId] || {})[index];
    if (set && set.isCompleted) {
      // 완료 취소: 타이머는 다시 시작하지 않는다
      await DB.Sets.uncomplete(set.id);
      set.isCompleted = false;
      set.completedAt = null;
      if (row) { row.classList.remove('done'); const b = row.querySelector('.set-check'); if (b) b.classList.remove('on'); }
      if (state.session && state.session.restSE === seId) {
        await DB.Sessions.patch(state.session.id, { restEndsAt: null, restSE: null });
        state.session.restEndsAt = null; state.session.restSE = null;
        stopRestTimer();
      }
      updateProgress();
      return;
    }
    // 필수값 검증 (RPE는 선택)
    const wInp = row && row.querySelector('[data-f="weight"]');
    const rInp = row && row.querySelector('[data-f="reps"]');
    if (wInp && wInp.value.trim() === '') { wInp.focus(); toast('무게를 입력해줘'); return; }
    if (rInp && rInp.value.trim() === '') { rInp.focus(); toast('횟수를 입력해줘'); return; }
    await onSetInput(wInp); await onSetInput(rInp);
    const target = (state.setsBySE[seId] || {})[index];
    if (!target) { toast('세트를 저장하지 못했어'); return; }
    const res = await DB.Sets.complete(target.id, se.restSec || 90, seId, state.session.id);
    target.isCompleted = true;
    target.completedAt = res.set.completedAt;
    if (row) { row.classList.add('done'); const b = row.querySelector('.set-check'); if (b) b.classList.add('on'); }
    state.session.restEndsAt = res.restEndsAt;
    state.session.restSE = seId;
    state.session.restSec = se.restSec || 90;
    startRestTimer(res.restEndsAt);
    haptic(14);
    updateProgress();
  }

  async function toggleWarmup(seId, index) {
    const set = (state.setsBySE[seId] || {})[index];
    if (!set || (set.weightKg === null && set.reps === null)) {
      toast('무게·횟수를 입력한 세트만 웜업으로 바꿀 수 있어');
      return;
    }
    set.setType = isWarmup(set) ? 'WORKING' : 'WARMUP';
    await DB.Sets.upsert(set);
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
    haptic(8);
    toast(isWarmup(set) ? '웜업 세트 표시 · 추정 1RM에서 빠져' : '작업 세트로 되돌렸어');
  }

  function updateProgress() {
    const total = completedSetCount();
    const planned = plannedSetCount() || 0;
    const el = $('#set-progress');
    if (el) el.textContent = total + ' / ' + planned;
    const bar = $('#session-progress-bar');
    if (bar) bar.style.width = (planned ? Math.min(100, Math.round((total / planned) * 100)) : 0) + '%';
  }

  /* ---------------- rest timer ---------------- */
  function restBarHtml() {
    return '<div class="timer-bar" id="timer-bar">' +
      '<div class="t-ring" id="t-ring"><span class="t-ring-core">' + ICON.timer + '</span></div>' +
      '<div class="t-main"><span class="label">휴식</span><span class="timer-digits" id="timer-digits">01:30</span></div>' +
      '<button data-act="timer-minus" data-testid="timer-minus" aria-label="15초 줄이기">−15</button>' +
      '<button data-act="timer-plus" data-testid="timer-plus" aria-label="15초 늘리기">+15</button>' +
      '<button class="skip" data-act="timer-skip" data-testid="timer-skip">건너뛰기</button>' +
      '<span class="t-prog"><i id="t-prog-fill" style="width:100%"></i></span>' +
      '</div>';
  }

  function ensureTimerBar() {
    let bar = $('#timer-bar');
    if (!bar) {
      const wrap = document.createElement('div');
      wrap.innerHTML = restBarHtml();
      bar = wrap.firstChild;
      document.body.appendChild(bar);
    }
    return bar;
  }

  function startRestTimer(endsAt) {
    if (!endsAt) return stopRestTimer();
    state.timer.endsAt = endsAt;
    state.timer.total = Math.max(1, (endsAt - Date.now()) / 1000);
    ensureTimerBar().classList.add('show');
    tickRest();
    clearInterval(state.timer.interval);
    state.timer.interval = setInterval(tickRest, 250);
  }

  function resumeRestTimer() {
    if (state.session && state.session.restEndsAt && state.session.status === 'IN_PROGRESS') {
      if (state.session.restEndsAt > Date.now()) startRestTimer(state.session.restEndsAt);
      else {
        DB.Sessions.patch(state.session.id, { restEndsAt: null, restSE: null });
        state.session.restEndsAt = null;
      }
    }
  }

  function tickRest() {
    const endsAt = state.timer.endsAt;
    const bar = $('#timer-bar');
    if (!endsAt || !bar) return;
    const left = (endsAt - Date.now()) / 1000;
    const digits = $('#timer-digits');
    if (left <= 0) {
      stopRestTimer();
      toast('휴식 끝 — 다음 세트');
      haptic([30, 60, 30]);
      if (state.session) { DB.Sessions.patch(state.session.id, { restEndsAt: null, restSE: null }); state.session.restEndsAt = null; }
      return;
    }
    if (digits) digits.textContent = mmss(left);
    const total = Math.max(left, state.timer.total || left);
    const pct = Math.max(0, Math.min(100, (left / total) * 100));
    const fill = $('#t-prog-fill');
    if (fill) fill.style.width = pct.toFixed(1) + '%';
    const ring = $('#t-ring');
    if (ring) ring.style.setProperty('--p', pct.toFixed(1));
  }

  function stopRestTimer() {
    state.timer.endsAt = null;
    clearInterval(state.timer.interval);
    const bar = $('#timer-bar');
    if (bar) bar.classList.remove('show');
  }

  async function adjustRest(deltaSec) {
    if (!state.timer.endsAt) return;
    const next = Math.max(Date.now() + 1000, state.timer.endsAt + deltaSec * 1000);
    state.timer.endsAt = next;
    state.timer.total = Math.max(state.timer.total || 0, (next - Date.now()) / 1000);
    if (state.session) {
      state.session.restEndsAt = next;
      await DB.Sessions.patch(state.session.id, { restEndsAt: next });
    }
    ensureTimerBar().classList.add('show');
    tickRest();
  }

  function updateTimerBar() {
    const bar = $('#timer-bar');
    if (!bar) return;
    if (state.timer.endsAt && state.timer.endsAt > Date.now()) bar.classList.add('show');
    else bar.classList.remove('show');
  }

  /* ---------------- elapsed ---------------- */
  let elapsedInterval = null;
  function startElapsedTicker() {
    clearInterval(elapsedInterval);
    elapsedInterval = setInterval(updateElapsed, 1000);
  }
  function updateElapsed() {
    const el = $('#elapsed');
    if (!el || !state.session) return;
    el.textContent = durText(Date.now() - state.session.startedAt);
  }

  /* ---------------- start session ---------------- */
  async function startRoutine(routineId) {
    const routine = state.routines.find(function (r) { return r.id === routineId; });
    if (!routine) return;
    if (state.session) {
      if (!confirm('진행 중인 운동이 있어. 그 운동은 그대로 두고 새로 시작할까?')) return;
    }
    const plan = (routine.exercises || []).map(function (e) {
      const ex = state.exerciseById[e.exerciseId] || {};
      return {
        exerciseId: e.exerciseId,
        primaryMuscle: ex.primaryMuscle || null,
        targetSets: e.targetSets || 3,
        targetRepMin: e.targetRepMin || 8,
        targetRepMax: e.targetRepMax || 12,
        restSec: e.restSec || 90,
      };
    });
    const res = await DB.Sessions.create({ routineId: routine.id, routineTitle: routine.title, title: routine.title }, plan);
    state.prevByExercise = {};
    state.setsBySE = {};
    await loadSession(res.session.id);
    go('/session');
  }

  async function startFreeWorkout() {
    openExercisePicker(function (picked) {
      if (!picked.length) return;
      const plan = picked.map(function (exerciseId) {
        const ex = state.exerciseById[exerciseId] || {};
        return { exerciseId: exerciseId, primaryMuscle: ex.primaryMuscle || null, targetSets: 3, targetRepMin: 8, targetRepMax: 12, restSec: 90 };
      });
      DB.Sessions.create({ title: '자유 운동' }, plan).then(function (res) {
        return loadSession(res.session.id);
      }).then(function () { go('/session'); });
    }, { multiple: true });
  }

  /* ---------------- finish ---------------- */
  async function finishWorkout() {
    if (!state.session) return;
    const sets = await DB.Sets.forSession(state.session.id);
    const completed = sets.filter(function (s) { return s.isCompleted; });
    if (!completed.length) {
      if (!confirm('완료한 세트가 없어. 빈 기록을 삭제할까?')) return;
      await DB.Sessions.patch(state.session.id, { status: 'DISCARDED', endedAt: Date.now(), restEndsAt: null });
      await DB.Meta.set('activeSessionId', null);
      state.session = null;
      state.sessionExercises = [];
      go('/');
      toast('빈 기록을 삭제했어');
      return;
    }
    const endedAt = Date.now();
    const totalVolume = Math.round(completed.reduce(function (a, s) { return a + (s.weightKg || 0) * (s.reps || 0); }, 0));
    // historyAt: 완료 세트가 있는 종목에만 찍는다 → 다음 세션의 "직전 기록" 기준
    const seWithSets = {};
    for (const s of completed) seWithSets[s.sessionExerciseId] = true;
    await Promise.all(completed.map(function (s) {
      if (!seWithSets[s.sessionExerciseId]) return null;
      s.historyAt = endedAt;
      return DB.Sets.upsert(s);
    }));
    // 미완료 세트에는 historyAt을 남기지 않는다
    await Promise.all(sets.filter(function (s) { return !s.isCompleted && s.historyAt; }).map(function (s) {
      s.historyAt = 0; return DB.Sets.upsert(s);
    }));
    await DB.Sessions.patch(state.session.id, {
      status: 'COMPLETED', endedAt: endedAt, totalVolumeKg: totalVolume,
      totalSets: completed.length, restEndsAt: null, restSE: null,
    });
    await DB.Meta.set('activeSessionId', null);
    stopRestTimer();
    const id = state.session.id;
    state.session = null;
    state.sessionExercises = [];
    state.setsBySE = {};
    await refreshCompletedCache();
    go('/summary/' + id);
  }

  async function refreshCompletedCache() {
    state.progressCache = null;
    const list = await DB.Sessions.completed();
    state.completedCacheList = list;
    const map = {};
    list.forEach(function (s) { const k = dayKey(s.startedAt); map[k] = (map[k] || 0) + 1; });
    state.completedCache = map;
  }

  /* ---------------- summary ---------------- */
  let summaryDataCache = {};
  async function buildSummary(sessionId) {
    const session = await DB.Sessions.get(sessionId);
    if (!session) return null;
    const ses = await DB.Sessions.exercises(sessionId);
    const sets = (await DB.Sets.forSession(sessionId)).filter(function (s) { return s.isCompleted; });
    const byEx = {};
    sets.forEach(function (s) {
      const k = s.exerciseId;
      byEx[k] = byEx[k] || { sets: 0, working: 0, warmups: 0, volume: 0, best: 0, bestWeight: 0, bestReps: 0, region: (state.exerciseById[k] || {}).region || 'core' };
      byEx[k].sets += 1;
      byEx[k].volume += (s.weightKg || 0) * (s.reps || 0);
      if (isWarmup(s)) { byEx[k].warmups += 1; return; }
      byEx[k].working += 1;
      const e = e1rm(s.weightKg, s.reps);
      if (e > byEx[k].best) { byEx[k].best = e; byEx[k].bestWeight = s.weightKg; byEx[k].bestReps = s.reps; }
    });
    // PR: 이 세션 이전 기록과 비교 (웜업 세트는 제외)
    const prs = [];
    for (const exId of Object.keys(byEx)) {
      const prev = (await DB.Sets.previousBySetIndex(exId, session.id)).filter(function (s) { return !isWarmup(s); });
      const prevBest = prev.reduce(function (a, s) { return Math.max(a, e1rm(s.weightKg, s.reps)); }, 0);
      if (byEx[exId].best > 0 && byEx[exId].best > prevBest + 0.01) {
        prs.push({ exerciseId: exId, e1rm: Math.round(byEx[exId].best * 10) / 10, weight: byEx[exId].bestWeight, reps: byEx[exId].bestReps, prevBest: Math.round(prevBest * 10) / 10 });
      }
    }
    const regions = {};
    CAT.REGIONS.forEach(function (r) { regions[r] = 0; });
    sets.forEach(function (s) {
      const ex = state.exerciseById[s.exerciseId] || {};
      regions[ex.region || 'core'] += 1;
    });
    const data = {
      session: session,
      exercises: ses.map(function (se) {
        const info = byEx[se.exerciseId] || {};
        return { se: se, exerciseId: se.exerciseId, name: exName(se.exerciseId), sets: info.sets || 0, working: info.working || 0, warmups: info.warmups || 0, volume: Math.round(info.volume || 0), bestE1: info.best || 0 };
      }),
      totalVolume: Math.round(sets.reduce(function (a, s) { return a + (s.weightKg || 0) * (s.reps || 0); }, 0)),
      totalSets: sets.length,
      durationMs: (session.endedAt || Date.now()) - session.startedAt,
      prs: prs,
      regions: regions,
      best: sets.reduce(function (a, s) { return Math.max(a, s.weightKg || 0); }, 0),
    };
    summaryDataCache[sessionId] = data;
    return data;
  }

  function radarSvg(regions) {
    const axes = CAT.REGIONS;
    const max = Math.max.apply(null, axes.map(function (k) { return regions[k] || 0; }).concat([1]));
    const cx = 78, cy = 78, R = 58;
    const pts = axes.map(function (k, i) {
      const ang = (Math.PI * 2 * i) / axes.length - Math.PI / 2;
      const ratio = Math.max(0.14, (regions[k] || 0) / max);
      return [cx + Math.cos(ang) * R * ratio, cy + Math.sin(ang) * R * ratio];
    });
    const grid = [0.33, 0.66, 1].map(function (f) {
      const p = axes.map(function (k, i) {
        const ang = (Math.PI * 2 * i) / axes.length - Math.PI / 2;
        return (cx + Math.cos(ang) * R * f).toFixed(1) + ',' + (cy + Math.sin(ang) * R * f).toFixed(1);
      }).join(' ');
      return '<polygon points="' + p + '" fill="none" stroke="rgba(29,29,31,' + (f === 1 ? '0.13' : '0.07') + ')" stroke-width="1"/>';
    }).join('');
    const spokes = axes.map(function (k, i) {
      const ang = (Math.PI * 2 * i) / axes.length - Math.PI / 2;
      return '<line x1="' + cx + '" y1="' + cy + '" x2="' + (cx + Math.cos(ang) * R).toFixed(1) + '" y2="' + (cy + Math.sin(ang) * R).toFixed(1) + '" stroke="rgba(29,29,31,0.06)" stroke-width="1"/>';
    }).join('');
    const labels = axes.map(function (k, i) {
      const ang = (Math.PI * 2 * i) / axes.length - Math.PI / 2;
      const x = cx + Math.cos(ang) * (R + 15);
      const y = cy + Math.sin(ang) * (R + 15);
      return '<text x="' + x.toFixed(1) + '" y="' + (y + 3).toFixed(1) + '" font-size="8.5" font-weight="650" fill="#8a8a8f" text-anchor="middle">' + CAT.REGION_LABEL[k] + '</text>';
    }).join('');
    return '<svg width="156" height="156" viewBox="0 0 156 156" aria-hidden="true">' +
      '<defs>' +
      '<linearGradient id="radarFill" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0%" stop-color="#ff9a6a" stop-opacity="0.55"/><stop offset="100%" stop-color="#ff6b4a" stop-opacity="0.18"/>' +
      '</linearGradient>' +
      '<filter id="radarGlow" x="-30%" y="-30%" width="160%" height="160%">' +
      '<feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
      '</defs>' +
      '<g>' + grid + spokes + '</g>' +
      '<polygon points="' + pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '" fill="url(#radarFill)" stroke="#ff6b4a" stroke-width="1.8" stroke-linejoin="round" filter="url(#radarGlow)"/>' +
      pts.map(function (p) { return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="2.4" fill="#ff6b4a" stroke="#fff" stroke-width="1.2"/>'; }).join('') +
      labels + '</svg>';
  }

  function renderSummary(sessionId) {
    const data = summaryDataCache[sessionId];
    if (!data) {
      buildSummary(sessionId).then(function () { render(); });
      return '<div class="screen"><div class="empty">요약을 만드는 중…</div></div>';
    }
    const s = data.session;
    const totalRegions = Object.values(data.regions).reduce(function (a, b) { return a + b; }, 0) || 1;
    const exList = data.exercises.filter(function (e) { return e.sets > 0; });
    const maxVol = Math.max.apply(null, exList.map(function (e) { return e.volume; }).concat([1]));
    return '<div class="screen">' +
      '<div class="topbar"><button class="icon-btn ghost" data-nav="home" aria-label="홈으로">' + ICON.back + '</button>' +
      '<div class="grow"><span class="label">Workout complete</span><h1 style="font-size:20px">운동 완료</h1>' +
      '<div class="sub">' + new Date(s.startedAt).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + '</div></div></div>' +
      '<div class="summary-hero"><div class="k">Total volume</div>' +
      '<div class="big num" data-testid="summary-volume">' + data.totalVolume.toLocaleString('ko-KR') + '</div>' +
      '<div class="unit">kg lifted</div>' +
      '<div class="badge-row"><span class="badge ghost">' + data.totalSets + '세트</span><span class="badge ghost">' + durText(data.durationMs) + '</span>' +
      (data.prs.length ? '<span class="badge" data-testid="pr-badge">PR ' + data.prs.length + '</span>' : '') + '</div></div>' +
      (data.prs.length ? '<div class="card pr-card"><div class="section-title" style="margin:4px 0 2px">새 기록</div>' +
        data.prs.map(function (p) {
          return '<div class="pr-item"><span class="pr-tag">PR</span><span class="grow" style="font-size:13.5px;font-weight:600">' + escapeHtml(exName(p.exerciseId)) + '</span>' +
            '<span class="num small" style="color:var(--accent);font-weight:700">' + fmtWeight(p.weight) + 'kg × ' + p.reps + ' <span class="dim">· e1RM ' + p.e1rm + '</span></span></div>';
        }).join('') + '</div>' : '') +
      '<div class="section-title"><span>부위 밸런스</span><span class="sec-note">' + data.totalSets + '세트 기준</span></div>' +
      '<div class="card"><div class="balance">' + radarSvg(data.regions) +
      '<div class="legend grow">' + CAT.REGIONS.map(function (k) {
        const pct = Math.round(((data.regions[k] || 0) / totalRegions) * 100);
        return '<div><span class="swatch" style="background:' + (pct > 0 ? '#ff6b4a' : 'rgba(29,29,31,.10)') + '"></span>' + CAT.REGION_LABEL[k] + ' <b>' + pct + '%</b></div>';
      }).join('') + '</div></div></div>' +
      '<div class="section-title"><span>종목</span><span class="sec-note">' + exList.length + '개</span></div>' +
      '<div class="list-card">' + exList.map(function (e) {
        return '<div class="log-item"><div class="grow"><div class="t">' + escapeHtml(e.name) + '</div>' +
          '<div class="m">' + e.sets + '세트 완료' + (e.warmups ? ' (웜업 ' + e.warmups + ')' : '') + (e.bestE1 ? ' · 최고 e1RM ' + fmtE1(e.bestE1) : '') + '</div>' +
          '<span class="mini-track"><i style="width:' + Math.round((e.volume / maxVol) * 100) + '%"></i></span></div>' +
          '<div class="num small dim">' + e.volume.toLocaleString('ko-KR') + ' kg</div></div>';
      }).join('') + '</div>' +
      '<div class="mt-lg"><button class="btn block primary" data-act="summary-done">홈으로</button></div>' +
      (templateDiffers(data) ? '<button class="btn block ghost mt" data-act="apply-to-template" data-id="' + s.id + '" data-testid="apply-template">이번 변경을 루틴에도 반영</button>' : '') +
      '<div class="center small dim mt">세션에서 바꾼 종목·순서는 일지에만 저장돼. 루틴은 그대로야.</div>' +
      '</div>';
  }

  function templateDiffers(data) {
    const s = data.session;
    if (!s.routineId) return false;
    const routine = state.routines.find(function (r) { return r.id === s.routineId; });
    if (!routine) return false;
    const tplIds = (routine.exercises || []).map(function (e) { return e.exerciseId; }).join(',');
    const sesIds = data.exercises.map(function (e) { return e.exerciseId; }).join(',');
    return tplIds !== sesIds;
  }

  async function applyToTemplate(sessionId) {
    const data = summaryDataCache[sessionId];
    if (!data || !data.session.routineId) return;
    const routine = await DB.Routines.get(data.session.routineId);
    if (!routine) return;
    if (routine.updatedAt && routine.updatedAt > data.session.startedAt) {
      if (!confirm('운동 중에 이 루틴이 따로 수정됐어. 이번 변경으로 덮어쓸까?')) return;
    }
    const byEx = {};
    (routine.exercises || []).forEach(function (e) { byEx[e.exerciseId] = e; });
    const next = data.exercises.map(function (e) {
      const old = byEx[e.exerciseId];
      return {
        exerciseId: e.exerciseId,
        targetSets: old ? old.targetSets : (e.se.targetSets || 3),
        targetRepMin: old ? old.targetRepMin : (e.se.targetRepMin || 8),
        targetRepMax: old ? old.targetRepMax : (e.se.targetRepMax || 12),
        restSec: old ? old.restSec : (e.se.restSec || 90),
      };
    });
    routine.exercises = next;
    await DB.Routines.save(routine);
    await refreshRoutines();
    render();
    toast('루틴 템플릿에 반영했어');
  }

  /* ---------------- progress: 종목별 추정 1RM ----------------
   * 완료된 운동(COMPLETED)의 작업 세트만 모아 세션 단위로 최고 e1RM을 계산한다.
   * - 웜업 세트(WARMUP)는 제외
   * - 같은 종목을 한 세션에 두 번 해도 세션 1개 = 점 1개
   */
  async function refreshProgress(force) {
    if (state.progressCache && !force) return state.progressCache;
    const sets = await DB.Sets.historyAll();
    const sessions = await DB.Sessions.all();
    const sById = {};
    sessions.forEach(function (s) { sById[s.id] = s; });
    const byEx = {};
    const warmupCount = {};
    sets.forEach(function (row) {
      const ses = sById[row.sessionId];
      if (!ses || ses.status !== 'COMPLETED') return;
      if (!row.weightKg || !row.reps) return;
      if (isWarmup(row)) { warmupCount[row.exerciseId] = (warmupCount[row.exerciseId] || 0) + 1; return; }
      const bucket = byEx[row.exerciseId] = byEx[row.exerciseId] || {};
      const p = bucket[row.sessionId] = bucket[row.sessionId] || { sessionId: row.sessionId, at: ses.startedAt, e1rm: 0, top: null, volume: 0, sets: 0 };
      p.sets += 1;
      p.volume += row.weightKg * row.reps;
      const est = e1rm(row.weightKg, row.reps);
      if (est > p.e1rm) { p.e1rm = est; p.top = { weightKg: row.weightKg, reps: row.reps, rpe: row.rpe }; }
    });
    const list = Object.keys(byEx).map(function (exId) {
      const points = Object.keys(byEx[exId]).map(function (k) { return byEx[exId][k]; })
        .sort(function (a, b) { return a.at - b.at; });
      const best = points.reduce(function (a, b) { return b.e1rm > a.e1rm ? b : a; }, points[0]);
      const latest = points[points.length - 1];
      const prev = points.length > 1 ? points[points.length - 2] : null;
      return {
        exerciseId: exId,
        points: points,
        latest: latest,
        prev: prev,
        best: best,
        delta: prev ? latest.e1rm - prev.e1rm : null,
        totalDelta: points.length > 1 ? latest.e1rm - points[0].e1rm : null,
        warmups: warmupCount[exId] || 0,
        lastAt: latest.at,
      };
    }).sort(function (a, b) { return b.lastAt - a.lastAt; });
    const byId = {};
    list.forEach(function (it) { byId[it.exerciseId] = it; });
    state.progressCache = { list: list, byId: byId, builtAt: Date.now() };
    return state.progressCache;
  }

  function deltaChip(v, suffix) {
    if (v === null || v === undefined) return '<span class="delta na">—</span>';
    const r = Math.round(v * 10) / 10;
    if (Math.abs(r) < 0.05) return '<span class="delta">±0</span>';
    return '<span class="delta ' + (r > 0 ? 'up' : 'down') + '">' + (r > 0 ? '+' : '') + r + (suffix || '') + '</span>';
  }

  let sparkSeq = 0;
  function sparkSvg(points) {
    if (!points || points.length < 2) return '';
    const W = 58, H = 22, pad = 3;
    const vals = points.map(function (p) { return p.e1rm; });
    let min = Math.min.apply(null, vals);
    let max = Math.max.apply(null, vals);
    if (max - min < 0.5) { min -= 1; max += 1; }
    const n = points.length;
    const x = function (i) { return n === 1 ? W / 2 : pad + (i / (n - 1)) * (W - pad * 2); };
    const y = function (v) { return pad + (1 - (v - min) / (max - min)) * (H - pad * 2); };
    const path = points.map(function (p, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.e1rm).toFixed(1); }).join(' ');
    const gid = 'spk' + (++sparkSeq);
    return '<svg class="spark" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" aria-hidden="true">' +
      '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#ff6b4a" stop-opacity="0.26"/><stop offset="100%" stop-color="#ff6b4a" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="' + path + ' L' + x(n - 1).toFixed(1) + ' ' + H + ' L' + x(0).toFixed(1) + ' ' + H + ' Z" fill="url(#' + gid + ')"/>' +
      '<path d="' + path + '" fill="none" stroke="#ff6b4a" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<circle cx="' + x(n - 1).toFixed(1) + '" cy="' + y(points[n - 1].e1rm).toFixed(1) + '" r="2.6" fill="#ff6b4a" stroke="#fff" stroke-width="1.2"/></svg>';
  }

  const CHART_W = 340, CHART_H = 204;
  function e1rmChartSvg(points) {
    const W = CHART_W, H = CHART_H, padL = 34, padR = 14, padT = 30, padB = 30;
    const vals = points.map(function (p) { return p.e1rm; });
    const realMax = Math.max.apply(null, vals);
    const realMin = Math.min.apply(null, vals);
    let min = realMin, max = realMax;
    const spread = Math.max(1, realMax - realMin);
    max += spread * 0.20;
    min -= spread * 0.16;
    const t0 = points[0].at;
    const t1 = points[points.length - 1].at;
    const span = Math.max(1, t1 - t0);
    const x = function (t) {
      return points.length === 1 ? (padL + (W - padR)) / 2 : padL + ((t - t0) / span) * (W - padL - padR);
    };
    const y = function (v) { return padT + (1 - (v - min) / (max - min)) * (H - padT - padB); };
    const ticks = (realMax - realMin < 0.5) ? [max, min] : [realMax, (realMax + realMin) / 2, realMin];
    const grid = ticks.map(function (v) {
      const yy = y(v).toFixed(1);
      return '<line x1="' + padL + '" y1="' + yy + '" x2="' + (W - padR) + '" y2="' + yy + '" stroke="rgba(255,255,255,.075)" stroke-width="1" stroke-dasharray="3 4"/>' +
        '<text x="' + (padL - 8) + '" y="' + (Number(yy) + 3.5).toFixed(1) + '" font-size="9" font-weight="600" fill="#8b90a0" text-anchor="end">' + fmtE1(v) + '</text>';
    }).join('');
    const line = points.map(function (p, i) { return (i ? 'L' : 'M') + x(p.at).toFixed(1) + ' ' + y(p.e1rm).toFixed(1); }).join(' ');
    const area = line + ' L' + x(t1).toFixed(1) + ' ' + (H - padB) + ' L' + x(t0).toFixed(1) + ' ' + (H - padB) + ' Z';
    const fmtd = function (t) { return md(t); };
    const labelIdx = points.length <= 2 ? points.map(function (_, i) { return i; }) : [0, Math.floor((points.length - 1) / 2), points.length - 1];
    const xlabels = labelIdx.map(function (i) {
      const anchor = i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle';
      return '<text x="' + x(points[i].at).toFixed(1) + '" y="' + (H - 8) + '" font-size="9.5" font-weight="600" fill="#8b90a0" text-anchor="' + anchor + '">' + fmtd(points[i].at) + '</text>';
    }).join('');
    const dots = points.map(function (p, i) {
      const last = i === points.length - 1;
      const cx = x(p.at).toFixed(1);
      const cy = y(p.e1rm).toFixed(1);
      if (!last) return '<circle cx="' + cx + '" cy="' + cy + '" r="3" fill="#191b21" stroke="#ff8a65" stroke-width="1.8"/>';
      return '<circle cx="' + cx + '" cy="' + cy + '" r="10" fill="rgba(255,138,101,.20)"/>' +
        '<circle cx="' + cx + '" cy="' + cy + '" r="3.8" fill="#ff8a65" stroke="#141720" stroke-width="1.4"/>';
    }).join('');
    const lastY = y(points[points.length - 1].e1rm);
    const valY = lastY - 15 < 10 ? lastY + 20 : lastY - 13;
    const valLabel = '<text x="' + x(points[points.length - 1].at).toFixed(1) + '" y="' + valY.toFixed(1) + '" font-size="11.5" font-weight="800" fill="#ffffff" text-anchor="end">' + fmtE1(points[points.length - 1].e1rm) + '</text>';
    state.chartPoints = points.map(function (p, i) {
      return {
        x: x(p.at), y: y(p.e1rm), i: i,
        lab: fmtd(p.at) + ' · ' + fmtWeight(p.top.weightKg) + '×' + p.top.reps + ' · <b>' + fmtE1(p.e1rm) + 'kg</b>',
      };
    });
    return '<svg class="e1-chart" id="e1-chart" data-testid="e1-chart" data-points="' + points.length + '" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="추정 1RM 추이 그래프, 기록 ' + points.length + '개">' +
      '<defs>' +
      '<linearGradient id="e1fill" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#ff8a65" stop-opacity="0.42"/>' +
      '<stop offset="55%" stop-color="#ff6b4a" stop-opacity="0.14"/>' +
      '<stop offset="100%" stop-color="#ff6b4a" stop-opacity="0"/>' +
      '</linearGradient>' +
      '<filter id="e1glow" x="-30%" y="-30%" width="160%" height="160%">' +
      '<feGaussianBlur stdDeviation="3.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
      '</defs>' +
      '<text x="' + padL + '" y="12" font-size="8.5" font-weight="700" fill="#6f7484" letter-spacing="1">KG</text>' +
      grid +
      '<path d="' + area + '" fill="url(#e1fill)"/>' +
      '<path d="' + line + '" fill="none" stroke="#ff8a65" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" filter="url(#e1glow)"/>' +
      dots + valLabel + xlabels + '</svg>';
  }

  function showChartTip(svg, e) {
    const pts = state.chartPoints;
    const wrap = svg.closest('.chart-wrap');
    if (!pts || !pts.length || !wrap) return;
    const rect = svg.getBoundingClientRect();
    const vx = ((e.clientX - rect.left) / rect.width) * CHART_W;
    let idx = 0, best = Infinity;
    pts.forEach(function (p, i) { const d = Math.abs(p.x - vx); if (d < best) { best = d; idx = i; } });
    const p = pts[idx];
    let tip = wrap.querySelector('.chart-tip');
    if (!tip) { tip = document.createElement('div'); tip.className = 'chart-tip'; wrap.appendChild(tip); }
    tip.innerHTML = p.lab;
    tip.style.left = Math.max(12, Math.min(88, (p.x / CHART_W) * 100)) + '%';
    tip.style.top = (p.y / CHART_H) * 100 + '%';
    tip.classList.add('show');
    clearTimeout(tip._t);
    tip._t = setTimeout(function () { tip.classList.remove('show'); }, 2800);
  }

  const RANGE_LABEL = { 30: '1개월', 90: '3개월', 0: '전체' };
  function rangeRowHtml() {
    return '<div class="seg mt" role="group" aria-label="기간 선택">' + [30, 90, 0].map(function (r) {
      return '<button class="' + (state.progressRange === r ? 'on' : '') + '" data-act="progress-range" data-range="' + r + '" data-testid="e1-range-' + r + '">' + RANGE_LABEL[r] + '</button>';
    }).join('') + '</div>';
  }

  function progressListHtml() {
    if (!state.progressCache) {
      refreshProgress().then(function () {
        if (state.screen === 'history') { const y = window.scrollY; render(); window.scrollTo(0, y); }
      });
      return '<div class="section-title"><span>추정 1RM</span></div><div class="card small dim">불러오는 중…</div>';
    }
    const list = state.progressCache.list;
    if (!list.length) {
      return '<div class="section-title"><span>추정 1RM</span></div>' +
        '<div class="card small dim">무게를 입력해 완료한 운동이 쌓이면 종목별 추정 1RM 추이가 여기에 보여.<br/>추정 1RM = 무게 × (1 + 횟수 ÷ 30)</div>';
    }
    return '<div class="section-title"><span>추정 1RM</span><span class="sec-note">최근 순</span></div>' +
      '<div class="card pr-list">' + list.slice(0, 5).map(function (it) {
        return '<button class="pr-row" data-act="open-progress" data-id="' + it.exerciseId + '" data-testid="progress-row-' + it.exerciseId + '">' +
          '<span class="grow" style="min-width:0"><span class="nm">' + escapeHtml(exName(it.exerciseId)) + '</span>' +
          '<span class="sub">' + md(it.lastAt) + ' · 최고 ' + fmtE1(it.best.e1rm) + 'kg</span></span>' +
          sparkSvg(it.points.slice(-8)) +
          '<span class="e1 num">' + fmtE1(it.latest.e1rm) + '</span>' + deltaChip(it.delta) + '</button>';
      }).join('') + '</div>' +
      '<button class="btn ghost block mt" data-act="open-progress-list" data-testid="progress-all">종목별 1RM 전체 보기 (' + list.length + ')' + ICON.chevron + '</button>';
  }

  function renderProgress(exId) {
    if (!state.progressCache) {
      refreshProgress().then(function () { if (state.screen === 'progress') render(); });
      return '<div class="screen"><div class="empty">불러오는 중…</div></div>';
    }
    if (!exId) return renderProgressList();
    const item = state.progressCache.byId[exId];
    const head = '<div class="topbar"><button class="icon-btn ghost" data-nav="history" aria-label="기록으로">' + ICON.back + '</button>' +
      '<div class="grow"><span class="label">Exercise</span><h1 style="font-size:20px">' + escapeHtml(exName(exId)) + '</h1>' +
      '<div class="sub">' + (exRegion(exId) || '종목') + ' · 추정 1RM 추이</div></div></div>';
    if (!item) {
      return '<div class="screen">' + head + '<div class="empty"><strong>아직 기록이 없어</strong>무게를 입력하고 세트를 완료하면 여기에 쌓여</div></div>';
    }
    const range = state.progressRange;
    const cutoff = range ? Date.now() - range * 86400000 : 0;
    let points = item.points.filter(function (p) { return p.at >= cutoff; });
    let rangeNote = '';
    if (!points.length) { points = [item.points[item.points.length - 1]]; rangeNote = RANGE_LABEL[range] + ' 안에는 기록이 없어서 마지막 기록만 보여줘'; }
    else if (points.length === 1) rangeNote = '이 기간에는 기록이 1개야. 점이 2개 이상이면 선으로 이어져.';
    const latest = item.latest;
    const rows = points.slice().reverse().slice(0, 8);
    return '<div class="screen">' + head +
      '<div class="e1-hero">' +
      '<div class="k">추정 1RM · 최근</div>' +
      '<div class="big num" data-testid="e1-latest">' + fmtE1(latest.e1rm) + '</div><div class="unit">kg</div>' +
      '<div class="badge-row">' + deltaChip(item.delta, 'kg') +
      '<span class="badge ghost" data-testid="e1-best">최고 ' + fmtE1(item.best.e1rm) + '</span>' +
      '<span class="badge ghost">' + item.points.length + '회 기록</span></div></div>' +
      rangeRowHtml() +
      '<div class="card dark-card chart-card mt"><div class="chart-wrap">' + e1rmChartSvg(points) +
      '<div class="chart-tip"></div></div></div>' +
      (rangeNote ? '<div class="small dim" style="margin-top:10px">' + rangeNote + '</div>' : '') +
      '<div class="small dim" style="margin-top:8px">그래프를 눌러 기록을 확인할 수 있어</div>' +
      '<div class="section-title"><span>세션별 기록</span><span class="sec-note">' + points.length + '회</span></div>' +
      '<div class="card" style="padding:0 14px">' +
      '<div class="e1-row head"><span class="d">날짜</span><span class="top">최고 세트</span><span class="e1">e1RM</span><span class="vol">볼륨</span></div>' +
      rows.map(function (p) {
        return '<button class="e1-row" data-act="open-summary" data-id="' + p.sessionId + '">' +
          '<span class="d">' + md(p.at) + '</span>' +
          '<span class="top num">' + fmtWeight(p.top.weightKg) + '×' + p.top.reps + '</span>' +
          '<span class="e1 num">' + fmtE1(p.e1rm) + '</span>' +
          '<span class="vol num">' + Math.round(p.volume).toLocaleString('ko-KR') + 'kg</span></button>';
      }).join('') + '</div>' +
      '<div class="insight mt">' + ICON.info + '<span>추정 1RM = 무게 × (1 + 횟수 ÷ 30) · 웜업 세트 제외 · 완료한 운동만' +
      (item.warmups ? '<br/>이 종목에서 제외한 웜업 세트 ' + item.warmups + '개' : '') + '</span></div>' +
      '</div>';
  }

  function renderProgressList() {
    const list = state.progressCache.list;
    const head = '<div class="topbar"><button class="icon-btn ghost" data-nav="history" aria-label="기록으로">' + ICON.back + '</button>' +
      '<div class="grow"><span class="label">All exercises</span><h1 style="font-size:20px">종목별 추정 1RM</h1><div class="sub">완료한 운동 ' + list.length + '종목</div></div></div>';
    if (!list.length) return '<div class="screen">' + head + '<div class="empty">기록이 아직 없어</div></div>';
    return '<div class="screen">' + head +
      '<div class="rt-list">' + list.map(function (it) {
        return '<button class="rt-item" data-act="open-progress" data-id="' + it.exerciseId + '">' +
          '<span class="grow" style="min-width:0"><span class="title">' + escapeHtml(exName(it.exerciseId)) + '</span>' +
          '<span class="meta">최고 ' + fmtE1(it.best.e1rm) + 'kg · ' + it.points.length + '회 · ' + md(it.lastAt) + '</span></span>' +
          sparkSvg(it.points.slice(-8)) + '<span class="e1 num" style="font-size:15px;font-weight:800">' + fmtE1(it.latest.e1rm) + '</span></button>';
      }).join('') + '</div>' +
      '<div class="insight mt">' + ICON.info + '<span>추정 1RM = 무게 × (1 + 횟수 ÷ 30) · 웜업 세트 제외</span></div></div>';
  }

  /* ---------------- history ---------------- */
  function renderHistory() {
    const list = state.completedCacheList || [];
    const byDay = {};
    list.forEach(function (s) { const k = dayKey(s.startedAt); byDay[k] = (byDay[k] || 0) + 1; });
    const now = new Date();
    const year = state.calYear || now.getFullYear();
    const month = state.calMonth === undefined ? now.getMonth() : state.calMonth;
    const first = new Date(year, month, 1);
    const startDow = first.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < startDow; i++) cells.push('<div class="cell muted"></div>');
    for (let d = 1; d <= daysInMonth; d++) {
      const k = year + '-' + String(month + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
      const has = byDay[k];
      const isToday = dayKey(Date.now()) === k;
      cells.push('<div class="cell ' + (has ? 'has' : '') + (isToday ? ' today' : '') + '">' + d + '</div>');
    }
    const weeks = list.slice(0, 6).reverse();
    const maxVol = Math.max.apply(null, weeks.map(function (w) { return w.totalVolumeKg || 0; }).concat([1]));
    return '<div class="screen">' +
      '<div class="topbar"><div class="grow"><span class="label">Log</span><h1>기록</h1>' +
      '<div class="sub">완료 운동 ' + list.length + '회 · 이번 달 ' + Object.keys(byDay).filter(function (k) { return k.indexOf(year + '-' + String(month + 1).padStart(2, '0')) === 0; }).length + '일</div></div></div>' +
      '<div class="card"><div class="cal-head"><button class="icon-btn ghost" data-act="cal-prev" aria-label="이전 달">' + ICON.back + '</button>' +
      '<b>' + year + '년 ' + (month + 1) + '월</b>' +
      '<button class="icon-btn ghost" data-act="cal-next" aria-label="다음 달" style="transform:rotate(180deg)">' + ICON.back + '</button></div>' +
      '<div class="cal"><div class="dow">일</div><div class="dow">월</div><div class="dow">화</div><div class="dow">수</div><div class="dow">목</div><div class="dow">금</div><div class="dow">토</div>' + cells.join('') + '</div></div>' +
      '<div class="section-title"><span>최근 6회 볼륨</span><span class="sec-note">' + (weeks.length ? '최고 ' + Math.round((maxVol / 1000) * 10) / 10 + 't' : '') + '</span></div>' +
      '<div class="card">' + (weeks.length ? '<div class="vchart">' + weeks.map(function (w, i) {
        const v = w.totalVolumeKg || 0;
        return '<div class="vcol' + (i === weeks.length - 1 ? ' now' : '') + '">' +
          '<span class="vval">' + ((v / 1000)).toFixed(1) + 't</span>' +
          '<span class="vbar"><i style="height:' + Math.max(3, Math.round((v / maxVol) * 100)) + '%"></i></span>' +
          '<span class="vdate">' + md(w.startedAt) + '</span></div>';
      }).join('') + '</div>' : '<div class="dim small center" style="padding:14px 0">기록이 2회 이상 쌓이면 그래프가 보여</div>') + '</div>' +
      progressListHtml() +
      '<div class="section-title"><span>운동 일지</span><span class="sec-note">' + list.length + '회</span></div>' +
      (list.length ? '<div class="list-card">' + list.map(function (s) {
        return '<button class="log-item" data-act="open-summary" data-id="' + s.id + '"><div class="grow"><div class="t">' + escapeHtml(s.title) + '</div>' +
          '<div class="m">' + new Date(s.startedAt).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' }) + ' · ' + (s.totalSets || 0) + '세트 · ' + durText((s.endedAt || s.startedAt) - s.startedAt) + '</div></div>' +
          '<div class="tail"><span class="num small">' + ((s.totalVolumeKg || 0) / 1000).toFixed(1) + 't</span>' + ICON.chevron + '</div></button>';
      }).join('') + '</div>' : '<div class="empty">아직 완료한 운동이 없어</div>') +
      '</div>';
  }

  /* ---------------- settings ---------------- */
  function renderSettings() {
    const rows = [
      ['종목 수', Object.keys(state.exerciseById).length + '개'],
      ['루틴', state.routines.length + '개'],
      ['완료 기록', (state.completedCacheList || []).length + '회'],
    ];
    return '<div class="screen">' +
      '<div class="topbar"><div class="grow"><span class="label">Settings</span><h1>설정</h1><div class="sub">로컬 저장 · 계정 없음</div></div></div>' +
      '<div class="card" style="padding:2px 16px">' + rows.map(function (r) {
        return '<div class="set-row"><span>' + r[0] + '</span><span class="num dim">' + r[1] + '</span></div>';
      }).join('') + '</div>' +
      '<div class="section-title"><span>데이터</span><span class="sec-note">기기 안에만 저장</span></div>' +
      '<div class="card" style="padding:2px 16px">' +
      '<button class="set-row act" data-act="export"><span class="set-row-ico">' + ICON.down + '</span><span class="grow">JSON 내보내기</span>' + ICON.chevron + '</button>' +
      '<button class="set-row act" data-act="import"><span class="set-row-ico">' + ICON.up + '</span><span class="grow">JSON 가져오기</span>' + ICON.chevron + '</button>' +
      '</div>' +
      '<input type="file" id="import-file" accept="application/json" class="hidden" />' +
      '<div class="mt-lg"><button class="link-danger" data-act="wipe">모든 데이터 지우기</button></div>' +
      '<div class="section-title"><span>정보</span></div>' +
      '<div class="insight">' + ICON.info + '<span><b>P2N2</b> · Push To Next, Push To New<br/>로컬(IndexedDB) 저장 웹앱 · 설치: 브라우저 메뉴 → 홈 화면에 추가<br/>서버·계정·외부 요청 없음</span></div>' +
      '<div class="center small dim mt-lg">P2N2 1.0 · 설치형 PWA · 오프라인 지원</div>' +
      '</div>';
  }

  /* ---------------- exercise picker ---------------- */
  function openExercisePicker(onPick, opts) {
    opts = opts || {};
    const picked = [];
    const all = Object.values(state.exerciseById).sort(function (a, b) { return a.name.localeCompare(b.name, 'ko'); });
    let region = 'all';
    let q = '';
    const backdrop = document.createElement('div');
    backdrop.className = 'sheet-backdrop';
    backdrop.innerHTML = '<div class="sheet"><div class="grab"></div>' +
      '<h3>' + (opts.title || '종목 선택') + '</h3>' +
      '<div class="sheet-search">' + ICON.search + '<input id="ex-search" placeholder="종목 검색" data-testid="ex-search" /></div>' +
      '<div class="chip-row mt" id="ex-regions"></div>' +
      '<div class="sheet-list mt" id="ex-list"></div>' +
      (opts.multiple ? '<button class="btn block primary mt" id="ex-confirm" data-testid="ex-confirm">선택 완료</button>' : '') +
      '</div>';
    document.body.appendChild(backdrop);
    function drawRegions() {
      const el = $('#ex-regions', backdrop);
      el.innerHTML = ['all'].concat(CAT.REGIONS).map(function (r) {
        return '<button class="chip ' + (region === r ? 'on' : '') + '" data-region="' + r + '">' + (r === 'all' ? '전체' : CAT.REGION_LABEL[r]) + '</button>';
      }).join('');
    }
    function drawList() {
      const el = $('#ex-list', backdrop);
      const rows = all.filter(function (ex) {
        if (region !== 'all' && ex.region !== region) return false;
        if (q && ex.name.indexOf(q) < 0 && (ex.nameEn || '').toLowerCase().indexOf(q.toLowerCase()) < 0) return false;
        return true;
      });
      el.innerHTML = rows.length ? rows.map(function (ex) {
        const on = picked.indexOf(ex.id) >= 0;
        return '<button class="sheet-item" data-pick="' + ex.id + '"><span class="rt-badge" data-region="' + ex.region + '" style="width:30px;height:30px;border-radius:9px;font-size:11px">' + CAT.REGION_LABEL[ex.region] + '</span>' +
          '<span class="grow"><span class="nm">' + escapeHtml(ex.name) + '</span>' +
          '<span class="sub" style="display:block">' + CAT.EQUIP_LABEL[ex.equipment] + '</span></span>' +
          (on ? '<span class="pick-check">' + ICON.check + '</span>' : '') + '</button>';
      }).join('') : '<div class="empty" style="margin:12px"><strong>검색 결과가 없어</strong>직접 종목을 만들 수 있어' +
        '<div class="mt"><button class="btn small primary" data-custom="1">커스텀 종목 만들기</button></div></div>';
      const btn = $('#ex-confirm', backdrop);
      if (btn) {
        btn.textContent = picked.length ? picked.length + '개 추가' : '종목을 선택해';
        btn.disabled = picked.length === 0;
      }
    }
    drawRegions(); drawList();
    backdrop.addEventListener('click', async function (e) {
      if (e.target === backdrop) return backdrop.remove();
      const r = e.target.closest('[data-region]');
      if (r) { region = r.getAttribute('data-region'); drawRegions(); drawList(); return; }
      const pick = e.target.closest('[data-pick]');
      if (pick) {
        const id = pick.getAttribute('data-pick');
        if (opts.multiple) {
          const i = picked.indexOf(id);
          if (i >= 0) picked.splice(i, 1); else picked.push(id);
          drawList();
        } else {
          backdrop.remove();
          onPick([id]);
        }
        return;
      }
      const custom = e.target.closest('[data-custom]');
      if (custom) {
        const name = prompt('커스텀 종목 이름');
        if (!name) return;
        const ex = { id: 'custom_' + Date.now().toString(36), name: name, nameEn: name, primaryMuscle: 'core', secondaryMuscles: [], region: 'core', equipment: 'bodyweight', isCustom: true, guideUrl: '' };
        await DB.Exercises.put(ex);
        await refreshCatalog();
        all.push(ex);
        drawList();
        return;
      }
      if (e.target.closest('#ex-confirm')) {
        backdrop.remove();
        onPick(picked);
      }
    });
    backdrop.addEventListener('input', function (e) {
      if (e.target.id === 'ex-search') { q = e.target.value.trim(); drawList(); }
    });
  }

  /* ---------------- exercise menu ---------------- */
  function openExerciseMenu(seId) {
    const se = state.sessionExercises.find(function (x) { return x.id === seId; });
    if (!se) return;
    const backdrop = document.createElement('div');
    backdrop.className = 'sheet-backdrop';
    backdrop.innerHTML = '<div class="sheet"><div class="grab"></div><h3>' + escapeHtml(exName(se.exerciseId)) + '</h3>' +
      '<button class="sheet-item" data-m="up"><span class="sheet-ico">' + ICON.up + '</span><span class="grow">위로 이동</span></button>' +
      '<button class="sheet-item" data-m="down"><span class="sheet-ico">' + ICON.down + '</span><span class="grow">아래로 이동</span></button>' +
      '<button class="sheet-item" data-m="replace"><span class="sheet-ico">' + ICON.swap + '</span><span class="grow">종목 교체</span></button>' +
      '<button class="sheet-item" data-m="memo"><span class="sheet-ico">' + ICON.memo + '</span><span class="grow">고정 메모 ' + (state.memos[se.exerciseId] ? '수정' : '추가') + '</span></button>' +
      '<button class="sheet-item" data-m="rest"><span class="sheet-ico">' + ICON.timer + '</span><span class="grow">휴식 시간 변경</span><span class="num dim small">' + se.restSec + '초</span></button>' +
      '<button class="sheet-item" style="color:var(--bad)" data-m="remove"><span class="sheet-ico" style="color:var(--bad)">' + ICON.close + '</span><span class="grow">이 종목 빼기</span></button>' +
      '</div>';
    document.body.appendChild(backdrop);
    backdrop.addEventListener('click', async function (e) {
      if (e.target === backdrop) return backdrop.remove();
      const btn = e.target.closest('[data-m]');
      if (!btn) return;
      const m = btn.getAttribute('data-m');
      backdrop.remove();
      if (m === 'up') await moveSessionExercise(seId, -1);
      if (m === 'down') await moveSessionExercise(seId, 1);
      if (m === 'replace') replaceSessionExercise(seId);
      if (m === 'memo') {
        const note = prompt('고정 메모 (기구 세팅·자세 팁)', state.memos[se.exerciseId] || '');
        if (note !== null) { await DB.Memos.set(se.exerciseId, note); await refreshMemos(); render(); }
      }
      if (m === 'rest') {
        const v = prompt('휴식 시간(초)', String(se.restSec));
        if (v) { se.restSec = Number(v) || se.restSec; await DB.Sessions.putExercise(se); render(); }
      }
      if (m === 'remove') {
        if (!confirm('이 종목을 세션에서 뺄까? 루틴 템플릿은 그대로야.')) return;
        const sets = state.setsBySE[se.id] || {};
        for (const k of Object.keys(sets)) await DB.Sets.remove(sets[k].id);
        await DB._del('sessionExercises', se.id);
        await loadSession(state.session.id);
        render();
      }
    });
  }

  async function moveSessionExercise(seId, dir) {
    const list = state.sessionExercises.slice();
    const i = list.findIndex(function (x) { return x.id === seId; });
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    const t = list[i]; list[i] = list[j]; list[j] = t;
    orderSessionExercises(list.map(function (x) { return x.id; }), seId);
  }

  /* ---------------- sortable (touch drag + keyboard) ----------------
   * HTML5 DnD는 모바일 터치에서 동작하지 않아 pointer 이벤트로 직접 구현한다.
   * - 손잡이([data-drag-handle])에서만 시작 → 입력칸·체크 버튼 오조작 없음
   * - 6px 이상 움직여야 드래그 시작(탭과 구분)
   * - 손가락이 다른 카드의 중간선을 넘으면 DOM을 즉시 재배열(미리보기)
   * - 손을 때면 data-sort-id 순서를 그대로 저장
   * - 키보드: 손잡이에 초점 → ArrowUp/ArrowDown 이동, 스크린리더 안내
   */
  let drag = null;        // 현재 드래그 중인 카드 상태 (한 번에 하나)
  let dragCtx = null;     // { container, opts }

  function enableSortable(container, opts) {
    if (!container) return;
    const idAttr = opts.idAttr || 'data-sort-id';
    function items() { return $$(opts.itemSelector, container); }
    function ids() { return items().map(function (el) { return el.getAttribute(idAttr); }); }

    container.addEventListener('pointerdown', function (e) {
      const handle = e.target.closest('[data-drag-handle]');
      if (!handle || !container.contains(handle)) return;
      const item = handle.closest(opts.itemSelector);
      if (!item) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      dragCtx = { container: container, opts: opts, idAttr: idAttr, items: items, ids: ids };
      drag = { item: item, handle: handle, startY: e.clientY, startX: e.clientX, active: false, pointerId: e.pointerId, ghost: null };
      try { handle.setPointerCapture(e.pointerId); } catch (err) {}
    });

    container.addEventListener('keydown', function (e) {
      const handle = e.target.closest('[data-drag-handle]');
      if (!handle) return;
      const item = handle.closest(opts.itemSelector);
      if (!item) return;
      const dir = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
      if (!dir) return;
      e.preventDefault();
      const list = items();
      const from = list.indexOf(item);
      const to = from + dir;
      if (to < 0 || to >= list.length) { announce('더 움직일 수 없어'); return; }
      if (dir < 0) container.insertBefore(item, list[to]);
      else container.insertBefore(item, list[to].nextElementSibling);
      opts.onReorder(ids(), item.getAttribute(idAttr));
    });
  }

  /* 드래그 중 이동·종료는 화면이 다시 그려져도 유지되도록 window에 한 번만 붙인다. */
  function installDragListeners() {
    window.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.pointerId) return;
      if (!drag.active) {
        if (Math.abs(e.clientY - drag.startY) < 6 && Math.abs(e.clientX - drag.startX) < 6) return;
        beginDrag();
      }
      e.preventDefault();
      drag.ghost.style.transform = 'translate3d(0,' + (e.clientY - drag.startY) + 'px,0) scale(1.02)';
      if (e.clientY < 80) window.scrollBy(0, -9);
      else if (e.clientY > window.innerHeight - 96) window.scrollBy(0, 9);
      moveOver(e.clientY);
    }, { passive: false });
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
  }

  function beginDrag() {
    const item = drag.item;
    const rect = item.getBoundingClientRect();
    const ghost = item.cloneNode(true);
    ghost.classList.add('drag-ghost');
    ghost.removeAttribute('data-se');
    ghost.style.width = rect.width + 'px';
    ghost.style.height = rect.height + 'px';
    ghost.style.left = rect.left + 'px';
    ghost.style.top = rect.top + 'px';
    document.body.appendChild(ghost);
    item.classList.add('drag-source');
    document.body.classList.add('dragging');
    drag.ghost = ghost;
    drag.active = true;
    haptic(10);
  }

  function moveOver(pointerY) {
    const container = dragCtx.container;
    const others = dragCtx.items().filter(function (x) { return x !== drag.item; });
    if (!others.length) return;
    let target = null;
    for (let i = 0; i < others.length; i++) {
      const r = others[i].getBoundingClientRect();
      if (pointerY < r.top + r.height / 2) { target = others[i]; break; }
    }
    if (target) {
      if (drag.item.nextElementSibling !== target) container.insertBefore(drag.item, target);
    } else {
      const last = others[others.length - 1];
      if (last && last.nextElementSibling !== drag.item) container.insertBefore(drag.item, last.nextElementSibling);
    }
  }

  function endDrag() {
    if (!drag) return;
    const d = drag;
    const ctx = dragCtx;
    drag = null;
    dragCtx = null;
    if (!d.active || !ctx) return;
    if (d.ghost) d.ghost.remove();
    d.item.classList.remove('drag-source');
    document.body.classList.remove('dragging');
    ctx.opts.onReorder(ctx.ids(), d.item.getAttribute(ctx.idAttr));
  }

  function enableRoutineSortable() {
    enableSortable($('.sortable[data-sortable="routine"]'), {
      itemSelector: '.ex-edit-card',
      onReorder: function (orderedKeys, movedKey) { orderDraftRoutine(orderedKeys, movedKey); },
    });
  }

  function enableSessionSortable() {
    enableSortable($('.exercise-screen .screen'), {
      itemSelector: '.exercise-card',
      onReorder: function (orderedIds, movedId) { orderSessionExercises(orderedIds, movedId); },
    });
  }

  function orderDraftRoutine(orderedKeys, movedKey) {
    const d = state.draftRoutine;
    if (!d) return;
    const byKey = {};
    d.exercises.forEach(function (e) { byKey[e.key] = e; });
    const next = orderedKeys.map(function (k) { return byKey[k]; }).filter(Boolean);
    d.exercises.forEach(function (e) { if (next.indexOf(e) < 0) next.push(e); });
    d.exercises = next;
    state.focusAfterRender = movedKey ? '[data-drag-handle][data-key="' + movedKey + '"]' : null;
    render();
    const idx = next.findIndex(function (e) { return e.key === movedKey; });
    if (idx >= 0) announce((idx + 1) + '번째 종목으로 이동했어');
  }

  function orderSessionExercises(orderedIds, movedId) {
    const byId = {};
    state.sessionExercises.forEach(function (se) { byId[se.id] = se; });
    const list = orderedIds.map(function (id) { return byId[id]; }).filter(Boolean);
    if (list.length !== state.sessionExercises.length) return;
    const changed = list.some(function (se, i) { return se.orderIndex !== i; });
    if (!changed) return;
    list.forEach(function (se, i) { se.orderIndex = i; });
    state.sessionExercises = list;
    state.focusAfterRender = movedId ? '[data-drag-handle][data-se="' + movedId + '"]' : null;
    render();
    DB.Sessions.putExercises(list).catch(function () { toast('순서를 저장하지 못했어'); });
    const idx = list.findIndex(function (se) { return se.id === movedId; });
    if (idx >= 0) announce((idx + 1) + '번째 종목으로 이동했어');
  }

  function replaceSessionExercise(seId) {
    openExercisePicker(async function (picked) {
      if (!picked.length) return;
      const se = state.sessionExercises.find(function (x) { return x.id === seId; });
      const ex = state.exerciseById[picked[0]];
      se.replacedFrom = se.exerciseId;
      se.exerciseId = picked[0];
      se.primaryMuscle = ex.primaryMuscle;
      await DB.Sessions.putExercise(se);
      state.prevByExercise[se.exerciseId] = await DB.Sets.previousBySetIndex(se.exerciseId);
      render();
      toast('세션에서만 교체했어 (루틴은 그대로)');
    }, { title: '종목 교체' });
  }

  /* ---------------- binding ---------------- */
  function bindScreen(name, arg) {
    // 위임 리스너는 한 번만 붙인다(화면 재렌더·하단 타이머 바 클릭 모두 받기 위해 document에 위임)
    if (bindScreen._bound) return;
    bindScreen._bound = true;
    const root = document;

    // input 저장 (세트)
    root.addEventListener('input', function (e) {
      const inp = e.target.closest('.cell-input');
      if (inp) onSetInput(inp);
    });

    // 1RM 그래프 탭 → 해당 기록 툴팁
    root.addEventListener('click', function (e) {
      const svg = e.target.closest('#e1-chart');
      if (svg) showChartTip(svg, e);
    });

    root.addEventListener('change', function (e) {
      const tf = e.target.getAttribute && e.target.getAttribute('data-tfield');
      if (tf && state.draftRoutine) {
        const idx = Number(e.target.getAttribute('data-idx'));
        const ex = state.draftRoutine.exercises[idx];
        if (ex) { ex[tf] = Number(e.target.value) || ex[tf]; }
      }
      const title = e.target.id === 'routine-title';
      if (title && state.draftRoutine) state.draftRoutine.title = e.target.value;
    });

    // 클릭 위임
    root.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const act = btn.getAttribute('data-act');
      const id = btn.getAttribute('data-id');
      const seId = btn.getAttribute('data-se');
      const idxRaw = btn.getAttribute('data-idx');

      switch (act) {
        case 'new-routine': {
          const draft = { id: 'rt_' + Date.now().toString(36), title: '새 루틴', orderIndex: state.routines.length, exercises: [] };
          state.draftRoutine = draft;
          go('/routine/' + draft.id);
          break;
        }
        case 'open-routine':
          state.draftRoutine = null;
          go('/routine/' + id);
          break;
        case 'save-routine':
          saveDraftRoutine();
          break;
        case 'delete-routine':
          if (!confirm('이 루틴을 삭제할까?')) return;
          DB.Routines.remove(id).then(function () { state.draftRoutine = null; return refreshRoutines(); }).then(function () { go('/routines'); toast('루틴 삭제됨'); });
          break;
        case 'add-exercise':
          openExercisePicker(function (picked) {
            if (!picked.length) return;
            if (!state.draftRoutine) return;
            picked.forEach(function (pid) {
              state.draftRoutine.exercises.push({ exerciseId: pid, targetSets: 3, targetRepMin: 8, targetRepMax: 12, restSec: 90 });
            });
            render();
          }, { multiple: true });
          break;
        case 'remove-exercise': {
          const key = btn.getAttribute('data-key');
          state.draftRoutine.exercises = state.draftRoutine.exercises.filter(function (e) { return e.key !== key; });
          render();
          break;
        }
        case 'move-exercise': {
          const key = btn.getAttribute('data-key');
          const dir = Number(btn.getAttribute('data-dir'));
          const arr = state.draftRoutine.exercises;
          const i = arr.findIndex(function (e) { return e.key === key; });
          const j = i + dir;
          if (i >= 0 && j >= 0 && j < arr.length) {
            const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
            state.focusAfterRender = '[data-drag-handle][data-key="' + key + '"]';
            render();
            announce((j + 1) + '번째 종목으로 이동했어');
          }
          break;
        }
        case 'start-routine':
          startRoutine(id);
          break;
        case 'free-workout':
          startFreeWorkout();
          break;
        case 'resume-session':
          go('/session');
          break;
        case 'open-settings':
          go('/settings');
          break;
        case 'toggle-set':
          toggleSet(seId, Number(idxRaw));
          break;
        case 'toggle-warmup':
          toggleWarmup(seId, Number(idxRaw));
          break;
        case 'move-session-exercise':
          moveSessionExercise(seId, Number(btn.getAttribute('data-dir')));
          break;
        case 'add-set': {
          const se = state.sessionExercises.find(function (x) { return x.id === seId; });
          if (!se) return;
          se.targetSets = Object.keys(state.setsBySE[seId] || {}).length + 1;
          DB.Sessions.putExercise(se).then(function () { render(); });
          break;
        }
        case 'exercise-menu':
          openExerciseMenu(seId);
          break;
        case 'replace-exercise':
          replaceSessionExercise(seId);
          break;
        case 'add-session-exercise':
          openExercisePicker(function (picked) {
            if (!picked.length) return;
            const ex = state.exerciseById[picked[0]];
            DB.Sessions.exercises(state.session.id).then(function (list) {
              const se = {
                id: DB.uid('se'), sessionId: state.session.id, exerciseId: picked[0],
                primaryMuscle: ex ? ex.primaryMuscle : null, orderIndex: list.length,
                restSec: 90, targetSets: 3, targetRepMin: 8, targetRepMax: 12, replacedFrom: null, note: '',
              };
              return DB._put('sessionExercises', se);
            }).then(function () { return loadSession(state.session.id); }).then(function () { render(); });
          }, { title: '종목 추가' });
          break;
        case 'finish-workout':
          finishWorkout();
          break;
        case 'timer-plus':
          adjustRest(15);
          break;
        case 'timer-minus':
          adjustRest(-15);
          break;
        case 'timer-skip':
          if (state.session) DB.Sessions.patch(state.session.id, { restEndsAt: null, restSE: null });
          if (state.session) state.session.restEndsAt = null;
          stopRestTimer();
          break;
        case 'summary-done':
          go('/');
          break;
        case 'apply-to-template':
          applyToTemplate(id);
          break;
        case 'open-summary':
          buildSummary(id).then(function () { go('/summary/' + id); });
          break;
        case 'open-progress':
          go('/progress/' + id);
          break;
        case 'open-progress-list':
          go('/progress');
          break;
        case 'progress-range': {
          state.progressRange = Number(btn.getAttribute('data-range')) || 0;
          const y = window.scrollY;
          render();
          window.scrollTo(0, y);
          break;
        }
        case 'cal-prev':
        case 'cal-next': {
          const d = new Date(state.calYear || new Date().getFullYear(), state.calMonth === undefined ? new Date().getMonth() : state.calMonth, 1);
          d.setMonth(d.getMonth() + (act === 'cal-next' ? 1 : -1));
          state.calYear = d.getFullYear(); state.calMonth = d.getMonth();
          render();
          break;
        }
        case 'load-samples':
          loadSamples();
          break;
        case 'export':
          exportJson();
          break;
        case 'import':
          $('#import-file').click();
          break;
        case 'wipe':
          if (!confirm('모든 기록과 루틴을 지울까? 되돌릴 수 없어.')) return;
          DB.Maintenance.wipe().then(function () { return DB.Maintenance.seedIfEmpty(); }).then(function () {
            state.draftRoutine = null; state.session = null; state.sessionExercises = [];
            return refreshCatalog();
          }).then(refreshRoutines).then(refreshCompletedCache).then(function () { go('/'); toast('초기화 완료'); });
          break;
      }
    });

    const fileInput = $('#import-file');
    if (fileInput) {
      fileInput.addEventListener('change', function () {
        const f = fileInput.files[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = function () {
          try {
            const data = JSON.parse(reader.result);
            importJson(data);
          } catch (err) { toast('JSON을 읽지 못했어'); }
        };
        reader.readAsText(f);
      });
    }
  }

  async function saveDraftRoutine() {
    const d = state.draftRoutine;
    if (!d) return;
    const titleInput = $('#routine-title');
    if (titleInput) d.title = titleInput.value.trim() || '새 루틴';
    if (!d.createdAt) d.createdAt = Date.now();
    (d.exercises || []).forEach(function (e) { delete e.key; }); // 편집용 키는 저장하지 않는다
    await DB.Routines.save(d);
    state.draftRoutine = null;
    await refreshRoutines();
    go('/routines');
    toast('루틴 저장됨');
  }

  async function loadSamples() {
    const start = state.routines.length;
    let i = 0;
    for (const s of CAT.DEFAULT_ROUTINES) {
      await DB.Routines.save({
        id: 'rt_' + Date.now().toString(36) + '_' + i,
        title: s.title,
        orderIndex: start + i,
        createdAt: Date.now(),
        exercises: s.exercises.map(function (e) { return Object.assign({}, e); }),
      });
      i++;
    }
    await refreshRoutines();
    render();
    toast('샘플 루틴 3개를 불러왔어');
  }

  async function exportJson() {
    const data = await DB.Maintenance.exportAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'p2n2-backup-' + dayKey(Date.now()) + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
    toast('백업 파일을 내려받았어');
  }

  async function importJson(data) {
    if (!data || !data.sessions) return toast('형식이 맞지 않아');
    if (!confirm('가져온 데이터로 덮어쓸까? 현재 기록은 지워져.')) return;
    await DB.Maintenance.wipe();
    const stores = ['meta', 'exercises', 'memos', 'routines', 'sessions', 'sessionExercises', 'loggedSets', 'bodyWeights'];
    for (const s of stores) {
      for (const row of (data[s] || [])) await DB._put(s, row);
    }
    await refreshCatalog(); await refreshMemos(); await refreshRoutines(); await refreshCompletedCache();
    go('/');
    toast('가져오기 완료');
  }

  /* ---------------- init ---------------- */
  async function init() {
    installDragListeners();
    await boot();
    await refreshCompletedCache();
    if (!location.hash) location.hash = '#/';
    render();
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }
  }

  window.P2.App = {
    state: state,
    boot: boot,
    render: render,
    go: go,
    startRoutine: startRoutine,
    finishWorkout: finishWorkout,
    buildSummary: buildSummary,
    loadSession: loadSession,
    refreshCompletedCache: refreshCompletedCache,
    refreshRoutines: refreshRoutines,
    toast: toast,
    _internal: { getOrCreateSet: getOrCreateSet, toggleSet: toggleSet, adjustRest: adjustRest },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
