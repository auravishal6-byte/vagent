/* VAgent — fixed-command parser (works with no API key).
   Tolerant: galat spelling, aadha sentence, toota Hinglish — sab samajhta hai.
   Returns {action, params, say, missing, note} or {action:'none', say, missing}. */
(function () {
  const SITES = {
    amazon: { name: 'Amazon', url: q => 'https://www.amazon.in/s?k=' + encodeURIComponent(q) },
    flipkart: { name: 'Flipkart', url: q => 'https://www.flipkart.com/search?q=' + encodeURIComponent(q) },
    meesho: { name: 'Meesho', url: q => 'https://www.meesho.com/search?q=' + encodeURIComponent(q) }
  };

  const clean = s => (s || '').replace(/\s+/g, ' ').trim();
  const trimPunct = s => clean(s).replace(/^[\s,:\-–]+|[\s.,!?;]+$/g, '');

  /* ---------- spelling tolerance ---------- */

  // words that must never fuzzy-match (warna "kal" -> "call" ho jata hai)
  const STOP = new Set(('kal kaal aaj aj parso parson ko ku koo ki kii kee ka ke se me mein mai main maine hum tum aap ' +
    'hai hain hu hun ho tha thi the gaya gayi raha rahi rahe aur or bhi nahi nai nhi mat na yaar bhai bro pls plz please ' +
    'ek do teen kuch sab mujhe mera meri apna apni ye yeh wo woh is us iss uss kya kyu kyun kaise kab kahan kaun kon batao bata ' +
    'chahiye karna karni karne karo kar kardo krdo kr kiya kia bhejo bhej send likho likh bol bolo bolna dekh dekho dikhao ' +
    'chalo chal jaana jana ja aa aana pata pta samajh matlab abhi phir fir toh to hi sirf bas thoda zara zaroor jaroor ok okay ' +
    'haan ha hmm wala wali liye liya dena de le lo ab koi kuchh jara karwa karva ' +
    'pe par tak subah subha dopahar shaam sham raat rat baje bje bajey baj minute minutes min mint ghante ghanta hour hours ' +
    'baad bad later at bjy oclock am pm tonight tomorrow').split(/\s+/));

  // fold: spelling variants ko ek shakal me laata hai (ph->f, w->v, z->j, c->k, double letters ek)
  function fold(s) {
    let x = String(s || '').toLowerCase();
    if (/[\u0900-\u097f]/.test(x)) return x.replace(/[^\u0900-\u097fa-z0-9]+/g, '');
    x = x.replace(/[^a-z0-9]+/g, '');
    x = x.replace(/ph/g, 'f').replace(/w/g, 'v').replace(/z/g, 'j').replace(/q/g, 'k').replace(/x/g, 'ks');
    x = x.replace(/ck/g, 'k').replace(/c(?=[aou])/g, 'k').replace(/c(?=[ei])/g, 's');
    x = x.replace(/(.)\1+/g, '$1');
    return x;
  }

  // optimal string alignment distance (transposition = 1)
  function osa(a, b) {
    const n = a.length, m = b.length;
    if (!n) return m; if (!m) return n;
    const d = [];
    for (let i = 0; i <= n; i++) { d[i] = [i]; }
    for (let j = 0; j <= m; j++) d[0][j] = j;
    for (let i = 1; i <= n; i++) {
      for (let j = 1; j <= m; j++) {
        const c = a[i - 1] === b[j - 1] ? 0 : 1;
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[n][m];
  }

  function near(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    const len = Math.max(a.length, b.length);
    const th = len <= 3 ? 0 : len <= 5 ? 1 : 2;
    return osa(a, b) <= th;
  }

  // common joined / split spellings
  function tidy(raw) {
    return String(raw || '')
      .replace(/\b(?:whats\s*app|whatsap|what\s*sap|wats\s*app|what\s*sup)\b/gi, 'whatsapp')
      .replace(/\be[\s-]*mail\b/gi, 'email')
      .replace(/\bo\s*['’]?\s*clock\b/gi, 'oclock')
      .replace(/\byou\s*tube\b/gi, 'youtube');
  }

  const GROUPS = {
    reminder: ['reminder', 'remind', 'yaad', 'alarm', 'yaad dilana'],
    email: ['email', 'mail', 'gmail'],
    whatsapp: ['whatsapp', 'wa', 'wp', 'wapp'],
    sms: ['sms', 'text'],
    call: ['call', 'phone', 'dial', 'fon'],
    maps: ['map', 'maps', 'navigate', 'navigation', 'direction', 'route', 'raasta', 'rasta', 'pahuncha', 'pahunchna'],
    shop: ['amazon', 'flipkart', 'meesho', 'search', 'shopping', 'kharid', 'kharido', 'kharidna', 'dhundo', 'dhoondo', 'order']
  };
  const GFOLD = {};
  Object.keys(GROUPS).forEach(g => { GFOLD[g] = GROUPS[g].map(fold); });

  // tokens of a text, with folded shape kept alongside
  function toks(raw) {
    return tidy(raw).toLowerCase().split(/[^a-z0-9\u0900-\u097f@._]+/).filter(Boolean)
      .map(w => ({ w: w, f: fold(w) }));
  }

  // does the text hit this group's words (exact or near-miss)?
  function hits(raw, group) {
    const list = GFOLD[group] || [];
    return toks(raw).some(t => {
      if (STOP.has(t.w)) return false;
      if (list.indexOf(t.f) >= 0) return true;
      if (t.f.length < 4) return false;
      return list.some(k => k.length >= 4 && near(t.f, k));
    });
  }

  const has = (t, re) => re.test(t);

  // remove a list of words (case-insensitive) from a string
  function drop(s, words) {
    let out = ' ' + String(s || '') + ' ';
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

  const NAME_NOISE = ['bhai', 'yaar', 'please', 'pls', 'plz', 'mujhe', 'mera', 'meri', 'karo', 'kar', 'kardo', 'do', 'de',
    'bhejo', 'bhej', 'send', 'msg', 'message', 'whatsapp', 'whatapp', 'email', 'mail', 'call', 'sms', 'ko', 'ku', 'ki',
    'likho', 'likh', 'bolo', 'bol', 'abhi', 'zara', 'thoda', 'ek', 'na', 'pe', 'par', 'se', 'to', 'for', 'me', 'mein',
    'gmail', 'phone', 'dial', 'text', 'ji'];

  // koi bhi word jo kisi command group ka ho (ya uske kareeb ho) - use hata do
  function isCommandWord(w) {
    const f = fold(w);
    if (f.length < 3) return false;
    return Object.keys(GFOLD).some(g => GFOLD[g].some(k => k.length >= 3 && near(f, k)));
  }

  // command words aur filler hata ke asli content bachao (query / place / title ke liye)
  function contentWords(raw, extra) {
    const ex = (extra || []).map(x => String(x).toLowerCase());
    return toks(raw).filter(t => {
      if (t.w.length < 2) return false;
      if (STOP.has(t.w)) return false;
      if (ex.indexOf(t.w) >= 0) return false;
      if (isCommandWord(t.w)) return false;
      return true;
    }).map(t => t.w).join(' ');
  }

  // naam dhoondo: "yogesh ko", "yogesh ku", "msg karo yogesh ko", "whatsapp pe yogesh"
  function nameFrom(raw) {
    const r = tidy(raw);
    let m = r.match(/([A-Za-z\u0900-\u097f][\w\u0900-\u097f'’.]*(?:\s+[A-Za-z\u0900-\u097f][\w\u0900-\u097f'’.]*){0,3})\s+(?:ko|ku|koo|ko\b)\b/i);
    if (!m) m = r.match(/(?:pe|par|se|to|for)\s+([A-Za-z\u0900-\u097f][\w\u0900-\u097f'’.]*(?:\s+[A-Za-z\u0900-\u097f][\w\u0900-\u097f'’.]*){0,2})\s*$/i);
    if (!m) m = r.match(/\b(?:msg|message|mail|email|call|sms|whatsapp|phone)\s+(?:kardo|karo|kar|bhejo|bhej)\b\s*([A-Za-z\u0900-\u097f][\w\u0900-\u097f'’.]*)\s*$/i);
    if (!m) return null;
    const words = m[1].split(/\s+/).filter(w => w && NAME_NOISE.indexOf(w.toLowerCase()) < 0 && !isCommandWord(w));
    const name = words.slice(-3).join(' ').trim();
    return name.length > 1 ? name : null;
  }

  function parseWhen(raw) {
    const t = tidy(raw).toLowerCase();
    const d = new Date();
    let daySet = false;
    if (/\bparso\b|\bparson\b/.test(t)) { d.setDate(d.getDate() + 2); daySet = true; }
    else if (/\bkal\b|\bkaal\b|\btomorrow\b/.test(t)) { d.setDate(d.getDate() + 1); daySet = true; }
    else if (/\baaj\b|\baj\b|\btoday\b|\btonight\b/.test(t)) { daySet = true; }

    let m = t.match(/(\d{1,2})\s*(?:min|mins|minute|minutes|mint)\s*(?:baad|later|me|mein|bad)/);
    if (m) {
      d.setMinutes(d.getMinutes() + parseInt(m[1], 10));
      return { ms: d.getTime(), text: m[1] + ' minute baad' };
    }
    m = t.match(/(\d{1,2})\s*(?:ghant|ghante|ghanta|ghnta|hour|hours|hrs?)\s*(?:baad|later|bad)/);
    if (m) {
      d.setHours(d.getHours() + parseInt(m[1], 10));
      return { ms: d.getTime(), text: m[1] + ' ghante baad' };
    }

    let hh = null, mm = 0;
    m = t.match(/(\d{1,2})\s*(?::\s*(\d{2}))?\s*(?:baje|bje|bajey|baj|oclock|o'?clock|am|pm|bjy)/);
    if (m) {
      hh = parseInt(m[1], 10);
      mm = m[2] ? parseInt(m[2], 10) : 0;
      if (/pm/.test(t) && hh < 12) hh += 12;
      if (/am/.test(t) && hh === 12) hh = 0;
    } else if (/\bsubah\b|\bsubha\b|\bmorning\b/.test(t)) hh = 8;
    else if (/dopahar|afternoon/.test(t)) hh = 14;
    else if (/shaam|sham|evening|sandhya/.test(t)) hh = 18;
    else if (/raat|rat|night/.test(t)) hh = 21;

    if (hh !== null) {
      if (hh < 12 && /shaam|sham|evening|raat|rat|night|dopahar|afternoon/.test(t)) hh += 12;
      d.setHours(hh, mm, 0, 0);
      if (!daySet && d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
      return { ms: d.getTime(), text: d.toLocaleString('en-IN', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) };
    }
    return null;
  }

  // "ki main kal aa raha hu" / "ki: ..." / "bolo ki ..."
  function afterKi(raw) {
    const m = tidy(raw).match(/\b(?:ki|kii|kee|that|ki_)\b\s*[:\-]?\s*(.+)$/i);
    return m ? trimPunct(m[1]) : '';
  }

  function parse(text, ctx) {
    const raw = clean(tidy(text));
    const t = raw.toLowerCase();
    const out = { action: 'none', params: {}, say: '', missing: [], note: '' };
    if (!t) { out.say = 'Kuch likho ya bolo — jaise "Amazon pe headphones search karo".'; return out; }

    const phone = findPhone(t);
    const mail = findEmail(raw);

    /* ---------------- reminder ---------------- */
    if (hits(raw, 'reminder')) {
      const when = parseWhen(raw);
      let title = contentWords(raw, ['dila', 'dilao', 'dilado', 'set', 'lagao', 'lagado', 'laga', 'dena']);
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
    if (hits(raw, 'email')) {
      const to = mail || nameFrom(raw) || '';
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
        body = drop(raw.replace(mail || '', ' '), ['email', 'mail', 'gmail', 'bhejo', 'bhej', 'send', 'do', 'karo', 'kar', 'ko', 'ku',
          'subject', 'body', 'likho', 'likh', 'message', 'msg', 'ki', 'ek', 'na', 'please', 'pls', 'mujhe']);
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
    if (hits(raw, 'whatsapp')) {
      const to = phone || nameFrom(raw) || '';
      let msg = afterKi(raw);
      if (!msg) {
        const mm = raw.match(/(?:message|msg|likho|likh do|bolo|bol do|likhna)\s*[:\-]?\s*(.+)$/i);
        if (mm) msg = trimPunct(mm[1]);
      }
      msg = drop(msg, ['bhejo', 'bhej', 'do', 'send', 'karo', 'kar', 'kardo', 'please', 'pls', 'plz', 'na', 'abhi']);
      out.action = 'whatsapp';
      out.params = { to: to, message: msg };
      out.say = 'WhatsApp message taiyaar' + (to ? ' — ' + to : '') + '.';
      out.note = 'WhatsApp khulega message likha hua — Send tum dabana.';
      if (!to) out.missing.push('contact');
      if (!msg) out.missing.push('message');
      return out;
    }

    /* ---------------- sms ---------------- */
    if (hits(raw, 'sms')) {
      const to = phone || nameFrom(raw) || '';
      let msg = afterKi(raw);
      if (!msg) {
        const mm = raw.match(/(?:message|msg|likho|bolo|likh)\s*[:\-]?\s*(.+)$/i);
        if (mm) msg = trimPunct(mm[1]);
      }
      out.action = 'sms';
      out.params = { to: to, message: drop(msg, ['bhejo', 'bhej', 'do', 'send', 'karo', 'kar', 'kardo', 'please', 'pls']) };
      out.say = 'SMS taiyaar' + (to ? ' — ' + to : '') + '.';
      out.note = 'Messages app khulega — Send tum dabana.';
      if (!to) out.missing.push('number');
      return out;
    }

    /* ---------------- call ---------------- */
    if (hits(raw, 'call')) {
      const to = phone || nameFrom(raw) || '';
      out.action = 'call';
      out.params = { to: to };
      out.say = 'Call lagane ja raha hoon' + (to ? ' — ' + to : '') + '.';
      out.note = 'Dialer khulega — call tum dabate ho.';
      if (!to) out.missing.push('number');
      return out;
    }

    /* ---------------- maps ---------------- */
    if (hits(raw, 'maps')) {
      let place = contentWords(raw, ['google', 'googal', 'gogle', 'navigate', 'navigation', 'le', 'chalo', 'chal', 'jaana', 'jana',
        'ja', 'tak', 'start', 'pahuncha', 'pahunchna', 'batao', 'bata', 'kholo', 'khol']);
      out.action = 'maps';
      out.params = { place: place };
      out.say = 'Maps me navigation' + (place ? ' — ' + place : '') + '.';
      out.note = 'Google Maps khulega, navigation start ho jayega.';
      if (!place) out.missing.push('jagah ka naam');
      return out;
    }

    /* ---------------- shopping ---------------- */
    if (hits(raw, 'shop')) {
      let site = 'amazon';
      const tk = toks(raw).map(x => x.f);
      if (tk.some(f => f.length >= 5 && near(f, fold('flipkart')))) site = 'flipkart';
      else if (tk.some(f => f.length >= 4 && near(f, fold('meesho')))) site = 'meesho';
      let q = contentWords(raw, ['amazon', 'amazn', 'flipkart', 'flpkart', 'meesho', 'misheo', 'mesho', 'online', 'kholo', 'khol',
        'kharidne', 'kharidna', 'kharido', 'kharid', 'chahiye', 'chaiye']);
      out.action = 'shop';
      out.params = { site: site, query: q };
      out.say = SITES[site].name + ' pe search' + (q ? ': ' + q : '') + '.';
      out.note = 'Sirf search khulega. Payment main kabhi nahi karta.';
      if (!q) out.missing.push('kya dhundhna hai');
      return out;
    }

    out.say = 'Thoda clear bolo — kya karna hai? WhatsApp, email, call, SMS, maps, shopping ya reminder?';
    return out;
  }

  window.VGParse = {
    parse: parse,
    sites: SITES,
    // tests ke liye
    _fold: fold, _near: near, _hits: hits,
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
