// ==UserScript==
// @name         Ostatnia walka (SI)
// @author       Haju
// @version      1.2.1
// @description  PPM na ikonie koloru mapy (obok czatu) otwiera ponownie okno ostatniej walki – także po odświeżeniu gry (np. po śmierci). Kolory obrażeń i przycisk kopiowania zapisu.
// @match        https://*.margonem.pl/*
// @exclude      https://commons.margonem.pl/*
// @exclude      https://www.margonem.pl/*
// @exclude      https://forum.margonem.pl/*
// @exclude      https://addons2.margonem.pl/*
// @run-at       document-idle
// @noframes
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    // ---------- zdarzenia gry (wspólne dla dodatków Haju: gra jest podpinana tylko raz) ----------
    // data – każda odpowiedź serwera po jej obsłużeniu przez grę (parseInput)
    // item – nowe lub zmienione przedmioty (newItem), el – utworzony kafelek przedmiotu (createItem)
    function hjEvents() {
        const W = window;
        if (W.__hjEvents) return W.__hjEvents;
        const subs = { data: [], item: [], el: [] };
        const fire = (k, a, b) => subs[k].forEach(f => { try { f(a, b); } catch (e) { /* błąd dodatku nie psuje gry */ } });
        const ev = { on(k, f) { if (subs[k]) subs[k].push(f); } };
        W.__hjEvents = ev;
        const after = {
            parseInput: a => { if (a[0] && typeof a[0] === 'object') fire('data', a[0]); },
            newItem: a => { if (a[0] && typeof a[0] === 'object') fire('item', a[0]); },
            createItem: (a, r) => { if (r && r[0] && a[0]) fire('el', r[0], a[0]); }
        };
        const hook = () => {
            Object.keys(after).forEach(name => {
                const orig = W[name];
                if (typeof orig !== 'function') return;
                const fn = after[name];
                W[name] = function () {
                    const r = orig.apply(this, arguments);
                    try { fn(arguments, r); } catch (e) { /* nic */ }
                    return r;
                };
                delete after[name];
            });
            if (Object.keys(after).length && ++tries < 200) setTimeout(hook, 300); // najwyżej ok. minuty prób
        };
        let tries = 0;
        hook();
        return ev;
    }

    const W = window;
    const KEY = 'ostatnia_walka_v1';     // zapisywana jest TYLKO ostatnia walka (każda nowa nadpisuje poprzednią)
    const MAX_HTML = 300000;             // bezpiecznik rozmiaru zapisu
    const PROF = { w: 'Wojownik', p: 'Paladyn', b: 'Tancerz ostrzy', h: 'Łowca', t: 'Tropiciel', m: 'Mag' };

    // ---------- zapis dziennika walki ----------
    // Z dziennika gry zostawiamy tylko bezpieczne znaczniki tekstu i ich klasy (kolory wpisów).
    const ALLOWED = new Set(['DIV', 'B', 'BR', 'SPAN', 'I', 'U', 'STRONG', 'EM']);
    const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'IFRAME', 'OBJECT', 'SVG', 'svg']);
    function sanitize(srcEl) {
        const out = document.createElement('div');
        const copy = (from, to) => {
            from.childNodes.forEach(n => {
                if (n.nodeType === 3) { to.appendChild(document.createTextNode(n.nodeValue)); return; }
                if (n.nodeType !== 1) return;
                if (SKIP.has(n.tagName)) return;
                if (!ALLOWED.has(n.tagName)) { copy(n, to); return; }
                const el = document.createElement(n.tagName.toLowerCase());
                const cls = (n.getAttribute('class') || '').replace(/[^\w\- ]/g, '').trim();
                if (cls) el.className = cls;
                to.appendChild(el);
                copy(n, el);
            });
        };
        copy(srcEl, out);
        return out.innerHTML;
    }

    function participants() {
        const f = (W.g && W.g.battle && W.g.battle.f) || {};
        return Object.keys(f).map(id => {
            const p = f[id] || {};
            return { name: String(p.name || '?'), lvl: p.lvl, prof: p.prof || '', team: +p.team || 0, npc: !!+p.npc };
        });
    }

    // ---------- kolory obrażeń (ogień, zimno, błyskawice, trucizna…) ----------
    // Kolory bierzemy z samej gry, więc działa każdy rodzaj obrażeń, także taki, którego tu nie wypisano.
    const COLORS_KEY = 'ostatnia_walka_kolory';
    const FALLBACK = { dmgf: '#ff4a3d', dmgc: '#5fb4ff', dmgl: '#ffe14d' }; // gdyby gra nic nie podała
    function storedColors() { try { return JSON.parse(localStorage.getItem(COLORS_KEY) || '{}') || {}; } catch (e) { return {}; } }
    function rememberColors(log) {
        const found = {};
        log.querySelectorAll('#battlelog > div *[class]').forEach(el => {
            const c = getComputedStyle(el).color;
            if (!c) return;
            el.classList.forEach(k => { if (/^[\w-]+$/.test(k)) found[k] = c; });
        });
        if (!Object.keys(found).length) return;
        const all = Object.assign(storedColors(), found);
        try { localStorage.setItem(COLORS_KEY, JSON.stringify(all)); } catch (e) { /* nic */ }
    }
    function sheetColors() {
        const out = {};
        for (const sh of document.styleSheets) {
            let rules; try { rules = sh.cssRules; } catch (e) { continue; }
            for (const r of rules || []) {
                if (!r.selectorText || !r.style || !r.style.color) continue;
                r.selectorText.split(',').forEach(sel => {
                    if (sel.indexOf('battlelog') < 0) return;
                    const last = sel.trim().split(/[\s>+~]+/).pop();
                    if (/^div/i.test(last)) return; // kolory całych wpisów ma już nasz styl
                    const m = last.match(/\.([\w-]+)/g);
                    if (m) m.forEach(k => { out[k.slice(1)] = r.style.color; });
                });
            }
        }
        return out;
    }
    function colorCss() {
        const map = Object.assign({}, FALLBACK, sheetColors(), storedColors());
        return Object.keys(map).filter(k => /^[\w-]+$/.test(k) && /^[#\w(),.\s%]+$/.test(map[k]))
            .map(k => '#ow-win .ow-log .' + k + '{color:' + map[k] + '}').join('\n');
    }

    let lastSaved = '';
    function snapshot() {
        const log = document.getElementById('battlelog');
        if (!log || !log.children.length || !(W.g && W.g.battle)) return;
        const html = sanitize(log);
        if (!html || html === lastSaved || html.length > MAX_HTML) return;
        lastSaved = html;
        rememberColors(log);
        const win = log.querySelector('.win');
        const data = {
            time: Date.now(),
            map: (W.map && W.map.name) || '',
            result: win ? win.textContent.trim() : '',
            people: participants(),
            html
        };
        try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* nic */ }
    }
    function loadSaved() {
        try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; }
    }

    // ---------- okno z zapisaną walką ----------
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    let view = null;
    function css() {
        const st = document.createElement('style');
        st.textContent = `
#ow-win{position:fixed;z-index:9000;width:380px;max-width:calc(100vw - 20px);padding:1px;border-radius:14px;color:#d9f2dc;
 font:12px/1.35 "Segoe UI",Tahoma,Arial,sans-serif;display:none;
 background:linear-gradient(135deg,#2f7a3e,#0e2a16 35%,#43d465 50%,#0e2a16 65%,#2f7a3e) 0 0/300% 300%;animation:owB 9s linear infinite;
 box-shadow:0 10px 30px rgba(0,0,0,.65),0 0 22px rgba(40,200,90,.18)}
@keyframes owB{to{background-position:300% 50%}}
#ow-win .ow-in{border-radius:13px;overflow:hidden;display:flex;flex-direction:column;max-height:80vh;
 background:radial-gradient(120% 50% at 50% 0%,rgba(60,200,100,.15),transparent 60%),linear-gradient(170deg,#0f1c13 0%,#0a120c 70%,#080d09 100%)}
#ow-win .ow-head{display:flex;align-items:flex-start;gap:8px;padding:9px 11px 6px;cursor:move;user-select:none}
#ow-win .ow-head div{flex:1;min-width:0}
#ow-win .ow-head b{display:block;font-size:14px;color:#b9ffb5;text-shadow:0 0 8px rgba(80,255,120,.35)}
#ow-win .ow-head small{color:#8fb397}
#ow-win .ow-copy{margin:0 4px 0 0;padding:3px 9px;border-radius:7px;cursor:pointer;font:700 11px "Segoe UI",Tahoma,Arial,sans-serif;
 color:#d8ffd0;border:1px solid #2f7a3e;background:linear-gradient(180deg,#1f5a2c,#123a1b);white-space:nowrap}
#ow-win .ow-copy:hover{border-color:#43d465;box-shadow:0 0 8px rgba(67,212,101,.35)}
#ow-win .ow-copy.ok{color:#fff;border-color:#43d465}
#ow-win .ow-x{cursor:pointer;color:#7fbf8a;font-size:15px;line-height:1}
#ow-win .ow-x:hover{color:#fff}
#ow-win .ow-res{margin:0 11px 6px;padding:5px 9px;border-radius:8px;font-weight:700;text-align:center;
 background:rgba(30,80,42,.45);border:1px solid #2f7a3e;color:#d8ffd0}
#ow-win .ow-res.lost{background:rgba(90,25,25,.5);border-color:#a33;color:#ffd0d0}
#ow-win .ow-teams{display:flex;gap:6px;align-items:stretch;padding:0 11px 8px}
#ow-win .ow-team{flex:1;display:flex;flex-direction:column;gap:3px}
#ow-win .ow-vs{align-self:center;color:#6fae7a;font-weight:900;font-size:11px}
#ow-win .ow-p{padding:3px 7px;border-radius:7px;border:1px solid #1d3824;background:rgba(15,35,20,.65);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#ow-win .ow-p i{font-style:normal;color:#9dff9f;font-weight:700;margin-left:4px}
#ow-win .ow-sec{margin:0 11px 5px;font-size:10px;letter-spacing:1px;text-transform:uppercase;color:#6fae7a;display:flex;align-items:center;gap:6px}
#ow-win .ow-sec::after{content:"";flex:1;height:1px;background:linear-gradient(90deg,#24452c,transparent)}
#ow-win .ow-log{overflow:auto;padding:0 11px 11px;min-height:60px}
#ow-win .ow-log div{margin:0 0 4px;padding:5px 8px;border-radius:7px;color:#ffde73;background:rgba(20,60,30,.55);border:1px solid rgba(67,212,101,.12)}
#ow-win .ow-log div.txt{background:rgba(70,70,70,.35);color:#e6e6e6}
#ow-win .ow-log div.attack2{background:rgba(110,25,25,.45);border-color:rgba(220,60,60,.25)}
#ow-win .ow-log div.loot{color:gold;background:rgba(80,70,10,.4)}
#ow-win .ow-log div.neu{background:rgba(25,50,110,.4)}
#ow-win .ow-log div.win{background:#05100a;color:#b9ffb5;font-weight:700;text-align:center}
#ow-win .ow-log b{color:#fff}
`;
        document.head.appendChild(st);
    }
    function build() {
        css();
        view = document.createElement('div');
        view.id = 'ow-win';
        document.body.appendChild(view);
        view.addEventListener('mousedown', e => e.stopPropagation());
        document.addEventListener('keydown', e => { if (e.key === 'Escape' && view.style.display === 'block') view.style.display = 'none'; }, true);
        let drag = false, sx = 0, sy = 0, ox = 0, oy = 0;
        view.addEventListener('mousedown', e => {
            if (!e.target.closest('.ow-head') || e.target.closest('.ow-x')) return;
            drag = true; sx = e.clientX; sy = e.clientY; ox = view.offsetLeft; oy = view.offsetTop; e.preventDefault();
        });
        document.addEventListener('mousemove', e => {
            if (!drag) return;
            view.style.left = (ox + e.clientX - sx) + 'px'; view.style.top = (oy + e.clientY - sy) + 'px';
        });
        document.addEventListener('mouseup', () => { drag = false; });
    }
    function showSaved(d) {
        if (!view) build();
        const when = new Date(d.time);
        const pad = n => String(n).padStart(2, '0');
        const date = pad(when.getDate()) + '.' + pad(when.getMonth() + 1) + ' ' + pad(when.getHours()) + ':' + pad(when.getMinutes());
        const me = W.hero && W.hero.nick ? String(W.hero.nick) : '';
        const lost = !!(d.result && me && d.result.indexOf(me) < 0);
        const teamHtml = t => (d.people || []).filter(p => p.team === t)
            .map(p => '<div class="ow-p" title="' + esc(PROF[p.prof] || '') + '">' + esc(p.name) + '<i>' + esc(p.lvl) + esc(p.prof) + '</i></div>').join('');
        view.innerHTML =
            '<div class="ow-in">' +
            '<div class="ow-head"><div><b>Ostatnia walka</b><small>' + esc(date) + (d.map ? ' · ' + esc(d.map) : '') + ' · zapis z pamięci</small></div>' +
            '<button class="ow-copy" title="Kopiuje cały zapis walki do schowka">Zapisz walkę</button>' +
            '<span class="ow-x" title="Zamknij (Esc)">✕</span></div>' +
            (d.result ? '<div class="ow-res' + (lost ? ' lost' : '') + '">' + esc(d.result) + '</div>' : '') +
            '<div class="ow-teams"><div class="ow-team">' + teamHtml(1) + '</div><span class="ow-vs">VS</span><div class="ow-team">' + teamHtml(2) + '</div></div>' +
            '<div class="ow-sec">Przebieg walki</div>' +
            '<div class="ow-log">' + d.html + '</div></div>';
        view.querySelector('.ow-x').addEventListener('click', () => { view.style.display = 'none'; });
        const btn = view.querySelector('.ow-copy');
        btn.addEventListener('click', () => copyText(asText(d, date)).then(ok => {
            btn.textContent = ok ? 'Skopiowano ✓' : 'Nie udało się';
            btn.classList.toggle('ok', ok);
            setTimeout(() => { btn.textContent = 'Zapisz walkę'; btn.classList.remove('ok'); }, 1800);
        }));
        let cst = document.getElementById('ow-colors');
        if (!cst) { cst = document.createElement('style'); cst.id = 'ow-colors'; document.head.appendChild(cst); }
        cst.textContent = colorCss();
        view.style.display = 'block';
        const w = view.offsetWidth || 380, h = view.offsetHeight || 400;
        view.style.left = Math.max(0, (innerWidth - w) / 2) + 'px';
        view.style.top = Math.max(0, (innerHeight - h) / 2) + 'px';
        const log = view.querySelector('.ow-log');
        log.scrollTop = log.scrollHeight; // od razu na końcu – widać, jak walka się skończyła
    }

    // ---------- kopiowanie zapisu ----------
    function asText(d, date) {
        const tmp = document.createElement('div');
        tmp.innerHTML = d.html;
        const lines = [];
        tmp.querySelectorAll(':scope > div').forEach(div => {
            div.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
            const t = div.textContent.replace(/\n+$/, '').trim();
            if (t) lines.push(t);
        });
        const team = t => (d.people || []).filter(p => p.team === t).map(p => p.name + ' (' + p.lvl + p.prof + ')').join(', ');
        return ['Ostatnia walka – ' + date + (d.map ? ' – ' + d.map : ''),
            team(1) + '  VS  ' + team(2),
            d.result ? 'Wynik: ' + d.result : '',
            '',
            lines.join('\n\n')].filter((x, i) => x || i === 3).join('\n');
    }
    function copyText(text) {
        const old = () => {
            const ta = document.createElement('textarea');
            ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px;top:0';
            document.body.appendChild(ta); ta.select();
            let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
            ta.remove(); return ok;
        };
        if (navigator.clipboard && navigator.clipboard.writeText)
            return navigator.clipboard.writeText(text).then(() => true, () => old());
        return Promise.resolve(old());
    }

    // ---------- PPM na ikonie koloru mapy ----------
    function onRightClick(e) {
        e.preventDefault();
        snapshot(); // jeśli gra ma jeszcze walkę u siebie, najpierw zapisujemy jej najnowszy stan
        const saved = loadSaved();
        if (saved && saved.html) showSaved(saved);
        else if (typeof W.message === 'function') W.message('Brak zapisanej ostatniej walki');
    }

    const timer = setInterval(() => {
        const pvp = document.getElementById('pvpmode');
        if (!pvp || !document.body) return;
        clearInterval(timer);
        pvp.addEventListener('contextmenu', onRightClick);
        // zapis dziennika po każdej porcji danych walki z serwera (także gdy postać zginie i gra się odświeży)
        hjEvents().on('data', d => { if (d.f) setTimeout(snapshot, 150); });
        setInterval(snapshot, 3000); // zapasowo
    }, 500);

    W.OstatniaWalka = { snapshot, loadSaved, showSaved };
})();
