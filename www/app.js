/* VAgent — app shell, native bridge, confirm flow, AI brain */
(function () {
  const $ = s => document.querySelector(s);
  const N = window.VAgent || null;
  const DEF = { key: '', model: 'gemini-2.5-flash', lang: 'hi', tts: true, contacts: [] };
  let S = load();
  let pending = null;      // intent waiting for a missing detail
  let lastRaw = '';        // last command text, for the Badlo flow
  let screen = 'home';
  let history = loadHistory();

  /* storage: native SharedPreferences when on Android, localStorage otherwise */
  function kvGet(k) {
    try { if (N && N.getPref) { const v = N.getPref(k); if (v) return v; } } catch (e) {}
    try { return localStorage.getItem(k); } catch (e) { return null; }
  }
  function kvSet(k, v) {
    try { if (N && N.setPref) N.setPref(k, v); } catch (e) {}
    try { localStorage.setItem(k, v); } catch (e) {}
  }
  function load() {
    try { return Object.assign({}, DEF, JSON.parse(kvGet('vagent.settings') || '{}')); }
    catch (e) { return Object.assign({}, DEF); }
  }
  function save() { kvSet('vagent.settings', JSON.stringify(S)); }
  function loadHistory() {
    try { return JSON.parse(kvGet('vagent.history') || '[]'); } catch (e) { return []; }
  }
  function saveHistory() {
    history = history.slice(0, 60);
    kvSet('vagent.history', JSON.stringify(history));
  }


  /* ---------------- icon set (inline SVG, no font dependency) ---------------- */
  const ICO = {
    wa: '<path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 21l2.2-5.3A8.5 8.5 0 1 1 21 11.5z"/><circle cx="8.6" cy="11.6" r="1"/><circle cx="12" cy="11.6" r="1"/><circle cx="15.4" cy="11.6" r="1"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>',
    maps: '<path d="M3 11.2 20.5 3l-8.2 17.5-2.3-8.1-7-1.2z"/>',
    cart: '<path d="M3 4h2.2l2.3 11.2a2 2 0 0 0 2 1.6h8.6a2 2 0 0 0 2-1.6L21.6 7H6"/><circle cx="9.5" cy="20" r="1.3"/><circle cx="18" cy="20" r="1.3"/>',
    phone: '<path d="M6.5 3.5h3l1.5 4-2 1.4a12 12 0 0 0 6.1 6.1l1.4-2 4 1.5v3a2 2 0 0 1-2.2 2A17 17 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2z"/>',
    sms: '<path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1z"/><path d="M8 9.5h8M8 12.5h5"/>',
    clock: '<circle cx="12" cy="12.5" r="8"/><path d="M12 8v5l3 2"/><path d="M8.5 2.5h7"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/><path d="M12 18v3"/>',
    gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.4M12 18.8v2.4M4.5 12H2.1M21.9 12h-2.4M6.7 6.7 5 5M19 19l-1.7-1.7M6.7 17.3 5 19M19 5l-1.7 1.7"/>',
    hist: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3.5 4.5V10H9"/><path d="M12 8.5v4l2.8 1.8"/>',
    spark: '<path d="M12 3.5 13.7 9l5.5 1.7-5.5 1.7L12 18l-1.7-5.6L4.8 10.7 10.3 9 12 3.5z"/>',
    send: '<path d="M21.5 2.5 10.8 13.2M21.5 2.5 15 21l-4.2-7.8L3 9l18.5-6.5z"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    check: '<path d="M4.5 12.5 9 17 19.5 6.5"/>',
    bolt: '<path d="M13 2.5 4.5 13.5H11l-1 8 9-11.5h-6.5l1-7.5z"/>'
  };
  function svg(name, size) {
    const s2 = size || 18;
    return '<svg class="ico" width="' + s2 + '" height="' + s2 + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICO[name] || ICO.bolt) + '</svg>';
  }

  /* ---------------- screens ---------------- */
  function show(name) {
    screen = name;
    document.querySelectorAll('.screen').forEach(el => {
      const id = el.id.replace('s-', '');
      const on = id === name || (name === 'confirm' && id === 'home');
      el.classList.toggle('on', on);
    });
    if (name === 'history') renderHistory();
    if (name === 'settings') renderSettings();
  }
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 2600);
  }

  /* ---------------- chat ---------------- */
  function addMsg(role, html) {
    const wrap = document.createElement('div');
    wrap.className = 'msg ' + role;
    wrap.innerHTML = role === 'bot'
      ? '<div class="avatar">V</div><div class="bubble">' + html + '</div>'
      : '<div class="bubble">' + html + '</div>';
    $('#thread').appendChild(wrap);
    $('#thread').scrollTop = $('#thread').scrollHeight;
    return wrap;
  }
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function actionCard(kind, title, sub, state) {
    return '<div class="act"><div class="act-top"><i>' + iconFor(kind) + '</i>' + labelFor(kind) + '</div>' +
      '<h4>' + esc(title) + '</h4>' + (sub ? '<div class="sub">' + esc(sub) + '</div>' : '') +
      (state ? '<div class="done"><span class="dot"></span>' + esc(state) + '</div>' : '') + '</div>';
  }
  function iconFor(k) {
    return svg(({ email: 'mail', whatsapp: 'wa', maps: 'maps', shop: 'cart', call: 'phone', sms: 'sms', reminder: 'clock' })[k] || 'bolt', 15);
  }
  function labelFor(k) {
    return ({ email: 'EMAIL', whatsapp: 'WHATSAPP', maps: 'MAPS', shop: 'SHOPPING', call: 'CALL', sms: 'SMS', reminder: 'REMINDER' })[k] || 'ACTION';
  }

  /* ---------------- intent handling ---------------- */
  function summaryRows(it) {
    const p = it.params || {};
    if (it.action === 'email') return [['To', p.to || '—'], ['Subject', p.subject || '—'], ['Message', p.body || '—']];
    if (it.action === 'whatsapp') return [['Contact', p.to || '—'], ['Message', p.message || '—']];
    if (it.action === 'maps') return [['Jagah', p.place || '—'], ['App', 'Google Maps']];
    if (it.action === 'shop') return [['Site', (VGParse.sites[p.site] || {}).name || p.site], ['Search', p.query || '—']];
    if (it.action === 'call') return [['Number', p.to || '—'], ['App', 'Phone dialer']];
    if (it.action === 'sms') return [['Number', p.to || '—'], ['Message', p.message || '—']];
    if (it.action === 'reminder') return [['Kya', p.title || '—'], ['Kab', p.whenText || '—']];
    return [['Action', it.action]];
  }

  function showConfirm(it) {
    lastIntent = it;
    $('#cfBadge').textContent = labelFor(it.action);
    $('#cfRows').innerHTML = summaryRows(it).map(r =>
      '<div class="row"><div class="k">' + esc(r[0]) + '</div><div class="v">' + esc(r[1]) + '</div></div>').join('');
    $('#cfNote').textContent = it.note || 'Ye action phone pe khulega — aage tum decide karte ho.';
    show('confirm');
  }

  function resolveContact(name) {
    if (!name) return '';
    if (/^\+?\d{7,}$/.test(name.replace(/\s/g, ''))) return name.replace(/\D/g, '');
    const c = (S.contacts || []).find(x => x.name.toLowerCase() === String(name).toLowerCase().trim());
    return c ? c.phone : '';
  }

  function exec(it) {
    const p = it.params || {};
    let state = 'Ho gaya';
    try {
      if (it.action === 'whatsapp') {
        const num = resolveContact(p.to);
        if (!num) { addMsg('bot', '<p>Number nahi mila — Settings → Contacts me "' + esc(p.to) + '" ka number jodo, ya seedha 10 digit number bolo.</p>'); return; }
        N ? N.whatsapp(num, p.message || '') : toast('Preview: WhatsApp khulta');
        state = 'WhatsApp khula — Send tum dabana';
      } else if (it.action === 'email') {
        N ? N.email(p.to || '', p.subject || '', p.body || '') : toast('Preview: Gmail compose khulta');
        state = 'Gmail compose khula — Send tum dabana';
      } else if (it.action === 'maps') {
        N ? N.maps(p.place || '') : toast('Preview: Maps khulta');
        state = 'Maps navigation start';
      } else if (it.action === 'shop') {
        const site = VGParse.sites[p.site] || VGParse.sites.amazon;
        N ? N.openUrl(site.url(p.query || '')) : toast('Preview: ' + site.name + ' khulta');
        state = site.name + ' khula — search ready';
      } else if (it.action === 'call') {
        const num = resolveContact(p.to);
        if (!num) { addMsg('bot', '<p>Number nahi mila — Contacts me number jodo ya seedha number bolo.</p>'); return; }
        N ? N.dial(num) : toast('Preview: dialer khulta');
        state = 'Dialer khula';
      } else if (it.action === 'sms') {
        const num = resolveContact(p.to);
        if (!num) { addMsg('bot', '<p>Number nahi mila — Contacts me number jodo.</p>'); return; }
        N ? N.sms(num, p.message || '') : toast('Preview: Messages khulta');
        state = 'Messages khula — Send tum dabana';
      } else if (it.action === 'reminder') {
        const ms = p.whenMs || (p.whenISO ? new Date(p.whenISO).getTime() : 0);
        if (!ms) { addMsg('bot', '<p>Time samajh nahi aaya — jaise "shaam 6 baje" ya "30 minute baad".</p>'); return; }
        N ? N.reminder(p.title || 'Reminder', ms) : toast('Preview: calendar reminder khulta');
        state = 'Reminder set';
      }
      addMsg('bot', actionCard(it.action, it.say || 'Ho gaya', '', state));
      history.unshift({ at: Date.now(), action: it.action, text: it.say || '', state: state, params: p });
      saveHistory();
      speak(state);
    } catch (e) {
      addMsg('bot', '<p>Arre, ye action nahi khul paya: ' + esc(e.message || e) + '</p>');
    }
  }

  function speak(text) {
    if (!S.tts || !text) return;
    if (N && N.speak) N.speak(text);
  }

  /* ---------------- submit ---------------- */
  async function submit(raw) {
    const text = String(raw || '').trim();
    if (!text) return;
    lastRaw = text;
    $('#input').value = '';
    addMsg('user', '<p>' + esc(text) + '</p>');

    if (pending) {
      const it = pending; pending = null;
      if (it.missing && it.missing.length) {
        const m = it.missing[0];
        if (it.action === 'whatsapp' && (m === 'contact')) it.params.to = text.replace(/\s*ko\b.*$/i, '').trim();
        else if (it.action === 'whatsapp' && m === 'message') it.params.message = text;
        else if (it.action === 'email' && m === 'email address') it.params.to = text;
        else if (it.action === 'email' && m === 'message') it.params.body = text;
        else if (it.action === 'reminder' && m === 'time') {
          const w = VGParse.parse('remind me ' + text, { now: Date.now() });
          it.params.whenMs = w.params.whenMs; it.params.whenText = w.params.whenText;
        } else if (it.action === 'call' || it.action === 'sms') it.params.to = text;
        else if (it.action === 'maps') it.params.place = text;
        else if (it.action === 'shop') it.params.query = text;
        it.missing = recomputeMissing(it);
      }
      if (it.missing && it.missing.length) {
        pending = it;
        addMsg('bot', '<p>Ek cheez chahiye: <b>' + esc(it.missing[0]) + '</b></p>');
        return;
      }
      showConfirm(it);
      return;
    }

    let it;
    if (S.key) {
      try { it = await askBrain(text); }
      catch (e) { addMsg('bot', '<p>AI brain se jawab nahi aaya (' + esc(e.message || e) + '). Fixed commands se try kar raha hoon…</p>'); it = VGParse.parse(text); }
    } else {
      it = VGParse.parse(text);
    }

    if (!it || it.action === 'none') {
      addMsg('bot', '<p>' + esc((it && it.say) || 'Samajh nahi aaya.') + '</p>');
      return;
    }
    it.missing = it.missing && it.missing.length ? it.missing : recomputeMissing(it);
    if (it.missing.length) {
      pending = it;
      addMsg('bot', '<p>' + esc(it.say || '') + '</p><p>Ek cheez chahiye: <b>' + esc(it.missing[0]) + '</b></p>');
      return;
    }
    showConfirm(it);
  }

  function recomputeMissing(it) {
    const p = it.params || {}, miss = [];
    if (it.action === 'whatsapp') { if (!p.to) miss.push('contact'); if (!p.message) miss.push('message'); }
    if (it.action === 'email') { if (!p.to) miss.push('email address'); if (!p.body) miss.push('message'); }
    if (it.action === 'call' || it.action === 'sms') { if (!p.to) miss.push('number'); }
    if (it.action === 'maps') { if (!p.place) miss.push('jagah ka naam'); }
    if (it.action === 'shop') { if (!p.query) miss.push('kya dhundhna hai'); }
    if (it.action === 'reminder') { if (!p.whenMs && !p.whenISO) miss.push('time'); if (!p.title) p.title = 'Reminder'; }
    return miss;
  }

  /* ---------------- AI brain (Gemini free tier) ---------------- */
  function brainPrompt(text) {
    const contacts = (S.contacts || []).map(c => c.name + ' = ' + c.phone).join(', ') || 'none saved';
    return 'You are the intent parser for VAgent, an Android assistant app used by a Hinglish speaker in India.\n' +
      'Convert the user request into exactly one action. Reply with ONLY valid JSON, no markdown.\n' +
      'Schema: {"action":"email|whatsapp|maps|shop|call|sms|reminder|none","params":{...},"reply":"one short Hinglish line","missing":["..."]}\n' +
      'params per action: email{to,subject,body} whatsapp{to,message} maps{place} shop{site,query} call{to} sms{to,message} reminder{title,whenISO}\n' +
      'Rules:\n' +
      '- shop site must be one of amazon, flipkart, meesho; default amazon.\n' +
      '- reminder whenISO must be ISO-8601 local time; now is ' + new Date().toString() + '.\n' +
      '- saved contacts: ' + contacts + '. Use a saved number when the name matches, otherwise keep the name.\n' +
      '- Never invent an email address, phone number or place. If missing, add it to missing.\n' +
      '- Keep reply in Hinglish, max 12 words.\n' +
      'User request: ' + text;
  }

  async function askBrain(text) {
    const model = S.model || 'gemini-2.5-flash';
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
    const body = JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: brainPrompt(text) }] }],
      generationConfig: { temperature: 0.15, maxOutputTokens: 400, responseMimeType: 'application/json' }
    });
    let raw;
    if (N && N.postJson) {
      const res = JSON.parse(N.postJson(url, body, 'x-goog-api-key', S.key));
      if (res.status < 200 || res.status >= 300) throw new Error(errText(res.status, res.body));
      raw = res.body;
    } else {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': S.key }, body: body });
      raw = await r.text();
      if (!r.ok) throw new Error(errText(r.status, raw));
    }
    const j = JSON.parse(raw);
    const txt = (((j.candidates || [])[0] || {}).content || {}).parts?.[0]?.text || '';
    const clean = txt.replace(/^```(json)?/i, '').replace(/```$/, '').trim();
    const obj = JSON.parse(clean);
    obj.params = obj.params || {};
    obj.missing = obj.missing || [];
    if (obj.action === 'reminder' && obj.params.whenISO) {
      const ms = new Date(obj.params.whenISO).getTime();
      if (!isNaN(ms)) { obj.params.whenMs = ms; obj.params.whenText = new Date(ms).toLocaleString('en-IN', { weekday: 'short', hour: '2-digit', minute: '2-digit' }); }
    }
    if (obj.action === 'shop') obj.params.site = (obj.params.site || 'amazon').toLowerCase();
    obj.note = noteFor(obj.action);
    return obj;
  }

  function noteFor(a) {
    if (a === 'whatsapp') return 'WhatsApp khulega message likha hua — Send tum dabana.';
    if (a === 'email') return 'Gmail khulega — Send tum dabana.';
    if (a === 'shop') return 'Sirf search khulega. Payment main kabhi nahi karta.';
    if (a === 'call') return 'Dialer khulega, call tum dabate ho.';
    if (a === 'sms') return 'Messages app khulega, Send tum dabate ho.';
    if (a === 'reminder') return 'Calendar reminder khulega — Save tum dabate ho.';
    return 'Ye action phone pe khulega.';
  }

  function errText(status, body) {
    if (status === 400 || status === 403) return 'key galat ya blocked lag rahi hai';
    if (status === 404) return 'model nahi mila — Settings me model badlo';
    if (status === 429) return 'free limit khatam, thodi der baad try karo';
    try { const j = JSON.parse(body); return (j.error && j.error.message) || ('HTTP ' + status); } catch (e) { return 'HTTP ' + status; }
  }

  /* ---------------- render ---------------- */
  function renderHome() {
    const h = new Date().getHours();
    const g = h < 5 ? 'Abhi jaag rahe ho Bhai 🌙' : h < 12 ? 'Namaste Vishal 🙏' : h < 17 ? 'Namaste Vishal 👋' : 'Shaam ki baat, Vishal 🌆';
    $('#greet').textContent = g;
    $('#greetSub').textContent = 'Bolo ya likho — kaam main karunga.';
    $('#modeLine').textContent = S.key ? 'AI brain ON · ' + (S.model || 'gemini-2.5-flash') : 'Fixed commands mode · AI brain off';
    $('#chips').innerHTML = VGParse.examples.slice(0, 5).map((e, i) =>
      '<button class="chip" data-ex="' + i + '">' + svg(e.ico, 15) + e.label + '</button>').join('') +
      '<button class="chip" id="chipMore">' + svg('spark', 15) + 'Sab dekho</button>';
    $('#capList').innerHTML = VGParse.abilities.slice(0, 4).map(a =>
      '<div class="cap"><i>' + svg(a.ico, 15) + '</i><div><b>' + a.title + '</b>' + a.sub + '</div></div>').join('');
    const tryList = $('#tryList');
    if (tryList) tryList.innerHTML = '<h3>Try karo</h3>' + VGParse.examples.slice(4).map((e, i) =>
      '<div class="try-item" data-try="' + (i + 4) + '"><i>' + svg(e.ico, 16) + '</i><div><b>' + e.label + '</b>' + esc(e.text) + '</div></div>').join('');
  }

  function renderAbilities() {
    $('#abilityGrid').innerHTML = VGParse.abilities.map(a =>
      '<div class="acard"><i>' + svg(a.ico, 20) + '</i><b>' + a.title + '</b><span>' + a.ex + '</span></div>').join('');
  }

  function renderSettings() {
    $('#keyInput').value = S.key || '';
    $('#modelInput').value = S.model || 'gemini-2.5-flash';
    $('#ttsToggle').checked = !!S.tts;
    const p = $('#keyState');
    p.textContent = S.key ? 'On' : 'Off';
    p.classList.toggle('on', !!S.key);
    document.querySelectorAll('#langSeg button').forEach(b => b.classList.toggle('on', b.dataset.lang === S.lang));
    $('#contactList').innerHTML = (S.contacts || []).length
      ? S.contacts.map((c, i) => '<div class="contact"><span class="cn">' + esc(c.name) + '</span><span class="cp">' + esc(c.phone) + '</span><button data-del="' + i + '">✕</button></div>').join('')
      : '<p class="muted" style="margin:0">Abhi koi contact nahi. "+ Jodo" dabao — jaise Rahul = 98765 43210.</p>';
  }

  function renderHistory() {
    const list = $('#historyList');
    if (!history.length) { list.innerHTML = '<p class="muted">Abhi kuch nahi kiya. Home pe jao aur ek command do.</p>'; return; }
    list.innerHTML = history.map(h => {
      const d = new Date(h.at);
      return '<div class="hitem"><div class="ht"><span>' + labelFor(h.action) + '</span><span>' +
        d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) + '</span></div>' +
        '<div class="hb">' + esc(h.text) + '</div><div class="hs">✓ ' + esc(h.state) + '</div></div>';
    }).join('');
  }

  /* ---------------- wiring ---------------- */
  function init() {
    renderHome(); renderAbilities(); renderSettings();

    $('#btn-settings').onclick = () => show('settings');
    $('#btn-history').onclick = () => show('history');
    document.querySelectorAll('[data-back]').forEach(b => b.onclick = () => show('home'));
    $('#btn-send').onclick = () => submit($('#input').value);
    $('#input').addEventListener('keydown', e => { if (e.key === 'Enter') submit($('#input').value); });
    $('#btn-mic').onclick = () => {
      if (N && N.startVoice) { toast('Bol raha hoon… sun raha hoon'); N.startVoice(); }
      else toast('Mic sirf phone pe chalta hai');
    };
    window.__vgVoice = txt => { if (txt) { $('#input').value = txt; submit(txt); } else toast('Kuch sunai nahi diya'); };

    $('#chips').addEventListener('click', e => {
      const b = e.target.closest('[data-ex]');
      if (b) { const ex = VGParse.examples[+b.dataset.ex]; $('#input').value = ex.text; $('#input').focus(); return; }
      if (e.target.closest('#chipMore')) show('abilities');
    });

    $('#thread').addEventListener('click', e => {
      const it = e.target.closest('[data-try]');
      if (!it) return;
      const ex = VGParse.examples[+it.dataset.try];
      $('#input').value = ex.text; $('#input').focus();
    });

    $('#cfGo').onclick = () => { const it = lastIntent; show('home'); if (it) exec(it); };
    $('#cfEdit').onclick = () => { show('home'); $('#input').value = lastRaw; $('#input').focus(); toast('Badal ke bhejo'); };
    $('#s-confirm').querySelector('.scrim').onclick = () => show('home');

    $('#keySave').onclick = () => {
      S.key = $('#keyInput').value.trim(); S.model = $('#modelInput').value.trim() || 'gemini-2.5-flash'; save(); renderHome(); renderSettings();
      toast(S.key ? 'Key save ho gayi — AI brain on' : 'Key khaali hai');
    };
    $('#keyClear').onclick = () => { S.key = ''; save(); renderHome(); renderSettings(); toast('Key hata di — fixed commands mode'); };
    $('#modelInput').onchange = () => { S.model = $('#modelInput').value.trim() || 'gemini-2.5-flash'; save(); renderHome(); };
    $('#langSeg').addEventListener('click', e => {
      const b = e.target.closest('[data-lang]'); if (!b) return;
      S.lang = b.dataset.lang; save(); renderSettings();
      toast(S.lang === 'en' ? 'English labels' : 'Hinglish');
    });
    $('#ttsToggle').onchange = e => { S.tts = e.target.checked; save(); };
    $('#addContact').onclick = () => {
      const name = prompt('Naam?'); if (!name) return;
      const phone = prompt('Number? (10 digit)'); if (!phone) return;
      S.contacts = S.contacts || []; S.contacts.push({ name: name.trim(), phone: phone.replace(/\D/g, '') }); save(); renderSettings();
      toast('Contact jod diya');
    };
    $('#contactList').addEventListener('click', e => {
      const b = e.target.closest('[data-del]'); if (!b) return;
      S.contacts.splice(+b.dataset.del, 1); save(); renderSettings();
    });
    $('#keyHelp').onclick = e => { e.preventDefault(); if (N && N.openUrl) N.openUrl('https://aistudio.google.com/apikey'); else window.open('https://aistudio.google.com/apikey', '_blank'); };

    /* deep-link: index.html#settings etc. Home by default. */
    const h = (location.hash || '').replace('#', '');
    show(h && document.getElementById('s-' + h) ? h : 'home');
  }

  document.addEventListener('DOMContentLoaded', init);
  if (document.readyState !== 'loading') init();
})();
