/* IBPS Mock Test Portal — all logic runs in the browser, data stored in localStorage */
(function () {
  'use strict';
  const CFG = { mark: 1, neg: 0.25, minPerQ: 0.6, mixPerSection: 50 }; // 100 Q => 60 min (0.6 min per question)
  const SECS = ['Reasoning Ability', 'Numerical Ability'];
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const LS = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  const QMAP = {};
  window.PAPERS.forEach((p) => p.questions.forEach((q) => { q.id = p.id + '-' + q.n; q.paper = p; QMAP[q.id] = q; }));
  const fmt = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' : '') + String(m).padStart(2, '0') + ':' + String(x).padStart(2, '0'); };
  const r2 = (n) => Math.round(n * 100) / 100;
  const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);

  let S = null, timerH = null, tick = 0, view = 'home';

  /* ---------- topic classifier (keyword based) ---------- */
  function topic(q) {
    const t = (q.q + ' ' + q.ctx + ' ' + Object.values(q.opts).join(' ')).toLowerCase();
    const only = (q.q + ' ' + q.ctx).toLowerCase();
    if (q.sec === SECS[0]) {
      if (/conclusion/.test(only) && /[<>≥≤]/.test(only)) return 'Inequality';
      if (/conclusion/.test(only)) return 'Syllogism';
      if (/odd one|does not belong|doesn.t belong/.test(only)) return 'Odd One Out';
      if (/father|mother|brother|sister|\bson\b|daughter|uncle|aunt|nephew|niece|grand|related to|husband|wife/.test(only)) return 'Blood Relations';
      if (/\b(north|south|east|west)\b/.test(only) && /(km|metre|meter|direction|walk|turn|moves)/.test(only)) return 'Direction Sense';
      if (/coded|code language|in a certain code/.test(only)) return 'Coding-Decoding';
      if (/floor|flat|box|stack|sits|seated|facing|row|table|born|month|schedule|designation|lives|parallel|attends|plays|likes|visit|week|city/.test(only)) return 'Puzzles & Seating';
      if (/word|letter|digit|alphabet|series|vowel|consonant|arrange/.test(only)) return 'Alphanumeric & Series';
      if (/rank|tall|height|marks|heavier|younger|older/.test(only)) return 'Ranking & Order';
      return 'Reasoning (Misc.)';
    }
    if (q.img) return 'Data Interpretation';
    if (/wrong number|series|missing number|next number/.test(only)) return 'Number Series';
    if (/quantity|equation|roots|quadratic/.test(only)) return 'Quadratic / Quantity';
    if (/\?/.test(only) && /\d\s*[+\-×÷*\/]\s*[\d(]/.test(only) && only.length < 260) return 'Simplification';
    if (/profit|loss|discount|marked price|cost price|selling price/.test(only)) return 'Profit, Loss & Discount';
    if (/interest/.test(only)) return 'Simple & Compound Interest';
    if (/\bage\b|years old/.test(only)) return 'Ages';
    if (/mixture|alligation/.test(only)) return 'Mixture & Alligation';
    if (/speed|train|boat|stream|km\/h|kmph|distance/.test(only)) return 'Time, Speed & Distance';
    if (/work|pipe|tank|efficien|complete/.test(only)) return 'Time & Work';
    if (/partner|invest/.test(only)) return 'Partnership';
    if (/area|perimeter|circle|rectang|square|cylinder|volume|radius/.test(only)) return 'Mensuration';
    if (/probab|committee|permut|ways|arrange/.test(only)) return 'Probability & P&C';
    if (/ratio/.test(only)) return 'Ratio & Proportion';
    if (/average|mean/.test(only)) return 'Average';
    if (/percent|%/.test(only)) return 'Percentage';
    return 'Arithmetic (Misc.)';
  }

  /* ---------- shell ---------- */
  function shell(inner, opts) {
    opts = opts || {};
    return '<header class="topbar"><div class="in"><div class="brand" data-go="home">IBPS Mock Test Portal<small>Previous Year Paper Practice · Online Examination Simulator</small></div>' +
      '<div class="nav"><button data-go="home">Mock Tests</button><button data-go="history">My Performance</button></div></div></header>' + inner;
  }
  function go(v, arg) {
    view = v;
    window.scrollTo(0, 0);
    if (v === 'home') renderHome();
    else if (v === 'history') renderHistory();
    else if (v === 'instr') renderInstr(arg);
    else if (v === 'result') renderResult(arg);
  }
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-go]');
    if (t) {
      if (S && view === 'test') return;
      go(t.dataset.go, t.dataset.arg);
    }
  });

  /* ---------- home ---------- */
  function paperDur(n) { return Math.round(n * CFG.minPerQ); }
  function renderHome() {
    clearInterval(timerH);
    const hist = LS.get('ibps_hist', []);
    const active = LS.get('ibps_active', null);
    const best = (id) => { const h = hist.filter((x) => x.mode === id); return h.length ? Math.max.apply(null, h.map((x) => x.score)) : null; };
    const total = window.PAPERS.reduce((a, p) => a + p.questions.length, 0);
    let cards = window.PAPERS.map((p, i) => {
      const b = best(p.id), n = p.questions.length;
      return '<div class="card pc"><div class="tag">Mock Test ' + (i + 1) + '</div><h3>' + esc(p.title) + '</h3><div>' + esc(p.sub) + '</div>' +
        '<div class="meta">' + n + ' Questions · ' + paperDur(n) + ' Minutes · ' + (n * CFG.mark) + ' Marks<br>Reasoning (40) + Numerical Ability (40)</div>' +
        '<div class="best">' + (b != null ? 'Best score: ' + b + ' / ' + n : '') + '</div>' +
        '<button class="btn" data-go="instr" data-arg="' + p.id + '">Start Mock Test</button></div>';
    }).join('');
    const mix = '<div class="card pc" style="border-top:4px solid var(--gold)"><div class="tag">Full-Length Mock</div><h3>Mixed Mock — 100 Questions</h3><div>Random mix drawn from all five papers</div>' +
      '<div class="meta">100 Questions · 60 Minutes · 100 Marks<br>Reasoning (50) + Numerical Ability (50)</div><div class="best">' + (best('mix') != null ? 'Best score: ' + best('mix') + ' / 100' : '') + '</div>' +
      '<button class="btn gold" data-go="instr" data-arg="mix">Start Mixed Mock</button></div>';
    $('#app').innerHTML = shell('<div class="wrap">' +
      (active ? '<div class="card" style="border-left:4px solid var(--warn);margin-bottom:18px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><div><b>You have an unfinished test:</b> ' + esc(active.title) + ' (' + esc(active.sub) + ')</div><div><button class="btn green" id="resume">Resume Test</button> <button class="btn ghost" id="discard">Discard</button></div></div>' : '') +
      '<div class="hero"><h1>Practise with Real Previous Year Questions</h1><p>Attempt full-length timed mock tests built from IBPS RRB Clerk Prelims papers, in an exam-like interface, and receive a detailed performance analysis immediately after submission.</p>' +
      '<div class="stats"><div><b>' + window.PAPERS.length + '</b>Previous Year Papers</div><div><b>' + total + '</b>Questions in Bank</div><div><b>+1 / −0.25</b>Marking Scheme</div><div><b>60 min / 100 Q</b>Time Standard</div></div></div>' +
      '<h2 class="sect-title">Available Mock Tests</h2><div class="grid">' + mix + cards + '</div></div>');
    const r = $('#resume'); if (r) r.onclick = () => { S = active; startTest(true); };
    const d = $('#discard'); if (d) d.onclick = () => { if (confirm('Discard the unfinished test?')) { LS.del('ibps_active'); renderHome(); } };
  }

  /* ---------- instructions ---------- */
  function buildIds(mode) {
    if (mode !== 'mix') return window.PAPERS.find((p) => p.id === mode).questions.map((q) => q.id);
    const pick = (sec) => {
      const pool = Object.values(QMAP).filter((q) => q.sec === sec);
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
      return pool.slice(0, CFG.mixPerSection).map((q) => q.id);
    };
    return pick(SECS[0]).concat(pick(SECS[1]));
  }
  function renderInstr(mode) {
    const isMix = mode === 'mix';
    const p = isMix ? null : window.PAPERS.find((x) => x.id === mode);
    const n = isMix ? 100 : p.questions.length;
    const title = isMix ? 'Mixed Mock — 100 Questions' : p.title;
    const sub = isMix ? 'Random mix from all five papers' : p.sub;
    $('#app').innerHTML = shell('<div class="wrap"><h2>' + esc(title) + '</h2><p class="hint">' + esc(sub) + '</p><div class="ins-box"><div class="card ins"><h3>General Instructions</h3><ol>' +
      '<li>Total duration of the examination is <b>' + paperDur(n) + ' minutes</b> for <b>' + n + ' questions</b> (' + (isMix ? '60' : '0.6') + ' ' + (isMix ? 'minutes for 100 questions' : 'minute per question') + '). The countdown timer is shown at the top right.</li>' +
      '<li>The paper has two sections: <b>Reasoning Ability</b> and <b>Numerical Ability</b>. You may move freely between sections.</li>' +
      '<li>Each question has five options; only one is correct. Each correct answer carries <b>+1 mark</b>.</li>' +
      '<li>There is <b>negative marking of 0.25 mark</b> for every wrong answer. No marks are deducted for unattempted questions.</li>' +
      '<li>Use <b>Save &amp; Next</b> to save your answer, <b>Mark for Review &amp; Next</b> to flag a question, and <b>Clear Response</b> to remove your answer.</li>' +
      '<li>Questions marked for review that also have an answer <b>will be evaluated</b>.</li>' +
      '<li>The test is submitted automatically when the timer reaches zero. You may also submit earlier.</li>' +
      '<li>Your progress is saved automatically; if the page is refreshed you can resume the test.</li>' +
      '<li>Keyboard shortcuts: <b>A–E</b> choose option, <b>→</b> next, <b>←</b> previous.</li></ol>' +
      '<h3 style="margin-top:18px">Question Palette Legend</h3><div class="legend"><span><i class="sw nv">1</i>Not Visited</span><span><i class="sw nans">2</i>Not Answered</span><span><i class="sw an">3</i>Answered</span><span><i class="sw mk">4</i>Marked for Review</span><span><i class="sw mka">5</i>Answered &amp; Marked</span></div></div>' +
      '<div class="card"><h3>Candidate</h3><label class="hint">Name (shown in your report)</label><input type="text" id="nm" maxlength="40" placeholder="Enter your name" value="' + esc(LS.get('ibps_name', '')) + '">' +
      '<p class="hint" style="margin-top:14px">I have read and understood the instructions. I am ready to begin.</p><button class="btn green" id="begin" style="width:100%">I am ready to begin</button><br><br><button class="btn ghost" style="width:100%" data-go="home">Back</button></div></div></div>');
    $('#begin').onclick = () => {
      const name = $('#nm').value.trim() || 'Candidate'; LS.set('ibps_name', name);
      const ids = buildIds(mode);
      S = { mode, title, sub, name, ids, ans: {}, vis: {}, mark: {}, time: {}, cur: 0, dur: paperDur(ids.length) * 60, end: Date.now() + paperDur(ids.length) * 60000, started: Date.now() };
      startTest(false);
    };
  }

  /* ---------- test ---------- */
  function secOf(i) { return QMAP[S.ids[i]].sec; }
  function startTest(resumed) {
    view = 'test';
    if (Date.now() >= S.end) { finish(true); return; }
    S.vis[S.ids[S.cur]] = 1; save();
    $('#app').innerHTML = '<div class="tbar"><div class="in"><div class="ttl">' + esc(S.title) + '<small>' + esc(S.sub) + ' · ' + esc(S.name) + '</small></div><div>Time Left: <span class="timer" id="tm">--:--</span></div></div></div>' +
      '<div class="tlayout"><div><div class="tabs" id="tabs"></div><div class="card" id="qp"></div></div><div class="card palette" id="pal"></div></div>';
    renderAll();
    clearInterval(timerH); tick = 0;
    timerH = setInterval(onTick, 1000); onTick();
  }
  function remaining() { return Math.round((S.end - Date.now()) / 1000); }
  function onTick() {
    const r = remaining(); const el = $('#tm'); if (!el) return;
    el.textContent = fmt(r); el.classList.toggle('low', r <= 300);
    const id = S.ids[S.cur]; S.time[id] = (S.time[id] || 0) + 1;
    if (++tick % 5 === 0) save();
    if (r <= 0) { finish(true); }
  }
  function save() { LS.set('ibps_active', S); }
  function status(id) {
    const a = S.ans[id] != null, m = S.mark[id], v = S.vis[id];
    if (m && a) return 'mka'; if (m) return 'mk'; if (a) return 'an'; if (v) return 'nans'; return 'nv';
  }
  function renderAll() { renderTabs(); renderQ(); renderPal(); }
  function renderTabs() {
    const cs = secOf(S.cur);
    $('#tabs').innerHTML = SECS.map((s) => {
      const c = S.ids.filter((id) => QMAP[id].sec === s).length;
      return c ? '<button class="tab ' + (s === cs ? 'on' : '') + '" data-sec="' + s + '">' + s + ' (' + c + ')</button>' : '';
    }).join('');
    document.querySelectorAll('[data-sec]').forEach((b) => b.onclick = () => jump(S.ids.findIndex((id) => QMAP[id].sec === b.dataset.sec)));
  }
  function renderQ() {
    const id = S.ids[S.cur], q = QMAP[id], sel = S.ans[id];
    const opts = ['a', 'b', 'c', 'd', 'e'].filter((k) => q.opts[k] != null).map((k) =>
      '<div class="opt ' + (sel === k ? 'sel' : '') + '" data-k="' + k + '"><span class="k">' + k + '</span><span>' + esc(q.opts[k]) + '</span></div>').join('');
    $('#qp').innerHTML = '<div class="qhead"><span><b>Question ' + (S.cur + 1) + '</b> of ' + S.ids.length + ' · ' + q.sec + '</span><span>+1 / −0.25</span></div>' +
      (q.ctx ? '<div class="qctx">' + esc(q.ctx) + '</div>' : '') + (q.img ? '<img class="qimg" src="' + q.img + '" alt="Directions and data">' : '') +
      '<div class="qtxt">' + esc(q.q) + '</div>' + opts +
      '<div class="actions"><button class="btn ghost" id="prev"' + (S.cur === 0 ? ' disabled' : '') + '>« Previous</button><button class="btn ghost" id="clr">Clear Response</button><button class="btn" style="background:var(--purple)" id="mrk">Mark for Review &amp; Next</button><span class="sp"></span><button class="btn green" id="nxt">Save &amp; Next »</button></div>';
    document.querySelectorAll('.opt').forEach((o) => o.onclick = () => { S.ans[id] = o.dataset.k; save(); renderQ(); renderPal(); });
    $('#prev').onclick = () => jump(S.cur - 1);
    $('#clr').onclick = () => { delete S.ans[id]; save(); renderQ(); renderPal(); };
    $('#nxt').onclick = () => { S.mark[id] = 0; jump(Math.min(S.cur + 1, S.ids.length - 1)); };
    $('#mrk').onclick = () => { S.mark[id] = 1; jump(Math.min(S.cur + 1, S.ids.length - 1)); };
  }
  function jump(i) {
    if (i < 0 || i >= S.ids.length) return;
    S.cur = i; S.vis[S.ids[i]] = 1; save(); renderAll(); window.scrollTo(0, 0);
  }
  function counts() {
    const c = { nv: 0, nans: 0, an: 0, mk: 0, mka: 0 };
    S.ids.forEach((id) => c[status(id)]++); return c;
  }
  function renderPal() {
    const cs = secOf(S.cur), c = counts();
    let btns = '';
    S.ids.forEach((id, i) => {
      if (QMAP[id].sec !== cs) return;
      btns += '<button class="' + status(id) + (i === S.cur ? ' cur' : '') + '" data-i="' + i + '">' + (i + 1) + '</button>';
    });
    $('#pal').innerHTML = '<h3 style="font-size:1.05rem">' + esc(S.name) + '</h3><div class="hint">Question Palette — ' + cs + '</div><div class="cnts"><span><i class="sw an">' + (c.an) + '</i>Answered</span><span><i class="sw nans">' + c.nans + '</i>Not Answered</span><span><i class="sw nv">' + c.nv + '</i>Not Visited</span><span><i class="sw mk">' + c.mk + '</i>Marked</span><span style="grid-column:1/3"><i class="sw mka">' + c.mka + '</i>Answered &amp; Marked for Review</span></div><div class="pg">' + btns + '</div><br><button class="btn red" id="sub" style="width:100%">Submit Test</button>';
    document.querySelectorAll('.pg button').forEach((b) => b.onclick = () => jump(+b.dataset.i));
    $('#sub').onclick = confirmSubmit;
  }
  function modal(html) { const m = $('#modal'); m.innerHTML = '<div class="mbox">' + html + '</div>'; m.classList.remove('hidden'); }
  function closeModal() { $('#modal').classList.add('hidden'); }
  function confirmSubmit() {
    const rows = SECS.map((s) => {
      const ids = S.ids.filter((id) => QMAP[id].sec === s); if (!ids.length) return '';
      const an = ids.filter((id) => S.ans[id] != null).length, mk = ids.filter((id) => S.mark[id]).length;
      return '<tr><td>' + s + '</td><td>' + ids.length + '</td><td>' + an + '</td><td>' + (ids.length - an) + '</td><td>' + mk + '</td></tr>';
    }).join('');
    modal('<h3>Submit Test?</h3><table><tr><th>Section</th><th>Total</th><th>Answered</th><th>Not Answered</th><th>Marked</th></tr>' + rows + '</table><p class="hint">Time left: ' + fmt(remaining()) + '. Once submitted, you cannot change your answers.</p><div style="display:flex;gap:10px;justify-content:flex-end"><button class="btn ghost" id="cn">Go Back</button><button class="btn red" id="ok">Yes, Submit</button></div>');
    $('#cn').onclick = closeModal; $('#ok').onclick = () => { closeModal(); finish(false); };
  }
  document.addEventListener('keydown', (e) => {
    if (view !== 'test' || !S || !$('#modal').classList.contains('hidden') || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if ('abcde'.includes(k) && k.length === 1) { const id = S.ids[S.cur]; if (QMAP[id].opts[k] != null) { S.ans[id] = k; save(); renderQ(); renderPal(); } }
    else if (e.key === 'ArrowRight') jump(S.cur + 1); else if (e.key === 'ArrowLeft') jump(S.cur - 1);
  });
  window.addEventListener('beforeunload', () => { if (S && view === 'test') save(); });

  /* ---------- evaluation ---------- */
  function evaluate(rec) {
    const rows = rec.ids.map((id, i) => {
      const q = QMAP[id], ch = rec.ans[id] != null ? rec.ans[id] : null;
      const st = ch == null ? 'U' : ch === q.ans ? 'C' : 'W';
      return { i: i + 1, id, q, sec: q.sec, topic: topic(q), chosen: ch, correct: q.ans, st, time: rec.time[id] || 0, marked: !!rec.mark[id] };
    });
    const agg = (rs) => {
      const C = rs.filter((r) => r.st === 'C').length, W = rs.filter((r) => r.st === 'W').length, U = rs.length - C - W;
      const T = rs.reduce((a, r) => a + r.time, 0);
      return { total: rs.length, C, W, U, att: C + W, score: r2(C * CFG.mark - W * CFG.neg), max: rs.length * CFG.mark, acc: pct(C, C + W), time: T, avg: rs.length ? T / rs.length : 0 };
    };
    const sections = SECS.map((s) => Object.assign({ name: s }, agg(rows.filter((r) => r.sec === s)))).filter((s) => s.total);
    const tm = {}; rows.forEach((r) => (tm[r.topic] = tm[r.topic] || []).push(r));
    const topics = Object.keys(tm).map((k) => Object.assign({ name: k }, agg(tm[k])));
    return { rows, total: agg(rows), sections, topics };
  }

  function finish(auto) {
    clearInterval(timerH);
    const used = Math.min(S.dur, Math.round((Date.now() - S.started) / 1000));
    const rec = { id: 'a' + Date.now(), mode: S.mode, title: S.title, sub: S.sub, name: S.name, date: Date.now(), dur: S.dur, used: Math.max(used, S.ids.reduce((a, id) => a + (S.time[id] || 0), 0) > S.dur ? S.dur : used), ids: S.ids, ans: S.ans, time: S.time, mark: S.mark, auto: !!auto };
    const ev = evaluate(rec); rec.score = ev.total.score; rec.acc = ev.total.acc; rec.max = ev.total.max;
    const hist = LS.get('ibps_hist', []); hist.unshift(rec); LS.set('ibps_hist', hist.slice(0, 30));
    LS.del('ibps_active'); S = null; closeModal();
    go('result', rec.id);
  }

  /* ---------- charts ---------- */
  function donut(parts) {
    const tot = parts.reduce((a, p) => a + p.v, 0) || 1; let a0 = -Math.PI / 2, out = '', R = 70, r = 44, cx = 90, cy = 90;
    parts.forEach((p) => {
      if (!p.v) return; const a1 = a0 + (p.v / tot) * Math.PI * 2 - 0.0001, big = a1 - a0 > Math.PI ? 1 : 0;
      if (p.v === tot) { out += '<circle cx="' + cx + '" cy="' + cy + '" r="' + (R + r) / 2 + '" fill="none" stroke="' + p.c + '" stroke-width="' + (R - r) + '"/>'; return; }
      const x0 = cx + R * Math.cos(a0), y0 = cy + R * Math.sin(a0), x1 = cx + R * Math.cos(a1), y1 = cy + R * Math.sin(a1), x2 = cx + r * Math.cos(a1), y2 = cy + r * Math.sin(a1), x3 = cx + r * Math.cos(a0), y3 = cy + r * Math.sin(a0);
      out += '<path d="M' + x0 + ' ' + y0 + ' A' + R + ' ' + R + ' 0 ' + big + ' 1 ' + x1 + ' ' + y1 + ' L' + x2 + ' ' + y2 + ' A' + r + ' ' + r + ' 0 ' + big + ' 0 ' + x3 + ' ' + y3 + ' Z" fill="' + p.c + '"/>'; a0 = a1;
    });
    const leg = parts.map((p) => '<div style="margin:4px 0"><i class="sw" style="background:' + p.c + ';width:14px;height:14px;vertical-align:-2px"></i>' + p.l + ': <b>' + p.v + '</b></div>').join('');
    return '<div style="display:flex;align-items:center;gap:20px;flex-wrap:wrap"><svg viewBox="0 0 180 180" width="180" height="180">' + out + '</svg><div>' + leg + '</div></div>';
  }
  function timeChart(rows, dur) {
    const W = 760, H = 190, pl = 34, pb = 22, n = rows.length, bw = (W - pl) / n, mx = Math.max(30, Math.max.apply(null, rows.map((r) => r.time)));
    const col = { C: '#1e8f4e', W: '#c62f3b', U: '#9aa3b2' }; let b = '';
    rows.forEach((r, k) => { const h = (r.time / mx) * (H - pb - 8); b += '<rect x="' + (pl + k * bw + 0.5) + '" y="' + (H - pb - h) + '" width="' + Math.max(1, bw - 1) + '" height="' + h + '" fill="' + col[r.st] + '"><title>Q' + r.i + ': ' + r.time + 's</title></rect>'; });
    const avg = dur / n, ya = H - pb - (avg / mx) * (H - pb - 8);
    let ax = ''; for (let k = 0; k < n; k += 10) ax += '<text x="' + (pl + k * bw) + '" y="' + (H - 6) + '" font-size="10" fill="#6b7585">' + (k + 1) + '</text>';
    return '<div class="scroll"><svg viewBox="0 0 ' + W + ' ' + H + '" style="min-width:560px;width:100%"><line x1="' + pl + '" x2="' + W + '" y1="' + (H - pb) + '" y2="' + (H - pb) + '" stroke="#c9cfdb"/><text x="2" y="14" font-size="10" fill="#6b7585">' + mx + 's</text>' +
      (ya > 8 ? '<line x1="' + pl + '" x2="' + W + '" y1="' + ya + '" y2="' + ya + '" stroke="#d98a0b" stroke-dasharray="4 3"/><text x="' + (W - 150) + '" y="' + (ya - 4) + '" font-size="10" fill="#d98a0b">Allowed avg ' + Math.round(avg) + 's / question</text>' : '') + b + ax + '</svg></div><div class="hint"><i class="sw" style="background:#1e8f4e;width:12px;height:12px"></i>Correct &nbsp;<i class="sw" style="background:#c62f3b;width:12px;height:12px"></i>Wrong &nbsp;<i class="sw" style="background:#9aa3b2;width:12px;height:12px"></i>Unattempted &nbsp;· x-axis: question number, y-axis: seconds spent</div>';
  }
  function trendChart(h) {
    const a = h.slice().reverse().slice(-12); if (a.length < 2) return '<p class="hint">Attempt at least two tests to see your trend.</p>';
    const W = 640, H = 170, p = 30; const pts = a.map((x, i) => [p + (i * (W - 2 * p)) / (a.length - 1), H - 24 - (Math.max(0, x.score) / x.max) * (H - 44)]);
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%"><line x1="' + p + '" x2="' + (W - p) + '" y1="' + (H - 24) + '" y2="' + (H - 24) + '" stroke="#c9cfdb"/><polyline fill="none" stroke="#14284b" stroke-width="2.5" points="' + pts.map((q) => q.join(',')).join(' ') + '"/>' +
      pts.map((q, i) => '<circle cx="' + q[0] + '" cy="' + q[1] + '" r="4" fill="#b8892b"/><text x="' + q[0] + '" y="' + (q[1] - 8) + '" font-size="10" text-anchor="middle" fill="#14284b">' + Math.round((Math.max(0, a[i].score) / a[i].max) * 100) + '%</text>').join('') + '</svg><div class="hint">Score as a percentage of maximum marks (most recent 12 attempts)</div>';
  }
  const barCell = (v, c) => '<div class="bar"><i style="width:' + Math.min(100, v) + '%;background:' + (c || (v >= 75 ? '#1e8f4e' : v >= 50 ? '#d98a0b' : '#c62f3b')) + '"></i></div>';

  /* ---------- insights ---------- */
  function insights(ev, rec) {
    const T = ev.total, out = [], per = rec.dur / T.total;
    if (T.att === 0) return ['No question was attempted. Try attempting the questions you are most confident about first, then return to the rest.'];
    out.push(T.acc >= 85 ? '<b>Excellent accuracy (' + T.acc + '%).</b> Your answers are reliable; the next gain will come from attempting a few more questions.' : T.acc >= 65 ? '<b>Good accuracy (' + T.acc + '%).</b> Reducing careless errors will convert wrong answers into marks quickly.' : '<b>Accuracy needs work (' + T.acc + '%).</b> Attempt only those questions where you can confidently eliminate at least two options.');
    if (T.W) out.push('You lost <b>' + r2(T.W * CFG.neg) + ' marks</b> to negative marking, and the ' + T.W + ' wrong answers also missed ' + T.W + ' potential marks. Revisit these in the review section below.');
    const ur = pct(T.U, T.total);
    if (ur > 20) out.push('<b>' + T.U + ' questions (' + ur + '%) were left unattempted.</b> Work on speed in your weaker sections and use a first-pass strategy (skip anything taking more than ~' + Math.round(per * 1.5) + ' seconds).');
    else if (ur === 0) out.push('You attempted every question. Make sure the last answers were not blind guesses, as each wrong answer costs 0.25.');
    const sc = ev.sections.slice().sort((a, b) => b.acc - a.acc);
    if (sc.length > 1) out.push('Strongest section by accuracy: <b>' + sc[0].name + ' (' + sc[0].acc + '%)</b>; weakest: <b>' + sc[sc.length - 1].name + ' (' + sc[sc.length - 1].acc + '%)</b>.');
    const tp = ev.topics.filter((t) => t.att >= 2).sort((a, b) => a.acc - b.acc);
    if (tp.length >= 2) { out.push('Topics to revise first: <b>' + tp.slice(0, 2).map((t) => t.name + ' (' + t.acc + '%)').join(', ') + '</b>.'); out.push('Your best topics: <b>' + tp.slice(-2).reverse().map((t) => t.name + ' (' + t.acc + '%)').join(', ') + '</b>. Keep these as your quick-score areas.'); }
    const slow = ev.rows.filter((r) => r.time > per * 2);
    if (slow.length) { const sw = slow.filter((r) => r.st === 'W').length; out.push('<b>' + slow.length + ' questions took more than twice the allowed time (' + Math.round(per) + 's)</b>' + (sw ? ', and ' + sw + ' of them were answered wrongly' : '') + '. Learn to skip and return later.'); }
    const used = ev.rows.reduce((a, r) => a + r.time, 0);
    if (rec.used < rec.dur * 0.85 && T.U > 0) out.push('You submitted with unused time while leaving questions blank; use the remaining time for a review pass next time.');
    return out;
  }

  /* ---------- result ---------- */
  function renderResult(id) {
    const rec = LS.get('ibps_hist', []).find((x) => x.id === id);
    if (!rec) { go('history'); return; }
    const ev = evaluate(rec), T = ev.total;
    const d = new Date(rec.date).toLocaleString();
    const kp = (l, v, c) => '<div class="kpi ' + (c || '') + '"><span>' + l + '</span><b>' + v + '</b></div>';
    const secRows = ev.sections.map((s) => '<tr><td>' + s.name + '</td><td>' + s.total + '</td><td>' + s.att + '</td><td>' + s.C + '</td><td>' + s.W + '</td><td>' + s.U + '</td><td><b>' + s.score + '</b> / ' + s.max + '</td><td>' + s.acc + '%</td><td>' + fmt(s.time) + '</td><td>' + Math.round(s.avg) + 's</td></tr>').join('');
    const topRows = ev.topics.slice().sort((a, b) => a.acc - b.acc || b.W - a.W).map((t) => '<tr><td>' + t.name + '</td><td>' + t.total + '</td><td>' + t.C + '</td><td>' + t.W + '</td><td>' + t.U + '</td><td style="min-width:130px">' + (t.att ? t.acc + '%' + barCell(t.acc) : '<span class="hint">not attempted</span>') + '</td><td>' + Math.round(t.avg) + 's</td></tr>').join('');
    const secBars = ev.sections.map((s) => '<div style="margin:10px 0"><div style="display:flex;justify-content:space-between"><span>' + s.name + '</span><b>' + s.score + ' / ' + s.max + '</b></div>' + barCell(pct(Math.max(0, s.score), s.max), '#14284b') + '</div>').join('');
    const cs = (T.C ? T.C : 0), avgC = cs ? ev.rows.filter((r) => r.st === 'C').reduce((a, r) => a + r.time, 0) / cs : 0, avgW = T.W ? ev.rows.filter((r) => r.st === 'W').reduce((a, r) => a + r.time, 0) / T.W : 0;
    const slowest = ev.rows.slice().sort((a, b) => b.time - a.time).slice(0, 5).map((r) => 'Q' + r.i + ' (' + r.time + 's, ' + (r.st === 'C' ? 'correct' : r.st === 'W' ? 'wrong' : 'unattempted') + ')').join(' · ');
    $('#app').innerHTML = shell('<div class="wrap"><div class="noprint" style="display:flex;justify-content:flex-end;gap:8px;margin-bottom:10px"><button class="btn ghost sm" onclick="window.print()">Print / Save as PDF</button><button class="btn sm" data-go="instr" data-arg="' + rec.mode + '">Retake Test</button><button class="btn ghost sm" data-go="home">Home</button></div>' +
      '<h2>Performance Report</h2><p class="hint">' + esc(rec.name) + ' · ' + esc(rec.title) + ' (' + esc(rec.sub) + ') · ' + d + (rec.auto ? ' · auto-submitted at time-up' : '') + '</p>' +
      '<div class="kpis">' + kp('Total Score', T.score + ' / ' + T.max, 'go') + kp('Accuracy', T.acc + '%', 'g') + kp('Attempted', T.att + ' / ' + T.total) + kp('Correct', T.C, 'g') + kp('Wrong', T.W, 'r') + kp('Unattempted', T.U, 'o') + kp('Negative Marks', '−' + r2(T.W * CFG.neg), 'r') + kp('Time Used', fmt(rec.used) + ' / ' + fmt(rec.dur)) + '</div>' +
      '<div class="two"><div class="card"><div class="chart-t">Attempt Distribution</div>' + donut([{ l: 'Correct', v: T.C, c: '#1e8f4e' }, { l: 'Wrong', v: T.W, c: '#c62f3b' }, { l: 'Unattempted', v: T.U, c: '#9aa3b2' }]) + '</div><div class="card"><div class="chart-t">Section-wise Score</div>' + secBars + '<div class="hint">Overall: ' + pct(Math.max(0, T.score), T.max) + '% of maximum marks</div></div></div>' +
      '<div class="card" style="margin-bottom:18px"><div class="chart-t">Key Insights &amp; Recommendations</div><ul class="ins-list">' + insights(ev, rec).map((x) => '<li>' + x + '</li>').join('') + '</ul></div>' +
      '<div class="card scroll" style="margin-bottom:18px"><div class="chart-t">Section-wise Analysis</div><table class="t"><tr><th>Section</th><th>Questions</th><th>Attempted</th><th>Correct</th><th>Wrong</th><th>Skipped</th><th>Score</th><th>Accuracy</th><th>Time</th><th>Avg / Q</th></tr>' + secRows + '</table></div>' +
      '<div class="card scroll" style="margin-bottom:18px"><div class="chart-t">Topic-wise Analysis <span class="hint">(topics are auto-tagged from question text; weakest first)</span></div><table class="t"><tr><th>Topic</th><th>Questions</th><th>Correct</th><th>Wrong</th><th>Skipped</th><th>Accuracy</th><th>Avg time</th></tr>' + topRows + '</table></div>' +
      '<div class="card" style="margin-bottom:18px"><div class="chart-t">Time Analysis</div>' + timeChart(ev.rows, rec.dur) + '<p>Average time on correct answers: <b>' + Math.round(avgC) + 's</b> · on wrong answers: <b>' + Math.round(avgW) + 's</b> · allowed per question: <b>' + Math.round(rec.dur / T.total) + 's</b></p><p class="hint">Longest questions: ' + slowest + '</p></div>' +
      '<h2 class="sect-title">Question-wise Review</h2><div class="filters noprint" id="flt"></div><div id="rev"></div></div>');
    const F = [['all', 'All (' + T.total + ')'], ['C', 'Correct (' + T.C + ')'], ['W', 'Wrong (' + T.W + ')'], ['U', 'Unattempted (' + T.U + ')'], ['M', 'Marked for review']];
    let cur = 'all';
    const draw = () => {
      $('#flt').innerHTML = F.map((f) => '<button data-f="' + f[0] + '" class="' + (f[0] === cur ? 'on' : '') + '">' + f[1] + '</button>').join('');
      document.querySelectorAll('[data-f]').forEach((b) => b.onclick = () => { cur = b.dataset.f; draw(); });
      const list = ev.rows.filter((r) => cur === 'all' || (cur === 'M' ? r.marked : r.st === cur));
      $('#rev').innerHTML = list.length ? list.map(reviewCard).join('') : '<p class="hint">No questions in this category.</p>';
    };
    draw();
  }
  function reviewCard(r) {
    const q = r.q;
    const pill = r.st === 'C' ? '<span class="pill g">Correct +1</span>' : r.st === 'W' ? '<span class="pill r">Wrong −0.25</span>' : '<span class="pill n">Unattempted</span>';
    const opts = ['a', 'b', 'c', 'd', 'e'].filter((k) => q.opts[k] != null).map((k) => '<div class="opt ' + (k === r.correct ? 'right' : k === r.chosen ? 'wrong' : '') + '" style="cursor:default"><span class="k">' + k + '</span><span>' + esc(q.opts[k]) + (k === r.correct ? ' <b>✔ Correct answer</b>' : '') + (k === r.chosen && k !== r.correct ? ' <b>✘ Your answer</b>' : '') + (k === r.chosen && k === r.correct ? ' <b>(Your answer)</b>' : '') + '</span></div>').join('');
    return '<div class="rq"><div class="h"><span><b>Q' + r.i + '</b> · ' + r.sec + ' · ' + esc(r.topic) + '</span><span>' + pill + ' &nbsp; Time: ' + r.time + 's' + (r.marked ? ' · Marked' : '') + '</span></div>' +
      (q.ctx ? '<div class="qctx">' + esc(q.ctx) + '</div>' : '') + (q.img ? '<img class="qimg" src="' + q.img + '" alt="">' : '') + '<div class="qtxt">' + esc(q.q) + '</div>' + opts +
      '<div class="hint" style="margin-top:6px">Source: ' + esc(q.paper.sub) + ', original Q' + q.n + '. Answer key as given in the source paper.</div></div>';
  }

  /* ---------- history ---------- */
  function renderHistory() {
    const h = LS.get('ibps_hist', []);
    const rows = h.map((x) => '<tr><td>' + new Date(x.date).toLocaleString() + '</td><td>' + esc(x.title) + '<br><span class="hint">' + esc(x.sub) + '</span></td><td><b>' + x.score + '</b> / ' + x.max + '</td><td>' + x.acc + '%</td><td>' + fmt(x.used) + '</td><td><button class="btn sm" data-go="result" data-arg="' + x.id + '">Analysis</button> <button class="btn ghost sm" data-del="' + x.id + '">Delete</button></td></tr>').join('');
    $('#app').innerHTML = shell('<div class="wrap"><h2>My Performance</h2>' + (h.length ? '<div class="card" style="margin-bottom:18px"><div class="chart-t">Score Trend</div>' + trendChart(h) + '</div><div class="card scroll"><table class="t"><tr><th>Date</th><th>Test</th><th>Score</th><th>Accuracy</th><th>Time Used</th><th></th></tr>' + rows + '</table></div><p><button class="btn ghost sm" id="clrall">Clear all history</button></p>' : '<div class="card">No tests attempted yet. <button class="btn sm" data-go="home">Take a mock test</button></div>') + '</div>');
    document.querySelectorAll('[data-del]').forEach((b) => b.onclick = () => { if (confirm('Delete this attempt?')) { LS.set('ibps_hist', LS.get('ibps_hist', []).filter((x) => x.id !== b.dataset.del)); renderHistory(); } });
    const c = $('#clrall'); if (c) c.onclick = () => { if (confirm('Delete all attempts?')) { LS.set('ibps_hist', []); renderHistory(); } };
  }

  renderHome();
})();
