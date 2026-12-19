// ==UserScript==
// @name         Podgląd EQ (SI)
// @author       Haju
// @version      1.2.1
// @description  Dodaje opcję "Pokaż EQ" w menu innego gracza (mapa i walka) i otwiera okienko z jego ekwipunkiem. Zastępuje też „Pokaż ekwipunek” z innych dodatków (np. lista graczy, minimapa).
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

    const LABEL = 'Pokaż EQ';
    const CDN = 'https://mec.garmory-cdn.cloud/';
    // Układ siatki 3 x 4 (numery slotów "st"); null = puste pole.
    const LAYOUT = [10, 1, null, 2, 3, 4, 5, 6, 7, 9, 8, null];
    // Sloty pomijane przy sumowaniu statystyk.
    const SKIP_IN_SUM = [9, 10];
    const RARITY_COLOR = {
        common: '#6f8a75',
        unique: '#f3d34a',
        heroic: '#4f8dff',
        upgraded: '#ff59af',
        legendary: '#ff7a3d',
        artefact: '#e84646'
    };
    const PROF_NAME = { w: 'Wojownik', p: 'Paladyn', b: 'Tancerz ostrzy', h: 'Łowca', t: 'Tropiciel', m: 'Mag' };
    const RARITY_TIP = {
        common: 't_norm',
        unique: 't_uni',
        heroic: 't_her',
        upgraded: 't_upg',
        legendary: 't_leg',
        artefact: 'artefact'
    };

    let zTop = 500;
    const POS_KEY = 'podglad_eq_pozycja';

    // ---------- zapamiętana pozycja okna ----------
    function loadPos() {
        try {
            const p = JSON.parse(localStorage.getItem(POS_KEY) || 'null');
            if (p && isFinite(p.x) && isFinite(p.y)) return p;
        } catch (e) { /* nic */ }
        return { x: 120, y: 120 };
    }
    function savePos(win) {
        try { localStorage.setItem(POS_KEY, JSON.stringify({ x: win.offsetLeft, y: win.offsetTop })); } catch (e) { /* nic */ }
    }
    // Pilnuje, żeby okno nie wylądowało poza ekranem (np. po zmianie rozmiaru okna przeglądarki).
    function clampPos(p) {
        const maxX = Math.max(0, window.innerWidth - 180);
        const maxY = Math.max(0, window.innerHeight - 40);
        return { x: Math.min(Math.max(0, p.x), maxX), y: Math.min(Math.max(0, p.y), maxY) };
    }

    // ---------- pomocnicze ----------
    function parseStat(str) {
        const out = {};
        String(str || '').split(';').forEach(part => {
            if (!part) return;
            const i = part.indexOf('=');
            if (i === -1) out[part] = '';
            else out[part.slice(0, i)] = part.slice(i + 1);
        });
        return out;
    }

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
    }

    function lang() {
        try { return typeof window._l === 'function' ? window._l() : 'pl'; } catch (e) { return 'pl'; }
    }

    function worldName() {
        try {
            if (window.g && window.g.worldConfig && window.g.worldConfig.getWorldName) {
                return window.g.worldConfig.getWorldName();
            }
        } catch (e) { /* nic */ }
        return location.hostname.split('.')[0];
    }

    function iconUrl(icon) {
        icon = icon || '';
        if (/^https?:/.test(icon)) return icon;
        const base = (window.CFG && window.CFG.ipath) || '';
        return base + icon;
    }

    function itemTipHtml(item) {
        let html = '';
        try {
            if (typeof window.itemTip === 'function') html = window.itemTip(item);
        } catch (e) { /* nic */ }
        if (!html) return '<b>' + esc(item.name) + '</b>';
        return addTipIcon(html, item);
    }

    // Wstawia ikonkę przedmiotu w puste miejsce w nagłówku dymku.
    function addTipIcon(html, item) {
        if (!item.icon) return html;
        // przy dodatku „Ramki NI na SI" ikonę w dymku (z ramką NI) wstawia tamten dodatek
        if (document.getElementById('sxni-tip-style')) return html;
        const ico = '<div class="peq-tip-ico" style="position:absolute;left:6px;top:50%;transform:translateY(-50%);' +
            'width:32px;height:32px;background:url(&quot;' + esc(iconUrl(item.icon)) + '&quot;) center/contain no-repeat"></div>';
        const re = /<div class="item-head"([^>]*)>/;
        if (!re.test(html)) return html;
        return html.replace(re, (m, rest) => {
            const pos = /style=/.test(rest) ? m : '<div class="item-head" style="position:relative"' + rest + '>';
            return pos + ico;
        });
    }

    // ---------- pobieranie EQ ----------
    async function fetchEq(id) {
        const url = CDN + lang() + '/' + worldName() + '/' + (id % 128) + '/' + id + '.json';
        try {
            const res = await fetch(url);
            if (!res.ok) return null;
            const data = await res.json();
            return Object.values(data || {}).map(it => Object.assign({}, it, { _st: parseStat(it.stat) }));
        } catch (e) {
            return null;
        }
    }

    function sumStat(items, key) {
        return items
            .filter(it => it && SKIP_IN_SUM.indexOf(+it.st) === -1)
            .reduce((acc, it) => acc + (parseFloat(it._st[key]) || 0), 0);
    }

    // ---------- okno ----------
    function injectCss() {
        if (document.getElementById('peq-css')) return;
        const css = `
#tip{z-index:2147483000!important} /* dymek przedmiotu gry zawsze nad oknem EQ */
.peq-win{position:fixed;width:178px;padding:1px;border-radius:14px;user-select:none;color:#d9f2dc;
 font:12px/1.3 "Segoe UI",Tahoma,Arial,sans-serif;
 background:linear-gradient(135deg,#2f7a3e,#0e2a16 35%,#43d465 50%,#0e2a16 65%,#2f7a3e) 0 0/300% 300%;
 animation:peqBorder 9s linear infinite;box-shadow:0 10px 30px rgba(0,0,0,.65),0 0 22px rgba(40,200,90,.18)}
@keyframes peqBorder{0%{background-position:0% 50%}100%{background-position:300% 50%}}
.peq-in{border-radius:13px;overflow:hidden;
 background:radial-gradient(120% 60% at 50% 0%,rgba(60,200,100,.16),transparent 60%),linear-gradient(170deg,#0f1c13 0%,#0a120c 70%,#080d09 100%)}
.peq-head{display:flex;align-items:flex-start;gap:6px;padding:8px 9px 6px;cursor:move}
.peq-who{flex:1;min-width:0}
.peq-head b{display:block;font-size:13px;color:#e9ffe9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 0 8px rgba(80,255,120,.3)}
.peq-tags{display:flex;gap:4px;margin-top:3px}
.peq-tag{padding:1px 6px;border-radius:999px;font-size:10px;font-weight:700;border:1px solid #2f7a3e;background:rgba(20,60,30,.7);color:#9dff9f;white-space:nowrap}
.peq-tag.lvl{background:linear-gradient(90deg,#1f8f3c,#2fbf55);color:#05210b;border-color:#7dff8f}
.peq-x{cursor:pointer;color:#7fbf8a;font-size:14px;line-height:1;padding:2px}
.peq-x:hover{color:#fff}
.peq-grid{display:grid;grid-template-columns:repeat(3,42px);gap:6px;justify-content:center;padding:4px 9px 8px}
.peq-slot{--rc:#2a4a32;width:42px;height:42px;box-sizing:border-box;border-radius:9px;position:relative;
 border:1px solid color-mix(in srgb,var(--rc) 70%,transparent);
 background:radial-gradient(circle at 50% 40%,color-mix(in srgb,var(--rc) 22%,transparent),rgba(8,16,10,.9) 72%);
 box-shadow:inset 0 0 8px color-mix(in srgb,var(--rc) 25%,transparent);transition:transform .15s,box-shadow .15s}
.peq-slot.peq-has:hover{transform:translateY(-2px);box-shadow:inset 0 0 8px color-mix(in srgb,var(--rc) 35%,transparent),0 0 12px color-mix(in srgb,var(--rc) 55%,transparent)}
.peq-slot.peq-free{border:1px dashed #24452c;background:rgba(10,22,14,.45);box-shadow:none}
.peq-slot.peq-empty{visibility:hidden}
.peq-slot .peq-ico{position:absolute;inset:4px;width:calc(100% - 8px);height:calc(100% - 8px);object-fit:contain;pointer-events:none;
 filter:drop-shadow(0 2px 2px rgba(0,0,0,.6))}
.peq-slot small{position:absolute;right:3px;bottom:1px;font-size:10px;font-weight:700;color:#fff;text-shadow:0 0 3px #000,0 0 2px #000}
.peq-stats{padding:0 9px 9px;display:flex;flex-direction:column;gap:5px}
.peq-row{display:flex;gap:5px}
.peq-chip{flex:1;display:flex;align-items:center;justify-content:center;gap:4px;padding:3px 4px;border-radius:8px;
 border:1px solid #1d3824;background:rgba(15,35,20,.65);font-weight:700;font-size:11px;white-space:nowrap}
.peq-chip svg{width:12px;height:12px;flex:none}
.peq-chip.sa{color:#b9ffb5}.peq-chip.ac{color:#d8e6dc}
.peq-chip.r{padding:2px 2px;font-size:11px}
.peq-chip.r i{width:7px;height:7px;border-radius:50%;flex:none;box-shadow:0 0 5px currentColor;background:currentColor}
.peq-chip.fire{color:#ff8a5c}.peq-chip.light{color:#ffe14d}.peq-chip.frost{color:#7fd3ff}.peq-chip.poison{color:#8fdc5a}
.peq-msg{display:flex;align-items:center;justify-content:center;gap:8px;padding:16px 8px 18px;color:#9fc3a5}
.peq-spin{width:16px;height:16px;border-radius:50%;border:2px solid #24452c;border-top-color:#43d465;animation:peqSpin .8s linear infinite}
@keyframes peqSpin{to{transform:rotate(360deg)}}
`;
        const st = document.createElement('style');
        st.id = 'peq-css';
        st.textContent = css;
        document.head.appendChild(st);
    }

    function makeDraggable(win, handle) {
        let sx = 0, sy = 0, ox = 0, oy = 0, drag = false;
        handle.addEventListener('mousedown', e => {
            if (e.target.classList.contains('peq-x')) return;
            drag = true;
            sx = e.clientX; sy = e.clientY;
            ox = win.offsetLeft; oy = win.offsetTop;
            win.style.zIndex = ++zTop;
            e.preventDefault();
        });
        document.addEventListener('mousemove', e => {
            if (!drag) return;
            win.style.left = (ox + e.clientX - sx) + 'px';
            win.style.top = (oy + e.clientY - sy) + 'px';
        });
        document.addEventListener('mouseup', () => {
            if (!drag) return;
            drag = false;
            savePos(win);
        });
    }

    function renderSlots(grid, items) {
        grid.innerHTML = '';
        LAYOUT.forEach(st => {
            const cell = document.createElement('div');
            cell.className = 'peq-slot';
            const item = st === null ? null : items.find(it => +it.st === st);
            if (st === null) cell.classList.add('peq-empty');
            else if (!item) cell.classList.add('peq-free');
            if (item) {
                const rarity = item._st.rarity || 'common';
                cell.classList.add('peq-has');
                cell.style.setProperty('--rc', RARITY_COLOR[rarity] || RARITY_COLOR.common);
                // obrazek <img>: z niego dodatek „Ramki NI na SI" bierze ikonę do dymku
                const ico = document.createElement('img');
                ico.className = 'peq-ico';
                ico.src = iconUrl(item.icon);
                ico.alt = '';
                ico.draggable = false;
                cell.appendChild(ico);
                if (item._st.amount) {
                    const sm = document.createElement('small');
                    sm.textContent = item._st.amount;
                    cell.appendChild(sm);
                }
                // Dymek z opisem przedmiotu w stylu gry (tak jak przedmioty w torbie na SI).
                const html = itemTipHtml(item);
                const cls = 't_item ' + (RARITY_TIP[rarity] || 't_norm');
                try {
                    if (window.$ && window.$.fn && typeof window.$.fn.tip === 'function') window.$(cell).tip(html);
                    else cell.setAttribute('tip', html);
                } catch (e) { cell.setAttribute('tip', html); }
                cell.setAttribute('data-type', 't_item');
                cell.setAttribute('ctip', 'tip-wrapper normal-tip ' + cls);
            }
            grid.appendChild(cell);
        });
    }

    async function openWindow(p) {
        injectCss();
        const id = +p.id;
        const old = document.getElementById('peq-' + id);
        if (old) old.remove();

        const win = document.createElement('div');
        win.className = 'peq-win';
        win.id = 'peq-' + id;
        // Nowe okno zawsze w miejscu, gdzie ostatnio było przesunięte lub zamknięte.
        const pos = clampPos(loadPos());
        win.style.left = pos.x + 'px';
        win.style.top = pos.y + 'px';
        win.style.zIndex = ++zTop;

        const title = esc(p.nick) + ' (' + esc(p.lvl) + esc(p.prof) + ')';
        win.innerHTML =
            '<div class="peq-in"><div class="peq-head"><div class="peq-who"><b title="' + title + '">' + esc(p.nick) + '</b>' +
            '<div class="peq-tags"><span class="peq-tag lvl">' + esc(p.lvl) + ' lvl</span><span class="peq-tag">' + esc(PROF_NAME[p.prof] || p.prof || '') + '</span></div></div>' +
            '<span class="peq-x" title="Zamknij">✕</span></div>' +
            '<div class="peq-msg"><span class="peq-spin"></span>Wczytywanie…</div></div>';
        document.body.appendChild(win);

        win.querySelector('.peq-x').addEventListener('click', () => {
            savePos(win);
            win.remove();
        });
        win.addEventListener('mousedown', () => { win.style.zIndex = ++zTop; });
        makeDraggable(win, win.querySelector('.peq-head'));

        const items = await fetchEq(id);
        if (!win.isConnected) return;
        const msg = win.querySelector('.peq-msg');

        if (!items || !items.length) {
            msg.textContent = 'Brak danych o ekwipunku.';
            return;
        }
        msg.remove();

        const inner = win.querySelector('.peq-in');
        const grid = document.createElement('div');
        grid.className = 'peq-grid';
        inner.appendChild(grid);
        renderSlots(grid, items);

        const res = document.createElement('div');
        res.className = 'peq-stats';
        const sa = (sumStat(items, 'sa') / 100).toFixed(2);
        const ICO_SA = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M13 2L4 14h6l-1 8 9-12h-6z"/></svg>';
        const ICO_AC = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2l8 3v6c0 5-3.4 9.4-8 11-4.6-1.6-8-6-8-11V5z"/></svg>';
        const r = (cls, name, key) => '<span class="peq-chip r ' + cls + '" title="Odporność na ' + name + '"><i></i>' + sumStat(items, key) + '</span>';
        res.innerHTML =
            '<div class="peq-row"><span class="peq-chip sa" title="Szybkość ataku">' + ICO_SA + 'SA ' + sa + '</span>' +
            '<span class="peq-chip ac" title="Pancerz">' + ICO_AC + sumStat(items, 'ac') + '</span></div>' +
            '<div class="peq-row">' + r('fire', 'ogień', 'resfire') + r('light', 'błyskawice', 'reslight') +
            r('frost', 'zimno', 'resfrost') + r('poison', 'truciznę', 'act') + '</div>';
        inner.appendChild(res);
    }

    // ---------- publiczne wejście dla przycisków menu ----------
    window.PodgladEQ = {
        // dla innych dodatków (np. menu gracza na czacie): { id, nick, lvl, prof }
        open(p) { if (p && p.id) openWindow(p); },
        fromOther(id) {
            const o = window.g && window.g.other && window.g.other[id];
            if (o) openWindow({ id: o.id, nick: o.nick, lvl: o.lvl, prof: o.prof });
        },
        fromBattle(idx) {
            const f = window.g && window.g.battle && window.g.battle.f && window.g.battle.f[idx];
            if (f && !f.npc) openWindow({ id: f.id, nick: f.name, lvl: f.lvl, prof: f.prof });
        }
    };

    // ---------- doklejenie opcji do menu gry ----------
    function findTarget(e) {
        if (!e) return null;
        const el = e.currentTarget && e.currentTarget.nodeType === 1 ? e.currentTarget : e.target;
        if (!el || !el.closest) return null;
        return el.closest('.other, .troop');
    }

    // Inne dodatki (np. lista graczy z Gargonem) mają własną opcję „Pokaż ekwipunek”.
    // Podmieniamy ją na nasze okno – szukamy gracza po nicku z wiersza listy.
    const FOREIGN_EQ = /^poka[żz] (ekwipunek|eq)$/i;
    function nickFromEvent(e) {
        const el = e && (e.currentTarget && e.currentTarget.nodeType === 1 ? e.currentTarget : e.target);
        if (!el || !el.closest) return '';
        // lista graczy (Gargonem)
        const row = el.closest('.gargonem-otherlist-other');
        if (row) {
            const left = row.querySelector('.gargonem-otherlist-left');
            return left ? (left.textContent || '').trim() : '';
        }
        // minimapa i inne elementy z dymkiem – nick jest w <b>…</b> dymka
        const tipEl = el.closest('[tip]');
        const m = tipEl && /<b>([^<]+)<\/b>/i.exec(tipEl.getAttribute('tip') || '');
        if (m) {
            const ta = document.createElement('textarea'); // zamiana &amp; itp. na znaki
            ta.innerHTML = m[1];
            return ta.value.trim();
        }
        return (el.textContent || '').trim();
    }
    function otherIdByNick(nick) {
        const o = window.g && window.g.other;
        if (!nick || !o) return 0;
        for (const id in o) if (o[id] && o[id].nick === nick) return +id;
        return 0;
    }
    function replaceForeignEq(e, menu) {
        const i = menu.findIndex(m => m && m[0] !== LABEL && FOREIGN_EQ.test(String(m[0]).trim()));
        if (i < 0) return;
        const t = findTarget(e);
        let id = t && t.classList.contains('other') ? parseInt((t.id || '').replace('other', ''), 10) : 0;
        if (!id) id = otherIdByNick(nickFromEvent(e));
        if (!id || !window.g.other[id]) return; // gracza nie ma na mapie – zostawiamy opcję tamtego dodatku
        if (menu.some(m => m && m[0] === LABEL)) menu.splice(i, 1);
        else menu[i] = [LABEL, 'window.PodgladEQ.fromOther(' + id + ')'];
    }

    function hookMenu() {
        const orig = window.showMenu;
        if (typeof orig !== 'function' || orig.__peq) return false;

        const wrapped = function (e, menu) {
            try {
                const t = findTarget(e);
                if (Array.isArray(menu)) replaceForeignEq(e, menu);
                if (t && Array.isArray(menu) && !menu.some(m => m && m[0] === LABEL)) {
                    const domId = t.id || '';
                    if (t.classList.contains('other')) {
                        const id = parseInt(domId.replace('other', ''), 10);
                        if (id && window.g.other && window.g.other[id]) {
                            menu.push([LABEL, 'window.PodgladEQ.fromOther(' + id + ')']);
                        }
                    } else if (t.classList.contains('troop')) {
                        const idx = parseInt(domId.replace('troop', ''), 10);
                        const f = window.g.battle && window.g.battle.f && window.g.battle.f[idx];
                        if (f && !f.npc && menu.length) {
                            menu.push([LABEL, 'window.PodgladEQ.fromBattle(' + idx + ')']);
                        }
                    }
                }
            } catch (err) { /* nic – menu gry ma działać jak zwykle */ }
            return orig.apply(this, arguments);
        };
        wrapped.__peq = true;
        window.showMenu = wrapped;
        return true;
    }

    // Czekamy, aż gra się wczyta.
    const timer = setInterval(() => {
        if (window.g && window.g.init > 4 && typeof window.showMenu === 'function') {
            if (hookMenu()) clearInterval(timer);
        }
    }, 500);
})();
