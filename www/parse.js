/* VAgent — fixed-command parser (works with no API key).
   Returns {action, params, say, missing, note} or {action:'none', say, missing}. */
(function () {
  const SITES = {
    amazon: { name: 'Amazon', url: q => 'https://www.amazon.in/s?k=' + encodeURIComponent(q) },
    flipkart: { name: 'Flipkart', url: q => 'https://www.flipkart.com/search?q=' + encodeURIComponent(q) },
    meesho: { name: 'Meesho', url: q => 'https://www.meesho.com/search?q=' + encodeURIComponent(q) }
  };

  const has = (t, re) => re.test(t);
  const clean = s => (s || '').replace(/\s+/g, ' ').trim();
  const trimPunct = s => clean(s).replace(/^[\s,:\-–]+|[\s.,!?;]+$/g, '');

  // remove a list of words (case-insensitive) from a string
  function drop(s, words) {
    let out = s;
    words.forEach(w => { out = out.replace(new RegExp('(^|\\s)' + w + '(?=\\s|$)', 'gi'), ' '); });
    return trimPunct(out.replace(/\s+/g, ' '));
  }

  function findPhone(t) {
    const m = t.match(/(?:\+91[\s-]?)?\b([6-9]\d{9})\b/);
    return m ? m[1] : null;
  }
  function findEmail(t) {
    const m = t.match(/[\w.+-]+@[\w-]+\.[\w.]+/);
    return m ? m[0] : null;
  }
  function nameBefore(t) {
    const m = t.match(/(?:^|\b)([A-Za-z\u0900-\u097f][\w\u0900-\u097f]*(?:\s+[A-Za-z\u0900-\u097f][\w\u0900-\u097f]*)?)\s+ko\b/i);
    if (!m) return null;
    return drop(m[1], ['bhai', 'yaar', 'please', 'pls', 'mujhe', 'mera', 'meri']);
  }

  function parseWhen(raw) {
    const t = raw.toLowerCase();
    const d = new Date();
    let daySet = false;
    if (/\bparso\b/.test(t)) { d.setDate(d.getDate() + 2); daySet = true; }
    else if (/\bkal\b/.test(t)) { d.setDate(d.getDate() + 1); daySet = true; }
    else if (/\baaj\b|\btoday\b/.test(t)) { daySet = true; }

    let m = t.match(/(\d{1,2})\s*(?:min|mins|minute|minutes)\s*(?:baad|later|me|mein)/);
    if (m) {
      d.setMinutes(d.getMinutes() + parseInt(m[1], 10));
      return { ms: d.getTime(), text: m[1] + ' minute baad' };
    }
    m = t.match(/(\d{1,2})\s*(?:ghant|ghante|ghanta|hour|hours)\s*(?:baad|later)/);
    if (m) {
      d.setHours(d.getHours() + parseInt(m[1], 10));
      return { ms: d.getTime(), text: m[1] + ' ghante baad' };
    }

    let hh = null, mm = 0;
    m = t.match(/(\d{1,2})\s*(?::\s*(\d{2}))?\s*(?:baje|bje|o'?clock|am|pm)/);
    if (m) {
      hh = parseInt(m[1], 10);
      mm = m[2] ? parseInt(m[2], 10) : 0;
      if (/pm/.test(t) && hh < 12) hh += 12;
      if (/am/.test(t) && hh === 12) hh = 0;
    } else if (/\bsubah\b|morning/.test(t)) hh = 8;
    else if (/dopahar|afternoon/.test(t)) hh = 14;
    else if (/shaam|evening/.test(t)) hh = 18;
    else if (/raat|night/.test(t)) hh = 21;

    if (hh !== null) {
      if (hh < 12 && /shaam|evening|raat|night|dopahar|afternoon/.test(t)) hh += 12;
      d.setHours(hh, mm, 0, 0);
      if (!daySet && d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
      return { ms: d.getTime(), text: d.toLocaleString('en-IN', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) };
    }
    return null;
  }

  function afterKi(raw) {
    const m = raw.match(/\b(?:ki|kii|that)\b\s*[:\-]?\s*(.+)$/i);
    return m ? trimPunct(m[1]) : '';
  }

  function parse(text, ctx) {
    const raw = clean(text);
    const t = raw.toLowerCase();
    const out = { action: 'none', params: {}, say: '', missing: [], note: '' };
    if (!t) { out.say = 'Kuch likho ya bolo — jaise "Amazon pe headphones search karo".'; return out; }

    const phone = findPhone(t);
    const mail = findEmail(raw);

    /* ---------------- reminder ---------------- */
    if (has(t, /\bremind(er)?\b|\byaad\b|\balarm\b/)) {
      const when = parseWhen(raw);
      let title = drop(raw, ['remind', 'reminder', 'yaad', 'dila', 'dilao', 'dila', 'do', 'mujhe', 'me', 'set', 'lagao', 'lagado', 'alarm', 'kal', 'aaj', 'parso', 'subah', 'dopahar', 'shaam', 'raat', 'baje', 'bje', 'minute', 'minutes', 'min', 'ghante', 'ghanta', 'hour', 'hours', 'baad', 'later', 'at', 'pe', 'par', 'ko', 'ka', 'ki']);
      title = title.replace(/\d{1,2}(?::\d{2})?/g, ' ').replace(/\s+/g, ' ').trim();
      if (!title) title = 'Reminder';
      out.action = 'reminder';
      out.params = { title: title, whenMs: when ? when.ms : null, whenText: when ? when.text : '' };
      out.say = when ? ('Reminder: ' + title + ' — ' + when.text) : 'Reminder ka time batao (jaise "shaam 6 baje").';
      out.note = 'Calendar reminder khulega — Save tum dabate ho.';
      if (!when) out.missing.push('time');
      return out;
    }

    /* ---------------- email ---------------- */
    if (has(t, /\bemail\b|\bmail\b|\bgmail\b/)) {
      const to = mail || nameBefore(raw) || '';
      let subject = '', body = '';
      const sm = raw.match(/subject\s*[:\-]\s*([\s\S]+?)(?=\s+body\s*[:\-]|\s*$)/i);
      const bm = raw.match(/body\s*[:\-]\s*([\s\S]+)$/i);
      if (sm) subject = trimPunct(sm[1]);
      if (bm) body = trimPunct(bm[1]);
      if (!body) {
        const k = afterKi(raw);
        if (k) body = k;
      }
      if (!body) {
        body = drop(raw.replace(mail || '', ' '), ['email', 'mail', 'gmail', 'bhejo', 'bhej', 'do', 'send', 'karo', 'ko', 'subject', 'body', 'likho', 'likh', 'message', 'msg']);
        if (subject) body = body.replace(subject, '');
        body = trimPunct(body);
      }
      if (!subject && body) subject = body.split(' ').slice(0, 6).join(' ');
      out.action = 'email';
      out.params = { to: to, subject: subject, body: body };
      out.say = 'Email taiyaar hai' + (to ? ' — ' + to : '') + '.';
      out.note = 'Gmail compose khulega — Send tum dabana.';
      if (!to) out.missing.push('email address');
      if (!body) out.missing.push('message');
      return out;
    }

    /* ---------------- whatsapp ---------------- */
    if (has(t, /\bwhatsapp\b|\bwhats app\b|\bwa\b/)) {
      const to = phone || nameBefore(raw) || '';
      let msg = afterKi(raw);
      if (!msg) {
        const mm = raw.match(/(?:message|msg|likho|likh do|bolo)\s*[:\-]?\s*(.+)$/i);
        if (mm) msg = trimPunct(mm[1]);
      }
      msg = drop(msg, ['bhejo', 'bhej', 'do', 'send', 'karo', 'kar', 'please', 'pls']);
      out.action = 'whatsapp';
      out.params = { to: to, message: msg };
      out.say = 'WhatsApp message taiyaar' + (to ? ' — ' + to : '') + '.';
      out.note = 'WhatsApp khulega message likha hua — Send tum dabana.';
      if (!to) out.missing.push('contact');
      if (!msg) out.missing.push('message');
      return out;
    }

    /* ---------------- sms ---------------- */
    if (has(t, /\bsms\b/)) {
      const to = phone || nameBefore(raw) || '';
      let msg = afterKi(raw);
      if (!msg) {
        const mm = raw.match(/(?:message|msg|likho|bolo)\s*[:\-]?\s*(.+)$/i);
        if (mm) msg = trimPunct(mm[1]);
      }
      out.action = 'sms';
      out.params = { to: to, message: drop(msg, ['bhejo', 'bhej', 'do', 'send', 'karo']) };
      out.say = 'SMS taiyaar' + (to ? ' — ' + to : '') + '.';
      out.note = 'Messages app khulega — Send tum dabana.';
      if (!to) out.missing.push('number');
      return out;
    }

    /* ---------------- call ---------------- */
    if (has(t, /\bcall\b|\bdial\b|phone karo|phone lagao|phone milao/)) {
      const to = phone || nameBefore(raw) || '';
      out.action = 'call';
      out.params = { to: to };
      out.say = 'Call lagane ja raha hoon' + (to ? ' — ' + to : '') + '.';
      out.note = 'Dialer khulega — call tum dabate ho.';
      if (!to) out.missing.push('number');
      return out;
    }

    /* ---------------- maps ---------------- */
    if (has(t, /navigat|\bmaps?\b|le chalo|le jao|raasta|route|direction|pahuncha/)) {
      let place = drop(raw, ['navigate', 'navigation', 'map', 'maps', 'google', 'me', 'mein', 'pe', 'par', 'to', 'tak', 'le', 'chalo', 'jaana', 'jana', 'hai', 'raasta', 'route', 'direction', 'directions', 'batao', 'kholo', 'khol', 'start', 'karo', 'kar', 'do', 'ki', 'ka', 'se', 'liye']);
      out.action = 'maps';
      out.params = { place: place };
      out.say = 'Maps me navigation' + (place ? ' — ' + place : '') + '.';
      out.note = 'Google Maps khulega, navigation start ho jayega.';
      if (!place) out.missing.push('jagah ka naam');
      return out;
    }

    /* ---------------- shopping ---------------- */
    if (has(t, /amazon|flipkart|meesho|shopping|kharid|search|dhundo|dhoondo/)) {
      let site = 'amazon';
      if (/flipkart/.test(t)) site = 'flipkart';
      else if (/meesho/.test(t)) site = 'meesho';
      let q = drop(raw, ['amazon', 'flipkart', 'meesho', 'pe', 'par', 'search', 'karo', 'kar', 'do', 'dhundo', 'dhoondo', 'shopping', 'kharidna', 'kharido', 'kharid', 'kholo', 'khol', 'online', 'se', 'me', 'mein', 'ka', 'ki', 'liye']);
      out.action = 'shop';
      out.params = { site: site, query: q };
      out.say = SITES[site].name + ' pe search' + (q ? ': ' + q : '') + '.';
      out.note = 'Sirf search khulega. Payment main kabhi nahi karta.';
      if (!q) out.missing.push('kya dhundhna hai');
      return out;
    }

    out.say = 'Ye command samajh nahi aaya. Aise bolo: "Amazon pe headphones search karo", "Rahul ko WhatsApp pe likho ki kal aa raha hoon", "Maps me Dhamtari navigate karo".';
    return out;
  }

  window.VGParse = {
    parse: parse,
    sites: SITES,
    examples: [
      { icon: '💬', ico: 'wa', label: 'WhatsApp message', text: 'Rahul ko WhatsApp pe likho ki main kal aa raha hoon' },
      { icon: '✉️', ico: 'mail', label: 'Email bhejo', text: 'Email bhejo vishalcmpn@gmail.com ko subject: Order update body: Aapka order kal nikal jayega' },
      { icon: '🧭', ico: 'maps', label: 'Maps navigation', text: 'Maps me Dhamtari navigate karo' },
      { icon: '🛒', ico: 'cart', label: 'Amazon search', text: 'Amazon pe headphones search karo' },
      { icon: '📞', ico: 'phone', label: 'Call', text: 'Rahul ko call karo' },
      { icon: '✉️', ico: 'sms', label: 'SMS', text: 'SMS bhejo 9876543210 ko ki main pahunch raha hoon' },
      { icon: '⏰', ico: 'clock', label: 'Reminder', text: 'Shaam 6 baje yaad dila do dawai leni hai' }
    ],
    abilities: [
      { icon: '💬', ico: 'wa', title: 'WhatsApp', ex: '"Rahul ko WhatsApp pe likho ki kal milte hain"', sub: 'Message taiyaar, Send tum dabate ho' },
      { icon: '✉️', ico: 'mail', title: 'Email', ex: '"Email bhejo ... subject ... body ..."', sub: 'Gmail compose khulta hai' },
      { icon: '🧭', ico: 'maps', title: 'Maps', ex: '"Maps me Raipur navigate karo"', sub: 'Navigation seedha start' },
      { icon: '🛒', ico: 'cart', title: 'Shopping', ex: '"Flipkart pe shoes search karo"', sub: 'Sirf search — payment nahi' },
      { icon: '📞', ico: 'phone', title: 'Call', ex: '"Rahul ko call karo"', sub: 'Dialer khulta hai' },
      { icon: '✉️', ico: 'sms', title: 'SMS', ex: '"SMS bhejo ... ko ki ..."', sub: 'Messages app compose' },
      { icon: '⏰', ico: 'clock', title: 'Reminder', ex: '"Shaam 6 baje yaad dila do"', sub: 'Calendar reminder' },
      { icon: '🎙', ico: 'mic', title: 'Bolke bolo', ex: '"Mic dabao aur bolo"', sub: 'Awaaz se command' }
    ]
  };
})();
