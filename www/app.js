/* VAgent 1.1 — WhatsApp-style chat shell. Part 1: state, storage, thread, rendering. */
(function () {
  const $ = s => document.querySelector(s);
  const N = window.VAgent || null;
  const DEF = { key: '', model: 'auto', lang: 'hi', tts: true, theme: 'light', contacts: [] };

  /* ---------- storage ---------- */
  function kvGet(k) {
    try { if (N && N.getPref) { const v = N.getPref(k); if (v) return v; } } catch (e) {}
    try { return localStorage.getItem(k); } catch (e) { return null; }
  }
  function kvSet(k, v) {
    try { if (N && N.setPref) N.setPref(k, v); } catch (e) {}
    try { localStorage.setItem(k, v); } catch (e) {}
  }
  function jget(k, d) { try { return JSON.parse(kvGet(k) || 'null') || d; } catch (e) { return d; } }

  let saveT = null;
  let S = Object.assign({}, DEF, jget('vagent.settings', {}));
  /* v1.2: old hardcoded model ids are retired by Google - move them to auto */
  if (S.model && /^gemini-2(\.|$)|^gemini-1|^gemini-pro/i.test(S.model)) S.model = 'auto';
  let chats = jget('vagent.chats', []);
  let curId = kvGet('vagent.cur') || '';
  if (!Array.isArray(chats)) chats = [];
  if (!chats.length) { const c = newChat(false); curId = c.id; }
  if (!chats.find(c => c.id === curId)) curId = chats[0].id;

  const saveSettings = () => kvSet('vagent.settings', JSON.stringify(S));
  function saveChats() {
    clearTimeout(saveT);
    saveT = setTimeout(() => kvSet('vagent.chats', JSON.stringify(chats)), 200);
  }
  const cur = () => chats.find(c => c.id === curId) || chats[0];

  function newChat(render) {
    const c = { id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), title: 'Naya chat', ts: Date.now(), messages: [] };
    chats.unshift(c);
    if (chats.length > 40) chats = chats.slice(0, 40);
    curId = c.id; kvSet('vagent.cur', curId);
    if (render !== false) { renderThread(); renderSugg(); }
    saveChats();
    return c;
  }

  /* ---------- helpers ---------- */
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function timeStr(ts) {
    const d = new Date(ts || Date.now());
    let h = d.getHours(), m = d.getMinutes(), ap = h < 12 ? 'am' : 'pm';
    h = h % 12; if (h === 0) h = 12;
    return h + ':' + (m < 10 ? '0' + m : m) + ' ' + ap;
  }
  const uid = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

  const ICO = {
    wa: '<path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 21l2.2-5.3A8.5 8.5 0 1 1 21 11.5z"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>',
    maps: '<path d="M3 11.2 20.5 3l-8.2 17.5-2.3-8.1-7-1.2z"/>',
    cart: '<path d="M3 4h2.2l2.3 11.2a2 2 0 0 0 2 1.6h8.6a2 2 0 0 0 2-1.6L21.6 7H6"/><circle cx="9.5" cy="20" r="1.3"/><circle cx="18" cy="20" r="1.3"/>',
    phone: '<path d="M6.5 3.5h3l1.5 4-2 1.4a12 12 0 0 0 6.1 6.1l1.4-2 4 1.5v3a2 2 0 0 1-2.2 2A17 17 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2z"/>',
    sms: '<path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1z"/><path d="M8 9.5h8M8 12.5h5"/>',
    clock: '<circle cx="12" cy="12.5" r="8"/><path d="M12 8v5l3 2"/><path d="M8.5 2.5h7"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/><path d="M12 18v3"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.6l1.1 2.3 2.5-.5.6 2.5 2.4.8-.9 2.4 1.7 1.9-1.7 1.9.9 2.4-2.4.8-.6 2.5-2.5-.5L12 21.4l-1.1-2.3-2.5.5-.6-2.5-2.4-.8.9-2.4L4.6 12l1.7-1.9-.9-2.4 2.4-.8.6-2.5 2.5.5L12 2.6z"/>',
    hist: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3.5 4.5V10H9"/><path d="M12 8.5v4l2.8 1.8"/>',
    spark: '<path d="M12 3.5 13.7 9l5.5 1.7-5.5 1.7L12 18l-1.7-5.6L4.8 10.7 10.3 9 12 3.5z"/>',
    send: '<path d="M21.5 2.5 10.8 13.2M21.5 2.5 15 21l-4.2-7.8L3 9l18.5-6.5z"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    check: '<path d="M4.5 12.5 9 17 19.5 6.5"/>',
    bolt: '<path d="M13 2.5 4.5 13.5H11l-1 8 9-11.5h-6.5l1-7.5z"/>',
    spk: '<path d="M11 5 6.5 9H3v6h3.5L11 19V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18 6a8.5 8.5 0 0 1 0 12"/>',
    img: '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="8.5" cy="10" r="1.5"/><path d="m4 17 5-5 4 4 3-3 4 4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2 12h2M20 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m16.5 16.5 4 4"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M6 15H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v1"/>',
    share: '<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M5 14v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5"/>',
    bell: '<path d="M18 9a6 6 0 1 0-12 0c0 6-2 7-2 7h16s-2-1-2-7z"/><path d="M10.5 20a2 2 0 0 0 3 0"/>'
  };
  function svg(name, size) {
    const s = size || 18;
    return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (ICO[name] || ICO.bolt) + '</svg>';
  }
  const TICK_ONE = '<svg width="16" height="11" viewBox="0 0 16 11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M1 6l3 3 6-7"/></svg>';
  const TICK_TWO = '<svg width="16" height="11" viewBox="0 0 16 11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M1 6l3 3 6-7"/><path d="M6.5 7.5l2 1.5 6-7"/></svg>';
  const TICK_CLOCK = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  function tickSVG(state) {
    const st = state || 'sent';
    if (st === 'failed') return '<span class="tick failed">!</span>';
    const body = st === 'sending' ? TICK_CLOCK : (st === 'read' ? TICK_TWO : TICK_ONE);
    return '<span class="tick' + (st === 'read' ? ' read' : '') + '">' + body + '</span>';
  }

  /* ---------- messages ---------- */
  function push(m) {
    const c = cur();
    m.id = m.id || uid();
    m.ts = m.ts || Date.now();
    c.messages.push(m);
    if (c.messages.length === 1 && m.who === 'me') { c.title = m.text.slice(0, 40); }
    if (c.messages.length === 1 && m.who === 'bot') { c.title = 'VAgent se baat'; }
    c.ts = Date.now();
    saveChats();
    appendDOM(m);
    return m;
  }
  function bubbleHTML(m) {
    const meta = '<div class="meta"><span>' + timeStr(m.ts) + '</span>' +
      (m.who === 'me' ? tickSVG(m.ticks) : '') + '</div>';
    return '<div class="b-row ' + m.who + '"><div class="bubble" data-mid="' + m.id + '"><div class="bc">' + m.html + '</div>' + meta + '</div></div>';
  }
  function appendDOM(m) {
    const t = $('#thread');
    const wrap = document.createElement('div');
    wrap.innerHTML = bubbleHTML(m);
    const el = wrap.firstChild;
    el.dataset.mid = m.id;
    el.classList.add('new');
    t.appendChild(el);
    t.scrollTop = t.scrollHeight;
  }
  function renderThread() {
    const t = $('#thread');
    const c = cur();
    t.innerHTML = '<div class="day">' + (c.messages.length ? 'Aaj' : 'Aaj') + '</div>';
    c.messages.forEach(m => {
      const wrap = document.createElement('div');
      wrap.innerHTML = bubbleHTML(m);
      t.appendChild(wrap.firstChild);
    });
    t.scrollTop = t.scrollHeight;
  }
  function markTick(m, state) {
    if (!m) return;
    m.ticks = state;
    const el = document.querySelector('.b-row[data-mid="' + m.id + '"] .tick');
    if (el) el.outerHTML = tickSVG(state);
    saveChats();
  }
  function markRead(m) { markTick(m, 'read'); }

  window.VG = { $: $, N: N, get S() { return S; }, saveSettings: saveSettings, chats: () => chats, cur: cur, newChat: newChat,
    push: push, renderThread: renderThread, markRead: markRead, markTick: markTick, svg: svg, esc: esc, timeStr: timeStr, uid: uid,
    kvGet: kvGet, kvSet: kvSet, jget: jget, saveChats: saveChats, setCur: id => { curId = id; kvSet('vagent.cur', id); } };
})();

/* ================= Part 2: rendering (screens, bubbles, suggestions) ================= */
(function () {
  const V = window.VG, $ = V.$, svg = V.svg, esc = V.esc;

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 2600);
  }
  function applyTheme() {
    document.body.dataset.theme = V.S.theme === 'dark' ? 'dark' : 'light';
    const m = document.querySelector('meta[name=theme-color]');
    if (m) m.setAttribute('content', V.S.theme === 'dark' ? '#1F2C33' : '#008069');
  }
  function show(name) {
    document.querySelectorAll('.screen').forEach(el => el.classList.toggle('on', el.id === 's-' + name));
    if (name === 'history') renderHistory();
    if (name === 'settings') renderSettings();
  }

  /* ---------- bubble builders ---------- */
  const LBL = { email: 'Email', whatsapp: 'WhatsApp', maps: 'Maps', shop: 'Shopping', call: 'Call', sms: 'SMS', reminder: 'Reminder' };
  const IC = { email: 'mail', whatsapp: 'wa', maps: 'maps', shop: 'cart', call: 'phone', sms: 'sms', reminder: 'bell' };
  function noteFor(a) {
    if (a === 'whatsapp') return 'WhatsApp khulega message likha hua — Send tum dabana.';
    if (a === 'email') return 'Gmail compose khulega — Send tum dabana.';
    if (a === 'shop') return 'Sirf search khulega. Payment main kabhi nahi karta.';
    if (a === 'call') return 'Dialer khulega, call tum dabate ho.';
    if (a === 'sms') return 'Messages app khulega, Send tum dabate ho.';
    if (a === 'reminder') return 'Alarm bajega — notification permission chahiye hogi.';
    if (a === 'maps') return 'Google Maps khulega, navigation start ho jayega.';
    return 'Ye action phone pe khulega.';
  }
  function rowsFor(it) {
    const p = it.params || {};
    if (it.action === 'email') return [['To', p.to], ['Subject', p.subject], ['Message', p.body]];
    if (it.action === 'whatsapp') return [['Contact', p.toLabel || p.to], ['Message', p.message]];
    if (it.action === 'maps') return [['Jagah', p.place]];
    if (it.action === 'shop') return [['Site', ((window.VGParse.sites || {})[p.site] || {}).name || p.site], ['Search', p.query]];
    if (it.action === 'call') return [['Number', p.toLabel || p.to]];
    if (it.action === 'sms') return [['Number', p.toLabel || p.to], ['Message', p.message]];
    if (it.action === 'reminder') return [['Kya', p.title], ['Kab', p.whenText]];
    return [];
  }
  function confirmHTML(it, id) {
    const rows = rowsFor(it).filter(r => r[1]).map(r =>
      '<div class="cf-row"><div class="k">' + esc(r[0]) + '</div><div class="v">' + esc(r[1]) + '</div></div>').join('');
    return '<div class="cf"><div class="cf-h"><span class="ic">' + svg(IC[it.action] || 'bolt', 16) + '</span>' +
      (it.action === 'reminder' ? 'Alarm set karun?' : 'Samajh gaya') + '</div>' + rows +
      '<div class="cf-note">' + esc((it.params && it.params.needPerm) ? 'Contacts permission chahiye — Allow dabao, phir Bhejo dabao.' : (it.note || noteFor(it.action))) + '</div>' +
      '<div class="cf-btns"><button class="pri" data-act="go" data-mid="' + id + '">' +
      (it.action === 'reminder' ? 'Alarm lagao' : 'Bhejo') + '</button>' +
      '<button data-act="edit" data-mid="' + id + '">Badlo</button></div></div>';
  }
  function resultHTML(it, state) {
    return '<div class="res-h"><span class="ic">' + svg(IC[it.action] || 'bolt', 16) + '</span>' + esc(LBL[it.action] || 'Action') + '</div>' +
      '<div class="res-s">' + esc(state) + '</div>';
  }
  function progressHTML(label, id) {
    return '<div class="res-h"><span class="ic">' + svg('spark', 16) + '</span>' + esc(label) + '</div>' +
      '<div class="dots" data-dots="' + id + '"><span></span><span></span><span></span></div>';
  }
  function reportHTML(rep, id) {
    const src = rep.sources && rep.sources.length
      ? '<div class="rep-s"><b>Sources</b><ol>' + rep.sources.map(s =>
          '<li><a href="' + esc(s.url) + '">' + esc(s.title) + '</a></li>').join('') + '</ol></div>'
      : '<div class="rep-s"><b>Sources</b><div class="rep-none">Google Search se koi source nahi mila — jawab model ke apne gyaan se hai, isliye ise verify kar lena.</div></div>';
    const det = (rep.detail || []).filter(Boolean);
    return '<div class="res-h"><span class="ic">' + svg('spark', 16) + '</span>Deep research</div>' +
      '<div class="rep-q">' + esc(rep.query || '') + '</div>' +
      '<div class="rep-a">' + esc(rep.answer || '') + '</div>' +
      (det.length ? '<div class="rep-d"><b>Detail</b><ul>' + det.map(d => '<li>' + esc(d) + '</li>').join('') + '</ul></div>' : '') +
      src +
      '<div class="rep-btns"><button class="btn small" data-act="copyrep" data-mid="' + id + '">Copy report</button>' +
      '<button class="btn small" data-act="share" data-mid="' + id + '">Share</button></div>';
  }
  function noKeyHTML() {
    return '<div class="res-s">Iske liye Gemini key chahiye. Free key milti hai — card nahi lagta.</div>' +
      '<div class="cf-btns"><button class="pri" data-act="settings">Settings kholo</button>' +
      '<button data-act="howkey">Kaise?</button></div>';
  }

  /* ---------- welcome / suggestions ---------- */
  function welcome() {
    const c = V.cur();
    if (c.messages.length) return;
    const h = new Date().getHours();
    const hi = h < 5 ? 'Abhi jaag rahe ho Bhai 🌙' : h < 12 ? 'Namaste Bhai 🙏' : h < 17 ? 'Namaste Bhai 👋' : 'Shaam ki baat, Bhai 🌆';
    V.push({ who: 'bot', text: hi + ' Main VAgent hoon.', html: '<p>' + hi + ' Main VAgent hoon.</p><p>Kaam bolo — WhatsApp, email, maps, shopping, call, alarm. Ya kuch bhi poocho, main jawab dunga. Research bhi kar sakta hoon.</p>' });
  }
  function renderSugg() {
    const ex = (window.VGParse.examples || []);
    const picks = [ex[0], ex[1], ex[2], ex[3], { ico: 'spark', label: 'Deep research', text: 'research karo ' }];
    $('#sugg').innerHTML = picks.filter(Boolean).map((e, i) =>
      '<button class="chip" data-sugg="' + i + '">' + svg(e.ico || 'bolt', 14) + esc(e.label) + '</button>').join('') +
      '<button class="chip" data-act="newchat">' + svg('plus', 14) + 'Naya chat</button>';
    $('#sugg')._picks = picks;
  }

  /* ---------- settings ---------- */
  function renderSettings() {
    $('#keyInput').value = V.S.key || '';
    $('#modelInput').value = V.S.model === 'auto' ? 'auto' : (V.S.model || 'gemini-4-hydrogen');
    const li = $('#limitInfo');
    if (li) li.innerHTML = 'Free tier: har model pe lagbhag 10-15 request/minute aur din me ~250-1500. Ek model ki limit khatam ho to app khud dusra model try karta hai, phir khud wait karke dobara try karta hai — tumhe dobara likhna nahi padta.<br>Abhi ka model: <b>' +
      esc(V.S.fastModel || (V.S.model === 'auto' ? 'auto (pehli baar chuna jayega)' : V.S.model)) + '</b>';
    const p = $('#keyState');
    p.textContent = V.S.key ? 'On' : 'Off';
    p.classList.toggle('on', !!V.S.key);
    document.querySelectorAll('#themeSeg button').forEach(b => b.classList.toggle('on', b.dataset.theme === V.S.theme));
    document.querySelectorAll('#langSeg button').forEach(b => b.classList.toggle('on', b.dataset.lang === V.S.lang));
    $('#contactList').innerHTML = (V.S.contacts || []).length
      ? V.S.contacts.map((c, i) => '<div class="contact"><span class="cn">' + esc(c.name) + '</span><span class="cp">' + esc(c.phone) + '</span><button data-act="delcontact" data-i="' + i + '">✕</button></div>').join('')
      : '<p class="muted" style="margin:0">Abhi koi contact nahi. "Phone se chuno" dabao, ya seedha number bol do.</p>';
  }

  /* ---------- history (chats) ---------- */
  let hq = '';
  function renderHistory() {
    const list = $('#historyList');
    const q = hq.trim().toLowerCase();
    const rows = V.chats().filter(c => !q || (c.title || '').toLowerCase().includes(q) ||
      (c.messages || []).some(m => (m.text || '').toLowerCase().includes(q)));
    list.innerHTML = '<div class="hsearch">' + svg('search', 16) +
      '<input id="hq" placeholder="Chats aur messages me dhundo" value="' + esc(hq) + '"></div>' +
      '<button class="btn primary wide" data-act="newchat">' + svg('plus', 15) + ' Naya chat</button>' +
      (rows.length ? rows.map(c => {
        const d = new Date(c.ts || Date.now());
        const n = (c.messages || []).length;
        return '<div class="hitem" data-open="' + c.id + '"><div class="ht"><span>' + n + ' message</span><span>' +
          d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) + '</span></div>' +
          '<div class="hb">' + esc(c.title || 'Chat') + '</div></div>';
      }).join('') : '<p class="muted">Koi chat nahi mila.</p>');
  }

  function renderAbilities() {
    const ab = (window.VGParse.abilities || []);
    $('#abilityGrid').innerHTML = ab.map(a =>
      '<div class="acard"><i>' + svg(a.ico, 20) + '</i><b>' + esc(a.title) + '</b><span>' + esc(a.ex) + '</span></div>').join('');
  }

  window.VGUI = { toast: toast, applyTheme: applyTheme, show: show, confirmHTML: confirmHTML, resultHTML: resultHTML,
    progressHTML: progressHTML, reportHTML: reportHTML, noKeyHTML: noKeyHTML, noteFor: noteFor, LBL: LBL, IC: IC,
    welcome: welcome, renderSugg: renderSugg, renderSettings: renderSettings, renderHistory: renderHistory,
    renderAbilities: renderAbilities, setHQ: v => { hq = v; } };
})();

/* ================= Part 3: engine (submit, confirm, execute) ================= */
(function () {
  const V = window.VG, G = window.VGUI, $ = V.$, esc = V.esc;
  let pending = null, lastIntent = null, lastRaw = '', lastMe = null;

  function updateMsg(m, html, text) {
    m.html = html;
    if (text != null) m.text = text;
    const bc = document.querySelector('.bubble[data-mid="' + m.id + '"] .bc');
    if (bc) bc.innerHTML = html;
    const t = $('#thread'); t.scrollTop = t.scrollHeight;
    V.saveChats();
  }
  function speaker() { /* spoken replies removed in v1.3 - he asked for text only */ }

  function resolveContact(name, cb) {
    if (!name) return cb('', 'empty');
    const digits = String(name).replace(/[^\d]/g, '');
    if (digits.length >= 7) return cb(digits, 'number');
    const c = (V.S.contacts || []).find(x => x.name.toLowerCase() === String(name).toLowerCase().trim());
    if (c) return cb(c.phone, 'saved');
    if (V.N && V.N.findContact) {
      try {
        const num = V.N.findContact(String(name));
        if (num === 'perm') return cb('', 'perm');
        if (num) return cb(num, 'phone');
      } catch (e) {}
    }
    cb('', 'notfound');
  }

  function exec(it, meMsg, cb) {
    const p = it.params || {};
    const ok = state => {
      V.push({ who: 'bot', text: state, html: G.resultHTML(it, state) });
      if (meMsg) V.markRead(meMsg);
      G.toast(state);
      if (cb) cb(true);
    };
    const fail = (html, text, pend) => {
      V.push({ who: 'bot', text: text, html: html });
      if (pend) pending = pend;
      if (cb) cb(false);
    };
    const noNumber = (status) => {
      const again = Object.assign({}, it, { params: Object.assign({}, p), missing: ['contact'] });
      if (status === 'perm') {
        return fail('<p>Contacts permission chahiye. <b>Allow</b> dabao — phir isi card pe <b>Bhejo</b> dabao.</p>', 'contacts permission', again);
      }
      return fail('<p>Number nahi mila. Contact ka 10 digit number bolo — main isi kaam me daal dunga.</p>', 'number nahi mila', again);
    };
    try {
      if (it.action === 'whatsapp') {
        resolveContact(p.to, (num, status) => {
          if (!num) return noNumber(status);
          V.N ? V.N.whatsapp(num, p.message || '') : G.toast('Preview: WhatsApp khulta');
          ok('WhatsApp khol diya — message likha hua hai, Send dabao');
        });
        return;
      }
      if (it.action === 'email') {
        V.N ? V.N.email(p.to || '', p.subject || '', p.body || '') : G.toast('Preview: Gmail khulta');
        return ok('Gmail compose khol diya — Send tum dabana');
      }
      if (it.action === 'maps') {
        V.N ? V.N.maps(p.place || '') : G.toast('Preview: Maps khulta');
        return ok('Maps khol diya — ' + (p.place || '') + ' ka navigation start');
      }
      if (it.action === 'shop') {
        const site = (window.VGParse.sites || {})[p.site] || window.VGParse.sites.amazon;
        V.N ? V.N.openUrl(site.url(p.query || '')) : G.toast('Preview: ' + site.name);
        return ok(site.name + ' khol diya — "' + (p.query || '') + '" search ready');
      }
      if (it.action === 'call') {
        resolveContact(p.to, (num, status) => {
          if (!num) return noNumber(status);
          V.N ? V.N.dial(num) : G.toast('Preview: dialer');
          ok('Dialer khol diya');
        });
        return;
      }
      if (it.action === 'sms') {
        resolveContact(p.to, (num, status) => {
          if (!num) return noNumber(status);
          V.N ? V.N.sms(num, p.message || '') : G.toast('Preview: Messages');
          ok('Messages khol diya — Send tum dabana');
        });
        return;
      }
      if (it.action === 'reminder') {
        const ms = p.whenMs || (p.whenISO ? new Date(p.whenISO).getTime() : 0);
        if (!ms) { fail('<p>Time samajh nahi aaya — jaise "shaam 6 baje" ya "30 minute baad".</p>', 'time'); return; }
        let st = 'Alarm lag gaya';
        if (V.N && V.N.setAlarm) {
          const r = V.N.setAlarm(p.title || 'Reminder', ms, !!p.repeat);
          if (r === 'asking') st = 'Alarm ke liye permission maang raha hoon — Allow dabao, phir alarm bajega';
          else if (r === 'no_perm') st = 'Notification permission nahi mili — phone ki Settings me VAgent ko notification allow karo';
        } else G.toast('Preview: alarm');
        return ok(st + (p.whenText ? ' — ' + p.whenText : ''));
      }
      ok('Ho gaya');
    } catch (e) {
      fail('<p>Ye action nahi ho paya: ' + esc(e.message || e) + '</p>', 'action fail');
    }
  }

  function askMissing(it, key) {
    const m = it.missing[0];
    pending = it;
    const q = { contact: 'Kisko bhejna hai? Naam ya 10 digit number bolo.', message: 'Kya message bhejna hai?',
      'email address': 'Email address kya hai?', number: 'Number bolo (10 digit).',
      'jagah ka naam': 'Kahan jaana hai? Jagah ka naam bolo.', 'kya dhundhna hai': 'Kya dhundhna hai?',
      time: 'Kab yaad dilau? Jaise "shaam 6 baje" ya "30 minute baad".' }[m] || (m + ' batao.');
    V.push({ who: 'bot', text: q, html: '<p>' + esc(q) + '</p>' });
  }

  function sendFx() {
    const b = $('#btn-send');
    if (!b) return;
    b.classList.remove('sending');
    void b.offsetWidth;
    b.classList.add('sending');
    setTimeout(() => b.classList.remove('sending'), 460);
  }

  async function submit(raw) {
    const text = String(raw || '').trim();
    if (!text) return;
    sendFx();
    lastRaw = text;
    const me = V.push({ who: 'me', text: text, html: '<p>' + esc(text) + '</p>', ticks: 'sending' });
    lastMe = me;
    $('#input').value = '';
    $('#thread').scrollTop = $('#thread').scrollHeight;
    /* let the bubble paint before any network work starts (with a timer fallback) */
    await new Promise(r => {
      let done = false;
      const go = () => { if (done) return; done = true; r(); };
      try { requestAnimationFrame(() => setTimeout(go, 0)); } catch (e) {}
      setTimeout(go, 120);
    });

    if (pending) {
      const it = pending; pending = null;
      const m = it.missing[0];
      if (it.action === 'whatsapp' && m === 'contact') it.params.to = text.replace(/\s*ko\b.*$/i, '').trim();
      else if (it.action === 'whatsapp' && m === 'message') it.params.message = text;
      else if (it.action === 'email' && m === 'email address') it.params.to = text;
      else if (it.action === 'email' && m === 'message') it.params.body = text;
      else if (it.action === 'reminder' && m === 'time') {
        const w = window.VGParse.parse('remind me ' + text, {});
        it.params.whenMs = w.params.whenMs; it.params.whenText = w.params.whenText;
      } else if (it.action === 'call' || it.action === 'sms') it.params.to = text;
      else if (it.action === 'maps') it.params.place = text;
      else if (it.action === 'shop') it.params.query = text;
      it.missing = missingOf(it);
      if (it.missing.length) return askMissing(it);
      return askConfirm(it, me);
    }
    if (window.VGEngine && VGEngine.route) return VGEngine.route(text, me);
  }

  function missingOf(it) {
    const p = it.params || {}, miss = [];
    if (it.action === 'whatsapp') { if (!p.to) miss.push('contact'); if (!p.message) miss.push('message'); }
    if (it.action === 'email') { if (!p.to) miss.push('email address'); if (!p.body) miss.push('message'); }
    if (it.action === 'call' || it.action === 'sms') { if (!p.to) miss.push('number'); }
    if (it.action === 'maps') { if (!p.place) miss.push('jagah ka naam'); }
    if (it.action === 'shop') { if (!p.query) miss.push('kya dhundhna hai'); }
    if (it.action === 'reminder') { if (!p.whenMs && !p.whenISO) miss.push('time'); if (!p.title) p.title = 'Reminder'; }
    return miss;
  }

  function askConfirm(it, me) {
    it.missing = missingOf(it);
    if (it.missing.length) return askMissing(it);
    it.note = it.note || G.noteFor(it.action);
    const needsNum = it.action === 'whatsapp' || it.action === 'call' || it.action === 'sms';
    const show = () => {
      lastIntent = it;
      const id = V.uid();
      V.push({ id: id, who: 'bot', text: it.say || 'Samajh gaya', html: G.confirmHTML(it, id), intent: it, meId: me ? me.id : '' });
    };
    if (needsNum && it.params.to && !/\d{6,}/.test(String(it.params.to))) {
      resolveContact(it.params.to, (num, status) => {
        if (num) it.params.toLabel = String(it.params.to) + ' · ' + num;
        else if (status === 'perm') it.params.needPerm = true;
        show();
      });
      return;
    }
    show();
  }

  function go(id) {
    const m = V.cur().messages.find(x => x.id === id);
    if (!m || !m.intent) return;
    const bc = document.querySelector('.bubble[data-mid="' + id + '"] .cf-btns');
    const meMsg = V.cur().messages.find(x => x.id === m.meId) || lastMe;
    exec(m.intent, meMsg, ok => {
      if (bc) bc.innerHTML = ok ? '<div class="cf-done">Bhej diya ✓</div>' : '<div class="cf-done">Nahi hua — neeche dekho</div>';
    });
  }

  function edit(id) {
    const m = V.cur().messages.find(x => x.id === id);
    if (m) m.html = m.html.replace(/<div class="cf-btns">[\s\S]*?<\/div><\/div>$/, '<div class="cf-done">Badal rahe hain — naya message likho</div></div>');
    const bc = document.querySelector('.bubble[data-mid="' + id + '"] .cf-btns');
    if (bc) bc.innerHTML = '<div class="cf-done">Badal rahe hain — naya message likho</div>';
    $('#input').value = lastRaw; $('#input').focus();
  }

  window.VGEngine = { submit: submit, askConfirm: askConfirm, exec: exec, go: go, edit: edit,
    missingOf: missingOf, askMissing: askMissing, updateMsg: updateMsg, speaker: speaker,
    getPending: () => pending, setPending: v => { pending = v; }, getLastRaw: () => lastRaw };
})();

/* ================= Part 4: routing (chat / research / action), events ================= */
(function () {
  const V = window.VG, G = window.VGUI, E = window.VGEngine, $ = V.$, esc = V.esc;

  function setTyping(on) {
    const el = document.querySelector('#waStatus');
    if (!el) return;
    el.textContent = on ? 'typing…' : 'online';
    el.classList.toggle('typing', !!on);
  }

  function thinking(label) {
    setTyping(true);
    const id = V.uid();
    const m = V.push({ id: id, who: 'bot', text: '…', html: G.progressHTML(label || 'Soch raha hoon', id) });
    return m;
  }

  async function runResearch(query, m) {
    E.updateMsg(m, G.progressHTML('Google Search se dhoondh raha hoon…', m.id), 'research');
    try {
      const rep = await window.VGAI.research(query, { model: V.S.model, key: V.S.key }, stage => {
        E.updateMsg(m, G.progressHTML(stage === 'search' ? 'Google Search se dhoondh raha hoon…' : 'Report likh raha hoon…', m.id));
      });
      rep.query = query;
      try { const used = window.VGAI.model && window.VGAI.model(); if (used && used !== V.S.model && V.S.model !== 'auto') { V.S.model = used; V.saveSettings(); } } catch (e) {}
      setTyping(false);
      E.updateMsg(m, G.reportHTML(rep, m.id), (rep.answer || '') + '\n\n' + (rep.detail || []).join('\n'));
    } catch (err) {
      setTyping(false);
      E.updateMsg(m, '<p>' + esc(err.message || String(err)) + '</p>' + (V.S.key ? '' : G.noKeyHTML()), 'error');
    }
  }

  function dtAnswer(text) {
    const t = String(text).toLowerCase();
    const asksDate = /\b(date|din|tarikh|taareekh|day|aaj ka|today)\b/.test(t);
    const asksTime = /\b(time|samay|baje|clock|kitne baje)\b/.test(t);
    if (!asksDate && !asksTime) return '';
    if (/\b(remind|reminder|yaad|alarm|call|whatsapp|email|sms|meeting|calendar|set|bhej|search|kharid|navigate)\b/.test(t)) return '';
    if (t.length > 60) return '';
    const d = new Date();
    const dateStr = d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const timeStr = d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    let tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
    if (asksDate && asksTime) return 'Aaj ' + dateStr + ' hai, aur abhi ' + timeStr + (tz ? ' (' + tz + ')' : '') + ' baje hain.';
    if (asksDate) return 'Aaj ' + dateStr + ' hai. Abhi ' + timeStr + (tz ? ' (' + tz + ')' : '') + '.';
    return 'Abhi ' + timeStr + (tz ? ' (' + tz + ')' : '') + ' baje hain.';
  }

  E.route = async function (text, me) {
    const settle = st => { if (me) V.markTick(me, st); };

    /* date / time answered on the phone, instantly, no model call */
    const dt = dtAnswer(text);
    if (dt) {
      settle('sent');
      return V.push({ who: 'bot', text: dt, html: '<p>' + esc(dt) + '</p>' });
    }

    /* 0) research first - "research karo ..." must never be read as a shopping search */
    const wantsResearch = /^\s*(deep\s*research|research|khoj karo)/i.test(text) || /\bresearch\b|\bdeep research\b/i.test(text);
    if (wantsResearch && V.S.key) {
      settle('sent');
      const q = text.replace(/^\s*(deep\s*research|research karo|research|khoj karo)\s*[:\-]?/i, '').trim() || text;
      const mm = thinking('Deep research — isme 10-20 second lag sakte hain…');
      return runResearch(q, mm);
    }

    /* 1) fixed commands answer instantly - no model call at all */
    const local = window.VGParse.parse(text);
    const looksLikeQuestion = /\?|\bkya\b|\bkaise\b|\bkyun\b|\bkyu\b|\bkab\b|\bkahan\b|\bkaun\b|\bkon\b|\bbatao\b|\bmatlab\b|\bdifference\b|\bexplain\b|\bwhat\b|\bwhy\b|\bhow\b/i.test(text);
    if (local && local.action !== 'none' && !looksLikeQuestion) {
      settle('sent');
      local.note = local.note || G.noteFor(local.action);
      return E.askConfirm(local, me);
    }
    if (!V.S.key) {
      settle('sent');
      const hint = local && local.action === 'none' && local.say ? '<p>' + esc(local.say) + '</p>' : '';
      return V.push({ who: 'bot', text: hint ? 'Thoda clear bolo' : 'Iske liye Gemini key chahiye', html: hint + G.noKeyHTML() });
    }
    /* 2) streaming reply: typing line first, words as they arrive */
    const m = thinking('…');
    setTyping(true);

    const streamOnce = async () => {
      let acc = '', mode = 'unknown', paintAt = 0, pendingPaint = false;
      const paint = () => { if (mode === 'text') E.updateMsg(m, '<p>' + esc(acc) + '</p>', acc); };
      const onDelta = (chunk, all) => {
        acc = all;
        if (mode === 'unknown' && acc.replace(/\s/g, '').length >= 4) {
          mode = /^ACTION\s*:/i.test(acc.trim()) ? 'action' : 'text';
          if (mode === 'action') E.updateMsg(m, G.progressHTML('Samajh raha hoon…', m.id));
        }
        if (mode === 'text') {
          const now = Date.now();
          if (now - paintAt > 70) { paintAt = now; paint(); }
          else if (!pendingPaint) {
            pendingPaint = true;
            setTimeout(() => { pendingPaint = false; paintAt = Date.now(); paint(); }, 80);
          }
        }
      };
      const full = await window.VGAI.streamChat(V.S.key, V.S.model, text,
        { contacts: V.S.contacts, savedModel: V.S.fastModel, models: V.S.models }, onDelta);
      return { full: full, acc: acc };
    };

    let res = null, err = null, retried = false;
    try {
      res = await streamOnce();
    } catch (e) {
      err = e;
      if (e && e.retryMs && !retried) {
        retried = true;
        const secs = Math.max(1, Math.round(e.retryMs / 1000));
        E.updateMsg(m, '<p>⏳ Free limit lag gayi — ' + secs + ' second me khud jawab aa jayega. Dobara likhna nahi padega.</p>', 'waiting');
        await new Promise(r => setTimeout(r, e.retryMs + 700));
        try { res = await streamOnce(); err = null; } catch (e2) { err = e2; }
      }
    }
    if (!res) {
      setTyping(false);
      settle('failed');
      const secs2 = (err && err.retryMs) ? Math.max(1, Math.round(err.retryMs / 1000)) : 60;
      const msg = (err && (err.allLimited || err.code === 429))
        ? 'Free limit lag gayi Bhai — ' + secs2 + ' second baad khud try karo. Ya Settings me nayi free key daal do.'
        : ((err && (err.message || String(err))) || 'Jawab nahi aaya.');
      return E.updateMsg(m, '<p>' + esc(msg) + '</p>', 'error');
    }
    setTyping(false);
    const full = res.full;
    let acc = res.acc;
    try {
      const used = window.VGAI.model && window.VGAI.model();
      if (used) {
        if (V.S.model === 'auto') { if (V.S.fastModel !== used) { V.S.fastModel = used; V.saveSettings(); } }
        else if (used !== V.S.model) { V.S.model = used; V.saveSettings(); }
      }
      if (!V.S.models || !V.S.models.length) {
        const l = window.VGAI.modelsSync && window.VGAI.modelsSync();
        if (l && l.length) { V.S.models = l.slice(0, 8); V.saveSettings(); }
      }
    } catch (e) {}
      const raw = String(full || acc || '').trim();

      if (/^ACTION\s*:/i.test(raw)) {
        const json = raw.replace(/^ACTION\s*:/i, '').trim().replace(/^```(json)?/i, '').replace(/```$/, '');
        let obj = null;
        try { obj = JSON.parse(json); } catch (e) {
          window.__vgLastRaw = json.slice(0, 400);
        }
        if (!obj && /^ACTION/i.test(raw)) {
          settle('sent');
          return E.updateMsg(m, '<p>Jawab aaya par padha nahi ja raha. Pehli line: ' + esc(json.split('\n')[0].slice(0, 160)) + '</p>', 'parse error');
        }
        if (obj && obj.action) {
          settle('sent');
          obj.params = obj.params || {};
          obj.missing = obj.missing || [];
          if (obj.action === 'reminder' && obj.params.whenISO) {
            const ms = new Date(obj.params.whenISO).getTime();
            if (!isNaN(ms)) {
              obj.params.whenMs = ms;
              obj.params.whenText = new Date(ms).toLocaleString('en-IN', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
            }
          }
          if (obj.action === 'shop') obj.params.site = (obj.params.site || 'amazon').toLowerCase();
          if (obj.action === 'research') {
            const mm2 = thinking('Deep research — isme 10-20 second lag sakte hain…');
            return runResearch(obj.query || text, mm2);
          }
          obj.note = G.noteFor(obj.action);
          obj.missing = obj.missing.length ? obj.missing : E.missingOf(obj);
          if (obj.missing.length) {
            E.updateMsg(m, '<p>' + esc(obj.reply || 'Ek cheez chahiye') + '</p>', obj.reply);
            E.setPending(obj);
            return;
          }
          m.intent = obj; m.meId = me ? me.id : '';
          m.text = obj.reply || 'Samajh gaya';
          return E.updateMsg(m, G.confirmHTML(obj, m.id));
        }
      }

    const reply = raw || 'Samajh nahi aaya, phir bolo?';
    settle('sent');
    E.updateMsg(m, '<p>' + esc(reply) + '</p>', reply);
  };

  function sendImage(dataUrl, caption) {
    const me = V.push({ who: 'me', text: caption || '[photo]', html: '<p><img class="ph" src="' + dataUrl + '" alt="photo"></p>' + (caption ? '<p>' + esc(caption) + '</p>' : '') });
    if (!V.S.key) return V.push({ who: 'bot', text: 'Photo dekhne ke liye key chahiye', html: G.noKeyHTML() });
    const m = thinking('Photo dekh raha hoon…');
    window.VGAI.askImage(dataUrl, caption || 'Is photo me kya hai? Hinglish me batao.', { model: V.S.model, key: V.S.key })
      .then(txt => { E.updateMsg(m, '<p>' + esc(txt) + '</p>', txt); V.markRead(me); })
      .catch(err => E.updateMsg(m, '<p>' + esc(err.message || String(err)) + '</p>', 'error'));
  }

  /* ---------- long-press sheet ---------- */
  function sheet(text, msgId) {
    const old = document.querySelector('.sheetwrap'); if (old) old.remove();
    const w = document.createElement('div');
    w.className = 'sheetwrap';
    w.innerHTML = '<div class="scrim"></div><div class="sheet"><div class="sh-t">' + esc((text || '').slice(0, 90)) + '</div>' +
      '<button data-sheet="copy">' + V.svg('copy', 17) + 'Copy</button>' +
      '<button data-sheet="share">' + V.svg('share', 17) + 'Share</button>' +

      '<button data-sheet="close">Band karo</button></div>';
    document.body.appendChild(w);
    w.addEventListener('click', ev => {
      const b = ev.target.closest('[data-sheet]'); if (!b) return;
      const a = b.dataset.sheet;
      if (a === 'copy') { V.N && V.N.copyText ? V.N.copyText(text) : G.toast('Copy nahi hua'); }
      if (a === 'share') { V.N && V.N.shareText ? V.N.shareText(text) : G.toast('Share nahi hua'); }
      w.remove();
    });
    w.querySelector('.scrim').addEventListener('click', () => w.remove());
  }

  function openChat(id) {
    V.setCur(id);
    V.renderThread();
    G.show('home');
  }

  function init() {
    G.applyTheme();
    G.renderAbilities();
    G.renderSugg();
    G.welcome();
    V.renderThread();

    $('#btn-theme').innerHTML = V.svg(V.S.theme === 'dark' ? 'sun' : 'moon', 20);
    $('#btn-theme').onclick = () => {
      V.S.theme = V.S.theme === 'dark' ? 'light' : 'dark'; V.saveSettings(); G.applyTheme();
      $('#btn-theme').innerHTML = V.svg(V.S.theme === 'dark' ? 'sun' : 'moon', 20);
      if ($('#s-settings').classList.contains('on')) G.renderSettings();
    };
    $('#btn-history').innerHTML = V.svg('hist', 20);
    $('#btn-settings').innerHTML = V.svg('gear', 20);
    $('#btn-mic').innerHTML = V.svg('mic', 21);
    $('#btn-send').innerHTML = V.svg('send', 21);
    document.querySelectorAll('[data-back]').forEach(b => {
      b.innerHTML = V.svg('back', 22);
      b.onclick = () => { G.show('home'); V.renderThread(); };
    });
    $('#btn-history').onclick = () => G.show('history');
    $('#btn-settings').onclick = () => G.show('settings');

    $('#btn-send').onclick = () => E.submit($('#input').value);
    $('#input').addEventListener('keydown', e => { if (e.key === 'Enter') E.submit($('#input').value); });
    $('#btn-mic').onclick = () => {
      if (!(V.N && V.N.startVoice)) return G.toast('Mic sirf phone pe chalta hai');
      G.toast('Sun raha hoon…');
      const mic = $('#btn-mic');
      mic.classList.add('listening');
      setTimeout(() => mic.classList.remove('listening'), 12000);
      V.N.startVoice();
    };
    const bi = $('#btn-img');
    if (bi) { bi.innerHTML = V.svg('img', 21); bi.onclick = () => { if (V.N && V.N.pickImage) V.N.pickImage(); else G.toast('Photo sirf phone pe'); }; }

    window.__vgVoice = t => {
      const mic = $('#btn-mic'); if (mic) mic.classList.remove('listening');
      if (t) E.submit(t); else G.toast('Kuch sunai nahi diya');
    };
    window.__vgContact = (name, phone) => {
      if (!name || !phone) return;
      V.S.contacts = V.S.contacts || [];
      V.S.contacts.push({ name: name, phone: phone.replace(/\D/g, '') });
      V.saveSettings(); G.renderSettings(); G.toast(name + ' contact me jud gaya');
    };
    window.__vgImage = (dataUrl) => sendImage(dataUrl, '');
    window.__vgPerms = (which) => {
      if (which === 'contacts_denied') { G.toast('Contacts permission nahi mili — number bolo'); return; }
      const p = E.getPending && E.getPending();
      if (p && p.missing && p.missing[0] === 'contact') {
        E.setPending(null);
        E.askConfirm(p, null);
        G.toast('Permission mil gayi — ab Bhejo dabao');
      }
    };

    document.addEventListener('click', ev => {
      const t = ev.target;
      const s = t.closest('[data-sugg]');
      if (s) {
        const picks = $('#sugg')._picks || [];
        const ex = picks[+s.dataset.sugg];
        if (ex) { $('#input').value = ex.text; $('#input').focus(); }
        return;
      }
      const o = t.closest('[data-open]');
      if (o) return openChat(o.dataset.open);
      const b = t.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act, id = b.dataset.mid;
      if (a === 'go') return E.go(id);
      if (a === 'edit') return E.edit(id);
      if (a === 'settings') return G.show('settings');
      if (a === 'howkey') return G.toast('aistudio.google.com/apikey kholo, Google se sign in, "Create API key" dabao, key copy karke Settings me paste karo.');
      if (a === 'newchat') { V.newChat(); G.welcome(); V.renderThread(); G.show('home'); G.renderSugg(); return; }
      if (a === 'delcontact') { V.S.contacts.splice(+b.dataset.i, 1); V.saveSettings(); G.renderSettings(); return; }
      if (a === 'share') { const m = V.cur().messages.find(x => x.id === id); if (m) { V.N && V.N.shareText ? V.N.shareText(m.text || '') : G.toast('Share nahi hua'); } return; }
      if (a === 'copyrep') {
        const m = V.cur().messages.find(x => x.id === id);
        if (m) { V.N && V.N.copyText ? V.N.copyText(m.text || '') : G.toast('Copy nahi hua'); G.toast('Report copy ho gayi'); }
        return;
      }
    });

    document.addEventListener('input', ev => {
      if (ev.target.id === 'hq') { G.setHQ(ev.target.value); G.renderHistory(); const el = $('#hq'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
    });

    /* long press for copy / share / suno */
    let lp = null, moved = false;
    document.addEventListener('touchstart', ev => {
      const b = ev.target.closest('.bubble'); if (!b) return;
      moved = false;
      lp = setTimeout(() => {
        const m = V.cur().messages.find(x => x.id === b.dataset.mid);
        if (m) sheet(m.text || b.innerText, m.id);
      }, 550);
    }, { passive: true });
    document.addEventListener('touchmove', () => { moved = true; clearTimeout(lp); }, { passive: true });
    document.addEventListener('touchend', () => clearTimeout(lp));
    document.addEventListener('mousedown', ev => {
      const b = ev.target.closest('.bubble'); if (!b) return;
      lp = setTimeout(() => {
        const m = V.cur().messages.find(x => x.id === b.dataset.mid);
        if (m) sheet(m.text || b.innerText, m.id);
      }, 550);
    });
    document.addEventListener('mouseup', () => clearTimeout(lp));

    /* settings controls */
    $('#keySave').onclick = () => {
      V.S.key = $('#keyInput').value.trim(); V.S.model = $('#modelInput').value.trim() || 'gemini-2.5-flash';
      V.saveSettings(); G.renderSettings(); G.toast(V.S.key ? 'Key save ho gayi — AI brain on' : 'Key khaali hai');
    };
    $('#keyClear').onclick = () => { V.S.key = ''; V.saveSettings(); G.renderSettings(); G.toast('Key hata di'); };
    $('#modelInput').onchange = () => { V.S.model = $('#modelInput').value.trim() || 'gemini-2.5-flash'; V.saveSettings(); };
    $('#keyHelp').onclick = e => { e.preventDefault(); if (V.N && V.N.openUrl) V.N.openUrl('https://aistudio.google.com/apikey'); };
    const tb = $('#testAi');
    if (tb) tb.onclick = async () => {
      const out = $('#testOut');
      out.style.display = 'block';
      out.textContent = 'Test chal raha hai…';
      try {
        const r = await window.VGAI.testConnection(V.S.key);
        out.textContent = r.text + '\n\n(ye screenshot bhej do)';
      } catch (e) {
        out.textContent = 'Test fail: ' + (e.message || e);
      }
    };
    const am = $('#autoModel');
    if (am) am.onclick = () => {
      V.S.model = 'auto'; V.saveSettings(); G.renderSettings();
      G.toast('Auto model — app khud chalne wala model chunega');
    };
    $('#themeSeg').onclick = e => {
      const b = e.target.closest('[data-theme]'); if (!b) return;
      V.S.theme = b.dataset.theme; V.saveSettings(); G.applyTheme(); G.renderSettings();
      $('#btn-theme').innerHTML = V.svg(V.S.theme === 'dark' ? 'sun' : 'moon', 20);
    };
    $('#langSeg').onclick = e => {
      const b = e.target.closest('[data-lang]'); if (!b) return;
      V.S.lang = b.dataset.lang; V.saveSettings(); G.renderSettings();
    };
    const pb = $('#permBtn');
    if (pb) pb.onclick = () => { if (V.N && V.N.requestPerms) { V.N.requestPerms(); G.toast('Allow dabao — bas ek baar'); } else G.toast('Permissions sirf phone pe'); };
    $('#addContact').onclick = () => {
      if (V.N && V.N.pickContact) return V.N.pickContact();
      const name = prompt('Naam?'); if (!name) return;
      const phone = prompt('Number?'); if (!phone) return;
      V.S.contacts.push({ name: name.trim(), phone: phone.replace(/\D/g, '') }); V.saveSettings(); G.renderSettings();
    };
  }

  try {
    const h = (location.hash || '').replace('#', '');
    if (h && document.getElementById('s-' + h)) setTimeout(() => G.show(h), 0);
  } catch (e) {}
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
