/* =========================================================
   SUL STUDIO — admin panel
   Edits content/site.json with a live preview, keeps a draft
   in this browser, and publishes to GitHub in one commit.
   ========================================================= */
(function () {
  'use strict';

  var ROOT = '../';
  var LS = { draft: 'sul.draft', gh: 'sul.gh', tab: 'sul.tab', lastPub: 'sul.lastPublish', page: 'sul.pageSel' };
  var FONTS = ['Pixelify Sans', 'Silkscreen', 'Press Start 2P', 'VT323', 'Clash Display', 'Satoshi', 'General Sans', 'Cabinet Grotesk', 'Chivo', 'Fraunces', 'Space Grotesk', 'Poppins', 'Inter', 'Playfair Display', 'DM Serif Display', 'Abril Fatface', 'Alfa Slab One', 'Unbounded', 'Syne', 'Rubik Mono One', 'Bagel Fat One', 'Righteous', 'Chewy', 'Gloock', 'Monoton', 'Press Start 2P', 'System', 'Georgia', 'Courier'];
  var SOCIALS = ['instagram', 'youtube', 'tiktok', 'soundcloud', 'spotify', 'x', 'discord', 'twitch', 'beatstars', 'email', 'link'];

  var S = {
    cfg: null, published: '', assets: {}, open: {}, tab: 'start', pageSel: '',
    history: [], future: [], snap: '', ready: false, pvReady: false, pvPage: ''
  };

  /* ================= helpers ================= */
  function $(s, r) { return (r || document).querySelector(s); }
  function el(tag, attrs) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'text') e.textContent = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k === 'class') e.className = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) add(e, arguments[i]);
    return e;
  }
  function add(p, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(function (x) { add(p, x); });
    else p.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function uid(p) { return (p || 'id') + '-' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3); }
  function slug(s) { return String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40); }
  function escHtml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function debounce(fn, ms) { var t; return function () { var a = arguments, s = this; clearTimeout(t); t = setTimeout(function () { fn.apply(s, a); }, ms); }; }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }

  var toastT;
  function toast(msg, kind, ms) {
    var t = $('#toast'); t.textContent = msg; t.className = 'show' + (kind ? ' ' + kind : '');
    clearTimeout(toastT); toastT = setTimeout(function () { t.className = ''; }, ms || 2600);
  }
  function modal(build) {
    var m = $('#modal'); m.innerHTML = ''; var box = el('div', { class: 'modal-box' });
    var close = function () { m.hidden = true; m.innerHTML = ''; document.removeEventListener('keydown', onKey); };
    var onKey = function (e) { if (e.key === 'Escape') close(); };
    build(box, close); m.appendChild(box); m.hidden = false;
    m.onclick = function (e) { if (e.target === m) close(); };
    document.addEventListener('keydown', onKey);
    var f = box.querySelector('input, button.primary, button'); if (f) setTimeout(function () { f.focus(); }, 30);
    return close;
  }
  function confirmBox(title, text, okLabel, danger) {
    return new Promise(function (res) {
      modal(function (b, close) {
        add(b, [el('h2', { text: title }), el('p', { text: text }),
          el('div', { class: 'acts' },
            el('button', { class: 'ab', text: 'Cancel', onclick: function () { close(); res(false); } }),
            el('button', { class: 'ab ' + (danger ? 'danger' : 'primary'), text: okLabel || 'OK', onclick: function () { close(); res(true); } }))]);
      });
    });
  }

  /* ---- base64 / files ---- */
  function utf8ToB64(str) {
    var bytes = new TextEncoder().encode(str), bin = '', CH = 0x8000;
    for (var i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(bin);
  }
  function b64ToUtf8(b64) {
    var bin = atob(b64.replace(/\s/g, '')), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function dataUrlB64(d) { return String(d).split(',')[1] || ''; }
  function dataUrlBytes(d) {
    var bin = atob(dataUrlB64(d)), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  function readDataUrl(blob) {
    return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = rej; r.readAsDataURL(blob); });
  }
  function download(name, blob) {
    var a = el('a', { href: URL.createObjectURL(blob), download: name }); document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  /* ---- IndexedDB for uploaded files waiting to be published ---- */
  var dbP = null;
  function db() {
    if (dbP) return dbP;
    dbP = new Promise(function (res) {
      try {
        var r = indexedDB.open('sul-studio', 1);
        r.onupgradeneeded = function () { r.result.createObjectStore('files'); };
        r.onsuccess = function () { res(r.result); };
        r.onerror = function () { res(null); };
      } catch (e) { res(null); }
    });
    return dbP;
  }
  function idb(mode, fn) {
    return db().then(function (d) {
      if (!d) return null;
      return new Promise(function (res) {
        var tx = d.transaction('files', mode), st = tx.objectStore('files'), out = fn(st);
        tx.oncomplete = function () { res(out && out.result !== undefined ? out.result : null); };
        tx.onerror = function () { res(null); };
      });
    });
  }
  function idbPut(path, rec) { return idb('readwrite', function (s) { s.put(rec, path); }); }
  function idbDel(path) { return idb('readwrite', function (s) { s.delete(path); }); }
  function idbAll() {
    return db().then(function (d) {
      if (!d) return {};
      return new Promise(function (res) {
        var out = {}, tx = d.transaction('files', 'readonly'), req = tx.objectStore('files').openCursor();
        req.onsuccess = function () { var c = req.result; if (c) { out[c.key] = c.value; c.continue(); } };
        tx.oncomplete = function () { res(out); }; tx.onerror = function () { res(out); };
      });
    });
  }
  var pendingMeta = {}; // path -> {committed, t}

  /* ---- asset urls for thumbnails ---- */
  function assetUrl(p) {
    p = String(p || '').trim(); if (!p) return '';
    if (S.assets[p]) return S.assets[p];
    if (/^(https?:|data:|blob:)/i.test(p)) return p;
    if (/^(www\.)?[a-z0-9\-]+(\.[a-z0-9\-]+)+\//i.test(p) && !/^(uploads|assets|content)\//i.test(p)) return 'https://' + p;
    return ROOT + p.replace(/^\.?\//, '');
  }
  function ytId(u) { var m = String(u || '').match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/); return m ? m[1] : ''; }
  function isVid(u) { return /\.(mp4|webm|mov|m4v|ogv)(\?|#|$)/i.test(String(u || '')) || /^data:video\//i.test(String(S.assets[u] || u || '')); }
  function thumbFor(src, thumb) {
    if (thumb) return { kind: 'img', url: assetUrl(thumb) };
    var y = ytId(src); if (y) return { kind: 'img', url: 'https://img.youtube.com/vi/' + y + '/hqdefault.jpg' };
    if (/vimeo\.com/i.test(src || '')) return { kind: 'none', url: '' };
    if (isVid(src)) return { kind: 'video', url: assetUrl(src) };
    return { kind: src ? 'img' : 'none', url: assetUrl(src) };
  }

  /* ================= upload processing ================= */
  var MAX_IMG = 2400;
  function processImage(file) {
    return new Promise(function (res) {
      if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) return res(file); // gif/svg/etc untouched
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var w = img.naturalWidth, h = img.naturalHeight;
        if (w <= MAX_IMG && h <= MAX_IMG && file.size <= 1.5 * 1024 * 1024) return res(file);
        var k = Math.min(1, MAX_IMG / Math.max(w, h)), c = document.createElement('canvas');
        c.width = Math.round(w * k); c.height = Math.round(h * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(function (b) {
          if (b && b.type === 'image/webp' && b.size < file.size) return res(b);
          if (/jpe?g/i.test(file.type)) c.toBlob(function (j) { res(j && j.size < file.size ? j : file); }, 'image/jpeg', 0.9);
          else res(file);
        }, 'image/webp', 0.9);
      };
      img.onerror = function () { URL.revokeObjectURL(url); res(file); };
      img.src = url;
    });
  }
  var EXT = { 'audio/mpeg': '.mp3', 'audio/mp3': '.mp3', 'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/wave': '.wav', 'audio/ogg': '.ogg', 'audio/mp4': '.m4a', 'audio/x-m4a': '.m4a', 'audio/aac': '.aac', 'audio/flac': '.flac', 'image/webp': '.webp', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/svg+xml': '.svg', 'image/avif': '.avif', 'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov' };
  function uploadFile(file, allowVideo, kind) {
    var isImage = /^image\//.test(file.type), isVideo = /^video\//.test(file.type);
    var isAudio = /^audio\//.test(file.type) || /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(file.name || '');
    if (kind === 'any' || kind === 'font') {
      var isFont = /\.(ttf|otf|woff2?)$/i.test(file.name || ''), isMidi = /\.(midi?)$/i.test(file.name || '');
      if (kind === 'font' && !isFont) { toast('Pick a font file (.ttf, .otf, .woff, .woff2)', 'bad'); return Promise.resolve(null); }
      if (isFont || isMidi || (isAudio && !isVideo)) {
        if (file.size > 20 * 1024 * 1024) { toast('“' + file.name + '” is over 20 MB — please use a smaller file', 'bad', 5000); return Promise.resolve(null); }
        var nm = slug(String(file.name || 'file').replace(/\.[^.]+$/, '')) || 'file', ex = (String(file.name).match(/\.[a-z0-9]+$/i) || ['.bin'])[0].toLowerCase();
        var pth = 'uploads/' + nm + '-' + Date.now().toString(36) + ex;
        return readDataUrl(file).then(function (data) { S.assets[pth] = data; pendingMeta[pth] = { committed: false, t: Date.now() }; return idbPut(pth, { data: data, committed: false, t: Date.now() }).then(function () { return pth; }); });
      }
      allowVideo = true; kind = '';
    }
    if (kind === 'audio') {
      if (!isAudio) { toast('Pick an audio file (mp3, wav, ogg, m4a)', 'bad'); return Promise.resolve(null); }
      if (file.size > 20 * 1024 * 1024) { toast('That song is over 20 MB — export it as an mp3 (192 kbps) to make it smaller', 'bad', 5000); return Promise.resolve(null); }
      isImage = false;
    } else if (!isImage && !(allowVideo && isVideo)) { toast(allowVideo ? 'Pick an image or a video file' : 'Pick an image file (png, jpg, webp, gif)', 'bad'); return Promise.resolve(null); }
    if (isVideo && file.size > 45 * 1024 * 1024) { toast('That video is over 45 MB — upload it to YouTube and paste the link instead', 'bad', 5000); return Promise.resolve(null); }
    if (isImage && file.size > 25 * 1024 * 1024) { toast('That image is over 25 MB — please export a smaller one', 'bad', 4000); return Promise.resolve(null); }
    var name = slug(String(file.name || 'file').replace(/\.[^.]+$/, '')) || 'file';
    return (isImage ? processImage(file) : Promise.resolve(file)).then(function (blob) {
      var ext = EXT[blob.type] || (String(file.name).match(/\.[a-z0-9]+$/i) || ['.bin'])[0].toLowerCase();
      var path = 'uploads/' + name + '-' + Date.now().toString(36) + ext;
      return readDataUrl(blob).then(function (data) {
        S.assets[path] = data;
        pendingMeta[path] = { committed: false, t: Date.now() };
        return idbPut(path, { data: data, committed: false, t: Date.now() }).then(function () { return path; });
      });
    });
  }
  function pickFiles(accept, multiple) {
    return new Promise(function (res) {
      var i = el('input', { type: 'file', accept: accept }); if (multiple) i.multiple = true;
      i.style.display = 'none'; document.body.appendChild(i);
      i.onchange = function () { res(Array.prototype.slice.call(i.files || [])); i.remove(); };
      i.click();
    });
  }

  /* ================= state / history / sync ================= */
  function normalize(c) {
    c = c && typeof c === 'object' ? c : {};
    ['meta', 'brand', 'intro', 'theme', 'background', 'animations', 'header', 'footer', 'announcement', 'music', 'icons', 'game', 'tools', 'editor'].forEach(function (k) { if (!c[k] || typeof c[k] !== 'object' || Array.isArray(c[k])) c[k] = {}; });
    ['assets', 'textures', 'templates', 'hiddenTemplates', 'fonts', 'midiSkins', 'hiddenSkins'].forEach(function (k) { if (!Array.isArray(c.editor[k])) c.editor[k] = []; });
    if (typeof c.editor.defaultSkin !== 'string') c.editor.defaultSkin = 'site';
    c.editor.midiSkins.forEach(function (a) { if (!a.id) a.id = uid('sk'); });
    c.editor.fonts.forEach(function (a) { if (!a.id) a.id = uid('ef'); });
    if (!c.editor.cloud || typeof c.editor.cloud !== 'object') c.editor.cloud = { enabled: true, url: '', anonKey: '', bucket: 'projects' };
    c.editor.assets.forEach(function (a) { if (!a.id) a.id = uid('ea'); }); c.editor.textures.forEach(function (a) { if (!a.id) a.id = uid('et'); }); c.editor.templates.forEach(function (a) { if (!a.id) a.id = uid('etp'); });
    if (!c.tools.items || typeof c.tools.items !== 'object' || Array.isArray(c.tools.items)) c.tools.items = {};
    if (!Array.isArray(c.tools.order)) c.tools.order = [];
    if (!Array.isArray(c.tools.textures)) c.tools.textures = [];
    c.tools.textures.forEach(function (t) { if (!t.id) t.id = uid('tx'); });
    ['socials', 'pages', 'kits', 'galleryCategories', 'gallery', 'reviews', 'popups'].forEach(function (k) { if (!Array.isArray(c[k])) c[k] = []; });
    if (!Array.isArray(c.music.tracks)) c.music.tracks = [];
    if (!Array.isArray(c.game.images)) c.game.images = [];
    c.game.images = c.game.images.map(function (x) { return typeof x === 'string' ? { id: uid('gi'), src: x } : x; }).filter(function (x) { return x && typeof x === 'object'; });
    c.popups.forEach(function (p) { if (!p.id) p.id = uid('pop'); });
    if (!c.pages.length) c.pages.push({ id: 'home', title: 'HOME', inNav: true, sections: [] });
    c.pages.forEach(function (p, i) { if (!p.id) p.id = 'page-' + (i + 1); if (!Array.isArray(p.sections)) p.sections = []; p.sections.forEach(function (s) { if (!s.id) s.id = uid('s'); }); });
    c.kits.forEach(function (k) { if (!k.id) k.id = uid('k'); });
    c.gallery.forEach(function (g) { if (!g.id) g.id = uid('g'); });
    c.galleryCategories.forEach(function (g) { if (!g.id) g.id = slug(g.label) || uid('c'); });
    return c;
  }
  var json = function (c) { return JSON.stringify(c); };
  var pushHistory = debounce(function () {
    var now = json(S.cfg);
    if (now !== S.snap) { S.history.push(S.snap); if (S.history.length > 80) S.history.shift(); S.snap = now; S.future = []; updateUndo(); }
  }, 450);
  var saveDraft = debounce(function () {
    var ok = lsSet(LS.draft, json(S.cfg));
    if (!ok && !saveDraft.warned) { saveDraft.warned = true; toast('Browser storage is full — publish soon so you don’t lose edits', 'bad', 5000); }
  }, 300);
  var syncPreview = debounce(function () { sendPreview(false); }, 110);
  function changed() {
    if (!S.ready) return;
    pushHistory(); saveDraft(); syncPreview(); updateStatus();
  }
  function flushHistory() { var now = json(S.cfg); if (now !== S.snap) { S.history.push(S.snap); S.snap = now; S.future = []; } }
  function undo() {
    flushHistory(); if (!S.history.length) return;
    S.future.push(json(S.cfg)); S.cfg = JSON.parse(S.history.pop()); S.snap = json(S.cfg);
    afterJump(); toast('Undone');
  }
  function redo() {
    if (!S.future.length) return;
    S.history.push(json(S.cfg)); S.cfg = JSON.parse(S.future.pop()); S.snap = json(S.cfg);
    afterJump(); toast('Redone');
  }
  function afterJump() { snapshotPageIds(); saveDraft(); sendPreview(false); renderTab(); updateStatus(); updateUndo(); }
  function updateUndo() { $('#btn-undo').disabled = !S.history.length && json(S.cfg) === S.snap; $('#btn-redo').disabled = !S.future.length; }
  function pendingPaths() {
    var txt = json(S.cfg);
    return Object.keys(pendingMeta).filter(function (p) { return !pendingMeta[p].committed && txt.indexOf(JSON.stringify(p).slice(1, -1)) >= 0; });
  }
  function dirty() { return json(S.cfg) !== S.published || pendingPaths().length > 0; }
  function updateStatus() {
    var st = $('#status'), gh = ghCfg();
    var d = dirty();
    st.innerHTML = '<span class="dot' + (d ? ' warn' : '') + '"></span>' + (d ? 'Unpublished changes (saved as draft)' : 'Everything is published') + (gh.ok ? '' : ' · GitHub not connected');
    updateUndo();
  }

  /* ---- preview ---- */
  var pv = null;
  function sendPreview(replay) {
    if (!pv || !S.pvReady || !pv.contentWindow) return;
    pv.contentWindow.postMessage({ type: 'sul:config', config: S.cfg, assets: S.assets, replay: !!replay }, location.origin);
  }
  function pvPost(msg) { if (pv && S.pvReady) pv.contentWindow.postMessage(msg, location.origin); }
  function pvGoto(pageId, sid) {
    if (!pageId) return;
    pvPost({ type: 'sul:goto', page: pageId });
    if (sid) setTimeout(function () { pvPost({ type: 'sul:scrollto', sid: sid }); }, 700);
  }
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || !e.data) return;
    if (e.data.type === 'sul:ready') { S.pvReady = true; if (S.cfg) sendPreview(true); }
    if (e.data.type === 'sul:route') { S.pvPage = e.data.page; var sel = $('#pv-page'); if (sel) sel.value = e.data.page; }
  });
  var pvWidth = 1440;
  function layoutPreview() {
    var stage = $('#pv-stage'), r = stage.getBoundingClientRect();
    if (!r.width) return;
    var k = Math.min(1, (r.width - 16) / pvWidth);
    pv.style.width = pvWidth + 'px';
    pv.style.height = Math.round((r.height - 8) / k) + 'px';
    pv.style.transform = 'translateX(-50%) scale(' + k + ')';
    pv.style.top = '4px';
  }
  function fillPageSelect() {
    var sel = $('#pv-page'); sel.innerHTML = '';
    S.cfg.pages.forEach(function (p) { sel.appendChild(el('option', { value: p.id, text: 'Page: ' + (p.title || p.id) })); });
    if (S.pvPage) sel.value = S.pvPage;
  }

  /* ================= GitHub ================= */
  /* ---- password lock (PBKDF2 + AES-GCM, all in the browser) ---- */
  var ITER = 310000;
  function b64(u8) { var s = ''; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); }
  function unb64(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function deriveKey(pw, salt, iter) {
    return crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    });
  }
  function encObj(key, obj) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode(JSON.stringify(obj)))
      .then(function (ct) { return { iv: b64(iv), ct: b64(new Uint8Array(ct)) }; });
  }
  function decObj(key, blob) {
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(blob.iv) }, key, unb64(blob.ct))
      .then(function (pt) { return JSON.parse(new TextDecoder().decode(pt)); });
  }
  function adminPath() { return location.pathname.replace(/index\.html$/, '').replace(/\/?$/, '/'); }
  function validLock(l) { return !!(l && l.salt && l.iv && l.ct && l.iter); }
  function makeLock(key, saltB64) {
    return encObj(key, { path: adminPath(), t: Date.now() }).then(function (blob) {
      return { v: 1, salt: saltB64, iter: ITER, iv: blob.iv, ct: blob.ct, t: Date.now() };
    });
  }
  function rememberSessionKey(key, salt) {
    return crypto.subtle.exportKey('raw', key).then(function (raw) {
      try { sessionStorage.setItem('sul.adminKey', JSON.stringify({ k: b64(new Uint8Array(raw)), salt: salt })); } catch (e) {}
    });
  }
  function sessionKeyFor(salt) {
    var d = null; try { d = JSON.parse(sessionStorage.getItem('sul.adminKey') || 'null'); } catch (e) {}
    if (!d || d.salt !== salt) return Promise.resolve(null);
    return crypto.subtle.importKey('raw', unb64(d.k), 'AES-GCM', true, ['encrypt', 'decrypt']).catch(function () { return null; });
  }

  /* GitHub settings: repo info in plain text, token encrypted with your password */
  function ghMeta() { var c = {}; try { c = JSON.parse(lsGet(LS.gh) || '{}') || {}; } catch (e) { c = {}; } return c; }
  function ghCfg() {
    var m = ghMeta();
    var c = { owner: m.owner || '', repo: m.repo || '', branch: m.branch || 'main', path: m.path || 'content/site.json', token: S.token || '' };
    c.ok = !!(c.owner && c.repo && c.token);
    return c;
  }
  function saveGh(c) {
    S.token = c.token || '';
    var meta = { owner: c.owner, repo: c.repo, branch: c.branch, path: c.path };
    var done = function () { lsSet(LS.gh, JSON.stringify(meta)); };
    if (!S.token || !S.key) { done(); return Promise.resolve(); }
    return encObj(S.key, { t: S.token }).then(function (tok) { meta.tok = tok; meta.salt = S.lockSalt; done(); });
  }
  function unlockToken() {
    var m = ghMeta();
    if (m.token) { // older plain-text token -> encrypt it now
      S.token = m.token; delete m.token;
      return saveGh({ owner: m.owner, repo: m.repo, branch: m.branch, path: m.path, token: S.token });
    }
    if (!m.tok || m.salt !== S.lockSalt) { S.token = ''; return Promise.resolve(); }
    return decObj(S.key, m.tok).then(function (d) { S.token = d.t || ''; }).catch(function () { S.token = ''; });
  }
  function gh(method, path, body, accept) {
    var c = ghCfg();
    return fetch('https://api.github.com/repos/' + encodeURIComponent(c.owner) + '/' + encodeURIComponent(c.repo) + path, {
      method: method,
      headers: { 'Authorization': 'Bearer ' + c.token, 'Accept': accept || 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store'
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) {
        var msg = t; try { msg = JSON.parse(t).message || t; } catch (e) {}
        var err = new Error(r.status + ': ' + msg); err.status = r.status; throw err;
      });
      return accept && accept.indexOf('raw') >= 0 ? r.text() : r.json();
    });
  }
  function ghErrorText(err) {
    var s = err && err.status;
    if (s === 401) return 'GitHub says the token is wrong or expired. Make a new token and paste it in Publish & Settings.';
    if (s === 403) return 'The token is not allowed to write to this repo. Give it “Contents: Read and write” access for this repository.';
    if (s === 404) return 'Repo or branch not found. Check the owner, repo name and branch (and that the token can see this repo).';
    if (s === 409 || s === 422) return 'GitHub rejected the update (' + err.message + '). Try Publish again.';
    if (err && /Failed to fetch|NetworkError/i.test(err.message)) return 'Could not reach GitHub — check your internet connection.';
    return (err && err.message) || 'Unknown error';
  }
  function ghLoadConfig() {
    var c = ghCfg();
    return gh('GET', '/contents/' + c.path.split('/').map(encodeURIComponent).join('/') + '?ref=' + encodeURIComponent(c.branch), null, 'application/vnd.github.raw+json')
      .then(function (txt) { return JSON.parse(txt); });
  }
  function publishCommit(files, message, progress) {
    var c = ghCfg(), br = encodeURIComponent(c.branch), headSha;
    progress(5, 'Checking your repo…');
    return gh('GET', '/git/ref/heads/' + br).then(function (ref) {
      headSha = ref.object.sha;
      return gh('GET', '/git/commits/' + headSha);
    }).then(function (commit) {
      var done = 0, tree = [];
      var seq = Promise.resolve();
      files.forEach(function (f) {
        seq = seq.then(function () {
          return gh('POST', '/git/blobs', { content: f.b64, encoding: 'base64' }).then(function (b) {
            tree.push({ path: f.path, mode: '100644', type: 'blob', sha: b.sha });
            done++; progress(10 + Math.round(done / files.length * 70), 'Uploading ' + done + ' of ' + files.length + '…');
          });
        });
      });
      return seq.then(function () { return gh('POST', '/git/trees', { base_tree: commit.tree.sha, tree: tree }); });
    }).then(function (t) {
      progress(85, 'Saving…');
      return gh('POST', '/git/commits', { message: message, tree: t.sha, parents: [headSha] });
    }).then(function (nc) {
      progress(95, 'Going live…');
      return gh('PATCH', '/git/refs/heads/' + br, { sha: nc.sha, force: false }).then(function () { return nc; });
    });
  }

  /* ================= lint (catch mistakes before publishing) ================= */
  function lint() {
    var c = S.cfg, out = [], ids = {}, pageIds = {};
    c.pages.forEach(function (p) {
      if (pageIds[p.id]) out.push('Two pages share the address “' + p.id + '”. Give each page a different address.');
      pageIds[p.id] = 1;
    });
    function checkLink(l, where) {
      l = String(l || '').trim();
      if (/^#\//.test(l)) { var id = decodeURIComponent(l.slice(2)); if (id && !pageIds[id]) out.push(where + ' links to page “' + id + '” which doesn’t exist.'); }
      if (/^javascript:/i.test(l)) out.push(where + ' has a link that is not allowed.');
    }
    c.kits.forEach(function (k, i) {
      var n = 'Kit “' + (k.title || '#' + (i + 1)) + '”';
      if (k.visible !== false && !k.soldOut && !String(k.link || '').trim()) out.push(n + ' has no link — its button will be greyed out.');
      if (!k.image) out.push(n + ' has no picture.');
      checkLink(k.link, n);
    });
    c.gallery.forEach(function (g, i) { if (!g.src) out.push('Gallery item “' + (g.title || '#' + (i + 1)) + '” has no image/video.'); });
    var cats = {}; c.galleryCategories.forEach(function (g) { if (cats[g.id]) out.push('Two gallery categories have the same id “' + g.id + '”.'); cats[g.id] = 1; });
    c.gallery.forEach(function (g) { if (g.category && !cats[g.category]) out.push('“' + (g.title || 'A gallery item') + '” is in a category that was deleted — pick a new one.'); });
    c.pages.forEach(function (p) {
      p.sections.forEach(function (s) {
        var n = 'Section “' + (s.title || TYPES[s.type] && TYPES[s.type].label || s.type) + '” on ' + (p.title || p.id);
        if (ids[s.id]) out.push(n + ' has a duplicate id.'); ids[s.id] = 1;
        (s.buttons || []).concat(s.links || []).forEach(function (b) { checkLink(b.link, n); });
        if (s.moreLink) checkLink(s.moreLink, n);
        if (s.type === 'gallery' && s.category && s.category !== 'all' && !cats[s.category]) out.push(n + ' shows a category that no longer exists.');
      });
    });
    (c.socials || []).forEach(function (s) { checkLink(s.url, 'Social link'); });
    checkLink(c.header.ctaLink, 'Header button');
    if ((c.game.images || []).length > 20) out.push('PIXEL CONNECT has more than 20 pictures — only the first 20 are used.');
    if (Number(c.game.minPieces) > Number(c.game.maxPieces)) out.push('PIXEL CONNECT: “Fewest pieces” is bigger than “Most pieces”.');
    if (c.music.enabled && !(c.music.tracks || []).some(function (t) { return t.src; })) out.push('Music is turned on but has no songs yet.');
    (c.popups || []).forEach(function (p, i) { if (p.enabled !== false && !(p.title || p.text || p.image || p.embed)) out.push('Popup #' + (i + 1) + ' is empty.'); (p.buttons || []).forEach(function (b) { checkLink(b.link, 'Popup “' + (p.title || '#' + (i + 1)) + '”'); }); });
    return out;
  }

  /* ================= field builders ================= */
  function field(label, help, control) {
    return el('div', { class: 'field' }, label ? el('label', { text: label }) : null, control, help ? el('div', { class: 'help', html: help }) : null);
  }
  function set(obj, key, val, o) { obj[key] = val; if (o && o.after) o.after(val); changed(); }

  function fText(obj, key, label, o) {
    o = o || {};
    var inp = o.multi ? el('textarea', { rows: o.rows || 3, placeholder: o.ph || '' }) : el('input', { type: 'text', placeholder: o.ph || '', spellcheck: o.nospell ? 'false' : null });
    inp.value = obj[key] == null ? '' : obj[key];
    inp.addEventListener('input', function () { set(obj, key, o.transform ? o.transform(inp.value) : inp.value, o); });
    if (o.transform) inp.addEventListener('blur', function () { inp.value = obj[key]; });
    return field(label, o.help, inp);
  }
  function fNum(obj, key, label, o) {
    o = o || {};
    var inp = el('input', { type: 'number', min: o.min, max: o.max, step: o.step || 1 });
    inp.value = obj[key] == null ? (o.def != null ? o.def : '') : obj[key];
    inp.addEventListener('input', function () { var v = inp.value === '' ? (o.def || 0) : Number(inp.value); if (isFinite(v)) set(obj, key, v, o); });
    return field(label, o.help, inp);
  }
  function fRange(obj, key, label, o) {
    o = o || {};
    var v = obj[key] == null ? o.def : obj[key];
    var inp = el('input', { type: 'range', min: o.min, max: o.max, step: o.step || 1 }); inp.value = v;
    var out = el('output', { text: fmt(v) });
    function fmt(x) { return (o.fmt ? o.fmt(Number(x)) : x) + (o.suffix || ''); }
    inp.addEventListener('input', function () { out.textContent = fmt(inp.value); set(obj, key, Number(inp.value), o); });
    return field(label, o.help, el('div', { class: 'range-in' }, inp, out));
  }
  function fColor(obj, key, label, o) {
    o = o || {};
    var v = /^#[0-9a-f]{6}$/i.test(obj[key] || '') ? obj[key] : (o.def || '#ff2bc2');
    var pick = el('input', { type: 'color' }); pick.value = v;
    var txt = el('input', { type: 'text', maxlength: 7, spellcheck: 'false' }); txt.value = obj[key] || v;
    pick.addEventListener('input', function () { txt.value = pick.value; txt.classList.remove('bad'); set(obj, key, pick.value, o); });
    txt.addEventListener('input', function () {
      var t = txt.value.trim(); if (t && t[0] !== '#') t = '#' + t;
      if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(t)) {
        if (t.length === 4) t = '#' + t[1] + t[1] + t[2] + t[2] + t[3] + t[3];
        txt.classList.remove('bad'); pick.value = t.toLowerCase(); set(obj, key, t.toLowerCase(), o);
      } else txt.classList.add('bad');
    });
    return field(label, o.help, el('div', { class: 'color-in' }, pick, txt));
  }
  function fToggle(obj, key, label, o) {
    o = o || {};
    var on = o.defOn ? obj[key] !== false : !!obj[key];
    var inp = el('input', { type: 'checkbox' }); inp.checked = on;
    inp.addEventListener('change', function () { set(obj, key, inp.checked, o); });
    return el('div', { class: 'field' }, el('label', { class: 'toggle' }, inp, el('span', { class: 'sw' }), el('span', { text: label })), o.help ? el('div', { class: 'help', html: o.help }) : null);
  }
  function fSelect(obj, key, label, opts, o) {
    o = o || {};
    var sel = el('select');
    opts.forEach(function (op) { var v = Array.isArray(op) ? op[0] : op, t = Array.isArray(op) ? op[1] : op; sel.appendChild(el('option', { value: v, text: t })); });
    var cur = obj[key] == null ? o.def : obj[key];
    sel.value = cur == null ? '' : String(cur);
    if (sel.value !== String(cur) && cur != null && cur !== '') { sel.appendChild(el('option', { value: cur, text: cur })); sel.value = cur; }
    sel.addEventListener('change', function () { var v = sel.value; if (o.num) v = Number(v); set(obj, key, v, o); });
    return field(label, o.help, sel);
  }
  function linkPicker(inp, onPick) {
    var pick = el('select', { class: 'ab small', title: 'Link to one of your pages', style: 'max-width:110px;padding:8px 6px' });
    pick.appendChild(el('option', { value: '', text: '📄 Page…' }));
    S.cfg.pages.forEach(function (p, i) { pick.appendChild(el('option', { value: i === 0 ? '#/' : '#/' + p.id, text: p.title || p.id })); });
    pick.addEventListener('change', function () { if (pick.value) { inp.value = pick.value; onPick(pick.value); } pick.value = ''; });
    return pick;
  }
  function fLink(obj, key, label, o) {
    o = o || {};
    var inp = el('input', { type: 'text', placeholder: o.ph || 'https://… or pick a page', spellcheck: 'false' });
    inp.value = obj[key] || '';
    var commit = function (v) { set(obj, key, v.trim(), o); check(); };
    inp.addEventListener('input', function () { commit(inp.value); });
    var test = el('button', {
      class: 'ab small', type: 'button', title: 'Open this link', text: '↗', onclick: function () {
        var v = (obj[key] || '').trim(); if (!v) return toast('No link yet', 'bad');
        if (v[0] === '#') { var id = v.replace(/^#\/?/, '') || S.cfg.pages[0].id; pvGoto(id); toast('Showing that page in the preview'); return; }
        if (!/^[a-z]+:/i.test(v)) v = /@/.test(v) && !/\//.test(v) ? 'mailto:' + v : (/^(uploads|assets)\//.test(v) ? ROOT + v : 'https://' + v);
        window.open(v, '_blank', 'noopener');
      }
    });
    function check() { inp.classList.toggle('bad', /^\s*javascript:/i.test(inp.value)); }
    check();
    var help = o.help || 'Paste any link (Payhip, Gumroad, Stripe, BeatStars, Instagram…) or choose one of your pages.';
    return field(label, help, el('div', { class: 'inline' }, inp, linkPicker(inp, commit), test));
  }
  function fImage(obj, key, label, o) {
    o = o || {};
    var media = !!o.media, audio = !!o.audio;
    var thumb = el('div', { class: 'thumb' });
    var url = el('input', { type: 'text', placeholder: audio ? 'Upload an mp3, or paste a direct link to an audio file' : media ? 'Upload, or paste an image / video / YouTube link' : 'Upload, or paste an image link', spellcheck: 'false' });
    url.value = obj[key] || '';
    function paint() {
      thumb.innerHTML = '';
      var t = audio ? { kind: 'none' } : thumbFor(obj[key], null);
      if (audio) { thumb.textContent = obj[key] ? '♪ ' + String(obj[key]).split('/').pop().slice(0, 14) : 'none'; return; }
      if (t.kind === 'img') thumb.appendChild(el('img', { src: t.url, alt: '' }));
      else if (t.kind === 'video') thumb.appendChild(el('video', { src: t.url + '#t=0.1', muted: true, playsinline: true, preload: 'metadata' }));
      else thumb.textContent = obj[key] ? (ytId(obj[key]) ? 'YouTube' : 'link') : 'none';
    }
    url.addEventListener('input', function () { set(obj, key, url.value.trim(), o); paint(); });
    function doFiles(files) {
      if (!files.length) return;
      thumb.textContent = '…';
      uploadFile(files[0], media, audio ? 'audio' : '').then(function (p) {
        if (p) { url.value = p; set(obj, key, p, o); toast('Added ✦ (goes live when you Publish)', 'ok'); }
        paint();
      });
    }
    var up = el('button', { class: 'ab small', type: 'button', text: '⬆ Upload', onclick: function () { pickFiles(audio ? 'audio/*,.mp3,.wav,.ogg,.m4a' : media ? 'image/*,video/mp4,video/webm,video/quicktime' : 'image/*').then(doFiles); } });
    var clr = el('button', { class: 'ab small', type: 'button', text: 'Remove', onclick: function () { url.value = ''; set(obj, key, '', o); paint(); } });
    var wrap = el('div', { class: 'img-in' }, thumb, el('div', { class: 'col' }, el('div', { class: 'inline' }, up, clr), url));
    wrap.addEventListener('dragover', function (e) { e.preventDefault(); wrap.classList.add('drop-hot'); });
    wrap.addEventListener('dragleave', function () { wrap.classList.remove('drop-hot'); });
    wrap.addEventListener('drop', function (e) { e.preventDefault(); wrap.classList.remove('drop-hot'); doFiles(Array.prototype.slice.call(e.dataTransfer.files || [])); });
    paint();
    return field(label, o.help || (audio ? 'mp3 works best. Drop a file here or click Upload.' : media ? 'Drop a file here, upload, or paste a YouTube link.' : 'Drop an image here or click Upload.'), wrap);
  }
  function group(title, sub) { var c = el('div', { class: 'card' }, el('h3', null, title, sub ? (typeof sub === 'string' ? el('small', { text: sub }) : sub) : null)); for (var i = 2; i < arguments.length; i++) add(c, arguments[i]); return c; }
  function row() { var r = el('div', { class: 'row' }); for (var i = 0; i < arguments.length; i++) add(r, arguments[i]); return r; }

  /* ---- generic sortable list ---- */
  function listEditor(arr, o) {
    var box = el('div', { class: 'list' });
    var dragFrom = -1;
    function render() {
      box.innerHTML = '';
      arr.forEach(function (item, idx) {
        if (o.filter && !o.filter(item)) return;
        var key = (o.key || 'l') + ':' + (item.id || idx);
        var it = el('div', { class: 'item' + (S.open[key] ? ' open' : '') });
        var tEl = el('b'), sEl = el('small'), mini = null;
        function head() {
          tEl.textContent = o.title(item) || 'Untitled';
          sEl.textContent = o.sub ? o.sub(item) || '' : '';
          it.classList.toggle('hidden-item', !!(o.hidden && o.hidden(item)));
          if (mini) {
            var t = o.thumb(item); mini.innerHTML = '';
            if (t && t.kind === 'img') mini.appendChild(el('img', { src: t.url, alt: '', style: 'width:100%;height:100%;object-fit:cover;border-radius:8px' }));
            else if (t && t.kind === 'video') mini.appendChild(el('video', { src: t.url + '#t=0.1', muted: true, preload: 'metadata', style: 'width:100%;height:100%;object-fit:cover;border-radius:8px' }));
          }
        }
        if (o.thumb) mini = el('div', { class: 'mini' });
        var tools = el('div', { class: 'tools' },
          el('button', { type: 'button', title: 'Move up', text: '▲', onclick: function (e) { e.stopPropagation(); move(idx, -1); } }),
          el('button', { type: 'button', title: 'Move down', text: '▼', onclick: function (e) { e.stopPropagation(); move(idx, 1); } }),
          o.noDup ? null : el('button', { type: 'button', title: 'Duplicate', text: '⧉', onclick: function (e) { e.stopPropagation(); dup(idx); } }),
          o.noDel ? null : el('button', { type: 'button', class: 'del', title: 'Delete', text: '🗑', onclick: function (e) { e.stopPropagation(); del(idx); } }));
        var grip = el('span', { class: 'grip', title: 'Drag to reorder', text: '⠿' });
        var hd = el('div', { class: 'item-head', role: 'button', tabindex: '0', 'aria-expanded': String(!!S.open[key]) }, grip, mini, el('div', { class: 't' }, tEl, sEl), tools, el('span', { class: 'chev', text: '›' }));
        var body = el('div', { class: 'item-body' });
        var built = false;
        function build() { if (built) return; built = true; o.body(item, body, head, render); }
        function toggle() {
          var op = !it.classList.contains('open');
          it.classList.toggle('open', op); S.open[key] = op; hd.setAttribute('aria-expanded', String(op));
          if (op) { build(); if (o.onOpen) o.onOpen(item); }
        }
        hd.addEventListener('click', toggle);
        hd.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target === hd) { e.preventDefault(); toggle(); } });
        // drag & drop (from the grip)
        grip.addEventListener('mousedown', function () { it.draggable = true; });
        grip.addEventListener('touchstart', function () { it.draggable = true; }, { passive: true });
        it.addEventListener('dragstart', function (e) { dragFrom = idx; it.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(idx)); } catch (x) {} });
        it.addEventListener('dragend', function () { it.draggable = false; it.classList.remove('dragging'); clearMarks(); });
        it.addEventListener('dragover', function (e) {
          if (dragFrom < 0) return; e.preventDefault();
          var r = it.getBoundingClientRect(), above = e.clientY < r.top + r.height / 2;
          clearMarks(); it.classList.add(above ? 'drop-above' : 'drop-below');
        });
        it.addEventListener('drop', function (e) {
          if (dragFrom < 0) return; e.preventDefault();
          var r = it.getBoundingClientRect(), above = e.clientY < r.top + r.height / 2;
          var to = above ? idx : idx + 1; if (dragFrom < to) to--;
          var from = dragFrom; dragFrom = -1; clearMarks();
          if (from !== to) { var x = arr.splice(from, 1)[0]; arr.splice(to, 0, x); changed(); render(); if (o.onReorder) o.onReorder(); }
        });
        add(it, [hd, body]); head();
        if (S.open[key]) build();
        box.appendChild(it);
      });
      if (!box.children.length) box.appendChild(el('div', { class: 'note', text: o.empty || 'Nothing here yet.' }));
    }
    function clearMarks() { box.querySelectorAll('.drop-above,.drop-below').forEach(function (x) { x.classList.remove('drop-above', 'drop-below'); }); }
    function move(i, d) {
      // skip over items hidden by a filter
      var j = i + d;
      while (o.filter && j >= 0 && j < arr.length && !o.filter(arr[j])) j += d;
      if (j < 0 || j >= arr.length) return;
      var x = arr[i]; arr[i] = arr[j]; arr[j] = x; changed(); render(); if (o.onReorder) o.onReorder();
    }
    function dup(i) {
      var c = clone(arr[i]); if ('id' in c || o.ids) c.id = o.newId ? o.newId(c) : uid(o.key || 'x');
      if (c.title) c.title = c.title + ' (copy)';
      arr.splice(i + 1, 0, c); S.open[(o.key || 'l') + ':' + c.id] = true; changed(); render();
    }
    function del(i) {
      if (o.canDelete && !o.canDelete(arr[i])) return;
      confirmBox('Delete this?', '“' + (o.title(arr[i]) || 'This item') + '” will be removed. You can undo with Ctrl+Z.', 'Delete', true).then(function (ok) {
        if (!ok) return; arr.splice(i, 1); changed(); render(); if (o.onReorder) o.onReorder();
      });
    }
    render();
    box.addItem = function (item, atTop) {
      if (atTop) arr.unshift(item); else arr.push(item);
      S.open[(o.key || 'l') + ':' + (item.id || (atTop ? 0 : arr.length - 1))] = true; changed(); render();
      var last = atTop ? box.firstElementChild : box.lastElementChild; if (last) last.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      if (o.onOpen) o.onOpen(item);
    };
    box.rerender = render;
    return box;
  }

  function buttonsEditor(owner, key, label, o) {
    o = o || {};
    if (!Array.isArray(owner[key])) owner[key] = [];
    var arr = owner[key];
    arr.forEach(function (b) { if (!b.id) b.id = uid('b'); });
    var list = listEditor(arr, {
      key: 'btn-' + (owner.id || key), noDup: false,
      title: function (b) { return (b.image ? '🖼 ' : '') + (b.text || '(no text)'); },
      sub: function (b) { return b.link || 'no link yet'; },
      body: function (b, c, head) {
        add(c, [row(fText(b, 'text', 'Button text', { after: head, help: 'Tip: ✦ shows up in your highlight colour.' }),
          fSelect(b, 'style', 'Look', [['primary', 'Main (gradient)'], ['ghost', 'Soft (white)'], ['accent', 'Accent (blue)'], ['holo', 'Holographic']], { def: 'primary' })),
          fLink(b, 'link', 'Goes to', { after: head }),
          fToggle(b, 'newTab', 'Open in a new tab', { help: 'Turn on for links to other websites.' }),
          row(fSelect(b, 'size', 'Size', [['sm', 'Small'], ['md', 'Normal'], ['lg', 'Big']], { def: 'md' }), el('div')),
          fImage(b, 'image', 'Use your own picture as the button (optional)', { help: 'Upload a PNG (transparent background looks best). The text above is still used for screen readers.' }),
          fRange(b, 'imageHeight', 'Picture button height', { min: 16, max: 200, def: 56, suffix: 'px' })]);
      },
      empty: 'No buttons.'
    });
    return group(label || 'Buttons', o.sub, list, el('div', { class: 'add-row' }, el('button', {
      class: 'ab small', type: 'button', text: '+ Add button',
      onclick: function () { list.addItem({ id: uid('b'), text: 'NEW BUTTON', link: '', style: 'primary', newTab: false }); }
    })));
  }

  /* ================= section types ================= */
  var TYPES = {
    hero: { label: 'Hero (window + big title)', icon: '✦', desc: 'Your logo in a pixel window, big title, buttons and search.' },
    kits: { label: 'Item shop (drum kits)', icon: '🥁', desc: 'Your kits as game items with tags, price and GO TO.' },
    gallery: { label: 'Gallery (cover arts / edits)', icon: '🖼', desc: 'Pixel-framed grid that opens big when clicked.' },
    reviews: { label: 'Reviews (speech bubbles)', icon: '💬', desc: 'Scrolling quotes from people (edit them in 💬 Reviews).' },
    compare: { label: 'VS screen', icon: '⚔', desc: 'Your kits vs other kits, side by side.' },
    cards: { label: 'Picture cards', icon: '🃏', desc: 'Grid of pictures with titles & links (placements, songs, categories…).' },
    text: { label: 'Title + text', icon: '¶', desc: 'A heading with a paragraph and optional buttons.' },
    cta: { label: 'RPG dialog box', icon: '📣', desc: 'Game-style text box with your face/logo and choice buttons.' },
    marquee: { label: 'Scrolling text band', icon: '〰', desc: 'Moving ticker strip.' },
    video: { label: 'Video', icon: '▶', desc: 'YouTube / Vimeo link or a video file.' },
    image: { label: 'Image', icon: '🌄', desc: 'A single picture with optional link.' },
    links: { label: 'Link buttons list', icon: '🔗', desc: 'Stack of big buttons (link-in-bio style).' },
    embed: { label: 'Embed (players, videos…)', icon: '⧉', desc: 'Paste embed code or a link: YouTube, Spotify, SoundCloud, Bandcamp, untitled…' },
    game: { label: 'PIXEL CONNECT game', icon: '🎮', desc: 'Your pixel puzzle game (settings in 🎮 PIXEL CONNECT).' },
    editor: { label: 'SHORT EDITOR (video editor)', icon: '🎬', desc: 'The full video editor (settings in 🎬 Short Editor).' },
    tools: { label: 'Tools (icon grid)', icon: '🛠', desc: 'Your creative tools — each icon opens its own tool page (settings in 🛠 Tools).' },
    spacer: { label: 'Empty space', icon: '↕', desc: 'Adds space between sections.' }
  };
  function newSection(type) {
    var s = { id: uid('s'), type: type, visible: true, align: type === 'compare' ? 'center' : 'left' };
    switch (type) {
      case 'hero': Object.assign(s, { layout: 'split-reverse', rightSide: 'art', logo: S.cfg.brand.logo || 'assets/img/logo.png', windowTitle: 'sul0557.exe', windowFooter: 'LV.99 PRODUCER', status: '', title: 'BIG {TITLE}', text: 'Your tagline here', smallText: '', smallLink: '', buttons: [{ id: uid('b'), text: '▶ BUTTON', link: '', style: 'primary', newTab: false }], showSearch: false, searchPlaceholder: 'search kits...', chips: '', showReviews: false, fullHeight: false }); break;
      case 'kits': Object.assign(s, { title: 'ITEM {SHOP}', subtitle: '', style: 'box', filter: 'all', limit: 0, columns: 3, showSearch: false, moreText: '', moreLink: '', more2Text: '', more2Link: '', moreStyle: 'top' }); break;
      case 'gallery': Object.assign(s, { title: 'GALLERY', subtitle: '', category: 'all', showTabs: true, showLabels: false, layout: 'grid', columns: 3, limit: 0, moreText: '', moreLink: '', moreStyle: 'top' }); break;
      case 'reviews': Object.assign(s, { title: '', subtitle: '' }); break;
      case 'compare': Object.assign(s, { title: 'US {VS} THEM', subtitle: 'choose your fighter', youLabel: 'SUL KITS', themLabel: 'OTHER KITS', rows: [{ id: uid('r'), label: 'SOUNDS', you: 'Crispy & mixed', them: 'Muddy' }] }); break;
      case 'cards': Object.assign(s, { title: 'USED {IN...}', subtitle: '', columns: 4, items: [{ id: uid('c'), image: '', title: 'ARTIST — SONG', sub: 'prod. sul0557', link: '', newTab: true }], moreText: '', moreLink: '', moreStyle: 'top' }); break;
      case 'text': Object.assign(s, { title: 'TITLE', text: 'Write something here. **Bold**, *italic* and [links](https://instagram.com) work.', size: 'normal', buttons: [] }); break;
      case 'cta': Object.assign(s, { title: 'SUL', image: '', text: 'Short message here.', buttons: [{ id: uid('b'), text: '▶ CONTACT ME', link: '', style: 'primary', newTab: true }] }); break;
      case 'marquee': Object.assign(s, { text: 'NEW KITS ✦ COVER ARTS ✦ EDITS ✦', style: 'gradient', tilt: 0 }); break;
      case 'video': Object.assign(s, { title: '', subtitle: '', url: '', poster: '' }); break;
      case 'image': Object.assign(s, { title: '', image: '', caption: '', link: '', newTab: true, maxWidth: 900 }); break;
      case 'links': Object.assign(s, { title: 'LINKS', subtitle: '', links: [{ id: uid('b'), text: 'INSTAGRAM', link: 'https://instagram.com/', style: 'primary', newTab: true }] }); break;
      case 'spacer': Object.assign(s, { height: 60 }); break;
      case 'embed': Object.assign(s, { title: '', subtitle: '', code: '', mode: 'auto', height: 0, maxWidth: 900, cardImage: '', cardTitle: '', cardText: '', cardButton: '▶ LISTEN' }); break;
      case 'game': Object.assign(s, { title: '', subtitle: '' }); break;
      case 'editor': Object.assign(s, { title: '', subtitle: '', width: 'full' }); break;
      case 'tools': Object.assign(s, { title: 'CREATIVE {TOOLS}', subtitle: 'Free tools — everything runs in your browser', style: 'tiles', showDesc: true }); break;
    }
    return s;
  }
  function sectionSummary(s) {
    var t = s.title || s.text || s.url || '';
    if (s.type === 'kits') t = (s.title || 'Kits') + ' · ' + (s.filter === 'featured' ? 'featured only' : 'all kits');
    if (s.type === 'gallery') t = (s.title || 'Gallery') + ' · ' + (s.category && s.category !== 'all' ? catLabel(s.category) : 'everything');
    if (s.type === 'reviews') t = (S.cfg.reviews || []).length + ' reviews';
    if (s.type === 'spacer') t = (s.height || 60) + 'px';
    return String(t).replace(/[{}]/g, '').replace(/\s+/g, ' ').slice(0, 60) + (s.width === 'half' ? ' · half width' : '');
  }
  function catLabel(id) { var c = S.cfg.galleryCategories.filter(function (x) { return x.id === id; })[0]; return c ? c.label : id; }
  var TITLE_HELP = 'Put words in {curly brackets} to make them holographic. Press Enter for a new line.';
  // reusable editor for a list of small objects
  function objList(owner, key, o) {
    if (!Array.isArray(owner[key])) owner[key] = [];
    owner[key].forEach(function (x) { if (!x.id) x.id = uid('o'); });
    var list = listEditor(owner[key], { key: o.key, title: o.title, sub: o.sub, thumb: o.thumb, body: o.body, empty: o.empty });
    return group(o.label, o.subLabel, list, el('div', { class: 'add-row' }, el('button', {
      class: 'ab small', type: 'button', text: o.addText || '+ Add', onclick: function () { var n = o.make(); n.id = n.id || uid('o'); list.addItem(n); }
    })));
  }
  function moreFields(s, h) {
    return group('“See more” links', 'optional', row(fText(s, 'moreText', 'Link text', { ph: 'SEE ALL ▶' }), fLink(s, 'moreLink', 'Goes to', { help: ' ' })),
      row(fText(s, 'more2Text', 'Second link text'), fLink(s, 'more2Link', 'Goes to', { help: ' ' })),
      fSelect(s, 'moreStyle', 'Where', [['top', 'Small link at the top right'], ['bottom', 'Big buttons underneath']], { def: 'top' }));
  }
  function sectionBody(s, c, head) {
    var h = function () { head(); };
    var F = [];
    if (s.type === 'hero') {
      F.push(group('Text', null,
        fText(s, 'status', 'Little status badge (optional)', { ph: 'PLAYER 1: SUL0557' }),
        fText(s, 'title', 'Big title', { multi: true, rows: 3, after: h, help: TITLE_HELP }),
        fText(s, 'text', 'Text under the title', { multi: true, rows: 2 }),
        row(fText(s, 'smallText', 'Small line (e.g. your @)'), fLink(s, 'smallLink', 'Small line link', { help: ' ' }))));
      F.push(buttonsEditor(s, 'buttons', 'Buttons'));
      F.push(group('Right side', null,
        row(fSelect(s, 'layout', 'Layout', [['stage', 'Stage — giant title + your kit covers fanned out ✦ new'], ['split-reverse', 'Picture left, text right'], ['split', 'Text left, picture right'], ['centered', 'Centered (no picture)']], { after: function () { renderTab(); } }),
          s.layout === 'stage' ? fSelect(s, 'deckSource', 'Covers in the fan', [['kits', 'My kits (then gallery)'], ['gallery', 'My gallery / art']], { def: 'kits' }) : fSelect(s, 'rightSide', 'Picture', [['art', 'Logo in a pixel window'], ['mosaic', 'Scrolling wall of your work'], ['logo', 'Just the floating logo'], ['none', 'Nothing']])),
        s.layout === 'stage' ? row(fRange(s, 'deckCount', 'How many covers', { min: 1, max: 7, def: 5 }), fToggle(s, 'showSticker', 'Spinning logo sticker on the covers', { defOn: true })) : null,
        fRange(s, 'artSize', 'Picture width', { min: 25, max: 75, def: 50, suffix: '%', help: 'How much of the row the picture takes (on computers).' }),
        fImage(s, 'logo', 'Logo / picture'),
        row(fText(s, 'windowTitle', 'Window title', { ph: 'sul0557.exe' }), fText(s, 'windowFooter', 'Window footer text', { ph: 'LV.99 PRODUCER' })),
        fToggle(s, 'showReviews', 'Show scrolling reviews under the picture'),
        fToggle(s, 'fullHeight', 'Fill the whole screen height')));
      F.push(group('Search bar', null, fToggle(s, 'showSearch', 'Show a search bar', { help: 'Searches your kits.' }),
        fText(s, 'searchPlaceholder', 'Placeholder text', { ph: 'search kits...' }),
        fText(s, 'chips', 'Quick search buttons (comma separated)', { ph: 'drum kit, free, 808' })));
    } else if (s.type === 'text') {
      F.push(group('Content', null, fText(s, 'title', 'Title', { after: h, multi: true, rows: 2, help: TITLE_HELP }),
        fText(s, 'text', 'Text', { multi: true, rows: 5, after: h, help: '<b>**bold**</b>, <i>*italic*</i>, [link text](https://…) and new lines work.' }),
        fSelect(s, 'size', 'Size', [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']], { def: 'normal' })));
      F.push(buttonsEditor(s, 'buttons', 'Buttons (optional)'));
    } else if (s.type === 'kits') {
      F.push(group('Item shop', null, fText(s, 'title', 'Title', { after: h, help: TITLE_HELP }), fText(s, 'subtitle', 'Subtitle'),
        row(fSelect(s, 'filter', 'Which kits', [['all', 'All kits'], ['featured', 'Only ones marked “Featured”']], { after: h }), fNum(s, 'limit', 'Max to show (0 = all)', { min: 0, max: 100 })),
        row(fRange(s, 'columns', 'Columns', { min: 1, max: 5, def: 3 }), fSelect(s, 'style', 'Look', [['box', 'Inside a grid panel'], ['plain', 'Just the cards']], { def: 'box' })),
        fToggle(s, 'showSearch', 'Show a search bar'),
        el('div', { class: 'note', html: 'Edit the kits themselves in <b>🥁 Drum Kits</b>.' })));
      F.push(moreFields(s, h));
    } else if (s.type === 'gallery') {
      var cats = [['all', 'Everything']].concat(S.cfg.galleryCategories.map(function (g) { return [g.id, g.label]; }));
      F.push(group('Gallery', null, fText(s, 'title', 'Title', { after: h, help: TITLE_HELP }), fText(s, 'subtitle', 'Subtitle'),
        row(fSelect(s, 'category', 'Show', cats, { after: h, def: 'all' }), fNum(s, 'limit', 'Max to show (0 = all)', { min: 0, max: 200 })),
        row(fSelect(s, 'layout', 'Layout', [['bento', 'Bento (big + small tiles)'], ['grid', 'Square grid'], ['masonry', 'Masonry (keeps image shapes)']], { def: 'grid' }), fRange(s, 'columns', 'Columns (grid/masonry)', { min: 1, max: 6, def: 3 })),
        fToggle(s, 'showTabs', 'Show category tabs (when showing Everything)'),
        fToggle(s, 'showLabels', 'Show category label on each picture'),
        fText(s, 'allLabel', '“All” tab text', { ph: 'All' }),
        el('div', { class: 'note', html: 'Add pictures & videos in <b>🖼 Cover Arts & Edits</b>.' })));
      F.push(moreFields(s, h));
    } else if (s.type === 'reviews') {
      F.push(group('Reviews strip', null, fText(s, 'title', 'Title (optional)', { after: h, help: TITLE_HELP }), fText(s, 'subtitle', 'Subtitle'),
        el('div', { class: 'note', html: 'Edit the quotes in <b>💬 Reviews</b>.' })));
    } else if (s.type === 'compare') {
      F.push(group('VS screen', null, fText(s, 'title', 'Title', { after: h, help: TITLE_HELP }), fText(s, 'subtitle', 'Subtitle'),
        row(fText(s, 'youLabel', 'Your side name'), fText(s, 'themLabel', 'Other side name'))));
      F.push(objList(s, 'rows', { key: 'cmp-' + s.id, label: 'Rows', addText: '+ Add row',
        title: function (r) { return r.label || '(row)'; }, sub: function (r) { return r.you; },
        body: function (r, cc, hh) { add(cc, [fText(r, 'label', 'Category', { after: hh }), row(fText(r, 'you', 'You', { after: hh }), fText(r, 'them', 'Them'))]); },
        make: function () { return { label: 'NEW', you: '', them: '' }; } }));
    } else if (s.type === 'cards') {
      F.push(group('Picture cards', null, fText(s, 'title', 'Title', { after: h, help: TITLE_HELP }), fText(s, 'subtitle', 'Subtitle'),
        fRange(s, 'columns', 'Columns', { min: 1, max: 6, def: 4 })));
      F.push(objList(s, 'items', { key: 'cards-' + s.id, label: 'Cards', addText: '+ Add card',
        title: function (x) { return x.title || '(card)'; }, sub: function (x) { return x.sub; },
        thumb: function (x) { return x.image ? { kind: 'img', url: assetUrl(x.image) } : null; },
        body: function (x, cc, hh) { add(cc, [fImage(x, 'image', 'Picture', { after: hh }), row(fText(x, 'title', 'Title', { after: hh }), fText(x, 'sub', 'Small text')), fLink(x, 'link', 'Link (optional)'), fToggle(x, 'newTab', 'Open in a new tab', { defOn: true })]); },
        make: function () { return { image: '', title: 'NEW CARD', sub: '', link: '', newTab: true }; } }));
      F.push(moreFields(s, h));
    } else if (s.type === 'cta') {
      F.push(group('Dialog box', null, fText(s, 'title', 'Name tag', { after: h, ph: 'SUL' }), fImage(s, 'image', 'Face picture (empty = your logo)'),
        fText(s, 'text', 'What it says', { multi: true, rows: 3, after: h, help: '**bold**, *italic*, [link](https://…)' })));
      F.push(buttonsEditor(s, 'buttons', 'Choices (buttons)'));
    } else if (s.type === 'marquee') {
      F.push(group('Scrolling band', null, fText(s, 'text', 'Text', { after: h, help: 'Repeats forever. Use ✦ between words.' }),
        row(fSelect(s, 'style', 'Style', [['gradient', 'Pink'], ['holo', 'Holographic'], ['glass', 'White'], ['dark', 'Dark']]),
          fRange(s, 'tilt', 'Tilt', { min: -8, max: 8, step: 0.5, def: 0, suffix: '°' }))));
    } else if (s.type === 'video') {
      F.push(group('Video', null, fText(s, 'title', 'Title', { after: h, help: TITLE_HELP }), fText(s, 'subtitle', 'Subtitle'),
        fImage(s, 'url', 'Video', { media: true, after: h, help: 'Paste a YouTube / Vimeo link (best), or upload an .mp4 under 45 MB.' }),
        fImage(s, 'poster', 'Cover picture (for uploaded videos)')));
    } else if (s.type === 'image') {
      F.push(group('Image', null, fText(s, 'title', 'Title (optional)', { after: h }), fImage(s, 'image', 'Image', { after: h }),
        fText(s, 'caption', 'Caption'), fLink(s, 'link', 'Clicking the image goes to (optional)'), fToggle(s, 'newTab', 'Open in a new tab'),
        fRange(s, 'maxWidth', 'Max width', { min: 200, max: 1600, step: 10, def: 900, suffix: 'px' })));
    } else if (s.type === 'links') {
      F.push(group('Header', null, fText(s, 'title', 'Title', { after: h }), fText(s, 'subtitle', 'Subtitle')));
      F.push(buttonsEditor(s, 'links', 'Link buttons'));
    } else if (s.type === 'embed') {
      F.push(group('Embed', null, fText(s, 'title', 'Title (optional)', { after: h, help: TITLE_HELP }), fText(s, 'subtitle', 'Subtitle'),
        fText(s, 'code', 'Embed code or link', { multi: true, rows: 4, nospell: true, after: h, help: 'Paste the <b>&lt;iframe&gt;</b> code a site gives you under Share → Embed, or just the link. YouTube, Vimeo, Spotify and SoundCloud links convert automatically.' }),
        el('div', { class: 'note', html: '<b>About [untitled]:</b> untitled.stream doesn’t let its pages be shown inside other websites, so a link to it shows as a pixel <b>player card</b> that opens your project. Add a cover picture below to make it look great.' }),
        row(fSelect(s, 'mode', 'Show as', [['auto', 'Player (if the site allows it)'], ['card', 'Player card (opens in new tab)']], { def: 'auto' }), fNum(s, 'height', 'Height in px (0 = automatic)', { min: 0, max: 1600 })),
        fRange(s, 'maxWidth', 'Max width', { min: 200, max: 1600, step: 10, def: 900, suffix: 'px' })));
      F.push(group('Player card', 'used for sites that block embedding', fImage(s, 'cardImage', 'Cover picture'), row(fText(s, 'cardTitle', 'Card title', { ph: 'Sul beats' }), fText(s, 'cardButton', 'Button text', { ph: '▶ LISTEN' })), fText(s, 'cardText', 'Small text')));
    } else if (s.type === 'game') {
      F.push(group('PIXEL CONNECT', null, fText(s, 'title', 'Title above the game (optional)', { after: h, help: TITLE_HELP }), fText(s, 'subtitle', 'Subtitle'),
        el('div', { class: 'note', html: 'Pictures, piece counts and sounds are in <b>🎮 PIXEL CONNECT</b>.' })));
    } else if (s.type === 'editor') {
      F.push(group('SHORT EDITOR', null, fText(s, 'title', 'Title above the editor (optional)', { after: h, help: TITLE_HELP }), fText(s, 'subtitle', 'Subtitle'),
        el('div', { class: 'note', html: 'Assets, textures, templates and logins are in <b>🎬 Short Editor</b>. Set Width to <b>Full screen</b> below for the most room.' })));
    } else if (s.type === 'tools') {
      F.push(group('Tools grid', null, fText(s, 'title', 'Title (optional)', { after: h, help: TITLE_HELP }), fText(s, 'subtitle', 'Subtitle'),
        row(fSelect(s, 'style', 'Look', [['tiles', 'Tiles with text'], ['icons', 'Big icons (like an app screen)'], ['list', 'One per row']], { def: 'tiles', after: h }), fToggle(s, 'showDesc', 'Show short descriptions', { defOn: true })),
        el('div', { class: 'note', html: 'Which tools show, their names, icons and the texture library are in <b>🛠 Tools</b>.' })));
    } else if (s.type === 'spacer') {
      F.push(group('Space', null, fRange(s, 'height', 'Height', { min: 0, max: 400, step: 5, def: 60, suffix: 'px', after: h })));
    }
    if (s.type !== 'spacer') {
      var lay = [fRange(s, 'scale', 'Size of this section', { min: 50, max: 160, step: 5, def: 100, suffix: '%', help: 'Make just this part bigger or smaller.' }), row(
        fSelect(s, 'width', 'Width', [['normal', 'Normal'], ['half', 'Half (sits next to another half)'], ['narrow', 'Narrow'], ['full', 'Full screen']], { def: 'normal', after: h }),
        fSelect(s, 'align', 'Align', [['left', 'Left'], ['center', 'Center'], ['right', 'Right']], { def: 'left' }),
        fSelect(s, 'spacing', 'Space around', [['none', 'None'], ['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']], { def: 'normal' }))];
      if (['marquee', 'cta', 'hero'].indexOf(s.type) < 0) lay.push(fToggle(s, 'panel', 'Put it in a pixel box'));
      F.push(group('Section layout', null, lay));
    }
    F.unshift(fToggle(s, 'visible', 'Show this section', { defOn: true, after: h }));
    add(c, F);
  }

  /* ================= tabs ================= */
  var TABS = [
    ['start', '✦', 'Start'],
    ['pages', '▤', 'Pages & Layout'],
    ['kits', '🥁', 'Drum Kits'],
    ['gallery', '🖼', 'Cover Arts & Edits'],
    ['reviews', '💬', 'Reviews'],
    ['game', '🎮', 'PIXEL CONNECT'],
    ['tools', '🛠', 'Tools'],
    ['editor', '🎬', 'Short Editor'],
    ['music', '🎵', 'Music Player'],
    ['popups', '🔔', 'Popups & Updates'],
    ['intro', '✨', 'Intro Page'],
    ['brand', '💗', 'Logo & Site Info'],
    ['header', '☰', 'Menu, Footer & Socials'],
    ['theme', '🎨', 'Size, Colors & Fonts'],
    ['icons', '🧩', 'Icons & Button Images'],
    ['background', '☁', 'Background'],
    ['animations', '🌀', 'Animations'],
    '-',
    ['publish', '🚀', 'Publish & Settings']
  ];
  function renderSide() {
    var side = $('#side'); side.innerHTML = '';
    TABS.forEach(function (t) {
      if (t === '-') return side.appendChild(el('hr'));
      side.appendChild(el('button', { class: S.tab === t[0] ? 'on' : '', title: t[2], 'data-tab': t[0], onclick: function () { S.tab = t[0]; lsSet(LS.tab, t[0]); renderSide(); renderTab(); $('#editor').scrollTop = 0; } },
        el('span', { class: 'ico', text: t[1] }), el('span', { class: 'lbl', text: t[2] })));
    });
  }
  function head(title, lead) { return [el('h1', { text: title }), lead ? el('p', { class: 'lead', html: lead }) : null]; }

  var VIEWS = {};
  VIEWS.start = function (E) {
    var issues = lint(), gh = ghCfg(), pend = pendingPaths().length;
    add(E, head('Hey Sul ✦', 'Everything on your site is editable here. Changes show up in the preview right away and are saved as a draft in this browser. Nothing goes live until you press <b>🚀 Publish</b>.'));
    if (!gh.ok) add(E, el('div', { class: 'note warn', html: '<b>GitHub isn’t connected on this device yet.</b> You can still edit everything — connect it in <b>🚀 Publish & Settings</b> to put changes live.' }));
    add(E, group('Quick actions', null, el('div', { class: 'add-row' },
      el('button', { class: 'ab primary', text: '+ Add a drum kit', onclick: function () { S.tab = 'kits'; S._addKit = true; renderSide(); renderTab(); } }),
      el('button', { class: 'ab', text: '+ Add cover art / edit', onclick: function () { S.tab = 'gallery'; S._addGal = true; renderSide(); renderTab(); } }),
      el('button', { class: 'ab', text: '✎ Edit home page', onclick: function () { S.tab = 'pages'; S.pageSel = S.cfg.pages[0].id; renderSide(); renderTab(); } }),
      el('button', { class: 'ab', text: '🎨 Change colors', onclick: function () { S.tab = 'theme'; renderSide(); renderTab(); } }))));
    add(E, group('Status', null,
      el('div', { class: 'note ' + (dirty() ? 'warn' : 'ok'), html: dirty() ? '<b>You have unpublished changes.</b>' + (pend ? ' Including ' + pend + ' new file' + (pend > 1 ? 's' : '') + '.' : '') + ' Press 🚀 Publish when you’re happy.' : '<b>Your site matches what’s live.</b>' }),
      issues.length ? el('div', { class: 'note bad' }, el('b', { text: 'Things to check (' + issues.length + '):' }), el('ul', { class: 'steps' }, issues.slice(0, 12).map(function (x) { return el('li', { text: x }); }))) : el('div', { class: 'note ok', text: 'No problems found ✦' })));
    add(E, group('Tips', null, el('ul', { class: 'steps', html:
      '<li>Every list can be reordered by dragging the <b>⠿</b> handle or using ▲ ▼.</li>' +
      '<li><b>Ctrl+Z</b> undoes anything (Ctrl+Shift+Z redoes).</li>' +
      '<li>Text boxes understand <code>**bold**</code>, <code>*italic*</code> and <code>[text](https://link)</code>.</li>' +
      '<li>Big videos: put them on YouTube and paste the link — it loads faster for visitors.</li>' +
      '<li>Visitors with “reduce motion” turned on in their phone settings see a calm, still version of the background.</li>' +
      '<li>This admin page isn’t linked anywhere on your site. Only people with your GitHub token can publish.</li>' })));
  };

  VIEWS.pages = function (E) {
    add(E, head('Pages & Layout', 'Your pages appear in the menu in this order. The <b>first page is your homepage</b>. Open a section to edit it — the preview jumps to it.'));
    var pagesList = listEditor(S.cfg.pages, {
      key: 'page', noDup: false,
      title: function (p) { return p.title || p.id; },
      sub: function (p) { return (S.cfg.pages[0] === p ? 'Homepage · yoursite.com' : 'yoursite.com/#/' + p.id) + (p.inNav === false ? ' · hidden from menu' : ''); },
      newId: function (p) { return uniquePageId(p.id); },
      canDelete: function () { if (S.cfg.pages.length < 2) { toast('You need at least one page', 'bad'); return false; } return true; },
      onReorder: function () { fillPageSelect(); renderSectionsArea(); },
      body: function (p, c, h) {
        add(c, [row(fText(p, 'title', 'Name in menu', { after: function () { h(); fillPageSelect(); refreshPageSel(); } }),
          fText(p, 'id', 'Page address', {
            nospell: true, help: 'Letters, numbers and dashes. Changing it updates links that point to it.',
            transform: function (v) { return slug(v) || p.id; },
            after: function (v) { renamePage(p, v); h(); refreshPageSel(); }
          })),
          row(fToggle(p, 'inNav', 'Show in the menu', { defOn: true, after: h }), fSelect(p, 'icon', 'Menu icon', [['none', 'None'], ['home', 'House'], ['grid', 'Grid'], ['image', 'Picture'], ['bag', 'Bag'], ['music', 'Music'], ['video', 'Video'], ['star', 'Star'], ['sparkle', 'Sparkle'], ['user', 'Person']], { def: 'none' })),
          fImage(p, 'iconImage', 'Or your own menu icon picture', { help: 'Small square PNG works best.' }),
          el('button', { class: 'ab small', type: 'button', text: '✎ Edit this page’s sections ↓', onclick: function () { S.pageSel = p.id; refreshPageSel(); renderSectionsArea(); pvGoto(p.id); secBox.scrollIntoView({ behavior: 'smooth' }); } })]);
      },
      onOpen: function (p) { pvGoto(p.id); }
    });
    add(E, group('Pages', null, pagesList, el('div', { class: 'add-row' }, el('button', {
      class: 'ab small', text: '+ Add page', onclick: function () {
        var id = uniquePageId('new-page');
        pagesList.addItem({ id: id, title: 'NEW PAGE', inNav: true, sections: [newSection('text')] });
        fillPageSelect(); refreshPageSel();
      }
    }))));

    var secBox = el('div');
    var pageSel = el('select');
    function refreshPageSel() {
      pageSel.innerHTML = '';
      S.cfg.pages.forEach(function (p) { pageSel.appendChild(el('option', { value: p.id, text: p.title || p.id })); });
      if (!S.cfg.pages.some(function (p) { return p.id === S.pageSel; })) S.pageSel = S.cfg.pages[0].id;
      pageSel.value = S.pageSel;
    }
    pageSel.addEventListener('change', function () { S.pageSel = pageSel.value; lsSet(LS.page, S.pageSel); renderSectionsArea(); pvGoto(S.pageSel); });
    function renderSectionsArea() {
      secBox.innerHTML = '';
      var page = S.cfg.pages.filter(function (p) { return p.id === S.pageSel; })[0] || S.cfg.pages[0];
      var list = listEditor(page.sections, {
        key: 'sec',
        title: function (s) { return (TYPES[s.type] ? TYPES[s.type].icon + ' ' + TYPES[s.type].label : s.type); },
        sub: function (s) { return (s.visible === false ? '[hidden] ' : '') + sectionSummary(s); },
        hidden: function (s) { return s.visible === false; },
        body: function (s, c, h) { sectionBody(s, c, h); },
        onOpen: function (s) { pvGoto(page.id, s.id); },
        empty: 'This page is empty — add a section below.'
      });
      add(secBox, group('Sections on “' + (page.title || page.id) + '”', 'top to bottom', list,
        el('div', { class: 'add-row' }, el('button', { class: 'ab primary small', text: '+ Add section', onclick: function () { pickType(function (t) { list.addItem(newSection(t)); }); } }))));
    }
    refreshPageSel();
    add(E, el('div', { class: 'card' }, el('div', { class: 'field' }, el('label', { text: 'Edit sections on page' }), pageSel)));
    add(E, secBox);
    renderSectionsArea();
  };
  function uniquePageId(base) {
    base = slug(base) || 'page'; var id = base, n = 2;
    while (S.cfg.pages.some(function (p) { return p.id === id; })) id = base + '-' + (n++);
    return id;
  }
  function renamePage(p, newId) {
    if (S.cfg.pages.some(function (x) { return x !== p && x.id === newId; })) {
      p.id = uniquePageId(newId);
      toast('That address is taken — using “' + p.id + '”');
    }
    var old = pageIdMap && pageIdMap.get(p);
    if (old && S.pageSel === old) { S.pageSel = p.id; lsSet(LS.page, p.id); }
    fixPageLinks();
    fillPageSelect();
  }
  // Keep "#/page" links working when a page address changes
  var pageIdMap = null;
  function snapshotPageIds() { pageIdMap = new Map(); S.cfg.pages.forEach(function (p) { pageIdMap.set(p, p.id); }); }
  function fixPageLinks() {
    if (!pageIdMap) return snapshotPageIds();
    var renames = {};
    S.cfg.pages.forEach(function (p) { var o = pageIdMap.get(p); if (o && o !== p.id) renames[o] = p.id; });
    if (Object.keys(renames).length) {
      var walk = function (v) {
        if (Array.isArray(v)) return v.forEach(walk);
        if (v && typeof v === 'object') Object.keys(v).forEach(function (k) {
          if (typeof v[k] === 'string' && /^#\//.test(v[k])) { var id = decodeURIComponent(v[k].slice(2)); if (renames[id]) v[k] = '#/' + renames[id]; }
          else walk(v[k]);
        });
      };
      walk(S.cfg);
    }
    snapshotPageIds();
  }
  function pickType(cb) {
    modal(function (b, close) {
      add(b, [el('h2', { text: 'Add a section' }), el('div', { class: 'type-grid' }, Object.keys(TYPES).map(function (t) {
        return el('button', { type: 'button', onclick: function () { close(); cb(t); } }, el('b', { text: TYPES[t].icon + ' ' + TYPES[t].label }), el('small', { text: TYPES[t].desc }));
      })), el('div', { class: 'acts' }, el('button', { class: 'ab', text: 'Cancel', onclick: close }))]);
    });
  }

  VIEWS.kits = function (E) {
    add(E, head('Drum Kits', 'Each kit gets a card with a <b>GO TO</b> button. Put any link on it — your Payhip, Gumroad, Stripe or BeatStars page, a Google Drive link, anything.'));
    var list = listEditor(S.cfg.kits, {
      key: 'kit',
      title: function (k) { return k.title; },
      sub: function (k) { return [k.price, k.featured ? '★ featured' : '', k.soldOut ? 'sold out' : '', k.visible === false ? 'hidden' : '', k.link ? '' : '⚠ no link'].filter(Boolean).join(' · '); },
      thumb: function (k) { return k.image ? { kind: 'img', url: assetUrl(k.image) } : null; },
      hidden: function (k) { return k.visible === false; },
      body: function (k, c, h) {
        add(c, [
          row(fText(k, 'title', 'Kit name', { after: h }), fText(k, 'badge', 'Badge (optional)', { ph: 'NEW, FREE, 50% OFF…' })),
          fImage(k, 'image', 'Cover picture', { after: h }),
          fText(k, 'tags', 'Tags (comma separated)', { ph: 'DRUMS, 808S, FX', after: h }),
          fText(k, 'description', 'Description', { multi: true, rows: 2 }),
          row(fText(k, 'price', 'Price', { ph: '$25 or FREE', after: h }), fText(k, 'oldPrice', 'Old price (crossed out)', { ph: 'optional' })),
          row(fText(k, 'buttonText', 'Button text', { ph: 'GO TO' }), fToggle(k, 'newTab', 'Open link in a new tab', { defOn: true })),
          fLink(k, 'link', 'GO TO link', { after: h, help: 'Where the button sends people — paste any link.' }),
          fImage(k, 'buttonImage', 'Own picture for this kit’s GO TO button (optional)', { help: 'Leave empty to use the one from 🧩 Icons & Button Images (or the normal button).' }),
          row(fToggle(k, 'featured', '★ Featured (shows on the homepage)', { after: h }), fToggle(k, 'soldOut', 'Sold out', { after: h })),
          fToggle(k, 'visible', 'Show on site', { defOn: true, after: h })
        ]);
      },
      onOpen: function () { var kp = S.cfg.pages.filter(function (p) { return p.sections.some(function (s) { return s.type === 'kits' && s.filter !== 'featured'; }); })[0]; if (kp) pvGoto(kp.id); },
      empty: 'No kits yet.'
    });
    var addBtn = el('button', { class: 'ab primary small', text: '+ Add drum kit', onclick: function () {
      list.addItem({ id: uid('k'), title: 'NEW KIT', image: '', price: '', oldPrice: '', badge: 'NEW', tags: '', description: '', buttonText: 'GO TO', link: '', newTab: true, featured: false, soldOut: false, visible: true }, true);
    } });
    add(E, group('Your kits', 'top = first', el('div', { class: 'add-row', style: 'margin:0 0 10px' }, addBtn), list));
    if (S._addKit) { S._addKit = false; addBtn.click(); }
  };

  VIEWS.gallery = function (E) {
    add(E, head('Cover Arts & Edits', 'Your museum. Upload pictures, video files, or paste YouTube links. Clicking any item on the site opens it big.'));
    var catList = listEditor(S.cfg.galleryCategories, {
      key: 'cat', noDup: true,
      title: function (c) { return c.label; }, sub: function (c) { return S.cfg.gallery.filter(function (g) { return g.category === c.id; }).length + ' items'; },
      canDelete: function (c) {
        var n = S.cfg.gallery.filter(function (g) { return g.category === c.id; }).length;
        if (n) { toast('Move or delete the ' + n + ' item(s) in this category first', 'bad', 3500); return false; } return true;
      },
      body: function (c, box, h) { add(box, fText(c, 'label', 'Category name', { after: h })); }
    });
    add(E, group('Categories', 'become tabs on the site', catList, el('div', { class: 'add-row' }, el('button', {
      class: 'ab small', text: '+ Add category', onclick: function () {
        var id = slug('category'), n = 2; while (S.cfg.galleryCategories.some(function (x) { return x.id === id; })) id = 'category-' + (n++);
        catList.addItem({ id: id, label: 'NEW CATEGORY' });
      }
    }))));

    var filterCat = S._galFilter || 'all';
    var fsel = el('select');
    [['all', 'Show all']].concat(S.cfg.galleryCategories.map(function (c) { return [c.id, c.label]; })).forEach(function (o) { fsel.appendChild(el('option', { value: o[0], text: o[1] })); });
    fsel.value = filterCat;
    var items = listEditor(S.cfg.gallery, {
      key: 'gal',
      filter: function (g) { return filterCat === 'all' || g.category === filterCat; },
      title: function (g) { return g.title || '(untitled)'; },
      sub: function (g) { return catLabel(g.category) + (ytId(g.src) ? ' · YouTube' : isVid(g.src) ? ' · video' : '') + (g.visible === false ? ' · hidden' : ''); },
      thumb: function (g) { return thumbFor(g.src, g.thumb); },
      hidden: function (g) { return g.visible === false; },
      body: function (g, c, h) {
        add(c, [
          fImage(g, 'src', 'Picture / video / YouTube link', { media: true, after: h }),
          row(fText(g, 'title', 'Title', { after: h }), fSelect(g, 'category', 'Category', S.cfg.galleryCategories.map(function (x) { return [x.id, x.label]; }), { after: h })),
          fText(g, 'description', 'Description (optional)'),
          fImage(g, 'thumb', 'Thumbnail (optional)', { after: h, help: 'Leave empty to use the picture itself. YouTube thumbnails are automatic.' }),
          row(fLink(g, 'link', 'Extra button link (optional)', { help: 'e.g. Spotify or the full video.' }), fText(g, 'linkText', 'Button text', { ph: 'GO TO' })),
          fToggle(g, 'visible', 'Show on site', { defOn: true, after: h })
        ]);
      },
      onOpen: function () { var gp = S.cfg.pages.filter(function (p) { return p.sections.some(function (s) { return s.type === 'gallery' && s.showTabs; }); })[0]; if (gp) pvGoto(gp.id); },
      empty: 'Nothing in this category yet.'
    });
    fsel.addEventListener('change', function () { filterCat = S._galFilter = fsel.value; items.rerender(); });
    function defaultCat() { return filterCat !== 'all' ? filterCat : (S.cfg.galleryCategories[0] ? S.cfg.galleryCategories[0].id : ''); }
    var addOne = el('button', { class: 'ab primary small', text: '+ Add item', onclick: function () {
      items.addItem({ id: uid('g'), category: defaultCat(), type: 'image', src: '', thumb: '', title: '', description: '', link: '', visible: true }, true);
    } });
    var bulk = el('button', { class: 'ab small', text: '⬆ Upload many at once', onclick: function () {
      pickFiles('image/*,video/mp4,video/webm,video/quicktime', true).then(function (files) {
        if (!files.length) return;
        toast('Adding ' + files.length + ' file(s)…');
        var seq = Promise.resolve(), n = 0;
        files.forEach(function (f) {
          seq = seq.then(function () { return uploadFile(f, true).then(function (p) {
            if (!p) return;
            n++; S.cfg.gallery.unshift({ id: uid('g'), category: defaultCat(), type: 'image', src: p, thumb: '', title: String(f.name).replace(/\.[^.]+$/, ''), description: '', link: '', visible: true });
          }); });
        });
        seq.then(function () { changed(); items.rerender(); toast(n + ' added ✦', 'ok'); });
      });
    } });
    add(E, group('Items', 'top = first', el('div', { class: 'add-row', style: 'margin:0 0 10px' }, addOne, bulk, fsel), items));
    if (S._addGal) { S._addGal = false; addOne.click(); }
  };

  VIEWS.intro = function (E) {
    var it = S.cfg.intro;
    add(E, head('Intro Page', 'The splash screen people see first, with your logo and an enter button.'));
    add(E, el('div', { class: 'add-row', style: 'margin-bottom:14px' }, el('button', { class: 'ab primary', text: '▶ Play intro in preview', onclick: playIntro })));
    add(E, group('Intro', null,
      fToggle(it, 'enabled', 'Show the intro page', { help: 'Turn off to go straight to the homepage.' }),
      fImage(it, 'logo', 'Logo'),
      fRange(it, 'logoSize', 'Logo size', { min: 150, max: 1000, step: 10, def: 520, suffix: 'px' }),
      row(fText(it, 'title', 'Title (optional)'), fText(it, 'subtitle', 'Small text under the logo')),
      fText(it, 'buttonText', 'Enter button text', { ph: '✦ ENTER' }),
      fImage(it, 'buttonImage', 'Use your own picture for the enter button (optional)'),
      fRange(it, 'buttonImageHeight', 'Picture button height', { min: 20, max: 240, def: 60, suffix: 'px' })));
    add(E, group('Intro animations', null,
      row(fSelect(it, 'logoAnimation', 'Logo animation', [['float', 'Float'], ['pulse', 'Pulse'], ['bounce', 'Bounce'], ['spin', '3D spin'], ['glitch', 'Glitch'], ['holo', 'Rainbow shift'], ['none', 'None']]),
        fSelect(it, 'exitAnimation', 'When entering', [['zoom', 'Zoom through'], ['fade', 'Fade'], ['slide', 'Slide up'], ['blur', 'Blur away'], ['none', 'Instant']])),
      fToggle(it, 'showSparkleBurst', 'Sparkle explosion when you click enter', { defOn: true }),
      row(fToggle(it, 'oncePerSession', 'Only show once per visit', { help: 'Visitors won’t see it again when they come back to the homepage in the same visit.' }),
        fNum(it, 'autoEnterSeconds', 'Auto-enter after (seconds, 0 = never)', { min: 0, max: 60 }))));
  };

  VIEWS.brand = function (E) {
    var b = S.cfg.brand, m = S.cfg.meta;
    add(E, head('Logo & Site Info'));
    add(E, group('Logo', null, fText(b, 'name', 'Artist name'), fImage(b, 'logo', 'Main logo (top-left of the site & footer)', { help: 'A PNG with a transparent background looks best.' }),
      fRange(b, 'headerLogoSize', 'Logo size in the menu bar', { min: 30, max: 130, def: 72, suffix: 'px' })));
    add(E, group('Google & sharing', 'what shows in search results and link previews', fText(m, 'title', 'Browser tab title'), fText(m, 'description', 'Description', { multi: true, rows: 2 }),
      row(fImage(m, 'favicon', 'Tab icon (square)'), fImage(m, 'shareImage', 'Share image (1200×630)')),
      el('div', { class: 'note', html: 'Heads-up: link previews on Instagram/Discord use the tags in <code>index.html</code>. The tab title and description above update for visitors right away.' })));
  };

  VIEWS.header = function (E) {
    var h = S.cfg.header;
    if (!S.cfg.announcement) S.cfg.announcement = { enabled: false, text: '', linkText: '', link: '', countdownTo: '' };
    if (!S.cfg.footer || typeof S.cfg.footer !== 'object') S.cfg.footer = {};
    var an = S.cfg.announcement, f = S.cfg.footer;
    add(E, head('Menu, Footer & Socials', 'Menu items come from your pages — reorder them in <b>Pages & Layout</b>.'));
    add(E, group('Announcement bar', 'the strip at the very top',
      fToggle(an, 'enabled', 'Show the announcement bar'),
      fText(an, 'text', 'Text', { ph: '✦ NEW DROP: … ✦' }),
      row(fText(an, 'linkText', 'Link text', { ph: 'GET IT ▶' }), fLink(an, 'link', 'Link goes to', { help: ' ' })),
      (function () {
        var inp = el('input', { type: 'datetime-local' }); inp.value = an.countdownTo || '';
        inp.addEventListener('input', function () { an.countdownTo = inp.value; changed(); });
        return field('Countdown to (optional)', 'Shows “Ends in 2d 4h 10m” — great for sales. Leave empty for no countdown.', el('div', { class: 'inline' }, inp, el('button', { class: 'ab small', type: 'button', text: 'Clear', onclick: function () { inp.value = ''; an.countdownTo = ''; changed(); } })));
      })()));
    add(E, group('Top menu bar', null,
      row(fSelect(h, 'layout', 'Width', [['bar', 'Full-width bar'], ['pill', 'Compact (fits content)']], { def: 'bar' }),
        fSelect(h, 'style', 'Look', [['solid', 'Solid'], ['glass', 'See-through'], ['transparent', 'No box']], { def: 'solid' })),
      row(fToggle(h, 'sticky', 'Stays at the top when scrolling', { defOn: true }), fToggle(h, 'showSocials', 'Show social icons', { defOn: true })),
      row(fText(h, 'ctaText', 'Right-side button text (empty = none)'), fLink(h, 'ctaLink', 'Button goes to', { help: ' ' })),
      fImage(h, 'ctaImage', 'Use your own picture for that button (optional)'),
      fRange(h, 'ctaImageHeight', 'Picture button height', { min: 16, max: 100, def: 40, suffix: 'px' })));
    add(E, handleSwap());
    var socials = listEditor(S.cfg.socials, {
      key: 'soc',
      title: function (s) { return (s.platform || 'link').toUpperCase(); },
      sub: function (s) { return s.url || 'empty — hidden on the site'; },
      body: function (s, c, hd) {
        add(c, [row(fSelect(s, 'platform', 'Icon', SOCIALS, { after: hd }), fText(s, 'label', 'Label (optional)')),
          fLink(s, 'url', 'Link', { after: hd, help: 'For email just type your address.' }),
          fImage(s, 'image', 'Your own icon picture (optional)', { after: hd })]);
      }
    });
    S.cfg.socials.forEach(function (s) { if (!s.id) s.id = uid('so'); });
    add(E, group('Social links', 'icons with no link are hidden', socials, el('div', { class: 'add-row' }, el('button', { class: 'ab small', text: '+ Add social', onclick: function () { socials.addItem({ id: uid('so'), platform: 'instagram', url: '' }); } }))));
    add(E, group('Footer', null, fText(f, 'tagline', 'Line under the logo'), fText(f, 'copyright', 'Bottom text', { ph: '© 2026 SUL0557' }),
      row(fToggle(f, 'showLogo', 'Show logo', { defOn: true }), fToggle(f, 'showSocials', 'Show social icons', { defOn: true }))));
    add(E, objList(f, 'columns', { key: 'fcol', label: 'Footer link columns', subLabel: 'e.g. SHOP / HELP', addText: '+ Add column',
      title: function (c) { return c.title || '(column)'; }, sub: function (c) { return (c.links || []).length + ' links'; },
      body: function (c, cc, hh) {
        add(cc, fText(c, 'title', 'Column title', { after: hh }));
        if (!Array.isArray(c.links)) c.links = [];
        add(cc, objList(c, 'links', { key: 'flink-' + c.id, label: 'Links', addText: '+ Add link',
          title: function (l) { return l.text || '(link)'; }, sub: function (l) { return l.link; },
          body: function (l, lc, lh) { add(lc, [fText(l, 'text', 'Text', { after: lh }), fLink(l, 'link', 'Goes to', { after: lh })]); },
          make: function () { return { text: 'New link', link: '' }; } }));
      },
      make: function () { return { title: 'NEW', links: [] }; } }));
    add(E, group('Newsletter box', 'optional',
      el('div', { class: 'note', html: 'Paste the form link from a free newsletter service (e.g. Mailchimp, Kit/ConvertKit, Buttondown, Formspree). Empty = no newsletter box.' }),
      fText(f, 'newsletterAction', 'Form link (action URL)', { nospell: true, ph: 'https://…' }),
      row(fText(f, 'newsletterTitle', 'Title', { ph: 'STAY IN THE LOOP' }), fText(f, 'newsletterText', 'Text'))));
  };

  VIEWS.reviews = function (E) {
    if (!Array.isArray(S.cfg.reviews)) S.cfg.reviews = [];
    add(E, head('Reviews', 'Quotes shown as scrolling pixel speech bubbles. Add a <b>💬 Reviews</b> section on any page (or turn them on under the hero picture).'));
    add(E, objList(S.cfg, 'reviews', { key: 'rev', label: 'Reviews', addText: '+ Add review',
      title: function (r) { return r.handle || '(no name)'; }, sub: function (r) { return r.text; },
      thumb: function (r) { return r.avatar ? { kind: 'img', url: assetUrl(r.avatar) } : null; },
      body: function (r, c, h) { add(c, [row(fText(r, 'handle', 'Name / @', { after: h }), fImage(r, 'avatar', 'Profile picture (optional)', { after: h })), fText(r, 'text', 'What they said', { multi: true, rows: 2, after: h })]); },
      make: function () { return { handle: '@someone', avatar: '', text: 'these drums go crazy' }; } }));
  };

  var PRESETS = [
    { name: 'SUL Candy', theme: { primary: '#ff3fc8', secondary: '#8a3cff', accent: '#38c8ff', highlight: '#ffe14d', text: '#2a1240', muted: '#76659a', surface: '#ffffff', surfaceOpacity: 0.96 }, bg: { skyTop: '#fbe3f6', skyMid: '#e9ecff', skyBottom: '#ffe9f7' } },
    { name: 'Night Mode', theme: { primary: '#ff4fd8', secondary: '#9b5cff', accent: '#3de3ff', highlight: '#ffe14d', text: '#f7ecff', muted: '#c9b3e8', surface: '#1d1035', surfaceOpacity: 0.95 }, bg: { skyTop: '#140a2b', skyMid: '#2a1557', skyBottom: '#3b1747' } },
    { name: 'Mint Arcade', theme: { primary: '#14c39a', secondary: '#7a5cff', accent: '#ffb84d', highlight: '#ffe14d', text: '#10243a', muted: '#5b7488', surface: '#ffffff', surfaceOpacity: 0.96 }, bg: { skyTop: '#e3fff4', skyMid: '#eef3ff', skyBottom: '#f3fff9' } },
    { name: 'Peach Pop', theme: { primary: '#ff5f7e', secondary: '#ff8a3d', accent: '#7b6cff', highlight: '#ffe14d', text: '#2b1020', muted: '#8a6070', surface: '#ffffff', surfaceOpacity: 0.96 }, bg: { skyTop: '#fff0e6', skyMid: '#ffe8f1', skyBottom: '#fff6df' } },
    { name: 'Gameboy', theme: { primary: '#5b8c32', secondary: '#306230', accent: '#8bac0f', highlight: '#e0f8d0', text: '#0f380f', muted: '#306230', surface: '#e0f8d0', surfaceOpacity: 1 }, bg: { skyTop: '#c4dfa0', skyMid: '#b5d38a', skyBottom: '#9bbc0f' } }
  ];
  VIEWS.theme = function (E) {
    var t = S.cfg.theme;
    add(E, head('Size, Colors & Fonts'));
    var sizeBtns = function (key) {
      return el('div', { class: 'add-row', style: 'margin:-6px 0 10px' }, [70, 80, 90, 100, 110].map(function (v) {
        return el('button', { class: 'ab small', type: 'button', text: v + '%', onclick: function () { t[key] = v; changed(); renderTab(); } });
      }));
    };
    add(E, group('Whole site size', 'makes everything bigger or smaller at once',
      fRange(t, 'scale', 'On computers', { min: 50, max: 150, step: 5, def: 100, suffix: '%' }), sizeBtns('scale'),
      fRange(t, 'scaleMobile', 'On phones', { min: 50, max: 150, step: 5, def: 100, suffix: '%' }), sizeBtns('scaleMobile'),
      el('div', { class: 'note', html: 'To resize just one part, open it in <b>Pages & Layout</b> and use <b>Size of this section</b>. Logo size in the menu is in <b>Logo & Site Info</b>.' })));
    add(E, group('Layout look', 'same colours, different style', fSelect(t, 'look', 'Style', [['clean', 'Clean (light, rounded cards, capsule buttons) ✦ new'], ['arcade', 'Arcade (numbered sections, holo bars, tilted window)'], ['classic', 'Classic (the pixel look before)']], { def: 'clean' })));
    add(E, group('Quick themes', 'one click, then fine-tune below', el('div', { class: 'preset-grid' }, PRESETS.map(function (p) {
      return el('button', { class: 'preset', type: 'button', onclick: function () { Object.assign(S.cfg.theme, p.theme); Object.assign(S.cfg.background, p.bg); changed(); renderTab(); toast('Applied ' + p.name); } },
        el('div', { class: 'sw4' }, [p.bg.skyTop, p.theme.primary, p.theme.secondary, p.theme.accent].map(function (c) { return el('span', { style: 'background:' + c }); })), el('b', { text: p.name }));
    }))));
    add(E, group('Colors', null, row(fColor(t, 'primary', 'Main (pink)'), fColor(t, 'secondary', 'Second (purple)'), fColor(t, 'accent', 'Accent (blue)')),
      row(fColor(t, 'highlight', 'Sparkle ✦ colour'), fColor(t, 'text', 'Text'), fColor(t, 'muted', 'Soft text')),
      row(fColor(t, 'surface', 'Cards / boxes'), fRange(t, 'surfaceOpacity', 'Card see-through', { min: 0, max: 1, step: 0.01, def: 0.62, fmt: function (v) { return Math.round((1 - v) * 100) + '%'; } }))));
    var allFont = { f: t.headingFont || 'Clash Display' };
    var fontNote = el('div', { class: 'note', html: 'Now: titles <b>' + escHtml(t.headingFont || '') + '</b> · text <b>' + escHtml(t.bodyFont || '') + '</b> · small labels <b>' + escHtml(t.uiFont || '') + '</b>' });
    add(E, group('One font for everything', 'pick a font, then one button changes every bit of text on the site',
      fSelect(allFont, 'f', 'Font', FONTS),
      el('div', { class: 'add-row' },
        el('button', { class: 'ab primary', type: 'button', text: '✓ Use it on ALL text', onclick: function () { t.headingFont = t.bodyFont = t.uiFont = allFont.f; changed(); renderTab(); toast('Every text on the site now uses ' + allFont.f + ' ✦', 'ok'); } }),
        el('button', { class: 'ab', type: 'button', text: 'Use it on all text, keep pixel labels', onclick: function () { t.headingFont = t.bodyFont = allFont.f; changed(); renderTab(); toast('Titles and text now use ' + allFont.f + ' (small labels stay ' + (t.uiFont || '') + ')', 'ok'); } })),
      fontNote));
    add(E, group('Fonts', 'or pick one for each kind of text — pixel fonts are at the top of each list', row(fSelect(t, 'headingFont', 'Titles & menu', FONTS), fSelect(t, 'bodyFont', 'Normal text', FONTS), fSelect(t, 'uiFont', 'Small labels', FONTS)),
      row(fSelect(t, 'headingWeight', 'Title thickness', [[400, 'Regular'], [700, 'Bold'], [900, 'Extra bold']], { num: true, def: 700 }),
        el('div', null, fToggle(t, 'uppercaseHeadings', 'ALL CAPS titles', { defOn: true }), fToggle(t, 'headingItalic', 'Italic titles')))));
    add(E, group('Shapes', null, row(fSelect(t, 'buttonStyle', 'Buttons', [['capsule', 'Capsule (round ends)'], ['outline', 'Outline capsule'], ['square', 'Rounded square (Clean look)'], ['pill', 'Smooth pill (Arcade/Classic looks)'], ['pixel', 'Pixel 3D (Arcade/Classic looks)']], { def: 'capsule' }),
      fSelect(t, 'cardStyle', 'Boxes & cards', [['pixel', 'Pixel frames'], ['soft', 'Smooth rounded']], { def: 'pixel' })),
      row(fRange(t, 'pixelBorder', 'Pixel border thickness', { min: 1, max: 6, def: 3, suffix: 'px' }), fRange(t, 'contentWidth', 'Page width', { min: 800, max: 1600, step: 10, def: 1180, suffix: 'px' }))));
  };

  VIEWS.background = function (E) {
    var b = S.cfg.background;
    add(E, head('Background', 'The animated pixel sky is drawn live in the browser — no big image to load.'));
    add(E, group('Type', null, fSelect(b, 'type', 'Background', [['plain', 'Plain colour'], ['pixel-sky', 'Animated pixel sky (clouds, rainbow…)'], ['grid', 'Pixel grid paper'], ['image', 'Your own image']], { after: function () { renderTab(); } })));
    if (b.type === 'plain' || b.type === 'grid' || b.type === 'image') add(E, group('Background colour', null, fColor(b, 'skyTop', 'Colour')));
    else add(E, group('Sky colours', null, row(fColor(b, 'skyTop', 'Top'), fColor(b, 'skyMid', 'Middle'), fColor(b, 'skyBottom', 'Bottom'))));
    if (b.type === 'pixel-sky') add(E, group('Pixel sky', null,
      fRange(b, 'pixelSize', 'Pixel size', { min: 2, max: 8, def: 4, suffix: 'px', help: 'Bigger = chunkier retro pixels.' }),
      row(el('div', null, fToggle(b, 'clouds', 'Clouds', { defOn: true }), fToggle(b, 'rainbow', 'Rainbow', { defOn: true }), fToggle(b, 'sprouts', 'Little sprouts', { defOn: true })),
        el('div', null, fToggle(b, 'rays', 'Light rays', { defOn: true }), fToggle(b, 'sparkles', 'Twinkling sparkles', { defOn: true }), fToggle(b, 'bubbles', 'Bubbles & falling petals', { defOn: true })))));
    else add(E, group('Extras', null, fToggle(b, 'sparkles', 'Twinkling sparkles', { defOn: true }), fToggle(b, 'bubbles', 'Bubbles & falling petals', { defOn: true })));
    if (b.type === 'image') add(E, group('Your image', null, fImage(b, 'image', 'Background image'),
      fSelect(b, 'imageFit', 'Fit', [['cover', 'Fill the screen'], ['contain', 'Fit inside'], ['tile', 'Repeat (tile)']], { def: 'cover' })));
    add(E, group('Tint', 'softens busy backgrounds', row(fColor(b, 'overlayColor', 'Tint colour', { def: '#ffffff' }), fRange(b, 'overlayOpacity', 'Tint strength', { min: 0, max: 0.9, step: 0.01, def: 0, fmt: function (v) { return Math.round(v * 100) + '%'; } }))));
  };

  VIEWS.animations = function (E) {
    var a = S.cfg.animations;
    add(E, head('Animations', 'Tweak everything that moves. Use <b>✦ Replay</b> at the top to see entrance animations again.'));
    add(E, el('div', { class: 'add-row', style: 'margin-bottom:14px' }, el('button', { class: 'ab primary', text: '✦ Replay animations', onclick: replay }), el('button', { class: 'ab', text: '▶ Play intro', onclick: playIntro })));
    add(E, group('Master', null, fToggle(a, 'enabled', 'Animations on', { defOn: true, help: 'Turn off for a completely still site.' }),
      fRange(a, 'speed', 'Overall speed', { min: 0.3, max: 2.5, step: 0.05, def: 1, fmt: function (v) { return v.toFixed(2); }, suffix: '×' })));
    add(E, group('When things appear', 'as you scroll', row(fSelect(a, 'entrance', 'Entrance style', [['fade-up', 'Fade up'], ['fade', 'Fade'], ['zoom', 'Zoom in'], ['pop', 'Pop (bouncy)'], ['slide', 'Slide in'], ['flip', 'Flip'], ['blur', 'Blur in'], ['none', 'None']], { after: function () { setTimeout(replay, 150); } }),
      fRange(a, 'stagger', 'Delay between items', { min: 0, max: 300, step: 10, def: 90, suffix: 'ms' })),
      fSelect(a, 'pageTransition', 'Changing pages', [['fade', 'Fade'], ['slide', 'Slide'], ['zoom', 'Zoom'], ['none', 'None']])));
    add(E, group('Hover effects', null, row(fSelect(a, 'cardHover', 'Cards', [['lift', 'Pop up (pixel)'], ['grow', 'Grow'], ['glow', 'Glow'], ['none', 'None']]),
      fSelect(a, 'buttonHover', 'Buttons', [['bounce', 'Bounce'], ['wiggle', 'Wiggle'], ['glow', 'Glow'], ['grow', 'Grow'], ['shine', 'Shine sweep'], ['none', 'None']]))));
    add(E, group('Logo', null, fToggle(a, 'logoFloat', 'Floating logo', { defOn: true }), fToggle(a, 'logoGlow', 'Glow around logo', { defOn: true })));
    add(E, group('🖱 Mouse effects', 'each one has its own switch (only on computers — phones don’t have a mouse)',
      el('div', { class: 'note', html: '<b>1 · Trail</b> — little shapes that follow the mouse' }),
      fToggle(a, 'cursorTrail', 'Trail following the mouse', { defOn: true }),
      row(fSelect(a, 'cursorTrailShape', 'Trail shape', [['sparkle', 'Pixel sparkles ✦'], ['star', 'Stars ★'], ['heart', 'Hearts ♥'], ['bubble', 'Bubbles ○'], ['pixel', 'Pixels ■'], ['mix', 'A mix of all']], { def: 'sparkle' }),
        fSelect(a, 'cursorTrailColor', 'Trail colour', [['rainbow', 'Rainbow'], ['theme', 'My theme colours'], ['#ffffff', 'White'], ['#ff2bc2', 'Pink'], ['#38c8ff', 'Blue'], ['#fff27a', 'Gold']])),
      el('div', { class: 'note', html: '<b>2 · Custom cursor</b> — replaces the normal arrow; grows over buttons and links' }),
      fToggle(a, 'customCursor', 'Custom cursor'),
      row(fSelect(a, 'cursorStyle', 'Cursor style', [['ring', 'Dot + ring'], ['dot', 'Big dot'], ['blob', 'Soft glow'], ['pixel', 'Pixel square']], { def: 'ring' }),
        fRange(a, 'cursorSize', 'Cursor size', { min: 14, max: 60, def: 34, suffix: 'px' })),
      fColor(a, 'cursorColor', 'Cursor colour (empty = your main colour)', { def: '' }),
      el('div', { class: 'note', html: '<b>3 · Click bursts</b> — a little sparkle pop wherever you click' }),
      row(fToggle(a, 'clickBurst', 'Click bursts', { defOn: true }), fRange(a, 'clickBurstAmount', 'How many sparkles', { min: 4, max: 40, def: 14 })),
      el('div', { class: 'note', html: '<b>4 · Magnetic buttons</b> — buttons lean toward the mouse' }),
      row(fToggle(a, 'magnetic', 'Magnetic buttons'), fRange(a, 'magnetStrength', 'Pull strength', { min: 0.1, max: 0.6, step: 0.05, def: 0.3, fmt: function (v) { return Math.round(v * 100) + '%'; } }))));
    add(E, group('Sparkles & sky', null,
      row(fRange(a, 'cloudSpeed', 'Cloud speed', { min: 0, max: 4, step: 0.1, def: 1, suffix: '×' }), fRange(a, 'sparkleAmount', 'Amount of sparkles', { min: 0, max: 3, step: 0.1, def: 1, suffix: '×' })),
      fRange(a, 'marqueeSpeed', 'Scrolling text speed', { min: 0.2, max: 4, step: 0.1, def: 1, suffix: '×' })));
  };

  VIEWS.publish = function (E) {
    var c = ghCfg();
    add(E, head('Publish & Settings'));
    var owner = el('input', { type: 'text', placeholder: 'your GitHub username', spellcheck: 'false' }); owner.value = c.owner || '';
    var repo = el('input', { type: 'text', placeholder: 'repo name, e.g. sul-site', spellcheck: 'false' }); repo.value = c.repo || '';
    var branch = el('input', { type: 'text', spellcheck: 'false' }); branch.value = c.branch || 'main';
    var token = el('input', { type: 'password', placeholder: 'github_pat_…', autocomplete: 'off', spellcheck: 'false' }); token.value = c.token || '';
    var result = el('div');
    function readForm() {
      var ov = String(owner.value).trim().replace(/^https?:\/\/github\.com\//i, ''), rv = String(repo.value).trim();
      // allow pasting "owner/repo" or a full GitHub URL into either box
      var m = (ov + (rv ? '/' + rv : '')).match(/^([^\/\s]+)\/([^\/\s#?]+)/);
      if (m) { ov = m[1]; rv = m[2].replace(/\.git$/, ''); }
      return { owner: ov, repo: rv, branch: String(branch.value).trim() || 'main', token: String(token.value).trim(), path: c.path || 'content/site.json' };
    }
    var test = el('button', { class: 'ab primary', type: 'button', text: 'Save & test connection', onclick: function () {
      var f = readForm(); owner.value = f.owner; repo.value = f.repo;
      if (!f.owner || !f.repo || !f.token) { result.innerHTML = ''; add(result, el('div', { class: 'note bad', text: 'Fill in username, repo and token.' })); return; }
      result.innerHTML = ''; add(result, el('div', { class: 'note', text: 'Testing…' }));
      saveGh(f).then(function () { return gh('GET', ''); }).then(function (r) {
        if (!r.permissions || !r.permissions.push) throw Object.assign(new Error('no push'), { status: 403 });
        return gh('GET', '/git/ref/heads/' + encodeURIComponent(f.branch));
      }).then(function () {
        result.innerHTML = ''; add(result, el('div', { class: 'note ok', html: '<b>Connected ✦</b> You can publish from this device.' })); updateStatus();
      }).catch(function (e) { result.innerHTML = ''; add(result, el('div', { class: 'note bad', text: ghErrorText(e) })); updateStatus(); });
    } });
    add(E, group('GitHub connection', 'needed to publish', el('div', { class: 'note', html:
      '<b>One-time setup on each device:</b><ol class="steps">' +
      '<li>On GitHub go to <b>Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token</b>.</li>' +
      '<li>Repository access: <b>Only select repositories</b> → pick your site repo.</li>' +
      '<li>Permissions → Repository permissions → <b>Contents: Read and write</b>. Generate, then copy the token.</li>' +
      '<li>Paste it below with your username + repo name and press <b>Save & test</b>.</li></ol>' +
      'The token is saved only in this browser, locked with your admin password. Never share it.' }),
      row(field('GitHub username', null, owner), field('Repository', null, repo), field('Branch', 'usually main', branch)),
      field('Access token', null, token),
      el('div', { class: 'add-row' }, test, el('button', { class: 'ab danger', type: 'button', text: 'Forget token', onclick: function () { var m = ghMeta(); delete m.tok; delete m.token; lsSet(LS.gh, JSON.stringify(m)); S.token = ''; token.value = ''; updateStatus(); toast('Token removed from this device'); } })),
      result));

    add(E, accessCard());

    var last = lsGet(LS.lastPub);
    add(E, group('Publish', null,
      el('div', { class: 'note ' + (dirty() ? 'warn' : 'ok'), text: dirty() ? 'You have unpublished changes.' : 'Nothing new to publish.' + (last ? ' Last published ' + new Date(Number(last)).toLocaleString() + '.' : '') }),
      el('div', { class: 'add-row' }, el('button', { class: 'ab primary', text: '🚀 Publish now', onclick: publish }))));

    var imp = el('button', { class: 'ab', text: '⬇ Import backup', onclick: function () {
      pickFiles('.json,application/json').then(function (files) {
        if (!files.length) return;
        files[0].text().then(function (t) {
          var data; try { data = JSON.parse(t); } catch (e) { return toast('That file isn’t a valid backup', 'bad'); }
          if (!data || !Array.isArray(data.pages)) return toast('That file isn’t a site backup', 'bad');
          flushHistory(); S.history.push(json(S.cfg)); var lk = S.cfg.admin; S.cfg = normalize(data); if (lk) S.cfg.admin = lk; S.snap = json(S.cfg); snapshotPageIds();
          afterJump(); toast('Backup loaded — Publish to make it live', 'ok', 4000);
        });
      });
    } });
    add(E, group('Backups & offline', null,
      el('div', { class: 'add-row' },
        el('button', { class: 'ab', text: '⬆ Download backup (.json)', onclick: function () { download('sul-site-backup-' + new Date().toISOString().slice(0, 10) + '.json', new Blob([JSON.stringify(S.cfg, null, 2)], { type: 'application/json' })); } }),
        imp,
        el('button', { class: 'ab', text: '📦 Download update as .zip', onclick: downloadZip })),
      el('div', { class: 'help', html: 'No GitHub token on this device? Download the .zip and upload its contents to your repo on github.com (<b>Add file → Upload files</b>, drag the <code>content</code> and <code>uploads</code> folders in).' })));
    add(E, group('Start over', null, el('div', { class: 'add-row' }, el('button', { class: 'ab danger', text: 'Discard draft & load the live version', onclick: function () {
      confirmBox('Discard all unpublished changes?', 'Your draft in this browser will be replaced with what’s currently live.', 'Discard', true).then(function (ok) {
        if (!ok) return; lsDel(LS.draft); var lk = S.cfg.admin; S.cfg = normalize(JSON.parse(S.published)); if (lk) S.cfg.admin = lk; S.history = []; S.future = []; S.snap = json(S.cfg); snapshotPageIds(); afterJump(); toast('Back to the live version');
      });
    } }))));
  };

  /* ================= password gate ================= */
  function failState() { try { return JSON.parse(localStorage.getItem('sul.fails') || '{"n":0,"until":0}'); } catch (e) { return { n: 0, until: 0 }; } }
  function setFails(f) { lsSet('sul.fails', JSON.stringify(f)); }
  function gate(lock) {
    return new Promise(function (resolve) {
      var g = $('#gate'), create = !validLock(lock);
      function finish(key, saltB64, newLock) {
        S.key = key; S.lockSalt = saltB64; S.newLock = newLock || null;
        setFails({ n: 0, until: 0 });
        rememberSessionKey(key, saltB64).then(function () {
          document.body.classList.remove('locked'); g.hidden = true; g.innerHTML = '';
          resolve();
        });
      }
      function tryKey(key) { return decObj(key, lock).then(function (d) { S.lockData = d; return true; }).catch(function () { return false; }); }
      function show() {
        g.innerHTML = ''; g.hidden = false;
        var pw = el('input', { type: 'password', id: 'gate-pw', autocomplete: create ? 'new-password' : 'current-password', placeholder: create ? 'New password' : 'Password' });
        var pw2 = create ? el('input', { type: 'password', id: 'gate-pw2', autocomplete: 'new-password', placeholder: 'Type it again' }) : null;
        var msg = el('div', { class: 'gate-msg' });
        var btn = el('button', { class: 'ab primary gate-btn', type: 'submit', text: create ? 'Create password & enter' : 'Unlock' });
        var form = el('form', { class: 'gate-box', autocomplete: 'on' },
          el('img', { src: ROOT + 'assets/img/logo.png', alt: '', class: 'gate-logo' }),
          el('h1', { text: create ? 'Set your admin password' : 'SUL STUDIO' }),
          el('p', { class: 'gate-sub', text: create ? 'Pick a strong password (at least 10 characters). You’ll need it every time you open the admin panel.' : 'Enter your password to edit your site.' }),
          el('input', { type: 'text', name: 'username', autocomplete: 'username', value: 'sul-admin', hidden: true }),
          pw, pw2, btn, msg);
        g.appendChild(form);
        setTimeout(function () { pw.focus(); }, 30);
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var f = failState();
          if (f.until > Date.now()) { msg.textContent = 'Too many tries — wait ' + Math.ceil((f.until - Date.now()) / 1000) + 's.'; return; }
          var v = pw.value;
          if (create) {
            if (v.length < 10) { msg.textContent = 'Use at least 10 characters.'; return; }
            if (v !== pw2.value) { msg.textContent = 'The two passwords don’t match.'; return; }
          } else if (!v) return;
          btn.disabled = true; msg.textContent = create ? 'Setting up…' : 'Checking…';
          if (create) {
            var salt = crypto.getRandomValues(new Uint8Array(16)), sb = b64(salt);
            deriveKey(v, salt, ITER).then(function (key) { return makeLock(key, sb).then(function (l) { finish(key, sb, l); }); });
          } else {
            deriveKey(v, unb64(lock.salt), lock.iter).then(function (key) {
              return tryKey(key).then(function (ok) {
                if (ok) return finish(key, lock.salt);
                var f2 = failState(); f2.n++; if (f2.n >= 5) f2.until = Date.now() + Math.min(900, 30 * Math.pow(2, f2.n - 5)) * 1000; setFails(f2);
                btn.disabled = false; pw.value = ''; pw.focus();
                form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake');
                msg.textContent = 'Wrong password.';
              });
            });
          }
        });
      }
      document.body.classList.add('locked');
      if (create) return show();
      sessionKeyFor(lock.salt).then(function (key) {
        if (!key) return show();
        tryKey(key).then(function (ok) { if (ok) finish(key, lock.salt); else show(); });
      });
    });
  }
  function lockNow() { try { sessionStorage.removeItem('sul.adminKey'); } catch (e) {} S.key = null; S.token = ''; location.reload(); }

  function accessCard() {
    if (!S.cfg.adminEntry || typeof S.cfg.adminEntry !== 'object') S.cfg.adminEntry = { taps: 5, word: '' };
    var en = S.cfg.adminEntry;
    var url = location.origin + adminPath();
    var cur = el('input', { type: 'password', autocomplete: 'current-password', placeholder: 'Current password' });
    var nw = el('input', { type: 'password', autocomplete: 'new-password', placeholder: 'New password (10+ characters)' });
    var nw2 = el('input', { type: 'password', autocomplete: 'new-password', placeholder: 'New password again' });
    var res = el('div');
    var change = el('button', { class: 'ab primary', type: 'button', text: 'Change password', onclick: function () {
      var lock = S.cfg.admin; res.innerHTML = '';
      var bad = function (t) { res.innerHTML = ''; add(res, el('div', { class: 'note bad', text: t })); change.disabled = false; };
      if (nw.value.length < 10) return bad('New password needs at least 10 characters.');
      if (nw.value !== nw2.value) return bad('The new passwords don’t match.');
      change.disabled = true;
      deriveKey(cur.value, unb64(lock.salt), lock.iter).then(function (k) { return decObj(k, lock); }).then(function () {
        var salt = crypto.getRandomValues(new Uint8Array(16)), sb = b64(salt);
        return deriveKey(nw.value, salt, ITER).then(function (key) {
          return makeLock(key, sb).then(function (l) {
            S.key = key; S.lockSalt = sb; S.cfg.admin = l; changed();
            return Promise.all([rememberSessionKey(key, sb), saveGh(Object.assign(ghCfg(), { token: S.token }))]);
          });
        });
      }).then(function () {
        cur.value = nw.value = nw2.value = ''; change.disabled = false;
        res.innerHTML = ''; add(res, el('div', { class: 'note ok', html: '<b>Password changed.</b> Press 🚀 Publish so it applies on every device.' }));
      }).catch(function () { bad('Current password is wrong.'); });
    } });
    return group('Admin access & password', null,
      el('div', { class: 'note', html: '<b>Your secret admin address:</b><br><code style="word-break:break-all">' + escHtml(url) + '</code><br>Bookmark it. Nothing on your site links here.' }),
      el('div', { class: 'add-row', style: 'margin:-4px 0 14px' },
        el('button', { class: 'ab small', type: 'button', text: '⧉ Copy address', onclick: function () { (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { toast('Copied'); }, function () { toast(url); }); } }),
        el('button', { class: 'ab small', type: 'button', text: '🔒 Lock now', onclick: lockNow })),
      el('h3', { text: 'Secret way in from your site', style: 'font-size:14px;margin:6px 0 10px' }),
      row(fSelect(en, 'taps', 'Tap the logo this many times fast', [[0, 'Off'], [3, '3 taps'], [5, '5 taps'], [7, '7 taps'], [10, '10 taps']], { num: true, def: 5 }),
        fText(en, 'word', 'Or type this secret word on the site', { ph: 'e.g. sulstudio', nospell: true, transform: function (v) { return String(v).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24); } })),
      el('div', { class: 'help', html: 'On your site, tap/click the logo (top-left or in the footer) quickly, or type the word anywhere on a computer. A password box pops up and takes you here. Changes apply after you Publish.' }),
      el('h3', { text: 'Change password', style: 'font-size:14px;margin:18px 0 10px' }),
      field(null, null, cur), row(field(null, null, nw), field(null, null, nw2)),
      el('div', { class: 'add-row' }, change), res);
  }

  /* ---------- 🎵 music player ---------- */
  VIEWS.music = function (E) {
    var m = S.cfg.music;
    add(E, head('Music Player', 'Background music with a little pixel player (play / pause / skip / volume). Browsers only allow sound after a click, so it starts when people press <b>PRESS START</b> — or on their first click if the intro is off.'));
    add(E, group('Player', null,
      fToggle(m, 'enabled', 'Turn on background music'),
      row(fToggle(m, 'autoplay', 'Start playing when people enter', { defOn: true }), fToggle(m, 'shuffle', 'Shuffle songs')),
      row(fSelect(m, 'position', 'Where on the screen', [['bottom-left', 'Bottom left'], ['bottom-right', 'Bottom right'], ['top-left', 'Top left'], ['top-right', 'Top right']], { def: 'bottom-left' }),
        fRange(m, 'volume', 'Starting volume', { min: 0, max: 1, step: 0.05, def: 0.5, fmt: function (v) { return Math.round(v * 100) + '%'; } })),
      row(fText(m, 'label', 'Player label', { ph: 'NOW PLAYING' }), fToggle(m, 'startMinimized', 'Start minimised (small music button)')),
      el('div', { class: 'note', html: 'Visitors can pause, skip, change the volume or minimise it — the site remembers their volume. Change the player’s button pictures in <b>🧩 Icons & Button Images</b>.' })));
    add(E, objList(m, 'tracks', { key: 'trk', label: 'Songs', subLabel: 'played in this order', addText: '+ Add song',
      title: function (t) { return t.title || '(untitled)'; }, sub: function (t) { return t.src ? String(t.src).split('/').pop() : 'no file yet'; },
      body: function (t, c, h) { add(c, [fText(t, 'title', 'Song name', { after: h }), fImage(t, 'src', 'Audio file', { audio: true, after: h })]); },
      make: function () { return { title: 'NEW SONG', src: '' }; } }));
  };

  /* ---------- 🔔 popups ---------- */
  VIEWS.popups = function (E) {
    add(E, head('Popups & Updates', 'Little windows that pop up when people open your site — new drops, updates, sales, announcements. They show after the intro.'));
    var pagesOpts = [['all', 'Every page']].concat(S.cfg.pages.map(function (p) { return [p.id, 'Only on: ' + (p.title || p.id)]; }));
    var list = objList(S.cfg, 'popups', { key: 'pop', label: 'Your popups', subLabel: 'shown top to bottom, one at a time', addText: '+ Add popup',
      title: function (p) { return (p.enabled === false ? '[off] ' : '') + (p.title || '(no title)').replace(/[{}]/g, ''); },
      sub: function (p) { return (p.tag || 'NOTICE') + ' · ' + ({ once: 'shows once', session: 'once per visit', always: 'every time' }[p.frequency || 'once']); },
      thumb: function (p) { return p.image ? { kind: 'img', url: assetUrl(p.image) } : null; },
      body: function (p, c, h) {
        add(c, [
          el('div', { class: 'add-row', style: 'margin-top:8px' }, el('button', { class: 'ab primary small', type: 'button', text: '▶ Show this popup in the preview', onclick: function () { if (window.innerWidth <= 1180) document.body.classList.add('show-preview'); pvPost({ type: 'sul:popup', id: p.id }); } })),
          fToggle(p, 'enabled', 'Turned on', { defOn: true, after: h }),
          row(fText(p, 'tag', 'Label on the top bar', { ph: 'UPDATE, NEW DROP, SALE…', after: h }), fSelect(p, 'position', 'Style', [['center', 'Big window in the middle'], ['corner', 'Small box in the corner']], { def: 'center' })),
          fText(p, 'title', 'Title', { after: h, help: TITLE_HELP }),
          fText(p, 'text', 'Message', { multi: true, rows: 4, help: '**bold**, *italic*, [link](https://…) and new lines work. Great for update notes: one line per change.' }),
          fImage(p, 'image', 'Picture (optional)'),
          fText(p, 'embed', 'Embed (optional)', { multi: true, rows: 2, nospell: true, help: 'Paste a YouTube / Spotify / SoundCloud link or any embed code.' }),
          buttonsEditor(p, 'buttons', 'Buttons (optional)'),
          row(fSelect(p, 'frequency', 'How often', [['once', 'Only once (shows again if you edit it)'], ['session', 'Once per visit'], ['always', 'Every time the site opens']], { def: 'once', after: h }),
            fNum(p, 'delay', 'Wait before showing (seconds)', { min: 0, max: 60, def: 1 })),
          fSelect(p, 'page', 'Show on', pagesOpts, { def: 'all' }),
          row(dateField(p, 'start', 'Start showing (optional)'), dateField(p, 'end', 'Stop showing (optional)'))
        ]);
      },
      make: function () { return { enabled: true, tag: 'UPDATE', title: 'NEW {UPDATE}', text: 'Write what’s new here.', image: '', embed: '', buttons: [], frequency: 'once', delay: 1, position: 'center', page: 'all', start: '', end: '' }; } });
    add(E, list);
  };
  function dateField(obj, key, label) {
    var inp = el('input', { type: 'datetime-local' }); inp.value = obj[key] || '';
    inp.addEventListener('input', function () { obj[key] = inp.value; changed(); });
    return field(label, null, el('div', { class: 'inline' }, inp, el('button', { class: 'ab small', type: 'button', text: 'Clear', onclick: function () { inp.value = ''; obj[key] = ''; changed(); } })));
  }

  /* ---------- 🎮 PIXEL CONNECT ---------- */
  VIEWS.game = function (E) {
    var g = S.cfg.game;
    if (!Array.isArray(g.images)) g.images = [];
    var gamePage = S.cfg.pages.filter(function (p) { return p.sections.some(function (s) { return s.type === 'game'; }); })[0];
    add(E, head('PIXEL CONNECT', 'Your pixel puzzle game. Every game picks a random picture from your list (max <b>20</b>), cuts it into pieces and players drag them into place.'));
    add(E, group('Game page', null, gamePage
      ? el('div', null, el('div', { class: 'note ok', html: 'The game is on your page <b>' + escHtml(gamePage.title || gamePage.id) + '</b> (yoursite/#/' + escHtml(gamePage.id) + ').' }), el('button', { class: 'ab small', type: 'button', text: '▶ Show it in the preview', onclick: function () { pvGoto(gamePage.id); } }))
      : el('div', null, el('div', { class: 'note warn', text: 'The game isn’t on any page right now.' }), el('button', { class: 'ab primary small', type: 'button', text: '+ Add the PIXEL CONNECT page', onclick: function () { addGamePage(); changed(); fillPageSelect(); renderTab(); } }))));
    var count = el('small');
    function upd() { count.textContent = g.images.length + ' / 20 pictures'; }
    var list = listEditor(g.images, { key: 'gimg', noDup: true,
      title: function (x) { return String(x.src || '').split('/').pop() || '(picture)'; }, sub: function () { return ''; },
      thumb: function (x) { return x.src ? { kind: 'img', url: assetUrl(x.src) } : null; },
      body: function (x, c, h) { add(c, fImage(x, 'src', 'Picture', { after: h })); },
      onReorder: upd, empty: 'No pictures yet — until you add some, the game uses your gallery & kit pictures.' });
    var addMany = el('button', { class: 'ab primary small', type: 'button', text: '⬆ Upload pictures', onclick: function () {
      var room = 20 - g.images.length;
      if (room <= 0) return toast('You already have 20 pictures — remove one first', 'bad');
      pickFiles('image/*', true).then(function (files) {
        if (!files.length) return;
        if (files.length > room) toast('Only adding ' + room + ' — the max is 20 pictures', 'bad', 4000);
        var seq = Promise.resolve(), n = 0;
        files.slice(0, room).forEach(function (f) { seq = seq.then(function () { return uploadFile(f, false).then(function (p) { if (p) { g.images.push({ id: uid('gi'), src: p }); n++; } }); }); });
        seq.then(function () { changed(); list.rerender(); upd(); toast(n + ' picture(s) added ✦', 'ok'); });
      });
    } });
    var addFromGallery = el('button', { class: 'ab small', type: 'button', text: '+ Use my gallery pictures', onclick: function () {
      var have = {}; g.images.forEach(function (x) { have[x.src] = 1; });
      var n = 0;
      S.cfg.gallery.forEach(function (it) { if (g.images.length < 20 && it.src && !have[it.src] && !ytId(it.src) && !isVid(it.src) && !/vimeo/.test(it.src)) { g.images.push({ id: uid('gi'), src: it.src }); have[it.src] = 1; n++; } });
      changed(); list.rerender(); upd(); toast(n ? n + ' added from your gallery' : 'Nothing new to add', n ? 'ok' : null);
    } });
    upd();
    add(E, group('Pictures', count, el('div', { class: 'add-row', style: 'margin:0 0 10px' }, addMany, addFromGallery), list));
    add(E, group('Rules', null,
      row(fNum(g, 'minPieces', 'Fewest pieces', { min: 4, max: 25, def: 6, help: 'Each game picks a random amount between these.' }), fNum(g, 'maxPieces', 'Most pieces', { min: 4, max: 25, def: 20 })),
      row(fToggle(g, 'pixelate', 'Turn pictures into pixel art', { defOn: true }), fRange(g, 'pixelBlock', 'Pixel chunkiness', { min: 2, max: 16, def: 6 })),
      row(fToggle(g, 'showGhost', 'Show a faint guide picture on the board', { defOn: true }), fToggle(g, 'sound', '8-bit sound effects', { defOn: true }))));
    add(E, group('Text', null, fText(g, 'title', 'Game name', { ph: 'PIXEL CONNECT' }), row(fText(g, 'winTitle', 'Win title', { ph: 'YOU WIN!', help: TITLE_HELP }), fText(g, 'winText', 'Win message'))));
  };
  /* ---------- 🛠 Tools ---------- */
  var TOOL_LIST = [
    ['dither', 'DITHER LAB', 'Dither & halftone: 30+ patterns, dot shapes, sizes & colours.'],
    ['y2k', 'Y2K COVER', 'Turn any photo into a 2000s magazine cover.'],
    ['glow', 'GLOW STUDIO', 'Bloom, neon edges, dreamy haze, star glints.'],
    ['texture', 'TEXTURE LAB', 'Lay textures over your picture with blend modes.'],
    ['fx', 'FX MIXER', 'Stack 30 creative effects: glitch, VHS, halftone…'],
    ['bgremove', 'BG REMOVER', 'Drop a picture, click remove, background gone.'],
    ['convert', 'FILE CONVERTER', 'MP4 → MP3/WAV, images → PNG/JPG/WEBP/ICO/PDF.'],
    ['rename', 'ZIP RENAMER', 'Rename every file in a zip at once. Live preview.'],
    ['rar2zip', 'RAR → ZIP', 'Turn .rar files into .zip — passwords and big kits work too.']
  ];
  function toolsPage() { var l = S.cfg.pages.filter(function (p) { return p.sections.some(function (s) { return s.type === 'tools'; }); }); return l.filter(function (p) { return p !== S.cfg.pages[0]; })[0] || l[0]; }
  function addToolsPage() {
    var id = uniquePageId('tools');
    S.cfg.pages.push({ id: id, title: 'TOOLS', inNav: true, icon: 'star', sections: [
      { id: uid('s'), type: 'text', visible: true, align: 'left', title: 'CREATIVE {TOOLS}', text: 'Free tools for your art and sounds — pick one ✦ Everything runs in your browser, nothing gets uploaded.', size: 'normal', buttons: [] },
      { id: uid('s'), type: 'tools', visible: true, align: 'left', title: '', subtitle: '', style: 'tiles', showDesc: true }
    ] });
    return id;
  }
  VIEWS.tools = function (E) {
    var T = S.cfg.tools;
    add(E, head('Tools', 'Your tools page: each tool has a pixel icon that opens its own page. Turn tools on/off, rename them, change their icons and choose the textures people can use.'));
    var tp = toolsPage();
    add(E, group('Tools page', null, tp
      ? el('div', null, el('div', { class: 'note ok', html: 'Your tools grid is on the page <b>' + escHtml(tp.title || tp.id) + '</b> (yoursite/#/' + escHtml(tp.id) + '). Each tool opens at yoursite/#/tool/<i>name</i>. You can also add a <b>Tools</b> section to any other page in Pages & Layout.' }), el('button', { class: 'ab small', type: 'button', text: '▶ Show it in the preview', onclick: function () { pvGoto(tp.id); } }))
      : el('div', null, el('div', { class: 'note warn', text: 'The tools grid isn’t on any page right now.' }), el('button', { class: 'ab primary small', type: 'button', text: '+ Add the TOOLS page', onclick: function () { addToolsPage(); changed(); fillPageSelect(); renderTab(); } }))));
    var order = (T.order || []).filter(function (id) { return TOOL_LIST.some(function (x) { return x[0] === id; }); });
    TOOL_LIST.forEach(function (x) { if (order.indexOf(x[0]) < 0) order.push(x[0]); });
    var arr = order.map(function (id) { if (!T.items[id] || typeof T.items[id] !== 'object') T.items[id] = {}; T.items[id].id = id; return T.items[id]; });
    function def(id, i) { return TOOL_LIST.filter(function (x) { return x[0] === id; })[0][i]; }
    var list = listEditor(arr, { key: 'tool', noDup: true, noDel: true,
      title: function (x) { return (x.title || def(x.id, 1)) + (x.enabled === false ? '  (hidden)' : ''); }, sub: function (x) { return x.desc || def(x.id, 2); },
      hidden: function (x) { return x.enabled === false; },
      thumb: function (x) { return x.icon ? { kind: 'img', url: assetUrl(x.icon) } : null; },
      onReorder: function () { T.order = arr.map(function (x) { return x.id; }); changed(); },
      body: function (x, c, h) {
        add(c, [fToggle(x, 'enabled', 'Show this tool', { defOn: true, after: h }),
          row(fText(x, 'title', 'Name', { ph: def(x.id, 1), after: h }), fText(x, 'desc', 'Short description', { ph: def(x.id, 2), after: h })),
          fImage(x, 'icon', 'Your own icon (empty = pixel icon)', { after: h }),
          el('button', { class: 'ab small', type: 'button', text: '▶ Open this tool in the preview', onclick: function () { pvGoto('tool/' + x.id); } })]);
      } });
    T.order = arr.map(function (x) { return x.id; });
    add(E, group('Your tools', 'drag to change the order', list));
    var tex = listEditor(T.textures, { key: 'tex', noDup: true,
      title: function (x) { return (x.name || String(x.src || '').split('/').pop() || '(texture)') + (x.enabled === false ? '  (hidden)' : ''); }, sub: function () { return ''; },
      hidden: function (x) { return x.enabled === false; },
      thumb: function (x) { return x.src ? { kind: 'img', url: assetUrl(x.src) } : null; },
      body: function (x, c, h) { add(c, [fToggle(x, 'enabled', 'Visitors can use this texture', { defOn: true, after: h }), fText(x, 'name', 'Name shown under it', { after: h }), fImage(x, 'src', 'Texture picture', { after: h })]); },
      empty: 'No textures uploaded yet — the built-in ones are used.' });
    var up = el('button', { class: 'ab primary small', type: 'button', text: '⬆ Upload textures', onclick: function () {
      pickFiles('image/*', true).then(function (files) {
        if (!files.length) return;
        var seq = Promise.resolve(), n = 0;
        files.forEach(function (f) { seq = seq.then(function () { return uploadFile(f, false).then(function (p) { if (p) { T.textures.push({ id: uid('tx'), name: f.name.replace(/\.[^.]+$/, '').slice(0, 24), src: p }); n++; } }); }); });
        seq.then(function () { changed(); tex.rerender(); toast(n + ' texture(s) added ✦', 'ok'); });
      });
    } });
    add(E, group('Texture library', 'what people can pick in TEXTURE LAB',
      el('div', { class: 'note', html: 'Upload paper, grain, dust, halftone, holo foil, film burns… Square pictures around 1000–2000px work best. Visitors scroll through them and pick a blend mode.' }),
      el('div', { class: 'add-row', style: 'margin:0 0 10px' }, up), tex));
    // built-in textures: switch each one on/off
    var BUILT = [['paper', 'Paper grain'], ['grain', 'Film grain'], ['halftone', 'Halftone dots'], ['scratches', 'Scratches'], ['dust', 'Dust'], ['vhs', 'VHS lines'], ['grid', 'Pixel grid'], ['glitter', 'Glitter'], ['holo', 'Holo foil'], ['crumple', 'Crumpled'], ['canvas', 'Canvas weave'], ['stars', 'Sparkles']];
    if (!Array.isArray(T.hiddenTextures)) T.hiddenTextures = [];
    if (T.builtinTextures === false) { T.hiddenTextures = BUILT.map(function (b) { return b[0]; }); T.builtinTextures = true; }
    var bgrid = el('div', { class: 'preset-grid tex-admin' }), bcount = el('small');
    function drawBuilt() {
      bgrid.innerHTML = '';
      var on = 0;
      BUILT.forEach(function (b) {
        var off = T.hiddenTextures.indexOf(b[0]) >= 0; if (!off) on++;
        var th = window.PixFX ? window.PixFX.builtinTexture(b[0], 120, 80) : el('div');
        th.style.cssText = 'width:100%;height:64px;display:block;border-radius:7px;margin-bottom:6px;' + (off ? 'filter:grayscale(1);opacity:.35' : '');
        bgrid.appendChild(el('button', { class: 'preset', type: 'button', title: off ? 'Click to let visitors use it' : 'Click to take it away', style: off ? 'border-style:dashed' : 'border-color:#ff3fc8', onclick: function () {
          var i = T.hiddenTextures.indexOf(b[0]); if (i >= 0) T.hiddenTextures.splice(i, 1); else T.hiddenTextures.push(b[0]);
          changed(); drawBuilt();
        } }, th, el('b', { text: (off ? '✕ ' : '✓ ') + b[1] })));
      });
      bcount.textContent = on + ' / ' + BUILT.length + ' on';
    }
    drawBuilt();
    add(E, group('Built-in textures', bcount,
      el('div', { class: 'note', html: 'Click a texture to <b>take it away</b> (grey) or <b>bring it back</b> (pink ✓). Only the ones that are on show up for visitors.' }),
      el('div', { class: 'add-row', style: 'margin:0 0 10px' },
        el('button', { class: 'ab small', type: 'button', text: '✓ All on', onclick: function () { T.hiddenTextures = []; changed(); drawBuilt(); } }),
        el('button', { class: 'ab small', type: 'button', text: '✕ All off', onclick: function () { T.hiddenTextures = BUILT.map(function (b) { return b[0]; }); changed(); drawBuilt(); } })),
      bgrid,
      fToggle(T, 'allowUpload', 'Let visitors use their own texture too', { defOn: true })));
    var gh = ghCfg(), actUrl = gh.owner && gh.repo ? 'https://github.com/' + encodeURIComponent(gh.owner) + '/' + encodeURIComponent(gh.repo) + '/actions/workflows/install-ai.yml' : '';
    var aiBox = el('div', { class: 'note', text: 'Checking…' });
    add(E, group('Built-in AI (background remover)', 'lives inside your site — no outside downloads', aiBox));
    fetch('../assets/ai/manifest.json?v=' + Date.now(), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (m) {
      var mb = function (k) { return m.models[k] ? Math.round(m.models[k].size / 1048576) + ' MB' : 'missing'; };
      aiBox.className = 'note ok';
      aiBox.innerHTML = '<b>✓ Installed.</b> AI Pro: ' + mb('biref16') + ' (graphics card) / ' + mb('biref32') + ' (processor) · AI Lite: ' + mb('u2netp') + ' · MP3 encoder included. Installed ' + new Date(m.version * 1000).toLocaleDateString() + '.';
    }).catch(function () {
      aiBox.className = 'note warn';
      aiBox.innerHTML = '<b>Not installed yet</b> — until it is, the remover uses plain-background mode.<br><br>Do this <b>once</b>:<br>1. Open your repo on GitHub → <b>Actions</b> tab' + (actUrl ? ' (<a href="' + actUrl + '" target="_blank" rel="noopener">open it</a>)' : '') + '.<br>2. If asked, click <b>“I understand my workflows, go ahead and enable them”</b>.<br>3. Click <b>Install AI files</b> on the left → <b>Run workflow</b> → green <b>Run workflow</b>.<br>4. Wait ~3–5 minutes for the green ✓, then a couple more minutes for the site to update. Refresh this page to check.';
    });
    var rarBox = el('div', { class: 'note', text: 'Checking…' });
    add(E, group('RAR reader (RAR → ZIP tool)', 'its own small installer — runs by itself when you upload the update', rarBox));
    fetch('../assets/vendor/unrar/js/unrar.wasm?v=' + Date.now(), { method: 'HEAD', cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0;
      rarBox.className = 'note ok'; rarBox.innerHTML = '<b>✓ Installed.</b> The RAR → ZIP tool is ready.';
    }).catch(function () {
      rarBox.className = 'note warn';
      rarBox.innerHTML = '<b>Not installed yet</b> — the RAR → ZIP tool needs it. It installs by itself a minute after you upload the update. If it still says this: GitHub → <b>Actions</b>' + (actUrl ? ' (<a href="' + actUrl.replace('install-ai.yml', 'install-rar.yml') + '" target="_blank" rel="noopener">open it</a>)' : '') + ' → <b>Install RAR reader</b> → <b>Run workflow</b>. If the Actions tab asks, click <b>“I understand my workflows, go ahead and enable them”</b> first. If a run shows a red ✕, open it and send me the error.';
    });
    add(E, el('div', { class: 'note', html: '<b>Good to know:</b> everything in the tools runs inside visitors’ browsers. The AI (≈115–225 MB) loads from your own site the first time someone uses AI Pro, then it’s saved in their browser.' }));
  };
  /* ---------- 🎬 Short Editor ---------- */
  var SE_TEMPLATES = [['blank', 'Blank'], ['midi-pink', 'MIDI roll (pink)'], ['neon-keys', 'Neon keys']];
  function editorPage() { return S.cfg.pages.filter(function (p) { return p.sections.some(function (s) { return s.type === 'editor'; }); })[0]; }
  function addEditorPage() {
    var id = uniquePageId('short-editor');
    S.cfg.pages.push({ id: id, title: 'SHORT EDITOR', inNav: true, icon: 'star', sections: [
      { id: uid('s'), type: 'editor', visible: true, align: 'left', width: 'full', spacing: 'small', title: '', subtitle: '' }
    ] });
    return id;
  }
  var SB_SQL = "-- SUL SHORT EDITOR: run once in Supabase → SQL Editor → New query → Run\ninsert into storage.buckets (id, name, public) values ('projects', 'projects', false) on conflict (id) do nothing;\ncreate policy \"sul short read own\" on storage.objects for select to authenticated using (bucket_id = 'projects' and (storage.foldername(name))[1] = auth.uid()::text);\ncreate policy \"sul short add own\" on storage.objects for insert to authenticated with check (bucket_id = 'projects' and (storage.foldername(name))[1] = auth.uid()::text);\ncreate policy \"sul short change own\" on storage.objects for update to authenticated using (bucket_id = 'projects' and (storage.foldername(name))[1] = auth.uid()::text);\ncreate policy \"sul short delete own\" on storage.objects for delete to authenticated using (bucket_id = 'projects' and (storage.foldername(name))[1] = auth.uid()::text);";
  VIEWS.editor = function (E) {
    var ED = S.cfg.editor;
    add(E, head('Short Editor', 'The SHORT EDITOR page: people make music videos with MIDI visuals, text, templates and your free assets, then export the video.'));
    var pg = editorPage();
    add(E, group('Editor page', null, pg
      ? el('div', null, el('div', { class: 'note ok', html: 'The editor is on your page <b>' + escHtml(pg.title || pg.id) + '</b> (yoursite/#/' + escHtml(pg.id) + ').' }), el('button', { class: 'ab small', type: 'button', text: '▶ Show it in the preview', onclick: function () { pvGoto(pg.id); } }))
      : el('div', null, el('div', { class: 'note warn', text: 'The editor isn’t on any page right now.' }), el('button', { class: 'ab primary small', type: 'button', text: '+ Add the SHORT EDITOR page', onclick: function () { addEditorPage(); changed(); fillPageSelect(); renderTab(); } }))));
    // assets
    var alist = listEditor(ED.assets, { key: 'easset', noDup: true,
      title: function (x) { return (x.name || String(x.src || '').split('/').pop() || '(asset)') + (x.enabled === false ? '  (hidden)' : ''); }, sub: function (x) { return (x.kind && x.kind !== 'image' ? x.kind + ' · ' : '') + (x.category || ''); },
      hidden: function (x) { return x.enabled === false; },
      thumb: function (x) { return x.src && (!x.kind || x.kind === 'image') ? { kind: 'img', url: assetUrl(x.src) } : x.kind === 'video' ? { kind: 'video', url: assetUrl(x.src) } : null; },
      body: function (x, c, h) { add(c, [fToggle(x, 'enabled', 'People can use it', { defOn: true, after: h }), row(fText(x, 'name', 'Name', { after: h }), fText(x, 'category', 'Group (e.g. Characters, Stickers, Sounds)', { after: h })), (!x.kind || x.kind === 'image') ? fImage(x, 'src', 'Picture (PNG with transparency works best)', { after: h }) : el('div', { class: 'note', text: 'File: ' + x.src })]); },
      empty: 'No assets yet — upload your characters, stickers, frames, logos, video loops, sounds…' });
    var up = el('button', { class: 'ab primary small', type: 'button', text: '⬆ Upload assets (pictures, videos, sounds)', onclick: function () {
      pickFiles('image/*,video/*,audio/*', true).then(function (files) {
        if (!files.length) return; var seq = Promise.resolve(), n = 0;
        files.forEach(function (f) { seq = seq.then(function () { return uploadFile(f, true, 'any').then(function (p) { if (p) { var kind = /^video\//.test(f.type) ? 'video' : /^audio\//.test(f.type) || /\.(mp3|wav|ogg|m4a|flac)$/i.test(f.name) ? 'audio' : 'image'; ED.assets.push({ id: uid('ea'), name: f.name.replace(/\.[^.]+$/, '').slice(0, 30), category: '', src: p, kind: kind }); n++; } }); }); });
        seq.then(function () { changed(); alist.rerender(); toast(n + ' asset(s) added ✦', 'ok'); });
      });
    } });
    add(E, group('Free assets panel', 'people click or drag these into their video', el('div', { class: 'add-row', style: 'margin:0 0 10px' }, up), alist,
      el('div', { class: 'note', html: 'Tip: put a group name on each asset to sort them into sections. Videos up to 45 MB, sounds up to 20 MB.' })));
    // fonts
    var flist = listEditor(ED.fonts, { key: 'efont', noDup: true,
      title: function (x) { return (x.name || 'Font') + (x.enabled === false ? '  (hidden)' : ''); }, sub: function (x) { return String(x.src || '').split('/').pop(); },
      hidden: function (x) { return x.enabled === false; },
      body: function (x, c, h) { add(c, [fToggle(x, 'enabled', 'People can use it', { defOn: true, after: h }), fText(x, 'name', 'Font name (shown in the font list)', { after: h })]); },
      empty: 'No fonts uploaded — people get the free font list, and can upload their own fonts too.' });
    var fup = el('button', { class: 'ab primary small', type: 'button', text: '⬆ Upload fonts (.ttf .otf .woff .woff2)', onclick: function () {
      pickFiles('.ttf,.otf,.woff,.woff2', true).then(function (files) {
        if (!files.length) return; var seq = Promise.resolve(), n = 0;
        files.forEach(function (f) { seq = seq.then(function () { return uploadFile(f, false, 'font').then(function (p) { if (p) { var nm = f.name.replace(/\.[^.]+$/, '').replace(/[^\w -]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || 'My font'; var base = nm, k = 2; while (ED.fonts.some(function (q) { return q.name === nm; })) nm = base + ' ' + (k++); ED.fonts.push({ id: uid('ef'), name: nm, src: p, enabled: true }); n++; } }); }); });
        seq.then(function () { changed(); flist.rerender(); toast(n + ' font(s) added ✦', 'ok'); });
      });
    } });
    add(E, group('Fonts', 'shown at the top of every font list in the editor', el('div', { class: 'add-row', style: 'margin:0 0 10px' }, fup), flist,
      el('div', { class: 'note', html: 'Only upload fonts you’re allowed to share (your own, or free/OFL fonts).' })));
    // textures
    var tlist = listEditor(ED.textures, { key: 'etex', noDup: true,
      title: function (x) { return (x.name || String(x.src || '').split('/').pop() || '(texture)') + (x.enabled === false ? '  (hidden)' : ''); }, sub: function () { return ''; },
      hidden: function (x) { return x.enabled === false; },
      thumb: function (x) { return x.src ? { kind: 'img', url: assetUrl(x.src) } : null; },
      body: function (x, c, h) { add(c, [fToggle(x, 'enabled', 'People can use it', { defOn: true, after: h }), fText(x, 'name', 'Name', { after: h }), fImage(x, 'src', 'Texture picture', { after: h })]); },
      empty: 'No editor-only textures — the texture library below is used.' });
    var tup = el('button', { class: 'ab primary small', type: 'button', text: '⬆ Upload textures', onclick: function () {
      pickFiles('image/*', true).then(function (files) {
        if (!files.length) return; var seq = Promise.resolve(), n = 0;
        files.forEach(function (f) { seq = seq.then(function () { return uploadFile(f, false).then(function (p) { if (p) { ED.textures.push({ id: uid('et'), name: f.name.replace(/\.[^.]+$/, '').slice(0, 24), src: p }); n++; } }); }); });
        seq.then(function () { changed(); tlist.rerender(); toast(n + ' texture(s) added ✦', 'ok'); });
      });
    } });
    add(E, group('Textures panel', null, el('div', { class: 'add-row', style: 'margin:0 0 10px' }, tup), tlist,
      row(fToggle(ED, 'useToolTextures', 'Also show the 🛠 Tools texture library', { defOn: true }), fToggle(ED, 'builtinTextures', 'Also show the built-in textures (the ones switched on in 🛠 Tools)', { defOn: true }))));
    // templates
    var hid = ED.hiddenTemplates;
    var tg = el('div', { class: 'preset-grid' }, SE_TEMPLATES.map(function (t) {
      var off = hid.indexOf(t[0]) >= 0;
      return el('button', { class: 'preset', type: 'button', style: off ? 'border-style:dashed;opacity:.55' : 'border-color:#ff3fc8', onclick: function () { var i = hid.indexOf(t[0]); if (i >= 0) hid.splice(i, 1); else hid.push(t[0]); changed(); renderTab(); } }, el('b', { text: (off ? '✕ ' : '✓ ') + t[1] }));
    }));
    var clist = listEditor(ED.templates, { key: 'etpl', noDup: true,
      title: function (x) { return (x.name || 'Template') + (x.enabled === false ? '  (hidden)' : ''); }, sub: function (x) { return x.desc || ((x.json && x.json.layers ? x.json.layers.length : 0) + ' layers'); },
      hidden: function (x) { return x.enabled === false; },
      thumb: function (x) { return x.thumb ? { kind: 'img', url: assetUrl(x.thumb) } : null; },
      body: function (x, c, h) { add(c, [fToggle(x, 'enabled', 'People can use it', { defOn: true, after: h }), row(fText(x, 'name', 'Name', { after: h }), fText(x, 'desc', 'Short description', { after: h })),
        el('button', { class: 'ab primary small', type: 'button', text: '✎ Edit in the template maker', onclick: function () { openTemplateMaker(x, function () { clist.rerender(); }); } })]); },
      empty: 'No templates of your own yet — press “Make a template”.' });
    var tplNew = el('button', { class: 'ab primary', type: 'button', text: '✚ Make a template', onclick: function () { openTemplateMaker(null, function () { clist.rerender(); }); } });
    var tplUp = el('button', { class: 'ab small', type: 'button', text: '⬆ Add a template from a .sulshort file', onclick: function () {
      pickFiles('.sulshort,application/json', false).then(function (files) {
        var f = files[0]; if (!f) return;
        f.text().then(function (txt) {
          var j = JSON.parse(txt), P = j.project || j; if (!P || !Array.isArray(P.layers)) throw new Error('Not a SHORT EDITOR project');
          var files2 = j.files || {}, ids = Object.keys(P.media || {}).filter(function (id) { return !P.media[id].src && files2[id]; });
          return ids.reduce(function (pr, id) { return pr.then(function () { return fetch(files2[id]).then(function (r) { return r.blob(); }).then(function (b) { var m = P.media[id]; return uploadFile(new File([b], m.name || 'file', { type: b.type }), true, 'any').then(function (p) { if (p) m.src = p; }); }); }); }, Promise.resolve()).then(function () {
            P = JSON.parse(JSON.stringify(P)); var dropped = 0;
            Object.keys(P.media || {}).forEach(function (id) { if (!P.media[id].src) { dropped++; delete P.media[id]; } });
            ED.templates.push({ id: uid('etp'), name: P.name || f.name.replace(/\.[^.]+$/, ''), desc: '', enabled: true, json: P });
            changed(); clist.rerender();
            toast('Template added ✦' + (dropped ? ' (' + dropped + ' file(s) couldn’t be added — they become empty slots)' : ''), 'ok', 6000);
          });
        }).catch(function (e) { toast('Couldn’t read that file: ' + e.message, 'bad', 5000); });
      });
    } });
    add(E, group('Templates', null,
      el('div', { class: 'note', html: '<b>Make your own templates</b> right here: press <b>✚ Make a template</b>, build the video in the editor (use any pictures, videos, songs, MIDI and fonts), select the things people should swap and switch on <b>“Template slot”</b>, then press <b>✓ SAVE TEMPLATE</b>. Your files are uploaded with the next <b>Publish</b>.' }),
      el('div', { class: 'add-row', style: 'margin:10px 0' }, tplNew, tplUp), clist,
      el('div', { class: 'note', html: 'Starter templates (click to switch on/off):' }), tg));
    // MIDI skins
    var SKB = [['site', 'Site theme'], ['notes', 'Notes only'], ['studio', 'Dark studio'], ['neon', 'Neon'], ['clean', 'Clean white'], ['pixel', 'Pixel arcade'], ['glass', 'Glass']], hs = ED.hiddenSkins;
    var skg = el('div', { class: 'preset-grid' }, SKB.map(function (t) {
      var off = hs.indexOf(t[0]) >= 0;
      return el('button', { class: 'preset', type: 'button', style: off ? 'border-style:dashed;opacity:.55' : 'border-color:#ff3fc8', onclick: function () { var i = hs.indexOf(t[0]); if (i >= 0) hs.splice(i, 1); else hs.push(t[0]); changed(); renderTab(); } }, el('b', { text: (off ? '✕ ' : '✓ ') + t[1] }));
    }));
    var sklist = listEditor(ED.midiSkins, { key: 'eskin', noDup: true,
      title: function (x) { return (x.name || 'Skin') + (x.enabled === false ? '  (hidden)' : '') + (ED.defaultSkin === x.id ? '  ★ default' : ''); }, sub: function (x) { return x.props && x.props._from ? 'made from a ' + x.props._from : ''; },
      hidden: function (x) { return x.enabled === false; },
      body: function (x, c, hh) { add(c, [fToggle(x, 'enabled', 'People can use it', { defOn: true, after: hh }), fText(x, 'name', 'Skin name', { after: hh }),
        el('button', { class: 'ab small', type: 'button', text: ED.defaultSkin === x.id ? '★ This is the default skin' : '★ Make it the default for new MIDI visuals', onclick: function () { ED.defaultSkin = x.id; changed(); renderTab(); } })]); },
      empty: 'No skins of your own yet — press “Make a MIDI skin”.' });
    var defOpts = SKB.filter(function (t) { return hs.indexOf(t[0]) < 0; }).concat(ED.midiSkins.filter(function (x) { return x.enabled !== false; }).map(function (x) { return [x.id, x.name || 'Skin']; }));
    var defSel = el('select', { onchange: function () { ED.defaultSkin = this.value; changed(); renderTab(); } }, defOpts.map(function (o) { var op = el('option', { value: o[0], text: o[1] }); if (o[0] === ED.defaultSkin) op.selected = true; return op; }));
    add(E, group('MIDI skins', 'the looks for piano rolls, drum grids & note visuals',
      el('div', { class: 'note', html: '<b>Make your own:</b> press <b>✚ Make a MIDI skin</b>, change the piano roll / drum grid in <b>🎹 MIDI look</b> (colours, outlines, background, what shows…), then press <b>✚ Save this look as a site skin</b>. You can also do that from the template maker. Then Publish.' }),
      el('div', { class: 'add-row', style: 'margin:10px 0' }, el('button', { class: 'ab primary', type: 'button', text: '✚ Make a MIDI skin', onclick: function () { openTemplateMaker(null, function () { renderTab(); }, 'skin'); } })),
      sklist,
      el('div', { class: 'note', html: 'Built-in skins (click to switch on/off):' }), skg,
      el('div', { class: 'field' }, el('label', { text: 'Default skin for new MIDI visuals' }), defSel)));
    // accounts
    var C2 = ED.cloud;
    add(E, group('Logins (save edits online)', 'optional — free Supabase account',
      el('div', { class: 'note', html: 'Without this, people’s projects still save automatically in their own browser and can be downloaded as files. Turn this on to give people <b>☁ LOG IN</b> so their edits follow them to any device.' }),
      fToggle(C2, 'enabled', 'Show “Log in” in the editor', { defOn: true }),
      row(fText(C2, 'url', 'Supabase project URL', { ph: 'https://abcdefgh.supabase.co', nospell: true }), fText(C2, 'anonKey', 'Supabase anon public key', { ph: 'eyJhbGciOi…', nospell: true })),
      fText(C2, 'bucket', 'Storage bucket name', { ph: 'projects', nospell: true }),
      el('div', { class: 'note', html: '<b>Setup (about 5 minutes, free):</b><br>1. Make a free account at <a href="https://supabase.com" target="_blank" rel="noopener">supabase.com</a> → <b>New project</b>.<br>2. <b>Project Settings → API</b>: copy the <b>Project URL</b> and the <b>anon public</b> key into the boxes above. (The anon key is meant to be public. Never paste the “service_role” key here.)<br>3. <b>SQL Editor → New query</b>: paste the setup code below and press <b>Run</b>. It creates a private “projects” storage and makes sure each person can only see their own files.<br>4. <b>Authentication → URL Configuration</b>: set <b>Site URL</b> to <code>https://sul4ever.xyz</code> so confirmation emails link back to your site.<br>5. Press <b>Publish</b>. Free plan: 1 GB storage, files up to 50 MB.' }),
      el('textarea', { class: 'code-box', readonly: 'readonly', rows: '7', style: 'width:100%;font:12px monospace' }, SB_SQL),
      el('button', { class: 'ab small', type: 'button', text: '⧉ Copy setup code', onclick: function () { (navigator.clipboard ? navigator.clipboard.writeText(SB_SQL) : Promise.reject()).then(function () { toast('Copied ✦', 'ok'); }, function () { toast('Select the text and copy it'); }); } })));
  };
  /* ---------- 🎬 template maker: the real editor in a full-screen overlay ---------- */
  var EDITOR_V = '5.3';
  function loadShortEditor() {
    if (window.ShortEditor && window.ShortEditor._EP && window.ShortEditor._EP.saveTemplate) return Promise.resolve();
    if (!document.querySelector('link[data-editor-css]')) { var lk = document.createElement('link'); lk.rel = 'stylesheet'; lk.href = '../assets/css/editor.css?v=' + EDITOR_V; lk.setAttribute('data-editor-css', ''); document.head.appendChild(lk); }
    return ['core.js', 'cloud.js', 'ui.js', 'ui-insp.js', 'ui-io.js'].reduce(function (p, f) {
      return p.then(function () { return new Promise(function (res, rej) { var sc = document.createElement('script'); sc.src = '../assets/js/editor/' + f + '?v=' + EDITOR_V; sc.onload = res; sc.onerror = function () { rej(new Error('Could not load ' + f)); }; document.head.appendChild(sc); }); });
    }, Promise.resolve());
  }
  function openTemplateMaker(tpl, after, mode) {
    var ov = el('div', { class: 'tpl-maker' }), mount = el('div', { class: 'tpl-maker-in' }, el('div', { class: 'se-loading', text: 'Loading the editor…' }));
    ov.appendChild(mount); document.body.appendChild(ov); document.body.style.overflow = 'hidden';
    var dirtyCheck = null;
    function close() { try { window.ShortEditor.unmount(); } catch (e) { } ov.remove(); document.body.style.overflow = ''; if (after) after(); }
    loadShortEditor().then(function () {
      mount.innerHTML = '';
      var api = { asset: assetUrl, burst: function () { }, toast: function (m) { toast(m); } };
      var skinMode = mode === 'skin', start = tpl && tpl.json ? tpl.json : null;
      if (skinMode) {
        var C0 = window.ShortCore; start = C0.newProject({ name: 'MIDI skin maker' }); start.duration = 12; start.autoLength = false; start.bpm = 140;
        start.layers = [C0.newElement('pianoroll', start, { x: 540, y: 620, w: 980, h: 620 }), C0.newElement('stepgrid', start, { x: 540, y: 1380, w: 980, h: 520 })];
      }
      var ed = window.ShortEditor.mount(mount, S.cfg, api, {
        builder: true, skinMode: skinMode, project: start,
        onSkin: function (sk) { S.cfg.editor.midiSkins.push({ id: sk.id, name: sk.name, enabled: true, props: sk.props }); changed(); toast('Skin “' + sk.name + '” saved ✦ — press Publish to put it on the site', 'ok', 5000); },
        onClose: function () { if (!skinMode && ed && ed.dirty && !confirm('Close without saving the template?')) return; close(); },
        onSave: function (out) {
          var P = out.project, ids = Object.keys(out.blobs), n = 0;
          ed.toast('Uploading ' + ids.length + ' file(s)…');
          var seq = ids.reduce(function (pr, id) { return pr.then(function () { var m = P.media[id], b = out.blobs[id]; if (!m) return; return uploadFile(b instanceof File ? b : new File([b], m.name || 'file', { type: b.type || '' }), true, 'any').then(function (p) { if (p) { m.src = p; n++; } else throw new Error('“' + (m.name || 'a file') + '” couldn’t be uploaded (too big?)'); }); }); }, Promise.resolve());
          seq.then(function () {
            return new Promise(function (res) { out.thumb.toBlob(function (b) { res(b); }, 'image/jpeg', 0.82); }).then(function (b) { return b ? uploadFile(new File([b], 'template-thumb.jpg', { type: 'image/jpeg' }), false) : null; });
          }).then(function (thumb) {
            P.media = P.media || {}; Object.keys(P.media).forEach(function (id) { if (!P.media[id].src) delete P.media[id]; });
            P.layers.forEach(function (l) { if (l.media && !P.media[l.media]) l.media = ''; });
            P.audio = (P.audio || []).filter(function (a) { return P.media[a.media]; }); P.midis = (P.midis || []).filter(function (m) { return P.media[m.id]; });
            if (tpl) { tpl.json = P; tpl.name = P.name || tpl.name; if (thumb) tpl.thumb = thumb; }
            else { tpl = { id: uid('etp'), name: P.name || 'Template', desc: '', enabled: true, thumb: thumb || '', json: P }; S.cfg.editor.templates.push(tpl); }
            ed.opts.project = P; ed.dirty = false;
            changed(); toast('Template saved ✦ — press Publish to put it on the site', 'ok', 5000);
            close();
          }).catch(function (e) { ed.toast('⚠ ' + (e.message || e), true); });
        }
      });
    }).catch(function (e) { mount.innerHTML = ''; mount.appendChild(el('div', { class: 'se-loading', text: 'The editor couldn’t load: ' + e.message })); mount.appendChild(el('button', { class: 'ab', type: 'button', text: 'Close', onclick: close })); });
    void dirtyCheck;
  }
  function addGamePage() {
    var id = uniquePageId('pixel-connect');
    S.cfg.pages.push({ id: id, title: 'PIXEL CONNECT', inNav: true, icon: 'star', sections: [
      { id: uid('s'), type: 'text', visible: true, align: 'left', title: 'PIXEL {CONNECT}', text: 'Put the picture back together. Every game is a new piece of art ✦', size: 'normal', buttons: [] },
      { id: uid('s'), type: 'game', visible: true, align: 'left', title: '', subtitle: '' }
    ] });
  }

  /* ---------- 🧩 icons & button pictures ---------- */
  var ICON_SLOTS = [
    ['menu', 'Menu button (phones)'], ['search', 'Search'], ['play', 'Play badge on videos'], ['close', 'Close (big picture viewer)'], ['prev', 'Previous arrow'], ['next', 'Next arrow'],
    ['music-play', 'Music: play'], ['music-pause', 'Music: pause'], ['music-prev', 'Music: previous'], ['music-next', 'Music: next'], ['music-volume', 'Music: volume'], ['music-mute', 'Music: muted'], ['music-open', 'Music: small round button'], ['music-min', 'Music: minimise'],
    ['popup-close', 'Popup close'], ['restart', 'Game: new game'], ['eye', 'Game: peek'], ['volume', 'Game: sound on'], ['mute', 'Game: sound off']
  ];
  VIEWS.icons = function (E) {
    if (!S.cfg.icons || typeof S.cfg.icons !== 'object') S.cfg.icons = {};
    var ic = S.cfg.icons, t = S.cfg.theme;
    add(E, head('Icons & Button Images', 'Swap any icon or button on the site for your own picture. Leave a slot empty to keep the pixel default. Transparent PNGs look best.'));
    add(E, el('div', { class: 'note', html: 'Other places with picture options: every <b>button</b> (open it in its section), each <b>social link</b> and <b>menu page</b>, the <b>header button</b> (Menu, Footer & Socials), the <b>PRESS START</b> button (Intro Page) and each <b>kit’s GO TO</b> (Drum Kits).' }));
    add(E, group('All kits’ GO TO button', 'used for every kit unless a kit has its own', fImage(t, 'goButtonImage', 'GO TO button picture'),
      fRange(t, 'goButtonImageHeight', 'Height', { min: 16, max: 100, def: 36, suffix: 'px' })));
    add(E, group('Icons', null, el('div', { class: 'row' }, ICON_SLOTS.map(function (sl) { return fImage(ic, sl[0], sl[1]); }))));
  };

  /* ---- change my @ everywhere: finds the old Instagram name in every text + link and swaps it in one go ---- */
  function cleanHandle(v) {
    v = String(v || '').trim();
    var m = v.match(/instagram\.com\/([A-Za-z0-9._]+)/i); if (m) v = m[1];
    return v.replace(/^@+/, '').replace(/\/+$/, '').trim();
  }
  function instaUrl(h) { return 'https://www.instagram.com/' + h + '/'; }
  function currentInsta() { var so = (S.cfg.socials || []).filter(function (x) { return x.platform === 'instagram' && x.url; })[0]; return so ? cleanHandle(so.url) : ''; }
  function eachText(fn) {
    var SKIP = { admin: 1, id: 1, editor: 1, adminEntry: 1, version: 1 };
    function nice(o, k) { return o && (o.title || o.name || o.text || o.label || o.platform || o.type) || k; }
    (function walk(o, trail) {
      if (Array.isArray(o)) o.forEach(function (v, i) { if (v && typeof v === 'object') walk(v, trail.concat(String(nice(v, i + 1)).slice(0, 28))); else if (typeof v === 'string') fn(o, i, v, trail); });
      else if (o && typeof o === 'object') Object.keys(o).forEach(function (k) {
        if (SKIP[k]) return; var v = o[k];
        if (typeof v === 'string') { if (!/^(uploads|assets)\//.test(v)) fn(o, k, v, trail.concat(k)); }
        else if (v && typeof v === 'object') walk(v, trail.concat(Array.isArray(v) ? k : (k === 'pages' ? k : k)));
      });
    })(S.cfg, []);
  }
  function findHandle(oldH, newH) {
    var out = [], esc = oldH.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    var re = new RegExp('(^|[^A-Za-z0-9_.@/])(@?)(' + esc + ')(?![A-Za-z0-9_])', 'gi');
    var urlRe = /(https?:\/\/)?(www\.)?instagram\.com\/([A-Za-z0-9._]+)\/?/gi;
    eachText(function (obj, key, val, trail) {
      var isUrl = false, next = val.replace(urlRe, function (m0, a, b, h) { if (h.toLowerCase() === newH.toLowerCase() || h.toLowerCase() === 'p' || h.toLowerCase() === 'reel') return m0; isUrl = true; return instaUrl(newH); });
      var at = false, bare = false;
      next = next.replace(re, function (m0, pre, sign, name) { if (sign) at = true; else bare = true; var nn = name === name.toUpperCase() && /[A-Z]/.test(name) ? newH.toUpperCase() : newH; return pre + sign + nn; });
      if (next !== val) out.push({ obj: obj, key: key, from: val, to: next, where: trail.join(' › '), pick: isUrl || at });
    });
    return out;
  }
  function handleSwap() {
    var st = { oldH: '', newH: currentInsta() };
    var mentions = {}; eachText(function (o, k, v) { (v.match(/@[A-Za-z0-9._]{3,}/g) || []).forEach(function (m) { mentions[m.slice(1).replace(/\.$/, '')] = 1; }); });
    var dl = el('datalist', { id: 'dl-handles' }); Object.keys(mentions).forEach(function (m) { dl.appendChild(el('option', { value: '@' + m })); });
    var oldIn = el('input', { type: 'text', placeholder: '@your_old_name', spellcheck: 'false', list: 'dl-handles' });
    var newIn = el('input', { type: 'text', placeholder: '@your_new_name', spellcheck: 'false' }); newIn.value = st.newH ? '@' + st.newH : '';
    var list = el('div', { class: 'hs-list' }), found = [];
    function scan() {
      var o = cleanHandle(oldIn.value), n = cleanHandle(newIn.value); list.innerHTML = ''; found = [];
      if (!n) { add(list, el('div', { class: 'note', text: 'Type your new Instagram name first.' })); return; }
      found = findHandle(o || '\u0000no-old\u0000', n);
      if (!found.length) { add(list, el('div', { class: 'note', html: o ? 'Nothing on the site says <b>' + escHtml(o) + '</b> or links to another Instagram.' : 'Every Instagram link already goes to <b>@' + escHtml(n) + '</b>. Type the old name to also find it in texts.' })); return; }
      add(list, el('div', { class: 'note', html: 'Found <b>' + found.length + '</b> place' + (found.length > 1 ? 's' : '') + '. Ticked ones get changed. Places where the name is written <b>without @</b> (like “PLAYER 1: SUL0557”) start unticked, in case that’s your producer name, not your Insta — tick them if you want those changed too.' }));
      found.forEach(function (f) {
        var cb = el('input', { type: 'checkbox' }); cb.checked = f.pick; cb.addEventListener('change', function () { f.pick = cb.checked; });
        add(list, el('label', { class: 'hs-row' }, cb, el('span', null, el('small', { text: f.where }), el('span', { class: 'hs-from', text: f.from.length > 90 ? f.from.slice(0, 90) + '…' : f.from }), el('span', { class: 'hs-to', text: '→ ' + (f.to.length > 90 ? f.to.slice(0, 90) + '…' : f.to) }))));
      });
    }
    oldIn.addEventListener('input', scan); newIn.addEventListener('input', scan);
    function apply() {
      var n = cleanHandle(newIn.value); if (!n) { toast('Type your new Instagram name first', 'bad'); return; }
      var cnt = 0; found.forEach(function (f) { if (f.pick && f.obj[f.key] === f.from) { f.obj[f.key] = f.to; cnt++; } });
      // make sure there is an Instagram icon pointing at the new account
      var so = (S.cfg.socials || []).filter(function (x) { return x.platform === 'instagram'; })[0];
      if (!so) { S.cfg.socials.unshift({ id: uid('so'), platform: 'instagram', url: instaUrl(n) }); cnt++; }
      else if (cleanHandle(so.url) !== n) { so.url = instaUrl(n); cnt++; }
      // any hero line that shows the @ but goes nowhere now opens Instagram
      (S.cfg.pages || []).forEach(function (pg) { (pg.sections || []).forEach(function (sec) { if (sec.type === 'hero' && sec.smallText && (!sec.smallLink || /^#\/?$/.test(sec.smallLink)) && new RegExp('@?' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '|insta', 'i').test(sec.smallText)) { sec.smallLink = instaUrl(n); cnt++; } }); });
      changed(); renderTab();
      toast(cnt ? 'Changed ' + cnt + ' place' + (cnt > 1 ? 's' : '') + ' to @' + n + ' ✦ Press Publish to put it live' : 'Nothing needed changing', cnt ? 'ok' : '', 6000);
    }
    var box = group('Change my @ everywhere', 'new Instagram name? swap it in every text, button and link at once',
      dl, row(field('Old name (what the site says now)', null, oldIn), field('New Instagram name', null, newIn)),
      list, el('div', { class: 'add-row' }, el('button', { class: 'ab primary', type: 'button', text: '✓ Change all ticked', onclick: apply }), el('button', { class: 'ab', type: 'button', text: 'Tick all', onclick: function () { var all = found.some(function (f) { return !f.pick; }); found.forEach(function (f) { f.pick = all; }); list.querySelectorAll('.hs-row input').forEach(function (cb) { cb.checked = all; }); this.textContent = all ? 'Untick all' : 'Tick all'; } })));
    setTimeout(scan, 0);
    return box;
  }

  function renderTab() {
    var E = $('#editor'); var top = E.scrollTop; E.innerHTML = '';
    var dl = el('datalist', { id: 'dl-pages' }); E.appendChild(dl);
    (VIEWS[S.tab] || VIEWS.start)(E);
    E.scrollTop = top;
    fillPageSelect();
  }

  /* ================= actions ================= */
  function playIntro() { if (window.innerWidth <= 1180) document.body.classList.add('show-preview'); pvPost({ type: 'sul:intro' }); }
  function replay() { if (window.innerWidth <= 1180) document.body.classList.add('show-preview'); sendPreview(true); }

  function collectFiles() {
    var files = [{ path: ghCfg().path, b64: utf8ToB64(JSON.stringify(S.cfg, null, 2) + '\n') }];
    pendingPaths().forEach(function (p) { if (S.assets[p]) files.push({ path: p, b64: dataUrlB64(S.assets[p]) }); });
    return files;
  }
  function publish() {
    var c = ghCfg();
    if (!c.ok) {
      modal(function (b, close) {
        add(b, [el('h2', { text: 'Connect GitHub first' }), el('p', { html: 'To publish from this device, add your GitHub token in <b>🚀 Publish & Settings</b>. Or download the update as a .zip and upload it to your repo yourself.' }),
          el('div', { class: 'acts' }, el('button', { class: 'ab', text: '📦 Download .zip', onclick: function () { close(); downloadZip(); } }),
            el('button', { class: 'ab primary', text: 'Open settings', onclick: function () { close(); S.tab = 'publish'; renderSide(); renderTab(); } }))]);
      });
      return;
    }
    flushHistory();
    var issues = lint();
    modal(function (b, close) {
      var bar = el('div'), msg = el('p', { text: issues.length ? 'Quick check found a few things (you can still publish):' : 'Everything looks good ✦' });
      var go = el('button', { class: 'ab primary', text: '🚀 Publish', onclick: run });
      var cancel = el('button', { class: 'ab', text: 'Cancel', onclick: close });
      add(b, [el('h2', { text: 'Publish your site' }), msg,
        issues.length ? el('ul', { class: 'steps' }, issues.slice(0, 10).map(function (x) { return el('li', { text: x }); })) : null,
        el('div', { class: 'progress', hidden: true }, bar), el('div', { class: 'acts' }, cancel, go)]);
      function run() {
        go.disabled = true; cancel.disabled = true; bar.parentElement.hidden = false;
        var files = collectFiles(), paths = files.map(function (f) { return f.path; });
        var progress = function (p, t) { bar.style.width = p + '%'; msg.textContent = t; };
        var attempt = function (n) {
          return publishCommit(files, 'Update site from admin (' + new Date().toLocaleString() + ')', progress).catch(function (e) {
            if (n < 1 && (e.status === 409 || e.status === 422)) return attempt(n + 1);
            throw e;
          });
        };
        attempt(0).then(function () {
          progress(100, 'Done!');
          S.published = json(S.cfg);
          paths.forEach(function (p) { if (pendingMeta[p]) { pendingMeta[p].committed = true; idbPut(p, { data: S.assets[p], committed: true, t: Date.now() }); } });
          lsSet(LS.lastPub, String(Date.now()));
          updateStatus();
          b.innerHTML = '';
          add(b, [el('h2', { text: 'Published ✦' }), el('p', { html: 'Your host is rebuilding the site now — it’s usually live in <b>about a minute</b>. Refresh your site after that (new pictures may take a moment longer).' }),
            el('div', { class: 'acts' }, el('a', { class: 'ab', href: ROOT, target: '_blank', rel: 'noopener', text: '↗ Open site' }), el('button', { class: 'ab primary', text: 'Nice', onclick: function () { close(); if (S.tab === 'publish' || S.tab === 'start') renderTab(); } }))]);
        }).catch(function (e) {
          msg.textContent = ghErrorText(e); msg.style.color = 'var(--bad)';
          go.disabled = false; cancel.disabled = false; go.textContent = 'Try again'; bar.parentElement.hidden = true;
        });
      }
    });
  }

  /* minimal zip writer (store, no compression) */
  var CRC = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u) { var c = 0xFFFFFFFF; for (var i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function makeZip(files) {
    var parts = [], central = [], off = 0, enc = new TextEncoder();
    files.forEach(function (f) {
      var name = enc.encode(f.path), data = f.data, crc = crc32(data);
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, 0, true); h.setUint16(12, 0x21, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true);
      h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), name, data);
      var cd = new DataView(new ArrayBuffer(46));
      cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true); cd.setUint16(10, 0, true);
      cd.setUint16(12, 0, true); cd.setUint16(14, 0x21, true); cd.setUint32(16, crc, true); cd.setUint32(20, data.length, true); cd.setUint32(24, data.length, true);
      cd.setUint16(28, name.length, true); cd.setUint16(30, 0, true); cd.setUint16(32, 0, true); cd.setUint16(34, 0, true); cd.setUint16(36, 0, true); cd.setUint32(38, 0, true); cd.setUint32(42, off, true);
      central.push(new Uint8Array(cd.buffer), name);
      off += 30 + name.length + data.length;
    });
    var cdSize = central.reduce(function (s, p) { return s + p.length; }, 0);
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cdSize, true); end.setUint32(16, off, true);
    return new Blob(parts.concat(central, [new Uint8Array(end.buffer)]), { type: 'application/zip' });
  }
  function downloadZip() {
    var files = [{ path: ghCfg().path, data: new TextEncoder().encode(JSON.stringify(S.cfg, null, 2) + '\n') }];
    var txt = json(S.cfg);
    Object.keys(S.assets).forEach(function (p) { if (txt.indexOf(JSON.stringify(p).slice(1, -1)) >= 0) files.push({ path: p, data: dataUrlBytes(S.assets[p]) }); });
    download('sul-site-update.zip', makeZip(files));
    toast('Downloaded — upload the folders inside to your repo', 'ok', 4000);
  }

  /* ================= boot ================= */
  function fetchSiteCopy() {
    return fetch(ROOT + 'content/site.json?v=' + Date.now(), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  var draft = null;
  // upgrade older settings files: add new feature settings without touching the user's own choices
  function migrate(c) {
    var v = Number(c.version) || 1, changedAny = false;
    function fill(obj, defs) { Object.keys(defs).forEach(function (k) { if (obj[k] === undefined) { obj[k] = defs[k]; changedAny = true; } }); }
    fill(c.music, { enabled: false, tracks: [], autoplay: true, volume: 0.5, shuffle: false, position: 'bottom-left', startMinimized: false, label: 'NOW PLAYING' });
    fill(c.game, { title: 'PIXEL CONNECT', images: [], minPieces: 6, maxPieces: 20, pixelate: true, pixelBlock: 6, sound: true, showGhost: true, winTitle: 'YOU WIN!', winText: 'Puzzle complete ✦' });
    fill(c.theme, { scale: 100, scaleMobile: 100, look: 'arcade' });
    fill(c.tools, { builtinTextures: true, allowUpload: true });
    fill(c.editor, { builtinTextures: true, useToolTextures: true });
    if (v < 2) {
      if (!c.pages.some(function (p) { return (p.sections || []).some(function (s) { return s.type === 'game'; }); })) addGamePage();
      c.version = 2; changedAny = true;
    }
    if (v < 3) {
      if (!c.pages.some(function (p) { return (p.sections || []).some(function (s) { return s.type === 'tools'; }); })) {
        addToolsPage();
        var home = c.pages[0], ks = (home.sections || []).map(function (s) { return s.type; }).lastIndexOf('kits');
        var sec = { id: uid('s'), type: 'tools', visible: true, align: 'left', title: 'CREATIVE {TOOLS}', subtitle: 'Free tools — dither, Y2K covers, glow, textures, background remover & more', style: 'icons', showDesc: false };
        if (ks >= 0) home.sections.splice(ks + 1, 0, sec); else home.sections.push(sec);
      }
      c.version = 3; changedAny = true;
    }
    if (v < 4) {
      if (!c.pages.some(function (p) { return (p.sections || []).some(function (s) { return s.type === 'editor'; }); })) addEditorPage();
      c.version = 4; changedAny = true;
    }
    if (v < 5) {
      // new editor: the old starter templates are gone; the new starters start switched off (turn them on in 🎬 Short Editor)
      c.editor.hiddenTemplates = ['midi-pink', 'neon-keys'];
      c.version = 5; changedAny = true;
    }
    if (v < 6) {
      // v6: the new "clean" look — flat colours (no gradients), capsule buttons, light layout, new home hero
      Object.assign(c.theme, { look: 'clean', buttonStyle: 'capsule', cardStyle: 'soft', radius: 22, headingFont: 'Clash Display', bodyFont: 'Satoshi', uiFont: 'Silkscreen', headingWeight: 700, uppercaseHeadings: false, headingItalic: false, surfaceOpacity: 0.94 });
      Object.assign(c.background, { type: 'plain', skyTop: '#fff6fb', clouds: false, rainbow: false, sprouts: false, rays: false, bubbles: false, sparkles: true, overlayOpacity: 0 });
      Object.assign(c.header, { style: 'glass', layout: 'pill' });
      Object.assign(c.animations, { entrance: 'fade-up', cardHover: 'lift', buttonHover: 'grow' });
      fill(c.animations, { cursorTrailShape: 'sparkle', customCursor: false, cursorStyle: 'ring', cursorSize: 34, cursorColor: '', clickBurst: true, clickBurstAmount: 14, magnetic: false, magnetStrength: 0.3 });
      var home = (c.pages || [])[0];
      if (home) (home.sections || []).forEach(function (sec) { if (sec.type === 'hero') { sec.layout = 'stage'; if (sec.deckCount == null) sec.deckCount = 5; if (sec.showSticker == null) sec.showSticker = true; if (sec.deckSource == null) sec.deckSource = 'kits'; } });
      c.version = 6; changedAny = true;
    }
    return v < 6 && changedAny;
  }
  function boot() {
    if (!window.crypto || !crypto.subtle) {
      document.body.innerHTML = '<p style="padding:30px;font-family:sans-serif">The admin panel needs a secure (https) connection.</p>';
      return;
    }
    pv = $('#pv');
    S.tab = lsGet(LS.tab) || 'start';
    S.pageSel = lsGet(LS.page) || '';
    idbAll().then(function (all) {
      var dayAgo = Date.now() - 36 * 3600 * 1000;
      Object.keys(all || {}).forEach(function (p) {
        var r = all[p]; if (!r || !r.data) return;
        if (r.committed && r.t < dayAgo) { idbDel(p); return; }
        S.assets[p] = r.data; pendingMeta[p] = { committed: !!r.committed, t: r.t };
      });
      return fetchSiteCopy();
    }).then(function (siteCopy) {
      var draftTxt = lsGet(LS.draft);
      try { draft = draftTxt ? JSON.parse(draftTxt) : null; } catch (e) { draft = null; }
      var a = draft && validLock(draft.admin) ? draft.admin : null, b = validLock(siteCopy.admin) ? siteCopy.admin : null;
      var lock = a && b ? ((a.t || 0) >= (b.t || 0) ? a : b) : (a || b);
      S.siteCopy = siteCopy;
      return gate(lock);
    }).then(function () {
      pv.src = pv.getAttribute('data-src'); // load the preview only after unlocking
      setTimeout(layoutPreview, 50);
      return unlockToken();
    }).then(function () {
      return ghCfg().ok ? ghLoadConfig().catch(function (e) { console.warn(e); toast(ghErrorText(e), 'bad', 5000); return S.siteCopy; }) : S.siteCopy;
    }).then(function (live) {
      live = normalize(live);
      S.published = json(live);
      S.cfg = draft && Array.isArray(draft.pages) ? normalize(draft) : clone(live);
      if (!S.cfg.adminEntry) S.cfg.adminEntry = { taps: 5, word: '' };
      S.migrated = migrate(S.cfg);
      var fixLock = Promise.resolve();
      if (S.newLock) S.cfg.admin = S.newLock;
      else {
        // keep the newest lock and make sure it points at this admin address
        var cur = validLock(S.cfg.admin) && S.cfg.admin.salt === S.lockSalt ? S.cfg.admin : (validLock(live.admin) && live.admin.salt === S.lockSalt ? live.admin : null);
        if (cur) S.cfg.admin = cur;
        if (!cur || !S.lockData || S.lockData.path !== adminPath()) fixLock = makeLock(S.key, S.lockSalt).then(function (l) { S.cfg.admin = l; });
      }
      return fixLock;
    }).then(function () {
      lsSet(LS.draft, json(S.cfg));
      S.snap = json(S.cfg);
      snapshotPageIds();
      S.ready = true;
      renderSide(); renderTab(); updateStatus(); fillPageSelect();
      if (S.newLock) toast('Password set ✦ Press Publish to switch the lock on everywhere', 'ok', 6000);
      else if (S.migrated) toast('New look applied ✦ Check the preview, then press Publish to put it live', 'ok', 9000);
      else if (draft && json(S.cfg) !== S.published) toast('Restored your unpublished draft ✦', null, 3500);
      sendPreview(true);
    }).catch(function (e) {
      console.error(e);
      $('#editor').innerHTML = '';
      add($('#editor'), el('div', { class: 'note bad', html: '<b>Couldn’t load your site content.</b><br>' + escHtml(e.message) + '<br><br>Open this page through your website (e.g. <code>yoursite.com/your-secret-admin-folder/</code>), not by double-clicking the file.' }));
      $('#status').textContent = 'Error';
    });

    $('#btn-lock').onclick = lockNow;
    $('#btn-undo').onclick = undo; $('#btn-redo').onclick = redo;
    $('#btn-publish').onclick = publish;
    $('#btn-intro').onclick = playIntro; $('#btn-replay').onclick = replay;
    $('#btn-toggle-preview').onclick = function () { document.body.classList.toggle('show-preview'); setTimeout(layoutPreview, 30); };
    $('#device-seg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-w]'); if (!b) return;
      pvWidth = Number(b.getAttribute('data-w'));
      this.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
      layoutPreview();
    });
    $('#pv-page').addEventListener('change', function () { pvGoto(this.value); });
    $('#pv-open').addEventListener('click', function () { lsSet(LS.draft, json(S.cfg)); });
    window.addEventListener('resize', debounce(layoutPreview, 80));
    if (window.ResizeObserver) new ResizeObserver(debounce(layoutPreview, 50)).observe($('#pv-stage'));
    layoutPreview();
    document.addEventListener('keydown', function (e) {
      var mod = e.ctrlKey || e.metaKey;
      if (!mod || !S.ready) return;
      var k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { if (/^(input|textarea)$/i.test(document.activeElement.tagName) && S.history.length === 0) return; e.preventDefault(); undo(); }
      else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); redo(); }
      else if (k === 's') { e.preventDefault(); lsSet(LS.draft, json(S.cfg)); toast('Draft saved ✦ Press Publish to go live'); }
    });
  }
  boot();
})();
