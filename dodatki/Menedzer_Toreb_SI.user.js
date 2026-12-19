// ==UserScript==
// @name         Menedżer toreb (SI)
// @author       Haju
// @version      1.7.0
// @description  Wyszukiwanie, sortowanie, łączenie stosów i czyszczenie toreb na SI. Sortownik: szybki podział na teleporty, mikstury, błogosławieństwa itd.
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

    // ---------- rozmiar okien (skala) ----------
    // Skala 70–150 %, zmieniana w ustawieniach albo Ctrl + kółkiem myszy nad oknem.
    const SCALE_MIN = 0.7, SCALE_MAX = 1.5;
    const clampScale = v => Math.round(Math.min(SCALE_MAX, Math.max(SCALE_MIN, +v || 1)) * 20) / 20;
    function applyScale(el, s) {
        if (!el) return;
        el.style.transformOrigin = '0 0';
        el.style.scale = String(clampScale(s));
        // po powiększeniu okno nie może wyjechać poza ekran
        const r = el.getBoundingClientRect();
        if (r.width && r.right > window.innerWidth) el.style.left = Math.max(0, el.offsetLeft - (r.right - window.innerWidth)) + 'px';
        if (r.height && r.top > window.innerHeight - 40) el.style.top = Math.max(0, window.innerHeight - 40) + 'px';
    }
    function wheelScale(el, get, set) {
        el.addEventListener('wheel', e => {
            if (!e.ctrlKey) return;
            e.preventDefault(); e.stopPropagation();
            set(clampScale(get() + (e.deltaY < 0 ? 0.05 : -0.05)));
        }, { passive: false });
    }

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

    const KEY = 'menedzer_toreb_v1';
    const COLS = 7;             // kolumn w torbie
    const ROWS_PER_BAG = 6;     // wierszy na torbę
    const BAG_ROWS = 18;        // 3 zwykłe torby (wiersze 0–17)
    const MOVE_GAP_MS = 250;    // odstęp między przesunięciami
    const DESTROY_GAP_MS = 1100;// odstęp między niszczeniem przedmiotów
    const RARITY_ORDER = { common: 1, unique: 2, heroic: 3, upgraded: 4, legendary: 5, artefact: 6 };

    // ---------- ustawienia ----------
    function load() {
        const def = { sortKey: 'cl', sortDir: 'asc', sortScope: 'all', hotkey: null, quick: { x: 300, y: 80 }, open: false, win: { x: 200, y: 150 }, btn: { x: 10, y: 240 }, scale: 1 };
        try { return Object.assign(def, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return def; }
    }
    const cfg = load();
    function save() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { /* nic */ } }
    // wszystkie okna menedżera toreb (główne, szybkie wyszukiwanie, sortownik) mają wspólną skalę
    const scaled = new Set();
    function scaleAll() { scaled.forEach(el => { if (el.isConnected) applyScale(el, cfg.scale); else scaled.delete(el); }); }
    function scaleWin(el) {
        scaled.add(el);
        applyScale(el, cfg.scale);
        wheelScale(el, () => cfg.scale, v => { cfg.scale = v; save(); scaleAll(); });
    }

    // ---------- gra ----------
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    let busy = false;

    function msg(t) { try { if (typeof window.message === 'function') window.message(t); } catch (e) { /* nic */ } }

    function stats(it) {
        const out = {};
        String(it.stat || '').split(';').forEach(p => {
            if (!p) return;
            const i = p.indexOf('=');
            if (i === -1) out[p] = ''; else out[p.slice(0, i)] = p.slice(i + 1);
        });
        return out;
    }

    function allItems() {
        const g = window.g;
        if (!g || !g.item) return [];
        return Object.values(g.item).filter(it => it && it.loc === 'g');
    }
    // Przedmioty leżące w 3 zwykłych torbach (bez założonych).
    function bagItems() {
        return allItems().filter(it => +it.st === 0 && +it.y < BAG_ROWS);
    }

    function request(q) {
        return new Promise(resolve => {
            let done = false;
            const finish = () => { if (!done) { done = true; resolve(); } };
            try { window._g(q, finish); } catch (e) { finish(); }
            setTimeout(finish, 3000); // gdyby gra nie wywołała odpowiedzi
        });
    }
    const moveItem = (it, x, y) => request('moveitem&st=0&id=' + it.id + '&x=' + x + '&y=' + y);
    const destroyItem = it => request('moveitem&st=-2&id=' + it.id);

    function showBag(n) {
        try {
            const el = document.querySelector('[bag="' + n + '"]');
            if (el) el.click();
        } catch (e) { /* nic */ }
    }

    function bagCaps() {
        const b = (window.g && window.g.bags) || [];
        const caps = [];
        for (let i = 0; i < 3; i++) {
            const v = Array.isArray(b[i]) ? +b[i][0] : +b[i];
            caps.push(isFinite(v) && v > 0 ? Math.min(v, COLS * ROWS_PER_BAG) : 0);
        }
        return caps;
    }

    // ---------- przyciemnianie (wyszukiwarka / podgląd do zniszczenia) ----------
    function dimAllExcept(keepIds) {
        const keep = new Set(keepIds.map(String));
        allItems().forEach(it => {
            const el = document.querySelector('#bag #item' + it.id);
            if (el) el.style.filter = keep.has(String(it.id)) ? '' : 'brightness(0.35)';
        });
    }
    function undim() {
        document.querySelectorAll('#bag .item').forEach(el => { el.style.filter = ''; });
    }

    function search(text) {
        undim();
        const q = (text || '').trim().toLowerCase();
        if (!q) return 0;
        const found = bagItems().filter(it => String(it.name || '').toLowerCase().includes(q));
        dimAllExcept(found.map(it => it.id));
        if (found.length) showBag(Math.floor(+found[0].y / ROWS_PER_BAG));
        return found.length;
    }

    // ---------- sortowanie ----------
    function comparator() {
        const dir = cfg.sortDir === 'desc' ? -1 : 1;
        const byName = (a, b) => String(a.name).localeCompare(String(b.name), 'pl');
        const keys = {
            cl: (a, b) => (+a.cl) - (+b.cl),
            rarity: (a, b) => (RARITY_ORDER[stats(a).rarity] || 1) - (RARITY_ORDER[stats(b).rarity] || 1),
            name: byName
        };
        const k = keys[cfg.sortKey] || keys.cl;
        return (a, b) => (k(a, b) * dir) || byName(a, b) || ((+a.id) - (+b.id));
    }

    // Wolne pola w kolejności: torba 1, 2, 3; w torbie od lewej do prawej, z góry na dół.
    function targetSlots(onlyBag) {
        const caps = bagCaps();
        const slots = [];
        caps.forEach((cap, bag) => {
            if (onlyBag !== undefined && bag !== onlyBag) return;
            for (let i = 0; i < cap; i++) {
                slots.push({ x: i % COLS, y: Math.floor(i / COLS) + bag * ROWS_PER_BAG });
            }
        });
        return slots;
    }

    const bagOf = it => Math.floor(+it.y / ROWS_PER_BAG);

    // Układa podane przedmioty na podanych polach (dwa przejścia: przesunięcie na zajęte pole
    // zamienia przedmioty miejscami, drugie przejście dopina resztę).
    async function arrange(getItems, slots) {
        for (let pass = 0; pass < 2; pass++) {
            const order = getItems().sort(comparator()).map(it => it.id);
            let shownBag = -1;
            for (let i = 0; i < order.length && i < slots.length; i++) {
                const it = window.g.item[order[i]];
                if (!it || it.loc !== 'g' || +it.st !== 0) continue;
                const t = slots[i];
                if (+it.x === t.x && +it.y === t.y) continue;
                const bag = Math.floor(t.y / ROWS_PER_BAG);
                if (bag !== shownBag) { showBag(bag); shownBag = bag; }
                await moveItem(it, t.x, t.y);
                await sleep(MOVE_GAP_MS);
            }
        }
    }

    // scope: 'all' = wszystkie torby jako jedna całość, 'each' = każda torba osobno, 0/1/2 = tylko ta torba
    async function sortBags(scope) {
        if (busy) return msg('Poczekaj, trwa poprzednia operacja');
        if (scope === undefined) scope = cfg.sortScope;
        if (typeof scope === 'string' && /^[0-2]$/.test(scope)) scope = +scope;
        busy = true;
        undim();
        msg('Sortowanie rozpoczęte');
        try {
            if (scope === 'all') {
                await arrange(bagItems, targetSlots());
            } else {
                const bags = scope === 'each' ? [0, 1, 2] : [scope];
                for (const b of bags) {
                    const slots = targetSlots(b);
                    if (!slots.length) continue;
                    await arrange(() => bagItems().filter(it => bagOf(it) === b), slots);
                }
            }
            msg('Sortowanie zakończone');
        } finally {
            busy = false;
        }
    }

    // ---------- łączenie stosów ----------
    async function mergeStacks(filter) {
        if (busy) return msg('Poczekaj, trwa poprzednia operacja');
        busy = true;
        msg('Łączenie rozpoczęte');
        let merged = 0;
        try {
            const groups = {};
            bagItems().forEach(it => {
                const s = stats(it);
                if (s.cansplit !== '1' || !s.amount || !s.capacity) return;
                if (+s.amount >= +s.capacity) return;
                if (filter && !filter(it)) return;
                (groups[it.tpl] = groups[it.tpl] || []).push(it);
            });
            for (const list of Object.values(groups)) {
                if (list.length < 2) continue;
                // największe stosy jako cel, najmniejsze dosypujemy
                list.sort((a, b) => +stats(b).amount - +stats(a).amount);
                const used = new Set();
                for (const target of list) {
                    if (used.has(target.id)) continue;
                    let amount = +stats(target).amount;
                    const cap = +stats(target).capacity;
                    for (let i = list.length - 1; i >= 0; i--) {
                        const src = list[i];
                        if (src === target || used.has(src.id)) continue;
                        const a = +stats(src).amount;
                        if (a > cap - amount) continue;
                        await moveItem(src, +target.x, +target.y);
                        await sleep(MOVE_GAP_MS);
                        used.add(src.id);
                        amount += a;
                        merged++;
                        if (amount >= cap) break;
                    }
                    used.add(target.id);
                }
            }
            msg(merged ? 'Łączenie zakończone (' + merged + ')' : 'Nic do złączenia');
        } finally {
            busy = false;
        }
    }

    // ---------- niszczenie (zawsze z potwierdzeniem) ----------
    function isExpired(it) {
        const e = +stats(it).expires;
        const now = typeof window.unix_time === 'function' ? window.unix_time() : Math.floor(Date.now() / 1000);
        return !!e && e < now;
    }

    function askDestroy(filter, label) {
        if (busy) return msg('Poczekaj, trwa poprzednia operacja');
        const list = bagItems().filter(filter);
        if (!list.length) return msg('Nie znaleziono przedmiotów');
        dimAllExcept(list.map(it => it.id));
        showBag(Math.floor(+list[0].y / ROWS_PER_BAG));
        confirmBox(
            'Zniszczyć ' + list.length + ' szt.?<br><small>' + esc(label) + ' – podświetlone w torbach. Tego nie da się cofnąć.</small>',
            async () => {
                busy = true;
                msg('Niszczę przedmioty (' + list.length + ')');
                try {
                    for (const it of list) {
                        const cur = window.g.item[it.id];
                        if (!cur || cur.loc !== 'g' || +cur.st !== 0) continue;
                        await destroyItem(cur);
                        await sleep(DESTROY_GAP_MS);
                    }
                    msg('Czyszczenie zakończone');
                } finally {
                    busy = false;
                    undim();
                }
            },
            undim
        );
    }

    // ---------- interfejs ----------
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function css() {
        const st = document.createElement('style');
        st.textContent = `
#mt-btn{position:fixed;z-index:600;width:26px;height:26px;border-radius:50%;background:#2c2820;border:1px solid #6b5a3a;
 color:#e6dcc8;font:bold 11px Arial;display:flex;align-items:center;justify-content:center;cursor:pointer;user-select:none;
 box-shadow:0 2px 6px rgba(0,0,0,.5)}
.mt-win{position:fixed;z-index:601;width:210px;background:#1d1b18;border:1px solid #6b5a3a;border-radius:4px;color:#e6dcc8;
 font:12px Arial;box-shadow:0 3px 10px rgba(0,0,0,.6)}
.mt-head{display:flex;justify-content:space-between;align-items:center;padding:3px 6px;background:#2c2820;border-bottom:1px solid #6b5a3a;
 cursor:move;border-radius:4px 4px 0 0;user-select:none}
.mt-x{cursor:pointer;color:#c9a96a;font-weight:bold}
.mt-x:hover{color:#fff}
.mt-body{padding:8px}
.mt-body input,.mt-body select{width:100%;box-sizing:border-box;margin-bottom:6px;background:#0f0e0c;color:#e6dcc8;border:1px solid #6b5a3a;
 border-radius:3px;padding:3px;font:12px Arial}
.mt-body label{display:block;font-size:11px;color:#a89c84;margin-bottom:2px}
.mt-body button,.mt-confirm button{width:100%;margin-top:4px;padding:4px;color:#e6dcc8;border:1px solid #6b5a3a;border-radius:3px;cursor:pointer;
 background:#3a3326;font:12px Arial}
.mt-body button:hover,.mt-confirm button:hover{filter:brightness(1.25)}
.mt-ok{background:#2f4a26!important}
.mt-danger{background:#5a2424!important}
.mt-confirm{position:fixed;z-index:700;left:50%;top:30%;transform:translateX(-50%);width:240px;background:#1d1b18;border:1px solid #a33;
 border-radius:4px;color:#e6dcc8;font:12px Arial;padding:10px;text-align:center;box-shadow:0 4px 14px rgba(0,0,0,.7)}
.mt-confirm small{color:#a89c84}
.mt-row{display:flex;gap:6px}
.mt-hk{display:flex;gap:4px;margin-bottom:6px}
.mt-hk button{margin-top:0;width:auto;flex:1}
.mt-hk .mt-hk-clear{flex:0 0 28px}
.mt-rec{background:#5a4a1e!important}
.mt-quick{position:fixed;z-index:602;width:190px;background:#1d1b18;border:1px solid #6b5a3a;border-radius:4px;color:#e6dcc8;
 font:12px Arial;box-shadow:0 3px 10px rgba(0,0,0,.6);display:none}
.mt-quick .mt-head{padding:2px 6px}
.mt-quick .mt-head b{font-size:11px}
.mt-quick input{width:100%;box-sizing:border-box;background:#0f0e0c;color:#e6dcc8;border:1px solid #6b5a3a;border-radius:3px;
 padding:4px;font:12px Arial;outline:none}
.mt-quick .mt-qbody{padding:6px}
.mt-quick small{display:block;margin-top:3px;color:#a89c84;font-size:10px;min-height:12px}
`;
        document.head.appendChild(st);
    }

    function confirmBox(html, onYes, onNo) {
        const old = document.querySelector('.mt-confirm');
        if (old) old.remove();
        const box = document.createElement('div');
        box.className = 'mt-confirm';
        box.innerHTML = '<div>' + html + '</div><div class="mt-row"><button class="mt-danger">Zniszcz</button><button>Anuluj</button></div>';
        document.body.appendChild(box);
        const [yes, no] = box.querySelectorAll('button');
        yes.addEventListener('click', () => { box.remove(); onYes(); });
        no.addEventListener('click', () => { box.remove(); if (onNo) onNo(); });
    }

    function draggable(el, handle, onEnd) {
        let drag = false, moved = false, sx = 0, sy = 0, ox = 0, oy = 0;
        handle.addEventListener('mousedown', e => {
            if (e.target.classList && e.target.classList.contains('mt-x')) return;
            drag = true; moved = false;
            sx = e.clientX; sy = e.clientY; ox = el.offsetLeft; oy = el.offsetTop;
            e.preventDefault();
        });
        document.addEventListener('mousemove', e => {
            if (!drag) return;
            const dx = e.clientX - sx, dy = e.clientY - sy;
            if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
            el.style.left = (ox + dx) + 'px';
            el.style.top = (oy + dy) + 'px';
        });
        document.addEventListener('mouseup', () => {
            if (!drag) return;
            drag = false;
            onEnd(moved);
        });
    }

    function ui() {
        css();
        const btn = document.createElement('div');
        btn.id = 'mt-btn';
        btn.textContent = 'MT';
        btn.title = 'Menedżer toreb (przeciągnij, aby przesunąć)';
        btn.style.left = cfg.btn.x + 'px';
        btn.style.top = cfg.btn.y + 'px';

        const win = document.createElement('div');
        win.className = 'mt-win';
        win.style.left = cfg.win.x + 'px';
        win.style.top = cfg.win.y + 'px';
        win.style.display = cfg.open ? 'block' : 'none';
        win.innerHTML =
            '<div class="mt-head"><span class="mt-logo"><svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="mtG" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0" stop-color="#d8ffb0"/><stop offset="1" stop-color="#22c34a"/></linearGradient></defs>' +
            '<path fill="url(#mtG)" d="M8 7V6a4 4 0 0 1 8 0v1h3a1 1 0 0 1 1 1l-1 12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2L4 8a1 1 0 0 1 1-1zm2 0h4V6a2 2 0 0 0-4 0z"/>' +
            '<rect x="8" y="11" width="8" height="2" rx="1" fill="#06200c"/></svg></span>' +
            '<b>Menedżer toreb</b><span class="mt-x" title="Zamknij">✕</span></div>' +
            '<div class="mt-body">' +
            '<input type="text" class="mt-search" placeholder="Szukaj w torbach…">' +
            '<label>Sortowanie po</label><select class="mt-key">' +
            '<option value="cl">typie</option><option value="rarity">rzadkości</option><option value="name">nazwie</option></select>' +
            '<label>Kierunek</label><select class="mt-dir"><option value="asc">rosnąco</option><option value="desc">malejąco</option></select>' +
            '<label>Zakres sortowania</label><select class="mt-scope">' +
            '<option value="all">wszystkie torby razem</option><option value="each">każda torba osobno</option>' +
            '<option value="0">tylko torba 1</option><option value="1">tylko torba 2</option><option value="2">tylko torba 3</option></select>' +
            '<label>Skrót do wyszukiwania</label>' +
            '<div class="mt-hk"><button class="mt-hk-set" title="Kliknij i naciśnij klawisz lub kombinację">brak</button>' +
            '<button class="mt-hk-clear" title="Usuń skrót">✕</button></div>' +
            '<label>Skrót do sortownika</label>' +
            '<div class="mt-hk"><button class="mt-hk-set mt-shk-set" title="Kliknij i naciśnij klawisz lub kombinację">brak</button>' +
            '<button class="mt-hk-clear mt-shk-clear" title="Usuń skrót">✕</button></div>' +
            '<button class="mt-ok mt-sort"><i class="mt-i">⇅</i>Sortuj torby</button>' +
            '<button class="mt-ok mt-merge"><i class="mt-i">⧉</i>Złącz przedmioty</button>' +
            '<button class="mt-ok mt-sorter-btn"><i class="mt-i">▦</i>Sortownik</button>' +
            '<button class="mt-danger mt-clean"><i class="mt-i">✕</i>Usuń przeterminowane</button>' +
            '</div>';

        document.body.appendChild(btn);
        document.body.appendChild(win);
        scaleWin(win);

        const key = win.querySelector('.mt-key');
        const dir = win.querySelector('.mt-dir');
        const scopeSel = win.querySelector('.mt-scope');
        key.value = cfg.sortKey;
        dir.value = cfg.sortDir;
        scopeSel.value = String(cfg.sortScope);
        scopeSel.addEventListener('change', () => { cfg.sortScope = scopeSel.value; save(); });
        key.addEventListener('change', () => { cfg.sortKey = key.value; save(); });
        dir.addEventListener('change', () => { cfg.sortDir = dir.value; save(); });

        const input = win.querySelector('.mt-search');
        let t;
        input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => search(input.value), 300); });
        // żeby pisanie w polu nie poruszało postacią
        input.addEventListener('keydown', e => e.stopPropagation());
        input.addEventListener('keyup', e => e.stopPropagation());

        // ----- skrót klawiszowy -----
        // recording: null albo nazwa ustawienia, które nagrywamy ('hotkey' – wyszukiwanie, 'sorterHotkey' – sortownik)
        const hkBtn = win.querySelector('.mt-hk-set:not(.mt-shk-set)');
        const shkBtn = win.querySelector('.mt-shk-set');
        let recording = null;
        const showHk = () => {
            hkBtn.textContent = recording === 'hotkey' ? 'naciśnij klawisz…' : hotkeyLabel(cfg.hotkey);
            hkBtn.classList.toggle('mt-rec', recording === 'hotkey');
            shkBtn.textContent = recording === 'sorterHotkey' ? 'naciśnij klawisz…' : hotkeyLabel(cfg.sorterHotkey);
            shkBtn.classList.toggle('mt-rec', recording === 'sorterHotkey');
        };
        showHk();
        hkBtn.addEventListener('click', () => { recording = 'hotkey'; showHk(); });
        shkBtn.addEventListener('click', () => { recording = 'sorterHotkey'; showHk(); });
        win.querySelector('.mt-hk-clear:not(.mt-shk-clear)').addEventListener('click', () => { recording = null; cfg.hotkey = null; save(); showHk(); });
        win.querySelector('.mt-shk-clear').addEventListener('click', () => { recording = null; cfg.sorterHotkey = null; save(); showHk(); });

        window.addEventListener('keydown', e => {
            if (recording) {
                e.preventDefault();
                e.stopPropagation();
                if (e.code === 'Escape') { recording = null; showHk(); return; }
                if (['ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight'].includes(e.code)) return;
                cfg[recording] = { code: e.code, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey };
                recording = null;
                save();
                showHk();
                return;
            }
            // ----- skrót sortownika (te same zasady co skrót wyszukiwania) -----
            if (hotkeyMatches(e, cfg.sorterHotkey)) {
                const sOpen = !!sorter && sorter.style.display === 'block';
                const sInput = sOpen ? sorter.querySelector('.mts-search input') : null;
                if (sOpen && hotkeyCanClose(cfg.sorterHotkey) && (e.target === sInput || !isTyping(e.target))) {
                    e.preventDefault();
                    e.stopPropagation();
                    setSorterOpen(false);
                    return;
                }
                if (isTyping(e.target)) return;
                e.preventDefault();
                e.stopPropagation();
                setSorterOpen(true);
                const inp = sorter.querySelector('.mts-search input');
                inp.focus();
                inp.select();
                return;
            }
            if (!hotkeyMatches(e)) return;
            const quickOpen = quick.style.display === 'block';
            // Skrót z Ctrl/Alt albo F1–F12 drugi raz zamyka okienko (także gdy kursor jest w polu wyszukiwania).
            // Pojedynczy zwykły klawisz (np. samo Z) nigdy nie zamyka – można go normalnie wpisać w nazwie.
            if (quickOpen && hotkeyCanClose(cfg.hotkey) && (e.target === qInput || !isTyping(e.target))) {
                e.preventDefault();
                e.stopPropagation();
                closeQuick();
                return;
            }
            // Nie przechwytujemy, gdy piszesz (czat, pola tekstowe) – wtedy klawisz działa normalnie.
            if (isTyping(e.target)) return;
            e.preventDefault();
            e.stopPropagation();
            openQuick();
        }, true);

        // Esc w polu wyszukiwania: wyczyść i wróć do gry.
        input.addEventListener('keydown', e => {
            if (e.key === 'Escape') { input.value = ''; undim(); input.blur(); }
        });

        // ----- małe okno szybkiego wyszukiwania (pod skrótem) -----
        const quick = document.createElement('div');
        quick.className = 'mt-quick';
        quick.style.left = cfg.quick.x + 'px';
        quick.style.top = cfg.quick.y + 'px';
        quick.innerHTML =
            '<div class="mt-head"><b>Szukaj w torbach</b><span class="mt-x" title="Zamknij (Esc)">✕</span></div>' +
            '<div class="mt-qbody"><input type="text" placeholder="Nazwa przedmiotu…"><small></small></div>';
        document.body.appendChild(quick);
        scaleWin(quick);
        const qInput = quick.querySelector('input');
        const qInfo = quick.querySelector('small');
        let qt;
        const runQuick = () => {
            const n = search(qInput.value);
            qInfo.textContent = qInput.value.trim() ? (n ? 'Znaleziono: ' + n : 'Brak takich przedmiotów') : '';
        };
        qInput.addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(runQuick, 250); });
        qInput.addEventListener('keydown', e => {
            e.stopPropagation();
            if (e.key === 'Escape') closeQuick();
        });
        qInput.addEventListener('keyup', e => e.stopPropagation());
        const closeQuick = () => {
            quick.style.display = 'none';
            qInput.value = '';
            qInfo.textContent = '';
            undim();
            qInput.blur();
        };
        function openQuick() {
            quick.style.display = 'block';
            qInput.focus();
            qInput.select();
        }
        quick.querySelector('.mt-x').addEventListener('click', closeQuick);
        draggable(quick, quick.querySelector('.mt-head'), () => {
            cfg.quick = { x: quick.offsetLeft, y: quick.offsetTop };
            save();
        });

        win.querySelector('.mt-sort').addEventListener('click', () => sortBags());
        win.querySelector('.mt-merge').addEventListener('click', () => mergeStacks());
        win.querySelector('.mt-clean').addEventListener('click', () => askDestroy(isExpired, 'Przeterminowane przedmioty'));
        win.querySelector('.mt-sorter-btn').addEventListener('click', () => setSorterOpen(!(sorter && sorter.style.display === 'block')));

        const setOpen = open => {
            cfg.open = open;
            save();
            win.style.display = open ? 'block' : 'none';
            if (!open) { input.value = ''; undim(); }
        };
        win.querySelector('.mt-x').addEventListener('click', () => setOpen(false));

        // odświeżenie kontrolek po zmianie ustawień z menedżera dodatków
        mtUi = {
            setOpen,
            sync() {
                key.value = cfg.sortKey;
                dir.value = cfg.sortDir;
                scopeSel.value = String(cfg.sortScope);
                showHk();
            }
        };

        draggable(win, win.querySelector('.mt-head'), () => {
            cfg.win = { x: win.offsetLeft, y: win.offsetTop };
            save();
        });
        draggable(btn, btn, moved => {
            if (moved) {
                cfg.btn = { x: btn.offsetLeft, y: btn.offsetTop };
                save();
            } else {
                setOpen(win.style.display !== 'block');
            }
        });
    }

    // ---------- Sortownik: szybki podział toreb na teleporty, mikstury, błogosławieństwa… ----------
    // Kategorie jak w Sortowniku na nowym interfejsie gry.
    const IMG = 'https://micc.garmory-cdn.cloud/obrazki/itemy/';
    const RARITY_COLOR = { common: '#6f8a75', unique: '#f3d34a', heroic: '#4f8dff', upgraded: '#ff59af', legendary: '#ff7a3d', artefact: '#e84646' };
    const SVG_FIGHT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 4l11 11M20 4L9 15M13 17l4-4M11 17l-4-4M16 16l3.5 3.5M8 16l-3.5 3.5"/></svg>';
    const SVG_ACT = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M20 7h-2.2A3 3 0 0 0 12 4.4 3 3 0 0 0 6.2 7H4a1 1 0 0 0-1 1v3h18V8a1 1 0 0 0-1-1zM9 5.5a1.5 1.5 0 0 1 1.5 1.5H9a.8.8 0 0 1 0-1.5zm6 1.5h-1.5A1.5 1.5 0 0 1 15 5.5a.8.8 0 0 1 0 1.5zM4 12h7v9H5a1 1 0 0 1-1-1zm9 0h7v8a1 1 0 0 1-1 1h-6z"/></svg>';
    const isFightAction = a => a === 'flee' || /^fightperheal,\d+$/.test(a || '');
    const FILTERS = [
        { k: 'all', label: 'Wszystkie', name: 'Wszystkie przedmioty z toreb', icon: 'bag/toolsbag.gif', test: () => true },
        { k: 'teleports', label: 'Teleporty', name: 'Teleporty z określonym miejscem teleportacji', icon: 'pap/pap381.gif', test: (it, s) => 'teleport' in s },
        { k: 'kcs', label: 'Teleporty Czerwonego Smoka', name: 'Teleporty Czerwonego Smoka', icon: 'pp/zwoj_czerw_smoka.gif', test: (it, s) => 'custom_teleport' in s },
        { k: 'potions', label: 'Leczące', name: 'Leczące', icon: 'pot/mix64.gif',
            test: (it, s) => +it.cl === 21 && ((+s.leczy || 0) >= 150 || 'perheal' in s || 'fullheal' in s) },
        { k: 'bless', label: 'Błogosławieństwa', name: 'Błogosławieństwa', icon: 'ble/blo73.gif', test: it => +it.cl === 25 },
        { k: 'combat', label: 'Akcje walki', name: 'Wywołanie akcji walki (np. ucieczka z walki)', svg: SVG_FIGHT,
            test: (it, s) => 'battlestats' in s || isFightAction(s.action) },
        { k: 'activation', label: 'Akcje i skrzynki', name: 'Wywołanie akcji (np. aukcji, depozytu, sklepu), skrzynki i inne do otwarcia', svg: SVG_ACT,
            test: (it, s) => ['revive', 'runes', 'creditsbon', 'lootbox', 'lootbox2', 'gold'].some(k => k in s) || ('action' in s && !isFightAction(s.action)) }
    ];
    if (!cfg.sorter) cfg.sorter = { open: false, x: 320, y: 140, tab: 'teleports' };
    if (cfg.sorterHotkey === undefined) cfg.sorterHotkey = null;

    function expiredStats(s) { return s.expires && +s.expires < Date.now() / 1000; }
    // Przedmioty z toreb (bez założonych) pogrupowane jak w grze: te same przedmioty w jednym polu z sumą sztuk.
    function sorterGroups(f, q) {
        const list = [];
        allItems().forEach(it => {
            if (+it.st !== 0) return;
            const s = stats(it);
            if (f.k !== 'all' && expiredStats(s)) return;
            if (!f.test(it, s)) return;
            if (q) {
                const hay = (it.name + ' ' + (s.teleport || '') + ' ' + (s.custom_teleport || '') + ' ' + (s.opis || '')).toLowerCase();
                if (hay.indexOf(q) < 0) return;
            }
            list.push({ it, s });
        });
        const groups = [];
        const byKey = {};
        list.sort((a, b) => (+a.it.cl - +b.it.cl) || (+a.it.tpl - +b.it.tpl) || (+a.it.id - +b.it.id)).forEach(x => {
            // „Wszystkie” pokazują każdy przedmiot osobno; w pozostałych łączymy te same (szablon + cel teleportu)
            const key = f.k === 'all' ? 'id' + x.it.id : x.it.tpl + '|' + x.it.name + '|' + (x.s.teleport || '') + '|' + (x.s.custom_teleport || '');
            let gr = byKey[key];
            if (!gr) { gr = byKey[key] = { first: x.it, items: [], amount: 0, hasAmount: false }; groups.push(gr); }
            gr.items.push(x.it);
            if (x.s.amount !== undefined) { gr.hasAmount = true; gr.amount += +x.s.amount || 0; } else gr.amount += 1;
        });
        return groups;
    }

    let sorter = null;
    function sorterCss() {
        const st = document.createElement('style');
        st.textContent = `
#tip{z-index:2147483000!important} /* dymek przedmiotu gry zawsze nad oknem sortownika */
#mt-sorter{position:fixed;z-index:603;width:262px;padding:1px;border-radius:14px;color:#d9f2dc;display:none;user-select:none;
 font:12px/1.3 "Segoe UI",Tahoma,Arial,sans-serif;
 background:linear-gradient(135deg,#2f7a3e,#0e2a16 35%,#43d465 50%,#0e2a16 65%,#2f7a3e) 0 0/300% 300%;animation:mtsB 9s linear infinite;
 box-shadow:0 10px 30px rgba(0,0,0,.6),0 0 20px rgba(40,200,90,.16)}
@keyframes mtsB{to{background-position:300% 50%}}
#mt-sorter .mts-in{border-radius:13px;overflow:hidden;
 background:radial-gradient(120% 60% at 50% 0%,rgba(60,200,100,.15),transparent 60%),linear-gradient(170deg,#0f1c13 0%,#0a120c 70%,#080d09 100%)}
#mt-sorter .mts-head{display:flex;align-items:center;gap:8px;padding:8px 10px 6px;cursor:move}
#mt-sorter .mts-head b{flex:1;font-size:13px;color:#b9ffb5;text-shadow:0 0 8px rgba(80,255,120,.35)}
#mt-sorter .mts-logo{width:18px;height:18px;filter:drop-shadow(0 0 4px rgba(90,255,130,.7))}
#mt-sorter .mts-logo svg{width:100%;height:100%;display:block}
#mt-sorter .mts-x{cursor:pointer;color:#7fbf8a;font-size:14px}
#mt-sorter .mts-x:hover{color:#fff}
#mt-sorter .mts-tabs{display:flex;gap:3px;padding:0 8px 7px}
#mt-sorter .mts-tab{position:relative;flex:1;height:30px;border-radius:8px;cursor:pointer;display:flex;align-items:center;justify-content:center;
 background:rgba(15,35,20,.75);border:1px solid #1d3824;color:#9fd7a8;transition:border-color .15s,box-shadow .15s}
#mt-sorter .mts-tab:hover{border-color:#2f7a3e}
#mt-sorter .mts-tab.on{border-color:#43d465;box-shadow:0 0 9px rgba(67,212,101,.35),inset 0 0 8px rgba(67,212,101,.15);background:rgba(25,70,35,.8)}
#mt-sorter .mts-tab.empty{opacity:.45}
#mt-sorter .mts-tab img{width:22px;height:22px;object-fit:contain;image-rendering:pixelated}
#mt-sorter .mts-tab svg{width:17px;height:17px}
#mt-sorter .mts-tab i{position:absolute;right:1px;bottom:0;font-style:normal;font-size:9px;font-weight:700;color:#fff;text-shadow:0 0 2px #000,0 0 2px #000}
#mt-sorter .mts-sec{margin:0 10px 6px;font-size:10px;letter-spacing:1px;text-transform:uppercase;color:#6fae7a;display:flex;align-items:center;gap:6px;white-space:nowrap}
#mt-sorter .mts-sec span{overflow:hidden;text-overflow:ellipsis}
#mt-sorter .mts-sec::after{content:"";flex:1;min-width:10px;height:1px;background:linear-gradient(90deg,#24452c,transparent)}
#mt-sorter .mts-grid{display:grid;grid-template-columns:repeat(6,36px);gap:4px;padding:0 10px 8px;max-height:206px;overflow-y:auto;justify-content:start}
#mt-sorter .mts-cell{position:relative;width:36px;height:36px;box-sizing:border-box;border-radius:7px;cursor:pointer;
 background:rgba(12,26,16,.9);border:1px solid var(--rc,#2a4a31);box-shadow:inset 0 0 8px color-mix(in srgb,var(--rc,#2a4a31) 35%,transparent)}
#mt-sorter .mts-cell:hover{filter:brightness(1.25);box-shadow:0 0 8px var(--rc,#43d465)}
#mt-sorter .mts-cell img{position:absolute;inset:2px;width:30px;height:30px;object-fit:contain;image-rendering:pixelated;pointer-events:none}
#mt-sorter .mts-cell small{position:absolute;right:2px;bottom:0;font-size:10px;font-weight:700;color:#fff;text-shadow:0 0 2px #000,0 0 2px #000,0 0 2px #000;pointer-events:none}
#mt-sorter .mts-none{padding:6px 10px 10px;color:#7fa588;font-size:11px;text-align:center}
#mt-sorter .mts-search{position:relative;margin:0 10px 10px}
#mt-sorter .mts-search svg{position:absolute;left:8px;top:50%;width:13px;height:13px;transform:translateY(-50%);color:#6fae7a;pointer-events:none}
#mt-sorter .mts-search input{width:100%;box-sizing:border-box;padding:5px 8px 5px 27px;border-radius:8px;outline:none;color:#d9f2dc;
 background:rgba(8,18,11,.9);border:1px solid #24452c;font:12px "Segoe UI",Tahoma,Arial,sans-serif}
#mt-sorter .mts-search input:focus{border-color:#43d465;box-shadow:0 0 0 2px rgba(67,212,101,.18)}
#mt-sorter .mts-grid::-webkit-scrollbar{width:6px}
#mt-sorter .mts-grid::-webkit-scrollbar-thumb{background:#24452c;border-radius:3px}
`;
        document.head.appendChild(st);
    }

    function itemTipHtml(it) {
        let html = '';
        try { if (typeof window.itemTip === 'function') html = window.itemTip(it); } catch (e) { /* nic */ }
        return html || '<b>' + esc(it.name) + '</b>';
    }
    function setTip(cell, it) {
        const html = itemTipHtml(it);
        const rarity = stats(it).rarity || 'common';
        const tipCls = { common: 't_norm', unique: 't_uni', heroic: 't_her', upgraded: 't_upg', legendary: 't_leg', artefact: 'artefact' }[rarity] || 't_norm';
        try {
            if (window.$ && window.$.fn && typeof window.$.fn.tip === 'function') window.$(cell).tip(html);
            else cell.setAttribute('tip', html);
        } catch (e) { cell.setAttribute('tip', html); }
        cell.setAttribute('data-type', 't_item');
        cell.setAttribute('ctip', 'tip-wrapper normal-tip t_item ' + tipCls);
    }

    // Podwójne kliknięcie = to samo co podwójne kliknięcie w torbie (użycie przedmiotu; gra sama blokuje to przy otwartym sklepie, handlu itp.).
    // Prawy przycisk = menu przedmiotu z gry (o ile gra ma dla niego jakieś opcje).
    function useBagItem(it, e) {
        const el = document.getElementById('item' + it.id);
        if (!el) return;
        el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: window, clientX: e.clientX, clientY: e.clientY }));
    }
    function bagItemMenu(it, e) {
        const el = document.getElementById('item' + it.id);
        if (!el || typeof window.itemMenu !== 'function') return;
        try { window.itemMenu('item', el, e); } catch (err) { /* nic */ }
    }

    let lastSig = '';
    function renderSorter(force) {
        if (!sorter || sorter.style.display !== 'block') return;
        const q = sorter.querySelector('.mts-search input').value.trim().toLowerCase();
        const f = FILTERS.find(x => x.k === cfg.sorter.tab) || FILTERS[1];
        const counts = FILTERS.map(x => sorterGroups(x, '').reduce((n, gr) => n + gr.items.length, 0));
        const groups = sorterGroups(f, q);
        const sig = f.k + '|' + q + '|' + counts.join(',') + '|' + groups.map(gr => gr.items.map(i => i.id + ':' + (stats(i).amount || '')).join('.')).join('/');
        if (!force && sig === lastSig) return;
        lastSig = sig;

        sorter.querySelectorAll('.mts-tab').forEach((t, i) => {
            t.classList.toggle('on', FILTERS[i].k === f.k);
            t.classList.toggle('empty', !counts[i]);
            t.querySelector('i').textContent = counts[i] || '';
        });
        sorter.querySelector('.mts-sec span').textContent = f.label;
        const grid = sorter.querySelector('.mts-grid');
        grid.textContent = '';
        groups.forEach(gr => {
            const it = gr.first;
            const s = stats(it);
            const cell = document.createElement('div');
            cell.className = 'mts-cell';
            cell.style.setProperty('--rc', RARITY_COLOR[s.rarity] || RARITY_COLOR.common);
            const img = document.createElement('img');
            img.src = IMG + it.icon;
            img.alt = '';
            img.draggable = false;
            cell.appendChild(img);
            if (gr.hasAmount || gr.items.length > 1) {
                const sm = document.createElement('small');
                sm.textContent = gr.amount;
                cell.appendChild(sm);
            }
            setTip(cell, it);
            cell.addEventListener('dblclick', e => useBagItem(it, e));
            cell.addEventListener('contextmenu', e => { e.preventDefault(); bagItemMenu(it, e); });
            grid.appendChild(cell);
        });
        const none = sorter.querySelector('.mts-none');
        none.style.display = groups.length ? 'none' : 'block';
        none.textContent = q ? 'Nic nie pasuje do wyszukiwania.' : 'Brak takich przedmiotów w torbach.';
    }

    function buildSorter() {
        sorterCss();
        sorter = document.createElement('div');
        sorter.id = 'mt-sorter';
        sorter.style.left = cfg.sorter.x + 'px';
        sorter.style.top = cfg.sorter.y + 'px';
        const tabs = FILTERS.map(f => '<div class="mts-tab" title="' + esc(f.name) + '">' +
            (f.svg || '<img src="' + IMG + f.icon + '" alt="">') + '<i></i></div>').join('');
        sorter.innerHTML =
            '<div class="mts-in">' +
            '<div class="mts-head"><span class="mts-logo"><svg viewBox="0 0 24 24"><defs><linearGradient id="mtsG" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0" stop-color="#d8ffb0"/><stop offset="1" stop-color="#22c34a"/></linearGradient></defs>' +
            '<path fill="url(#mtsG)" d="M3 4h7v7H3zm11 0h7v7h-7zM3 13h7v7H3zm11 0h7v7h-7z"/></svg></span>' +
            '<b>Sortownik</b><span class="mts-x" title="Zamknij">✕</span></div>' +
            '<div class="mts-tabs">' + tabs + '</div>' +
            '<div class="mts-sec"><span></span></div>' +
            '<div class="mts-grid"></div><div class="mts-none"></div>' +
            '<div class="mts-search"><svg viewBox="0 0 24 24"><path fill="currentColor" d="M10 3a7 7 0 0 1 5.6 11.2l5 5-1.4 1.4-5-5A7 7 0 1 1 10 3zm0 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"/></svg>' +
            '<input type="text" placeholder="Szukaj…"></div></div>';
        document.body.appendChild(sorter);
        scaleWin(sorter);

        sorter.querySelectorAll('.mts-tab').forEach((t, i) => t.addEventListener('click', () => {
            cfg.sorter.tab = FILTERS[i].k; save(); renderSorter(true);
        }));
        const input = sorter.querySelector('.mts-search input');
        input.addEventListener('input', () => renderSorter(true));
        input.addEventListener('keydown', e => {
            e.stopPropagation();
            if (e.key === 'Escape') { input.value = ''; input.blur(); renderSorter(true); }
        });
        input.addEventListener('keyup', e => e.stopPropagation());
        input.addEventListener('keypress', e => e.stopPropagation());
        sorter.querySelector('.mts-x').addEventListener('click', () => setSorterOpen(false));
        draggable(sorter, sorter.querySelector('.mts-head'), () => {
            cfg.sorter.x = sorter.offsetLeft; cfg.sorter.y = sorter.offsetTop; save();
        });
        // odświeżanie, gdy gra przyśle zmienione przedmioty (użycie, łup, sklep) – zbiorczo, raz na klatkę
        let queued = false;
        hjEvents().on('item', () => {
            if (queued) return;
            queued = true;
            requestAnimationFrame(() => { queued = false; renderSorter(false); });
        });
        setInterval(() => renderSorter(false), 5000); // zapasowo
    }

    function setSorterOpen(open) {
        if (!sorter) buildSorter();
        cfg.sorter.open = open;
        save();
        sorter.style.display = open ? 'block' : 'none';
        if (open) {
            const maxX = Math.max(0, window.innerWidth - 120), maxY = Math.max(0, window.innerHeight - 60);
            if (sorter.offsetLeft > maxX) sorter.style.left = maxX + 'px';
            if (sorter.offsetTop > maxY) sorter.style.top = maxY + 'px';
            renderSorter(true);
        }
    }

    // ---------- skrót ----------
    function keyName(code) {
        if (!code) return '?';
        if (/^Key[A-Z]$/.test(code)) return code.slice(3);
        if (/^Digit\d$/.test(code)) return code.slice(5);
        if (/^Numpad\d$/.test(code)) return 'Num' + code.slice(6);
        const names = { Space: 'Spacja', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
            Semicolon: ';', Quote: "'", Backslash: '\\', Comma: ',', Period: '.', Slash: '/', Tab: 'Tab', Enter: 'Enter' };
        return names[code] || code;
    }
    function hotkeyLabel(hk) {
        if (!hk) return 'brak';
        return (hk.ctrl ? 'Ctrl+' : '') + (hk.alt ? 'Alt+' : '') + (hk.shift ? 'Shift+' : '') + keyName(hk.code);
    }
    function hotkeyMatches(e, which) {
        const hk = which === undefined ? cfg.hotkey : which;
        return !!hk && e.code === hk.code && !!e.ctrlKey === !!hk.ctrl && !!e.altKey === !!hk.alt && !!e.shiftKey === !!hk.shift;
    }
    // Ctrl/Alt (+ ewentualnie Shift) albo klawisz F1–F12 – samo Shift+litera to zwykłe pisanie wielką literą.
    function hotkeyCanClose(hk) {
        return !!hk && (!!hk.ctrl || !!hk.alt || /^F([1-9]|1[0-2])$/.test(hk.code));
    }
    function isTyping(el) {
        if (!el) return false;
        const tag = (el.tagName || '').toLowerCase();
        return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
    }

    // ---------- opcje w menu przedmiotu ----------
    let mtUi = null;
    window.MenedzerToreb = {
        getCfg: () => cfg,
        setCfg(k, v) { cfg[k] = v; save(); if (k === 'scale') scaleAll(); if (mtUi) mtUi.sync(); },
        openWindow: () => { if (mtUi) mtUi.setOpen(true); },
        openSorter: () => setSorterOpen(true),
        hotkeyLabel: hk => hotkeyLabel(hk),
        sort: scope => sortBags(scope),
        mergeAll: () => mergeStacks(),
        mergeName: id => {
            const it = window.g.item[id];
            if (it) mergeStacks(x => x.name === it.name);
        },
        cleanExpired: () => askDestroy(isExpired, 'Przeterminowane przedmioty'),
        destroyName: id => {
            const it = window.g.item[id];
            if (it) askDestroy(x => x.name === it.name, 'Wszystkie: ' + it.name);
        }
    };

    function itemFromEvent(e) {
        const el = e && (e.currentTarget && e.currentTarget.nodeType === 1 ? e.currentTarget : e.target);
        const itemEl = el && el.closest ? el.closest('.item') : null;
        if (!itemEl || !itemEl.id || itemEl.id.indexOf('item') !== 0) return null;
        const it = window.g && window.g.item && window.g.item[itemEl.id.slice(4)];
        return it && it.loc === 'g' ? it : null;
    }

    function menuFor(it) {
        if (+it.cl === 24) {
            const out = [];
            const bagIdx = +it.st - 20; // założona torba: st 20, 21, 22
            if (bagIdx >= 0 && bagIdx <= 2) out.push(['Sortuj tę torbę', 'window.MenedzerToreb.sort(' + bagIdx + ')']);
            return out.concat([
                ['Sortuj torby', 'window.MenedzerToreb.sort()'],
                ['Złącz przedmioty', 'window.MenedzerToreb.mergeAll()'],
                ['Usuń przeterminowane', 'window.MenedzerToreb.cleanExpired()']
            ]);
        }
        const out = [];
        if (stats(it).cansplit === '1') out.push(['Złącz przedmiot', 'window.MenedzerToreb.mergeName(' + it.id + ')']);
        if (+it.st === 0) out.push(['Zniszcz wszystkie takie', 'window.MenedzerToreb.destroyName(' + it.id + ')']);
        return out;
    }

    function hookMenu() {
        const orig = window.showMenu;
        if (typeof orig !== 'function' || orig.__mt) return;
        const wrapped = function (e, menu) {
            try {
                const it = itemFromEvent(e);
                if (it && Array.isArray(menu)) {
                    menuFor(it).forEach(m => { if (!menu.some(x => x && x[0] === m[0])) menu.push(m); });
                }
            } catch (err) { /* nic */ }
            return orig.apply(this, arguments);
        };
        wrapped.__mt = true;
        window.showMenu = wrapped;
    }

    // ---------- start ----------
    const timer = setInterval(() => {
        const g = window.g;
        if (g && g.init > 4 && g.item && typeof window._g === 'function') {
            clearInterval(timer);
            ui();
            hookMenu();
            if (cfg.sorter.open) setSorterOpen(true);
        }
    }, 500);
})();
