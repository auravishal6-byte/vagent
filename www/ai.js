/* VAgent — AI brain: chat, intent classification, deep research (Gemini free tier) */
(function () {
  const API = 'https://generativelanguage.googleapis.com/v1beta/models/';

  function withCode(msg, code) { const e = new Error(msg); e.code = code; return e; }

  // Google kitna rukne ko keh raha hai ("retryDelay":"12s" / "Please retry in 12.3s")
  function retryMs(body) {
    const t = String(body || '');
    let m = t.match(/"retryDelay"\s*:\s*"([\d.]+)s"/);
    if (m) return Math.round(parseFloat(m[1]) * 1000);
    m = t.match(/retry in ([\d.]+)\s*s/i);
    if (m) return Math.round(parseFloat(m[1]) * 1000);
    return 0;
  }
  window.VGAI = window.VGAI || {};
  window.VGAI._retryMs = retryMs;

  /* async bridge so the UI never freezes while a request is in flight */
  let HTTP_SEQ = 0;
  const HTTP_WAIT = {};
  window.__vgHttp = function (id, res) {
    const w = HTTP_WAIT[id];
    if (!w) return;
    delete HTTP_WAIT[id];
    /* the Java bridge hands back a real object, the browser fallback a string */
    let payload = res;
    try { if (typeof payload !== 'string') payload = JSON.stringify(payload); } catch (e) { payload = String(payload); }
    try { w(payload); } catch (e) {}
  };

  function parseBody(raw) {
    if (raw && typeof raw === 'object') return raw;
    const str = String(raw == null ? '' : raw);
    try { return JSON.parse(str); }
    catch (e) {
      window.__vgLastRaw = str.slice(0, 400);
      throw withCode('Jawab padha nahi ja raha. Pehli line: ' + (str.split('\n')[0] || '(khaali)').slice(0, 160), 0);
    }
  }
  function httpAsync(kind, url, body, header, value) {
    return new Promise(function (resolve, reject) {
      const id = 'h' + (++HTTP_SEQ);
      HTTP_WAIT[id] = resolve;
      try {
        if (kind === 'post' && window.VAgent && window.VAgent.postJsonAsync) window.VAgent.postJsonAsync(url, body || '', header || '', value || '', id);
        else if (kind === 'get' && window.VAgent && window.VAgent.getJsonAsync) window.VAgent.getJsonAsync(url, header || '', value || '', id);
        else { delete HTTP_WAIT[id]; reject(new Error('no_bridge')); return; }
      } catch (e) { delete HTTP_WAIT[id]; reject(e); return; }
      setTimeout(function () {
        if (HTTP_WAIT[id]) { delete HTTP_WAIT[id]; reject(new Error('Internet slow hai ya nahi hai — dobara try karo.')); }
      }, 75000);
    });
  }

  function errText(status, body) {
    if (status === 400) {
      let m = '';
      try { const j = JSON.parse(body); m = (j.error && j.error.message) || ''; } catch (e) {}
      if (/API key not valid|API_KEY_INVALID|invalid.*key/i.test(m)) return 'Key galat hai — Settings > AI brain me key dobara paste karo (aistudio.google.com/apikey).';
      if (/not available|not supported|free tier|billing/i.test(m)) return 'Ye feature is key pe available nahi — ' + m;
      return 'Request theek nahi bani' + (m ? ': ' + m : '.') + ' Settings me model "Auto" kar do.';
    }
    if (status === 401 || status === 403) return 'Key accept nahi hui ya is model ki permission nahi. Settings > AI brain me "Auto model" dabao, ya nayi free key lo (aistudio.google.com/apikey).';
    if (status === 404) return 'Model ne jawab nahi diya (404). Settings > AI brain > "Test AI connection" dabao, jo likha aaye wahi bhej do.';
    if (status === 429) return 'Free limit khatam ho gayi. 1-2 minute ruk kar phir bhejo — free tier ki limit hai.';
    if (status >= 500) return 'Google ka server busy hai. Thodi der baad try karo.';
    try { const j = JSON.parse(body); return (j.error && j.error.message) || ('HTTP ' + status); } catch (e) { return 'HTTP ' + status; }
  }

  async function post(model, key, body) {
    const url = API + encodeURIComponent(model) + ':generateContent';
    if (window.VAgent && window.VAgent.postJsonAsync) {
      const res = parseBody(await httpAsync('post', url, JSON.stringify(body), 'x-goog-api-key', key));
      if (res.status < 200 || res.status >= 300) throw withCode(errText(res.status, res.body), res.status);
      return parseBody(res.body);
    }
    if (window.VAgent && window.VAgent.postJson) {
      const res = parseBody(window.VAgent.postJson(url, JSON.stringify(body), 'x-goog-api-key', key));
      if (res.status < 200 || res.status >= 300) throw withCode(errText(res.status, res.body), res.status);
      return parseBody(res.body);
    }
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body)
    });
    const txt = await r.text();
    if (!r.ok) throw withCode(errText(r.status, txt), r.status);
    return JSON.parse(txt);
  }

  function textOf(j) {
    try {
      const parts = j.candidates[0].content.parts || [];
      return parts.map(p => p.text || '').join('').trim();
    } catch (e) { return ''; }
  }

  function sourcesOf(j) {
    const out = [];
    try {
      const gm = j.candidates[0].groundingMetadata || {};
      const chunks = gm.groundingChunks || [];
      chunks.forEach(c => {
        const w = c.web || {};
        if (w.uri) out.push({ title: (w.title || w.uri).replace(/\s+/g, ' ').trim(), url: w.uri });
      });
    } catch (e) {}
    const seen = {};
    return out.filter(s => { const k = s.url.split('#')[0]; if (seen[k]) return false; seen[k] = 1; return true; });
  }

  /* ---------- one call: is this an action, or just chat? ---------- */
  async function classifyOrChat(text, opts) {
    const model = opts.model, key = opts.key;
    const contacts = (opts.contacts || []).map(c => c.name + ' = ' + c.phone).join(', ') || 'none saved';
    const history = (opts.history || []).slice(-8).map(h => (h.who === 'me' ? 'Vishal: ' : 'VAgent: ') + h.text).join('\n');
    const prompt =
      'You are VAgent, the assistant app of Vishal (Hinglish speaker in Chhattisgarh, India). Today is ' + new Date().toString() + '.\n' +
      'Decide what the user message is. Reply with ONLY valid JSON, no markdown, no code fences.\n\n' +
      'A) If it asks the phone to DO something, return an action:\n' +
      '{"action":"email|whatsapp|maps|shop|call|sms|reminder","params":{...},"reply":"short Hinglish line","missing":["..."]}\n' +
      'params: email{to,subject,body} whatsapp{to,message} maps{place} shop{site,query} call{to} sms{to,message} reminder{title,whenISO}\n' +
      'shop site must be amazon|flipkart|meesho. reminder whenISO is ISO-8601 local time.\n' +
      'Never invent an email address, phone number or place; if it is missing put it in missing.\n\n' +
      'B) If it is a question, a doubt, small talk or anything that just needs an answer, return:\n' +
      '{"action":"chat","reply":"<answer in Hinglish, warm, short — max 70 words, emojis ok>"}\n\n' +
      'C) If it asks for research or a detailed report, return {"action":"research","query":"<the topic>"}.\n\n' +
      'Saved contacts: ' + contacts + '.\n' +
      (history ? 'Recent chat:\n' + history + '\n' : '') +
      'User message: ' + text;

    const j = await post(model, key, {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.25, maxOutputTokens: 700, responseMimeType: 'application/json' }
    });
    const raw = textOf(j).replace(/^```(json)?/i, '').replace(/```$/, '').trim();
    let obj;
    try { obj = JSON.parse(raw); } catch (e) { return { action: 'chat', reply: raw || 'Samajh nahi aaya, phir bolo?' }; }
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
    return obj;
  }

  /* ---------- deep research: search-grounded, two calls ---------- */
  async function research(query, opts, onStage) {
    const model = opts.model, key = opts.key;

    onStage('search');
    const prompt =
      'Do deep research on this request from Vishal (India). Use Google Search and rely on what you actually find.\n' +
      'Topic: ' + query + '\n\n' +
      'Answer in this exact plain-text format, in Hinglish (Roman script) with English technical words:\n' +
      'JAWAB: <2-4 sentence direct answer, the bottom line first, with the specific numbers/dates/names you found>\n' +
      'DETAIL:\n- <concrete point with numbers, names, dates>\n- <point>\n- <point>\n- <4 to 8 points total>\n' +
      'If the search finds nothing useful, write JAWAB: Search se koi bharosemand result nahi mila. and say what was missing.\n' +
      'Never invent facts. Prefer recent information.';

    let j = await post(model, key, {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      tools: [{ google_search: {} }],
      generationConfig: { temperature: 0.35, maxOutputTokens: 1800 }
    });

    let text = textOf(j);
    let sources = sourcesOf(j);
    let grounded = sources.length > 0;

    if (!text) throw new Error('Report khaali aa gayi. Dobara try karo.');
    onStage('write');

    // no grounding sources: retry once without the tool so he still gets an answer, clearly marked
    if (!grounded) {
      try {
        const j2 = await post(model, key, {
          contents: [{ role: 'user', parts: [{ text: prompt + '\n\nNote: live search returned no sources. Answer from your own knowledge and say clearly in JAWAB that live sources were not found.' }] }],
          generationConfig: { temperature: 0.35, maxOutputTokens: 1600 }
        });
        const t2 = textOf(j2);
        if (t2) { text = t2; }
      } catch (e) { /* keep the first text */ }
    }
    return Object.assign(parseReport(text), { sources: sources, grounded: grounded, raw: text });
  }

  function parseReport(text) {
    const clean = String(text).replace(/\r/g, '');
    let title = '', answer = '', detail = [];
    const mj = clean.match(/JAWAB\s*:\s*([\s\S]*?)(?=\n\s*DETAIL\s*:|$)/i);
    const md = clean.match(/DETAIL\s*:\s*([\s\S]*)$/i);
    if (mj) answer = mj[1].trim();
    if (md) {
      detail = md[1].split('\n').map(l => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(l => l.length > 2);
    }
    if (!answer && !detail.length) {
      const paras = clean.split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
      answer = paras[0] || clean.slice(0, 400);
      detail = paras.slice(1).map(p => p.replace(/\n/g, ' ')).slice(0, 8);
    }
    if (!detail.length) {
      detail = answer.split(/(?<=\.)\s+/).slice(1, 7);
    }
    return { title: title, answer: answer, detail: detail };
  }


  /* ---------- photo question ---------- */
  async function askImage(dataUrl, prompt, opts) {
    const m = String(dataUrl).match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
    if (!m) throw new Error('Photo padh nahi paya.');
    const j = await post(opts.model, opts.key, {
      contents: [{ role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType: m[1], data: m[2] } }] }],
      generationConfig: { temperature: 0.4, maxOutputTokens: 800 }
    });
    const t = textOf(j);
    if (!t) throw new Error('Photo ka jawab khaali aaya. Dobara try karo.');
    return t;
  }

  window.VGAI = { classifyOrChat: classifyOrChat, research: research, parseReport: parseReport, askImage: askImage,
    _post: post, _textOf: textOf, _sourcesOf: sourcesOf, _errText: errText, _withCode: withCode, _http: httpAsync, _parse: parseBody,
    _retryMs: retryMs };
})();

/* ===== v1.2: live model discovery, clear errors, research that works on the free tier ===== */
(function () {
  const A = window.VGAI, post = A._post, textOf = A._textOf, sourcesOf = A._sourcesOf,
    errText = A._errText, withCode = A._withCode;
  const BASE = 'https://generativelanguage.googleapis.com/v1beta/';
  const BAD = /image|tts|transcribe|live|omni|embed|aqa|banana|-pro|pro-/i;
  const GOOD = ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3-flash-preview'];
  let MODELS = null, AUTO = '';

  async function httpGet(url, header, value) {
    if (window.VAgent && window.VAgent.getJsonAsync) {
      const r = A._parse(await A._http('get', url, '', header, value));
      if (r.status < 200 || r.status >= 300) throw withCode(errText(r.status, r.body), r.status);
      return r.body;
    }
    if (window.VAgent && window.VAgent.getJson) {
      const r = A._parse(window.VAgent.getJson(url, header, value));
      if (r.status < 200 || r.status >= 300) throw withCode(errText(r.status, r.body), r.status);
      return r.body;
    }
    const res = await fetch(url, { headers: header && value ? { [header]: value } : {} });
    const t = await res.text();
    if (!res.ok) throw withCode(errText(res.status, t), res.status);
    return t;
  }

  async function listModelsRaw(key) {
    let body;
    try {
      body = await httpGet(BASE + 'models?pageSize=200', 'x-goog-api-key', key);
    } catch (e) {
      if (e.code === 400) body = await httpGet(BASE + 'models', 'x-goog-api-key', key);
      else throw e;
    }
    const j = A._parse(body);
    const all = j.models || [];
    const usable = all.filter(m => (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0)
      .map(m => String(m.name || '').replace('models/', ''));
    return { all: all.map(m => String(m.name || '').replace('models/', '')), usable: usable };
  }

  async function listModels(key) {
    if (MODELS && MODELS.length) return MODELS;
    const r = await listModelsRaw(key);
    MODELS = r.usable;
    return MODELS;
  }

  async function testConnection(key) {
    if (!key) return { ok: false, text: 'Key khaali hai. Pehle Settings me Gemini key paste karo (aistudio.google.com/apikey).' };
    const tail = key.length > 6 ? key.slice(-4) : '';
    try {
      const r = await listModelsRaw(key);
      const head = 'Key: …' + tail + '\nListModels: HTTP 200\nTotal models: ' + r.all.length + '\nGenerate-capable: ' + r.usable.length;
      const names = r.usable.slice(0, 10).map(n => '  - ' + n).join('\n');
      if (!r.usable.length) {
        return { ok: false, text: head + '\nKoi model generateContent support nahi karta.\nSab models:\n' + r.all.slice(0, 10).map(n => '  - ' + n).join('\n') };
      }
      let genLine = '';
      const best = r.usable.filter(n => /hydrogen|flash/i.test(n) && !/image|tts|transcribe|live|omni|embed/i.test(n))[0] || r.usable[0];
      try {
        await post(best, key, {
          contents: [{ role: 'user', parts: [{ text: 'Say hi' }] }],
          generationConfig: { maxOutputTokens: 8 }
        });
        genLine = '\nGenerate test: HTTP 200 — chal raha hai (' + best + ')';
      } catch (e) {
        genLine = '\nGenerate test: HTTP ' + (e.code || 'network') + ' — ' + String(e.message || e).slice(0, 160);
      }
      return { ok: true, text: head + '\n' + names + (r.usable.length > 10 ? '\n  …' : '') + genLine };
    } catch (e) {
      const code = e.code || 0;
      let line = String(e.message || e);
      let extra = '';
      try { if (window.__vgLastRaw) extra = '\nRaw: ' + String(window.__vgLastRaw).replace(/\s+/g, ' ').slice(0, 160); } catch (x) {}
      return { ok: false, text: 'Key: …' + tail + '\nListModels: HTTP ' + (code || 'network') + '\n' + line.slice(0, 220) + extra };
    }
  }

  function pickModel(list, preferred) {
    if (preferred && list.indexOf(preferred) >= 0 && !BAD.test(preferred)) return preferred;
    for (let i = 0; i < GOOD.length; i++) if (list.indexOf(GOOD[i]) >= 0) return GOOD[i];
    const ok = list.filter(n => /flash|hydrogen/i.test(n) && !BAD.test(n));
    return ok[0] || list[0] || '';
  }

  async function autoModel(key, force) {
    if (AUTO && !force) return AUTO;
    const list = await listModels(key);
    AUTO = pickModel(list, '');
    if (!AUTO) throw withCode('Tumhari key se koi model nahi mila. Settings me "Test AI connection" dabao aur screenshot bhej do.', 0);
    return AUTO;
  }

  async function gen(key, model, body) {
    let m = model && model !== 'auto' ? model : await autoModel(key);
    try {
      const j = await post(m, key, body);
      j.__model = m;
      return j;
    } catch (e) {
      if (e.code === 404) {
        const m2 = await autoModel(key, true);
        if (m2 && m2 !== m) {
          const j = await post(m2, key, body);
          j.__model = m2;
          return j;
        }
      }
      throw e;
    }
  }

  /* ---------- free web search (no key) for research on the free tier ---------- */
  function stripTags(s) {
    return String(s).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
      .replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
  }
  function _unusedDdgUrl(u) {
    let x = String(u);
    const m = x.match(/[?&]uddg=([^&]+)/);
    if (m) { try { x = decodeURIComponent(m[1]); } catch (e) {} }
    if (x.indexOf('//') === 0) x = 'https:' + x;
    return x;
  }
  function parseDDG(html) {
    const out = [];
    const re = /<a[^>]+class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
    let m;
    while ((m = re.exec(html)) && out.length < 8) out.push({ url: ddgUrl(m[1]), title: stripTags(m[2]), snippet: '' });
    if (!out.length) {
      const lre = /<a[^>]+class="result-link"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
      let lm;
      while ((lm = lre.exec(html)) && out.length < 8) out.push({ url: ddgUrl(lm[1]), title: stripTags(lm[2]), snippet: '' });
    }
    const sre = /<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/g;
    let i = 0, sm;
    while ((sm = sre.exec(html)) && i < out.length) { out[i].snippet = stripTags(sm[1]); i++; }
    return out.filter(r => /^https?:/i.test(r.url) && r.title);
  }
  function xmlTag(xml, tag) {
    const m = xml.match(new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>'));
    if (!m) return '';
    return m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
  }

  async function webSearch(q) {
    const out = [];
    try {
      const xml = await httpGet('https://news.google.com/rss/search?q=' + encodeURIComponent(q) + '&hl=en-IN&gl=IN&ceid=IN:en', null, null);
      const items = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
      items.slice(0, 4).forEach(it => {
        const t = xmlTag(it, 'title'), l = xmlTag(it, 'link'), d = xmlTag(it, 'pubDate');
        if (t && l) out.push({ title: t, url: l, snippet: 'News' + (d ? ' · ' + d.slice(0, 16) : ''), kind: 'news' });
      });
    } catch (e) {}
    try {
      const body = await httpGet('https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=3&srsearch=' + encodeURIComponent(q), null, null);
      const j = JSON.parse(body);
      const titles = ((j.query && j.query.search) || []).map(x => x.title);
      for (let i = 0; i < Math.min(2, titles.length); i++) {
        try {
          const sb = await httpGet('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(titles[i].replace(/ /g, '_')), null, null);
          const sj = JSON.parse(sb);
          if (sj.extract) {
            out.push({
              title: sj.title || titles[i],
              url: (sj.content_urls && sj.content_urls.desktop && sj.content_urls.desktop.page) || ('https://en.wikipedia.org/wiki/' + encodeURIComponent(titles[i].replace(/ /g, '_'))),
              snippet: String(sj.extract).slice(0, 320), kind: 'wiki'
            });
          }
        } catch (e) {}
      }
    } catch (e) {}
    return out.slice(0, 6);
  }

  const REPORT_FMT = 'Answer in this exact plain-text format, in Hinglish (Roman script) with English technical words:\n' +
    'JAWAB: <2-4 sentence direct answer, bottom line first, with the specific numbers/dates/names>\n' +
    'DETAIL:\n- <concrete point with numbers, names, dates>\n- <point>\n- <4 to 8 points total>\n' +
    'If nothing useful is found, write JAWAB: Search se koi bharosemand result nahi mila.\nNever invent facts.';

  async function research(query, opts, onStage) {
    const key = opts.key, model = opts.model;
    let text = '', sources = [], used = 'none';

    onStage('search');
    try {
      const j = await gen(key, model, {
        contents: [{ role: 'user', parts: [{ text: 'Do deep research on this request from Vishal (India). Use Google Search and rely on what you actually find.\nTopic: ' + query + '\n\n' + REPORT_FMT }] }],
        tools: [{ google_search: {} }],
        generationConfig: { temperature: 0.35, maxOutputTokens: 1800 }
      });
      text = textOf(j); sources = sourcesOf(j); used = sources.length ? 'google' : 'google-no-src';
      if (j.__model) AUTO = j.__model;
    } catch (e) {
      if (!(e.code === 400 || e.code === 403 || e.code === 404)) throw e;
    }

    if (!text || !sources.length) {
      onStage('reading');
      const hits = await webSearch(query);
      if (hits.length) {
        sources = hits.map(h => ({ title: h.title, url: h.url }));
        const ctx = hits.map((h, i) => '[' + (i + 1) + '] ' + h.title + ' — ' + (h.snippet || '') + ' (' + h.url + ')').join('\n');
        const j2 = await gen(key, model, {
          contents: [{ role: 'user', parts: [{ text: 'These are live web search results for "' + query + '":\n' + ctx + '\n\nWrite the report using only these results.\n' + REPORT_FMT + '\nPut [1] [2] style markers where a point comes from a result.' }] }],
          generationConfig: { temperature: 0.3, maxOutputTokens: 1600 }
        });
        text = textOf(j2); used = 'web';
        if (j2.__model) AUTO = j2.__model;
      }
    }
    if (!text) {
      const j3 = await gen(key, model, {
        contents: [{ role: 'user', parts: [{ text: 'Topic: ' + query + '\n\n' + REPORT_FMT + '\nLive search is not available on this key. Answer from your own knowledge and say clearly in JAWAB that live sources were not checked.' }] }],
        generationConfig: { temperature: 0.35, maxOutputTokens: 1600 }
      });
      text = textOf(j3); used = 'none';
      if (j3.__model) AUTO = j3.__model;
    }
    onStage('write');
    const rep = A.parseReport(text);
    rep.sources = sources || [];
    rep.used = used;
    return rep;
  }

  async function classifyOrChat(text, opts) {
    const key = opts.key, model = opts.model;
    const contacts = (opts.contacts || []).map(c => c.name + ' = ' + c.phone).join(', ') || 'none saved';
    const history = (opts.history || []).slice(-8).map(h => (h.who === 'me' ? 'Vishal: ' : 'VAgent: ') + h.text).join('\n');
    const prompt =
      'You are VAgent, the assistant app of Vishal (Hinglish speaker in Chhattisgarh, India). Today is ' + new Date().toString() + '.\n' +
      'Decide what the user message is. Reply with ONLY valid JSON, no markdown.\n' +
      'A) If it asks the phone to DO something: {"action":"email|whatsapp|maps|shop|call|sms|reminder","params":{...},"reply":"short Hinglish line","missing":["..."]}\n' +
      'params: email{to,subject,body} whatsapp{to,message} maps{place} shop{site,query} call{to} sms{to,message} reminder{title,whenISO}\n' +
      'shop site must be amazon|flipkart|meesho. reminder whenISO is ISO-8601 local time. Never invent an address, number or place; put missing ones in missing.\n' +
      'B) If it is a question, doubt or small talk: {"action":"chat","reply":"<answer in Hinglish, warm, max 70 words, emojis ok>"}\n' +
      'C) If it asks for research or a report: {"action":"research","query":"<topic>"}\n' +
      'Saved contacts: ' + contacts + '.\n' + (history ? 'Recent chat:\n' + history + '\n' : '') +
      'User message: ' + text;
    const j = await gen(key, model, {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.25, maxOutputTokens: 700, responseMimeType: 'application/json' }
    });
    if (j.__model) AUTO = j.__model;
    const raw = textOf(j).replace(/^```(json)?/i, '').replace(/```$/, '').trim();
    let obj;
    try { obj = JSON.parse(raw); } catch (e) { return { action: 'chat', reply: raw || 'Samajh nahi aaya, phir bolo?' }; }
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
    return obj;
  }

  async function askImage(dataUrl, prompt, opts) {
    const m = String(dataUrl).match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
    if (!m) throw new Error('Photo padh nahi paya.');
    const j = await gen(opts.key, opts.model, {
      contents: [{ role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType: m[1], data: m[2] } }] }],
      generationConfig: { temperature: 0.4, maxOutputTokens: 800 }
    });
    if (j.__model) AUTO = j.__model;
    const t = textOf(j);
    if (!t) throw new Error('Photo ka jawab khaali aaya. Dobara try karo.');
    return t;
  }

  window.VGAI.classifyOrChat = classifyOrChat;
  window.VGAI.research = research;
  window.VGAI.askImage = askImage;
  window.VGAI.model = () => AUTO;
  window.VGAI.models = listModels;
  window.VGAI.modelsSync = () => MODELS;
  window.VGAI._setAuto = m => { if (m) AUTO = m; };
  window.VGAI.testConnection = testConnection;
})();

/* ===== v1.6: streaming replies (fast first token, ACTION: protocol) ===== */
(function () {
  const A = window.VGAI, errText = A._errText, withCode = A._withCode;
  const BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';
  let SEQ = 0;
  const STREAM = {};

  window.__vgStream = function (id, text) {
    const s = STREAM[id];
    if (!s) return;
    s.acc += text;
    try { s.onDelta(text, s.acc); } catch (e) {}
  };
  window.__vgStreamEnd = function (id, status, err) {
    const s = STREAM[id];
    if (!s) return;
    delete STREAM[id];
    if (status === 200) s.resolve(s.acc);
    else {
      const e = withCode(errText(status || 0, err || ''), status || 0);
      e.retryMs = A._retryMs ? A._retryMs(err || '') : 0;
      e.raw = String(err || '').slice(0, 300);
      s.reject(e);
    }
  };

  function pumpSSE(chunkText, id) {
    let buf = chunkText;
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (line.indexOf('data:') !== 0) continue;
      const d = line.slice(5).trim();
      if (!d || d === '[DONE]') continue;
      try {
        const o = JSON.parse(d);
        const parts = (((o.candidates || [])[0] || {}).content || {}).parts || [];
        const t = parts.map(x => x.text || '').join('');
        if (t) window.__vgStream(id, t);
      } catch (e) {}
    }
    return buf;
  }

  async function streamGen(model, key, body, onDelta) {
    const url = BASE + encodeURIComponent(model) + ':streamGenerateContent?alt=sse';
    const payload = JSON.stringify(body);
    const id = 'st' + (++SEQ);
    const p = new Promise(function (resolve, reject) { STREAM[id] = { onDelta: onDelta, acc: '', resolve: resolve, reject: reject }; });
    if (window.VAgent && window.VAgent.postStream) {
      window.VAgent.postStream(url, payload, 'x-goog-api-key', key, id);
      return p;
    }
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: payload });
      if (!res.ok) { const t = await res.text(); delete STREAM[id]; throw withCode(errText(res.status, t), res.status); }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const r = await reader.read();
        if (r.done) break;
        buf = pumpSSE(buf + dec.decode(r.value, { stream: true }), id);
      }
      window.__vgStreamEnd(id, 200, '');
      return p;
    } catch (e) {
      delete STREAM[id];
      throw e;
    }
  }

  let THINK_UNSUPPORTED = false;

  function deviceClock() {
    const d = new Date();
    const dateStr = d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const timeStr = d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    let tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
    return dateStr + ', ' + timeStr + (tz ? ' (' + tz + ')' : '');
  }

  function sysPrompt() {
    return 'You are VAgent, Vishal\'s phone assistant (Hinglish, India). Now: ' + deviceClock() + '. ' +
      'Answer in 2-3 short sentences, warm, emojis ok. Never say you lack date/time - you have it above.\n' +
      'Vishal ki spelling galat ho sakti hai aur sentence toota-phoota ho sakta hai (Hinglish, Hindi, English mix) - matlab se samajh lo, spelling par mat ruko, dobara mat poochho. Sirf jab kaam hi clear na ho tab ek chhota sawaal poochho.\n' +
      'If he asks the phone to DO something, reply with one line only: ACTION:{"action":"email|whatsapp|maps|shop|call|sms|reminder","params":{...},"reply":"short Hinglish","missing":[]}\n' +
      'If he wants research: ACTION:{"action":"research","query":"..."}';
  }

  async function streamChat(key, model, text, opts, onDelta) {
    const contacts = (opts.contacts || []).slice(0, 8).map(c => c.name + '=' + c.phone).join(', ');
    const gen = { temperature: 0.4, maxOutputTokens: 900 };
    if (!THINK_UNSUPPORTED) gen.thinkingConfig = { thinkingBudget: 0 };
    const body = {
      systemInstruction: { parts: [{ text: sysPrompt() }] },
      contents: [{ role: 'user', parts: [{ text: (contacts ? 'Contacts: ' + contacts + '\n' : '') + text }] }],
      generationConfig: gen
    };
    const first = model && model !== 'auto' ? model : (opts.savedModel || A.model() || await pickFast(key));
    let pool = (opts.models && opts.models.length) ? opts.models.slice() : null;
    if (!pool) { try { pool = await A.models(key); } catch (e) { pool = []; } }
    const ordered = [first].concat((pool || []).filter(x => x && x !== first)).slice(0, 4);
    let lastErr = null, waits = [];
    for (let i = 0; i < ordered.length; i++) {
      const cand = ordered[i];
      try {
        const t = await streamGen(cand, key, body, onDelta);
        if (A._setAuto) A._setAuto(cand);
        return t;
      } catch (e) {
        lastErr = e;
        if (e.code === 400 && /thinking|thought/i.test(String(e.message)) && !THINK_UNSUPPORTED) {
          THINK_UNSUPPORTED = true;
          delete body.generationConfig.thinkingConfig;
          try {
            const t = await streamGen(cand, key, body, onDelta);
            if (A._setAuto) A._setAuto(cand);
            return t;
          } catch (e2) { lastErr = e2; }
        }
        if (lastErr.code === 429 || lastErr.code === 503) { waits.push(lastErr.retryMs || 0); continue; }
        if (lastErr.code === 404) continue;
        throw lastErr;
      }
    }
    const waitMs = Math.min(90000, Math.max(3000, waits.length ? Math.max.apply(null, waits) : 8000));
    const err = withCode('Free limit lag gayi', (lastErr && lastErr.code) || 429);
    err.retryMs = waitMs;
    err.allLimited = !!(lastErr && (lastErr.code === 429 || lastErr.code === 503));
    throw err;
  }

  function scoreModel(n) {
    let sc = 0;
    if (/hydrogen/i.test(n)) sc += 8;
    if (/flash-lite/i.test(n)) sc += 6; else if (/flash/i.test(n)) sc += 4;
    if (/image|tts|transcribe|live|omni|embed|banana|veo|imagen/i.test(n)) sc -= 12;
    if (/(^|[-_])pro([-_]|$)/i.test(n)) sc -= 6;
    return sc;
  }
  async function pickFast(key) {
    const list = await A.models(key);
    if (!list || !list.length) throw withCode('Tumhari key se koi model nahi mila. Settings me "Test AI connection" dabao aur screenshot bhej do.', 0);
    const sorted = list.slice().sort((a, b) => scoreModel(b) - scoreModel(a));
    return sorted[0];
  }

  window.VGAI.streamChat = streamChat;
})();
