// ==UserScript==
// @name         Menedżer dodatków Haju (SI)
// @author       Haju
// @version      1.4.0
// @description  Menedżer dodatków do Margonem by Haju
// @match        https://*.margonem.pl/*
// @exclude      https://commons.margonem.pl/*
// @exclude      https://www.margonem.pl/*
// @exclude      https://forum.margonem.pl/*
// @exclude      https://addons2.margonem.pl/*
// @homepageURL  https://github.com/Haju1337/Margonem-Dodatki-Haju
// @updateURL    https://raw.githubusercontent.com/Haju1337/Margonem-Dodatki-Haju/main/Menedzer_Dodatkow_Haju_SI.user.js
// @downloadURL  https://raw.githubusercontent.com/Haju1337/Margonem-Dodatki-Haju/main/Menedzer_Dodatkow_Haju_SI.user.js
// @run-at       document-idle
// @noframes
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    // ===================== Dodatki =====================
    const ADDONS = [
        {
            id: 'podglad_eq',
            name: 'Podgląd EQ',
            desc: 'Opcja „Pokaż EQ” w menu gracza (mapa i walka): okienko z ekwipunkiem, dymkami przedmiotów i sumą statystyk. Zastępuje też „Pokaż ekwipunek” z innych dodatków (np. lista graczy, minimapa).',
            start: function () {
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
            }
        },
        {
            id: 'szukaj_profilu',
            name: 'Szukaj profilu',
            desc: 'Opcja „Wyszukaj profil” w menu gracza – otwiera jego profil na stronie Margonem.',
            start: function () {
            (function () {
                'use strict';

                const LABEL = 'Wyszukaj profil';

                function domain() {
                    try { return typeof window._l === 'function' && window._l() === 'en' ? 'com' : 'pl'; } catch (e) { return 'pl'; }
                }
                function worldName() {
                    try {
                        if (window.g && window.g.worldConfig && window.g.worldConfig.getWorldName) {
                            return window.g.worldConfig.getWorldName();
                        }
                    } catch (e) { /* nic */ }
                    return location.hostname.split('.')[0];
                }

                function openProfile(p) {
                    if (!p) return;
                    let url;
                    if (p.account) {
                        url = 'https://www.margonem.' + domain() + '/profile/view,' + p.account + '#char_' + p.id + ',' + worldName();
                    } else {
                        // Brak numeru konta – szukamy w Google.
                        url = 'https://www.google.com/search?q=' + encodeURIComponent(p.nick + ' ' + worldName() + ' profil margonem');
                    }
                    window.open(url, '_blank');
                }

                window.SzukajProfilu = {
                    // dla innych dodatków (np. menu gracza na czacie): { id, account, nick }
                    open(p) { openProfile(p); },
                    fromOther(id) {
                        const o = window.g && window.g.other && window.g.other[id];
                        if (o) openProfile({ id: o.id, account: o.account, nick: o.nick });
                    },
                    fromBattle(idx) {
                        const f = window.g && window.g.battle && window.g.battle.f && window.g.battle.f[idx];
                        if (!f || f.npc) return;
                        const o = window.g.other && window.g.other[f.id];
                        openProfile({ id: f.id, account: o ? o.account : f.account, nick: f.name });
                        try { if (typeof window.hideMenu === 'function') window.hideMenu(); } catch (e) { /* nic */ }
                    }
                };

                function findTarget(e) {
                    if (!e) return null;
                    const el = e.currentTarget && e.currentTarget.nodeType === 1 ? e.currentTarget : e.target;
                    if (!el || !el.closest) return null;
                    return el.closest('.other, .troop');
                }

                function hookMenu() {
                    const orig = window.showMenu;
                    if (typeof orig !== 'function' || orig.__szp) return false;

                    const wrapped = function (e, menu) {
                        try {
                            const t = findTarget(e);
                            if (t && Array.isArray(menu) && !menu.some(m => m && m[0] === LABEL)) {
                                const domId = t.id || '';
                                if (t.classList.contains('other')) {
                                    const id = parseInt(domId.replace('other', ''), 10);
                                    if (id && window.g.other && window.g.other[id]) {
                                        menu.push([LABEL, 'window.SzukajProfilu.fromOther(' + id + ')']);
                                    }
                                } else if (t.classList.contains('troop')) {
                                    const idx = parseInt(domId.replace('troop', ''), 10);
                                    const f = window.g.battle && window.g.battle.f && window.g.battle.f[idx];
                                    if (f && !f.npc && menu.length) {
                                        menu.push([LABEL, 'window.SzukajProfilu.fromBattle(' + idx + ')']);
                                    }
                                }
                            }
                        } catch (err) { /* nic – menu gry ma działać jak zwykle */ }
                        return orig.apply(this, arguments);
                    };
                    wrapped.__szp = true;
                    window.showMenu = wrapped;
                    return true;
                }

                const timer = setInterval(() => {
                    if (window.g && window.g.init > 4 && typeof window.showMenu === 'function') {
                        if (hookMenu()) clearInterval(timer);
                    }
                }, 500);
            })();
            }
        },
        {
            id: 'menu_z_daleka',
            name: 'Menu z daleka',
            desc: 'Menu innego gracza prawym przyciskiem bez podchodzenia: zaproszenie do drużyny, przyjaciele, wrogowie.',
            start: function () {
            (function () {
                'use strict';

                // Którym przyciskiem otwierać menu:
                //   'contextmenu' = prawy (PPM), 'auxclick' = środkowy (ŚPM), 'click' = lewy (LPM, tylko gdy gracz jest dalej niż 1 kratka)
                const PRZYCISK = 'contextmenu';

                function g() { return window.g; }

                function distance(o) {
                    const h = window.hero;
                    if (!h || !o) return 99;
                    return Math.max(Math.abs(h.x - o.x), Math.abs(h.y - o.y));
                }

                function req(q) {
                    try { window._g(q); } catch (e) { /* nic */ }
                }

                window.MenuZDaleka = {
                    invite(id) { req('party&a=inv&id=' + id); },
                    friend(id) {
                        const o = g().other[id];
                        if (o) req('friends&a=finvite&nick=' + String(o.nick).replace(/ /g, '_'));
                    },
                    enemy(id) {
                        const o = g().other[id];
                        if (o) req('friends&a=eadd&nick=' + String(o.nick).replace(/ /g, '_'));
                    }
                };

                function buildMenu(id) {
                    // Akcje jako tekst – tak jak robi to sama gra.
                    return [
                        ['Zaproś do drużyny', 'window.MenuZDaleka.invite(' + id + ')'],
                        ['Dodaj do przyjaciół', 'window.MenuZDaleka.friend(' + id + ')'],
                        ['Dodaj do wrogów', 'window.MenuZDaleka.enemy(' + id + ')']
                    ];
                }

                function onMouse(e) {
                    const el = e.target && e.target.closest ? e.target.closest('.other') : null;
                    if (!el) return;
                    if (PRZYCISK === 'auxclick' && e.button !== 1) return;

                    const id = parseInt((el.id || '').replace('other', ''), 10);
                    const o = g() && g().other && g().other[id];
                    if (!o) return;
                    if (PRZYCISK === 'click' && distance(o) <= 1) return; // obok gracza zostaje zwykłe menu gry

                    e.preventDefault();
                    e.stopPropagation();
                    // currentTarget musi wskazywać na gracza, żeby inne skrypty (Podgląd EQ, Szukaj profilu) dopisały swoje opcje.
                    const fake = {
                        type: e.type,
                        target: el,
                        currentTarget: el,
                        pageX: e.pageX,
                        pageY: e.pageY,
                        preventDefault() {},
                        stopPropagation() {}
                    };
                    try { window.showMenu(fake, buildMenu(id), true); } catch (err) { /* nic */ }
                }

                const timer = setInterval(() => {
                    if (window.g && window.g.init > 4 && typeof window.showMenu === 'function') {
                        clearInterval(timer);
                        document.addEventListener(PRZYCISK, onMouse, true);
                    }
                }, 500);
            })();
            }
        },
        {
            id: 'jedna_konfiguracja',
            name: 'Jedna konfiguracja',
            desc: 'Zapamiętuje ustawienia gry i nakłada je na każdą postać w tej przeglądarce (przycisk JK).',
            start: function () {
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

                const KEY = 'jedna_konfiguracja_v1';
                // Ustawienia gry, które przenosimy: numer ustawienia, a dla ustawień z listą wyboru także klucz.
                // Zapis: zwykłe pod numerem („7”), z kluczem pod „numer:klucz” („33:mode”).
                const IDS = [1, 6, 3, 5, 21, 2, 14, 9, 15, 18, 8, 7, 16, 11, 23, 24, 17, 26, 19, 13, 12, 4, 25, 27,
                    28, 29, 30, 40, '33:mode'];
                const WATCH_MS = 15000;   // zapasowe sprawdzanie zmian, gdyby podpięcie pod dane gry nie zadziałało
                const SEND_GAP_MS = 300;  // odstęp między zapytaniami do serwera
                const GRACE_MS = 6000;    // po "Zastosuj" przez tyle czasu nie nadpisujemy zapisu

                // ---------- zapis ----------
                function load() {
                    try {
                        const d = JSON.parse(localStorage.getItem(KEY) || '{}');
                        return {
                            active: d.active !== false,
                            options: d.options || {},
                            btn: d.btn || { x: 10, y: 200 }
                        };
                    } catch (e) {
                        return { active: true, options: {}, btn: { x: 10, y: 200 } };
                    }
                }
                function save() {
                    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* nic */ }
                }
                const state = load();

                // ---------- gra ----------
                const parts = id => { const [n, k] = String(id).split(':'); return { n: +n, k: k || null }; };
                function getSetting(id) {
                    const p = parts(id);
                    try { return p.k ? window.g.settingsStorage.getValue(p.n, p.k) : window.g.settingsStorage.getValue(p.n); } catch (e) { return undefined; }
                }
                // wysyłka zmiany tak jak robi to okno ustawień gry
                function sendSetting(id, v) {
                    const p = parts(id);
                    const ss = window.g && window.g.settingsStorage;
                    if (ss && typeof ss.sendRequest === 'function') { ss.sendRequest(p.n, p.k, p.k ? v : Number(v)); return; }
                    window._g('settings&action=update&id=' + p.n + (p.k ? '&key=' + p.k : '') + '&v=' + (p.k ? v : Number(v)));
                }
                function readAll() {
                    return IDS.reduce((o, id) => { const v = getSetting(id); if (v !== undefined && v !== null) o[id] = v; return o; }, {});
                }
                function same(a, b) {
                    if (typeof a === 'string' && isNaN(+a) || typeof b === 'string' && isNaN(+b)) return String(a) === String(b);
                    return Number(a) === Number(b);
                }
                function msg(t) {
                    try { if (typeof window.message === 'function') { window.message(t); return; } } catch (e) { /* nic */ }
                }

                let lastSeen = {};
                let graceUntil = 0;

                function snapshot(showMsg) {
                    // dopisujemy do zapisu (ustawienie, którego gra akurat nie podała, zostaje ze starego zapisu)
                    state.options = Object.assign({}, state.options || {}, readAll());
                    lastSeen = Object.assign({}, state.options);
                    save();
                    if (showMsg) msg('Zapisano ustawienia');
                }

                function apply(showMsg) {
                    const saved = state.options || {};
                    const todo = IDS.filter(id => {
                        if (!(id in saved) || saved[id] === undefined || saved[id] === null) return false;
                        const now = getSetting(id);
                        return now !== undefined && now !== null && !same(saved[id], now);
                    });
                    graceUntil = Date.now() + GRACE_MS + todo.length * SEND_GAP_MS;
                    todo.forEach((id, i) => {
                        setTimeout(() => {
                            try { sendSetting(id, saved[id]); } catch (e) { /* nic */ }
                        }, i * SEND_GAP_MS);
                    });
                    if (showMsg) msg(todo.length ? 'Zastosowano ustawienia (' + todo.length + ')' : 'Ustawienia są już takie same');
                }

                // Gdy gracz sam zmieni coś w ustawieniach gry, zapis aktualizuje się automatycznie.
                function watch() {
                    if (!state.active || Date.now() < graceUntil) {
                        lastSeen = readAll();
                        return;
                    }
                    const now = readAll();
                    const changed = IDS.some(id => now[id] !== undefined && !same(now[id], lastSeen[id]));
                    if (changed) snapshot(false);
                    lastSeen = now;
                }

                // ---------- okienko ----------
                function css() {
                    const st = document.createElement('style');
                    st.textContent = `
            #jk-btn{position:fixed;z-index:600;width:26px;height:26px;border-radius:50%;background:#2c2820;border:1px solid #6b5a3a;
             color:#e6dcc8;font:bold 11px Arial;display:flex;align-items:center;justify-content:center;cursor:pointer;user-select:none;
             box-shadow:0 2px 6px rgba(0,0,0,.5)}
            #jk-btn.off{opacity:.5}
            #jk-panel{position:fixed;z-index:601;width:190px;background:#1d1b18;border:1px solid #6b5a3a;border-radius:4px;color:#e6dcc8;
             font:12px Arial;padding:8px;box-shadow:0 3px 10px rgba(0,0,0,.6);display:none}
            #jk-panel b{display:block;text-align:center;margin-bottom:6px}
            #jk-panel label{display:flex;gap:6px;align-items:center;margin-bottom:6px;cursor:pointer}
            #jk-panel button{width:100%;margin-top:4px;padding:3px;background:#3a3326;color:#e6dcc8;border:1px solid #6b5a3a;border-radius:3px;cursor:pointer}
            #jk-panel button:hover{background:#4b412f}
            #jk-panel small{display:block;margin-top:6px;color:#a89c84;line-height:1.3}
            `;
                    document.head.appendChild(st);
                }

                function ui() {
                    css();
                    const btn = document.createElement('div');
                    btn.id = 'jk-btn';
                    btn.textContent = 'JK';
                    btn.title = 'Jedna konfiguracja – kliknij, aby otworzyć ustawienia (przeciągnij, aby przesunąć)';
                    btn.style.left = state.btn.x + 'px';
                    btn.style.top = state.btn.y + 'px';

                    const panel = document.createElement('div');
                    panel.id = 'jk-panel';
                    panel.innerHTML =
                        '<b>Jedna konfiguracja</b>' +
                        '<label><input type="checkbox" id="jk-active"> Aktywny</label>' +
                        '<button id="jk-save">Zapisz ustawienia</button>' +
                        '<button id="jk-apply">Zastosuj ustawienia</button>' +
                        '<small>Gdy aktywny: po wejściu na postać ustawienia są nakładane z zapisu, a każda Twoja zmiana w grze trafia do zapisu.</small>';

                    document.body.appendChild(btn);
                    document.body.appendChild(panel);

                    const chk = panel.querySelector('#jk-active');
                    const refresh = () => {
                        chk.checked = state.active;
                        btn.classList.toggle('off', !state.active);
                    };
                    refresh();

                    chk.addEventListener('change', () => {
                        state.active = chk.checked;
                        save();
                        refresh();
                        if (state.active) lastSeen = readAll();
                    });
                    panel.querySelector('#jk-save').addEventListener('click', () => snapshot(true));
                    panel.querySelector('#jk-apply').addEventListener('click', () => apply(true));

                    // dostęp dla menedżera dodatków
                    window.JednaKonfiguracja = {
                        isActive: () => state.active,
                        setActive(v) {
                            state.active = !!v;
                            save();
                            refresh();
                            if (state.active) lastSeen = readAll();
                        },
                        save: () => snapshot(true),
                        apply: () => apply(true),
                        savedCount: () => Object.keys(state.options || {}).length
                    };

                    // przeciąganie przycisku; krótki klik = pokaż/ukryj panel
                    let drag = false, moved = false, sx = 0, sy = 0, ox = 0, oy = 0;
                    btn.addEventListener('mousedown', e => {
                        drag = true; moved = false;
                        sx = e.clientX; sy = e.clientY; ox = btn.offsetLeft; oy = btn.offsetTop;
                        e.preventDefault();
                    });
                    document.addEventListener('mousemove', e => {
                        if (!drag) return;
                        const dx = e.clientX - sx, dy = e.clientY - sy;
                        if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
                        btn.style.left = (ox + dx) + 'px';
                        btn.style.top = (oy + dy) + 'px';
                    });
                    document.addEventListener('mouseup', () => {
                        if (!drag) return;
                        drag = false;
                        if (moved) {
                            state.btn = { x: btn.offsetLeft, y: btn.offsetTop };
                            save();
                        } else if (window.HMenedzer && typeof window.HMenedzer.openAddon === 'function') {
                            // w menedżerze dodatków: przycisk otwiera ustawienia Jednej konfiguracji
                            window.HMenedzer.openAddon('jedna_konfiguracja');
                        } else {
                            // samodzielny dodatek (bez menedżera): małe okienko
                            const show = panel.style.display !== 'block';
                            panel.style.display = show ? 'block' : 'none';
                            panel.style.left = (btn.offsetLeft + 32) + 'px';
                            panel.style.top = btn.offsetTop + 'px';
                        }
                    });
                }

                // ---------- start ----------
                const timer = setInterval(() => {
                    const g = window.g;
                    if (!(g && g.init > 4 && g.settingsStorage && typeof window._g === 'function')) return;
                    if (getSetting(IDS[0]) === undefined) return;
                    clearInterval(timer);

                    ui();
                    if (!Object.keys(state.options).length) {
                        snapshot(false);          // pierwszy raz: zapisz obecne ustawienia
                    } else if (state.active) {
                        apply(false);             // kolejne razy: nałóż zapis na tę postać
                    }
                    lastSeen = readAll();
                    // zmiana ustawienia w grze przychodzi z serwera jako „settings” – wtedy sprawdzamy zapis
                    hjEvents().on('data', d => { if (d.settings) setTimeout(watch, 0); });
                    setInterval(watch, WATCH_MS);
                }, 500);
            })();
            }
        },
        {
            id: 'menedzer_toreb',
            name: 'Menedżer toreb',
            desc: 'Wyszukiwanie, sortowanie, łączenie stosów i czyszczenie toreb; szybkie wyszukiwanie pod własnym skrótem (przycisk MT). Sortownik: szybki podział na teleporty, mikstury, błogosławieństwa itd.',
            start: function () {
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
            }
        },
        {
            id: 'fluid_si_ng',
            name: 'Fluid SI NG',
            desc: 'Płynny stary interfejs: płynny ruch postaci, kamery, innych graczy i chowańców oraz łagodny teleport.',
            start: function () {
            /*
             * Fluid SI NG – napisany od nowa, inspirowany "Fluid SI" (Jack of all trades).
             *
             * Układ okna SI (sprawdzony diagnostyką):
             *  - #base: okno 512x512 (overflow hidden); kamerę gra przesuwa przewijaniem
             *    #base (scrollLeft/scrollTop),
             *  - #bground: obraz mapy wielkości okna, gra ustawia go na pozycji kamery,
             *  - #hero, #other<ID>: pozycja = kratka*32 (góra: -16 px).
             *
             * Jak działa:
             *  - jedna pętla requestAnimationFrame, jeden zegar (performance.now),
             *  - postać: płynny ruch kratka->kratka, czas kroku dopasowany do tempa gry,
             *  - kamera: liczona wprost z pozycji postaci (postać na środku okna,
             *    przycięte do krawędzi mapy) – nie może się trząść ani przeskoczyć,
             *  - inni gracze: płynny ruch w stałym tempie marszu (serwer przysyła pozycje
             *    nierówno, po kilka kratek); przyspieszenie tylko gdy zostają w tyle,
             *  - chowańce: zamiast skoków po 8 px – płynny ruch w tempie marszu,
             *  - teleport w obrębie mapy: krótkie płynne rozjaśnienie zamiast przeskoku,
             *  - pozycje przez zmienne CSS + stały arkusz z !important: gra nie może ich
             *    nadpisać w trakcie klatki, przeliczany jest tylko ruszany element.
             * Zero wypisywania do konsoli.
             */
            (function () {
                'use strict';

                // ===== Ustawienia =====
                const CFG = {
                    TILE: 32,
                    STEP_MS: 200,        // domyślny odstęp kroków w grze (zmierzony: ~200 ms)
                    STEP_MIN: 120,       // granice dopasowanego odstępu
                    STEP_MAX: 400,
                    SLACK: 1.075,        // ruch o tyle wolniejszy niż rytm gry -> brak przystanków
                    CATCH: 0.5,          // siła przyspieszania, gdy obiekt zostaje w tyle
                    WALK_GAP: 450,       // przerwa dłuższa niż to = obiekt stał (ms)
                    TELEPORT: 5,         // od tylu kratek – bez animacji ruchu
                    FADE_MS: 180         // rozjaśnienie przy teleporcie (0 = wyłączone)
                };

                const ELEM_SL = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollLeft');
                const ELEM_ST = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
                const now = () => performance.now();

                // ===== Tor ruchu: od (x0,y0) do (x1,y1) w czasie [t0, t1] =====
                function track(x, y) { return { x0: x, y0: y, x1: x, y1: y, t0: 0, t1: 0 }; }
                function pos(tr, t) {
                    if (!tr.t1 || t >= tr.t1) return [tr.x1, tr.y1];
                    const p = Math.max(0, (t - tr.t0) / (tr.t1 - tr.t0));
                    return [Math.round(tr.x0 + (tr.x1 - tr.x0) * p), Math.round(tr.y0 + (tr.y1 - tr.y0) * p)];
                }
                function moveTo(tr, x, y, t, endT) {
                    const c = pos(tr, t);
                    tr.x0 = c[0]; tr.y0 = c[1]; tr.x1 = x; tr.y1 = y;
                    tr.t0 = t; tr.t1 = endT > t ? endT : 0;
                }
                function snap(tr, x, y) { tr.x0 = tr.x1 = x; tr.y0 = tr.y1 = y; tr.t0 = tr.t1 = 0; }

                // Wspólne sterowanie ruchem (postać, gracze, chowańce).
                // Zmierzone na żywo: gra wysyła krok co ~200 ms (przy skręcie ~250 ms).
                // st.gap = średni odstęp kroków danego obiektu (mierzony na żywo).
                // Czas dojścia = kratki * gap * SLACK, skrócony gdy obiekt jest w tyle:
                //   d = tiles * S / (1 + CATCH * (tiles - 1)),  S = gap * SLACK
                // Przy rytmie 200 ms opóźnienie ustala się na ~0,15 kratki (~5 px),
                // a obiekt dochodzi ok. 230 ms po kroku – nie staje między krokami.
                function follow(st, t, tx, ty) {
                    const gap = t - st.last;
                    if (st.last && gap < CFG.WALK_GAP) {
                        st.gap = Math.min(CFG.STEP_MAX, Math.max(CFG.STEP_MIN, st.gap * 0.7 + gap * 0.3));
                    }
                    st.last = t;
                    const c = pos(st.tr, t);
                    const tiles = (Math.abs(tx - c[0]) + Math.abs(ty - c[1])) / CFG.TILE;
                    if (tiles >= CFG.TELEPORT) { snap(st.tr, tx, ty); return true; }
                    const S = st.gap * CFG.SLACK;
                    const d = tiles * S / (1 + CFG.CATCH * Math.max(0, tiles - 1));
                    moveTo(st.tr, tx, ty, t, t + d);
                    return false;
                }

                const tilePx = (x, y) => [x * CFG.TILE, y * CFG.TILE - 16];

                // Pozycja przez zmienne CSS (--fsi-x/--fsi-y) + stały arkusz z !important.
                // Gra pisze tylko left/top inline – nie może nadpisać naszej pozycji,
                // a zmiana zmiennej przelicza styl tylko tego jednego elementu.
                const FSI_CSS =
                    '#base #hero[data-fsi], #base .other[data-fsi], #base .pet[data-fsi] {' +
                    ' left: var(--fsi-x)!important; top: var(--fsi-y)!important; transition: none!important; }' +
                    '#base #bground[data-fsi] {' +
                    ' left: var(--fsi-x)!important; top: var(--fsi-y)!important;' +
                    ' background-position: var(--fsi-bp)!important; transition: none!important; }';

                function setXY(el, x, y, cache) {
                    const l = x + 'px', tp = y + 'px';
                    if (cache.l !== l) { el.style.setProperty('--fsi-x', l); cache.l = l; }
                    if (cache.t !== tp) { el.style.setProperty('--fsi-y', tp); cache.t = tp; }
                    if (!cache.on) { el.setAttribute('data-fsi', ''); cache.on = true; }
                }
                function unsetXY(el) {
                    if (!el) return;
                    el.removeAttribute('data-fsi');
                    el.style.removeProperty('--fsi-x');
                    el.style.removeProperty('--fsi-y');
                    el.style.removeProperty('--fsi-bp');
                }

                // Płynność działa zawsze, gdy dodatek jest włączony (bez skrótu wł./wył.).
                const enabled = true;

                // ===== Postać =====
                const hero = { tr: track(0, 0), hx: -1, hy: -1, last: 0, gap: CFG.STEP_MS, el: null, c: {} };

                function heroUpdate(t) {
                    const hx = window.hero.x, hy = window.hero.y;
                    if (hx === hero.hx && hy === hero.hy) return;
                    const tg = tilePx(hx, hy);
                    const first = hero.hx < 0;
                    const diff = Math.abs(hero.hx - hx) + Math.abs(hero.hy - hy);
                    hero.hx = hx; hero.hy = hy;
                    if (first || diff >= CFG.TELEPORT) {
                        snap(hero.tr, tg[0], tg[1]);
                        hero.last = t;
                        if (!first) fade();
                        return;
                    }
                    follow(hero, t, tg[0], tg[1]);
                }

                function heroEl() {
                    if (!hero.el || !hero.el.isConnected) { hero.el = document.getElementById('hero'); hero.c = {}; }
                    return hero.el;
                }

                // ===== Kamera =====
                const cam = {
                    base: null, bg: null, bgc: {},
                    offX: 256, offY: 256, gx: 0, gy: 0,
                    limX: 0, limY: 0, limT: 0,
                    lastX: null, lastY: null
                };

                function refreshLimits(t) {
                    if (t - cam.limT < 500 && cam.limT) return;
                    cam.limT = t;
                    let w = 0, h = 0;
                    const gr = document.getElementById('ground');
                    if (gr) { w = gr.offsetWidth; h = gr.offsetHeight; }
                    if ((!w || !h) && window.map) { w = (window.map.x || 0) * CFG.TILE; h = (window.map.y || 0) * CFG.TILE; }
                    const vw = cam.base.clientWidth || 512, vh = cam.base.clientHeight || 512;
                    cam.limX = w - vw; cam.limY = h - vh;
                    // gra centruje postać: kamera = pozycja - połowa okna (zmierzone na żywo;
                    // gra sama dochodzi do tej wartości skokami po 8 px)
                    cam.offX = vw >> 1; cam.offY = vh >> 1;
                }

                function camFor(px, py) {
                    const x = cam.limX <= 0 ? cam.gx : Math.max(0, Math.min(cam.limX, px - cam.offX));
                    const y = cam.limY <= 0 ? cam.gy : Math.max(0, Math.min(cam.limY, py - cam.offY));
                    return [x, y];
                }

                function onGameScroll(axis, v) {
                    v = Math.round(Number(v) || 0);
                    if (axis === 0) cam.gx = v; else cam.gy = v;
                    if (!enabled) (axis === 0 ? ELEM_SL : ELEM_ST).set.call(cam.base, v);
                }

                function hookBase(base) {
                    if (cam.base === base) return;
                    cam.base = base;
                    cam.gx = ELEM_SL.get.call(base);
                    cam.gy = ELEM_ST.get.call(base);
                    cam.lastX = cam.lastY = null;
                    cam.limT = 0;
                    refreshLimits(now());
                    // gra ustawia scrollLeft/scrollTop -> zapamiętujemy (kalibracja);
                    // odczyt zwraca kamerę dla docelowej kratki – spójnie z logiką gry
                    Object.defineProperty(base, 'scrollLeft', {
                        configurable: true,
                        get() {
                            if (!enabled) return ELEM_SL.get.call(base);
                            const tg = tilePx(window.hero.x, window.hero.y); return camFor(tg[0], tg[1])[0];
                        },
                        set(v) { onGameScroll(0, v); }
                    });
                    Object.defineProperty(base, 'scrollTop', {
                        configurable: true,
                        get() {
                            if (!enabled) return ELEM_ST.get.call(base);
                            const tg = tilePx(window.hero.x, window.hero.y); return camFor(tg[0], tg[1])[1];
                        },
                        set(v) { onGameScroll(1, v); }
                    });
                }

                function camApply(x, y) {
                    const base = cam.base;
                    if (x !== cam.lastX) { ELEM_SL.set.call(base, x); cam.lastX = x; }
                    if (y !== cam.lastY) { ELEM_ST.set.call(base, y); cam.lastY = y; }
                    if (!cam.bg || !cam.bg.isConnected) { cam.bg = document.getElementById('bground'); cam.bgc = {}; }
                    const bg = cam.bg;
                    if (bg) {
                        const bp = (-x) + 'px ' + (-y) + 'px';
                        if (cam.bgc.bp !== bp) { bg.style.setProperty('--fsi-bp', bp); cam.bgc.bp = bp; }
                        setXY(bg, x, y, cam.bgc);
                    }
                }

                // ===== Inni gracze =====
                const others = new Map();   // id -> { tr, x, y, last, dur, el, c }

                function othersFrame(t) {
                    const oth = (window.g && window.g.other) || {};
                    for (const id in oth) {
                        const o = oth[id];
                        if (!o || typeof o.x !== 'number' || typeof o.y !== 'number') continue;
                        let s = others.get(id);
                        const tg = tilePx(o.x, o.y);
                        if (!s) {
                            s = { tr: track(tg[0], tg[1]), x: o.x, y: o.y, last: 0, gap: CFG.STEP_MS, el: null, c: {} };
                            others.set(id, s);
                        } else if (o.x !== s.x || o.y !== s.y) {
                            const diff = Math.abs(o.x - s.x) + Math.abs(o.y - s.y);
                            s.x = o.x; s.y = o.y;
                            if (diff >= CFG.TELEPORT) { snap(s.tr, tg[0], tg[1]); s.last = t; }
                            else follow(s, t, tg[0], tg[1]);
                        }
                        if (!s.el || !s.el.isConnected) { s.el = document.getElementById('other' + id); s.c = {}; }
                        if (s.el) {
                            const p = pos(s.tr, t);
                            setXY(s.el, p[0], p[1], s.c);
                        }
                    }
                    for (const id of others.keys()) if (!(id in oth)) others.delete(id);
                }

                // ===== Chowańce (obiekty Pet gry, element div.pet) =====
                // Gra przesuwa je skokami po 1/4 kratki (8 px) co tik i przerzuca o 2 kratki,
                // gdy zostaną w tyle. My: płynny tor do docelowej kratki (pet.x, pet.y)
                // w stałym tempie marszu, pozycja na ekranie liczona wzorem gry.
                const pets = new Map();   // Pet -> { tr, x, y, c }

                function petPx(pt, x, y) {
                    const fw = Number(pt.fw) || 32, fh = Number(pt.fh) || 48;
                    let u = 0;
                    try {
                        const w = window.map && window.map.water;
                        if (w) u = Number(w[Math.round(x) + Math.round(y) * 256]) || 0;
                    } catch (e) { /* cicho */ }
                    return [x * CFG.TILE + 16 - (fw >> 1), y * CFG.TILE + 32 - fh + (u / 4 > 8 ? 0 : u)];
                }

                function petList() {
                    const list = [];
                    const add = (pt) => {
                        if (pt && pt.domElement && pt.domElement[0] && typeof pt.x === 'number' && typeof pt.y === 'number') list.push(pt);
                    };
                    const oth = (window.g && window.g.other) || {};
                    for (const id in oth) if (oth[id]) add(oth[id].pet);
                    if (window.hero) add(window.hero.pet);
                    if (window.g) add(window.g.pet);
                    return list;
                }

                function petsFrame(t) {
                    const list = petList();
                    const seen = new Set();
                    for (const pt of list) {
                        seen.add(pt);
                        const el = pt.domElement[0];
                        let s = pets.get(pt);
                        const tg = petPx(pt, pt.x, pt.y);
                        if (!s) {
                            // start z miejsca, w którym gra właśnie go narysowała (bez skoku)
                            const l = parseFloat(el.style.left), tp = parseFloat(el.style.top);
                            s = { tr: track(isNaN(l) ? tg[0] : l, isNaN(tp) ? tg[1] : tp), x: null, y: null, last: 0, gap: CFG.STEP_MS, c: {} };
                            pets.set(pt, s);
                        }
                        if (pt.x !== s.x || pt.y !== s.y) {
                            s.x = pt.x; s.y = pt.y;
                            follow(s, t, tg[0], tg[1]);
                        }
                        const p = pos(s.tr, t);
                        setXY(el, p[0], p[1], s.c);
                    }
                    for (const pt of pets.keys()) if (!seen.has(pt)) pets.delete(pt);
                }

                // ===== Teleport: łagodne rozjaśnienie =====
                function fade() {
                    if (!CFG.FADE_MS || !cam.base || typeof cam.base.animate !== 'function') return;
                    try {
                        cam.base.animate([{ opacity: 0.2 }, { opacity: 1 }],
                            { duration: CFG.FADE_MS, easing: 'ease-out' });
                    } catch (e) { /* cicho */ }
                }

                // ===== Pętla =====
                function frame() {
                    try {
                        const base = document.getElementById('base');
                        if (base) {
                            hookBase(base);
                            if (enabled) {
                                const t = now();
                                // najpierw odczyty
                                refreshLimits(t);
                                heroUpdate(t);
                                const hp = pos(hero.tr, t);
                                const c = camFor(hp[0], hp[1]);
                                // potem zapisy
                                camApply(c[0], c[1]);
                                const h = heroEl();
                                if (h) {
                                    setXY(h, hp[0], hp[1], hero.c);
                                }
                                othersFrame(t);
                                petsFrame(t);
                            }
                        }
                    } catch (e) { /* cicho – bez konsoli */ }
                    window.requestAnimationFrame(frame);
                }

                function isSI() {
                    return !!document.querySelector('body #centerbox') &&
                           !document.querySelector('.game-layer canvas#GAME_CANVAS');
                }
                function ready() {
                    return typeof window.hero === 'object' && window.hero !== null &&
                           typeof window.hero.x === 'number' && typeof window.hero.y === 'number' &&
                           !!document.querySelector('#centerbox #base');
                }
                function wait(n) {
                    if (isSI() && ready()) {
                        const st = document.createElement('style');
                        st.id = 'fluid-si-ng';
                        st.textContent = FSI_CSS;
                        document.head.appendChild(st);
                        window.requestAnimationFrame(frame);
                        return;
                    }
                    if (n > 600) return;
                    setTimeout(() => wait(n + 1), 500);
                }

                if (window.top !== window.self) return;
                wait(0);
            })();
            }
        },
        {
            id: 'ramki_ni_si',
            name: 'Ramki NI na SI',
            desc: 'Ramki przedmiotów, nakładki ulepszeń i dymki przedmiotów w stylu nowego interfejsu (NI) – w torbach, w ekwipunku i w opisach. Styl ramek i nakładek do wyboru w ustawieniach, także stare ramki SI od graczy.',
            start: function () {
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

                // ---------- ustawienia (jak w ustawieniach ramek na NI) ----------
                // frame: styl ramki 0..6 (wiersz obrazka ramek), frameUrl: własny obrazek ramek (pusty = obrazek gry)
                // overlay: nakładka 0 = brak, 1..6 = nakładki gry, overlayUrl: własny obrazek nakładek
                // bags: ramki i nakładki także na przedmiotach w torbach/ekwipunku (false = tylko w dymku)
                const CFG_KEY = 'sxni_cfg';
                // oldFrame: wybrana „stara ramka” SI (adres obrazka 192×32 z listy niżej; pusty = ramki NI)
                const DEF = { frame: 0, frameUrl: '', oldFrame: '', overlay: 0, overlayUrl: '', bags: true };
                const cfg = (() => { try { return Object.assign({}, DEF, JSON.parse(localStorage.getItem(CFG_KEY) || '{}')); } catch (e) { return Object.assign({}, DEF); } })();
                function saveCfg() { try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) { /* nic */ } }

                const BASE = location.protocol + '//' + location.host + '/img/gui/item_frames/';
                const FRAMES_URL = BASE + 'frames/item_frames.png';
                const FRAMES_KEY = 'sxni_frames_png';
                const OVERLAY_KEY = n => 'sxni_overlay_' + n + '_png';
                const OVERLAY_COUNT = 6;
                let framesSrc = (() => { try { return localStorage.getItem(FRAMES_KEY) || FRAMES_URL; } catch (e) { return FRAMES_URL; } })();
                const overlaySrcs = {};
                for (let n = 1; n <= OVERLAY_COUNT; n++) {
                    try { overlaySrcs[n] = localStorage.getItem(OVERLAY_KEY(n)) || BASE + 'overlays/' + n + '.png'; } catch (e) { overlaySrcs[n] = BASE + 'overlays/' + n + '.png'; }
                }
                const safeUrl = u => /^(https?:|data:image\/)/i.test(String(u || '').trim()) ? String(u).trim().replace(/["\\\n\r]/g, '') : '';
                // ---------- stare ramki SI (społeczność Margonem) ----------
                // Obrazki 192×32 (6 rzadkości obok siebie) – wczytywane z oryginalnych adresów, z podpisem autora.
                // 'GAME' = oryginalne ramki gry SI.
                const OLD_FRAMES = [
                    ["Margonem","GAME"],["Smutna Aśka","4R6ZuKB.png"],["Smutna Aśka","6tcPYY0.png"],["Smutna Aśka","0e8m8aI.png"],
                    ["Von Marcus","otVDR9W.gif"],["Von Marcus","CPEz2Ir.gif"],["Nomirek","Y4ntAM2.png"],["Beer","CoxXApB.png"],
                    ["Beer","oYD4PUw.png"],["Pogromca Choinek","7qh5fj2.png"],["Fooksharay","7YuAH1J.png"],["Vanir Midvinter","kucdFvR.gif"],
                    ["Imrandil","IbMkPog.png"],["Imrandil","Sm1iYLA.png"],["Jakubusiowy","mD2zjnI.png"],["Jakubusiowy","67cnQaB.png"],
                    ["Jakubusiowy","aWtfmUx.png"],["Jakubusiowy","GKomnmz.png"],["Jakubusiowy","P6kvWkI.png"],
                    ["Shinnoss Vexani","tjBVjJu.png"],["Shinnoss Vexani","Sv3ITne.png"],["Rariry","fMywuGG.png"],["Beer","hgzZ27f.png"],
                    ["Fuuroki","xoR1tNA.gif"],["Temes","r078QaB.png"],["Parys","bPxitWd.png"],["Parys","gYILjup.png"],
                    ["Ridens Moriar","ZM9e1wy.png"],["Ridens Moriar","p9hJ6WE.png"],["Ridens Moriar","JNuRYbK.png"],
                    ["Fuuroki","HeMShRd.png"],["Fuuroki","oYrQral.png"],["Fuuroki","TrlUkaX.png"],["Fuuroki","l2tSePO.png"],
                    ["Fuuroki","XeMqZrD.png"],["Fuuroki","J8b8pfw.png"],["Fuuroki","ffQVhop.png"],["Fuuroki","FSxbcP8.png"],
                    ["Fuuroki","7aKnkYo.png"],["Fuuroki","76oumQ4.png"],["Fuuroki","iOeUqiR.png"],["Fuuroki","z8kzlVg.png"],
                    ["Volves","1xlKvUX.png"],["Parys","uAfjag0.png"],["Parys","fZH1tho.png"],["Parys","uIjut4d.png"],
                    ["Fuuroki","XL88YfM.png"],["Fuuroki","heM00Eh.png"],["Fuuroki","NNIIjXv.png"],["Fuuroki","RrMBg0V.png"],
                    ["Fuuroki","WJd43IK.png"],["Fuuroki","mSxviHM.png"],["Fuuroki","fAOB5fs.png"],["Finezis","YMvBlzQ.gif"],
                    ["Fuuroki","u2MSiHq.png"],["Fuuroki","LUM40uA.png"],["Fuuroki","23NFp6k.png"],["Fuuroki","nOowxMT.png"],
                    ["Irrabi","tWy2opx.png"],["Huczu","RAiQhZr.png"],["Huczu","J2ej4jY.png"],["Fuuroki","wQAq2Nt.png"],
                    ["Fuuroki","VJa7hjB.png"],["Fuuroki","yFlWyQQ.png"],["Jakubusiowy","x81hocQ.png"],["Fuuroki","eOL7ZZT.png"],
                    ["Aldill","Q9oDw89.png"],["Fuuroki","O3ZbzC3.png"],["Fuuroki","tAEP0OD.png"],["Fuuroki","T1aqUAK.png"],
                    ["Fuuroki","fymjNEa.png"],["Fuuroki","wCF8wCw.png"],["Fuuroki","BNh6pHu.png"],["Fuuroki","1csNJja.png"],
                    ["Fuuroki","GL2DUyo.png"],["Fuuroki","g4rHXji.png"],["Fuuroki","1dea4Ez.png"],["Fuuroki","aV5suDt.gif"],
                    ["Fuuroki","fuaEwov.png"],["Fuuroki","0ZTMlDy.gif"],["Fuuroki","M9ggjhv.png"],["Fuuroki","DoLPehC.png"],
                    ["Fuuroki","7vk11ar.png"],["Fuuroki","nlSsKRo.png"],["Ksiądzz","bv6mJCU.png"],["Ksiądzz","842N4l9.png"],
                    ["Fuuroki","Q35r2qa.png"],["Fuuroki","MuZ4XKd.png"],["Fuuroki","J54REN7.png"],["Fuuroki","v7Y7e5c.png"],
                    ["Fuuroki","E60B6bK.png"],["Fuuroki","bsadH4I.png"],["Fuuroki","icaEFlv.png"],["Fuuroki","JYMNwoG.png"],
                    ["Jakubusiowy","EznhREM.png"],["Jakubusiowy","j0NnvXb.png"],["Jakubusiowy","5lobNkL.png"],["South Blunt","7ljIUAR.png"],
                    ["South Blunt","aMJhTjS.png"],["South Blunt","hMDIeUe.png"],["Masusder","5rm9ZPi.png"],["Masusder","PvKcRyu.png"],
                    ["Masusder","t26rdw0.png"],["Votar","0Gy8yRo.png"],["Votar","AzpAv4h.png"],["maco","qXQYCFU.png"],["maco","mBMJTam.png"],
                    ["maco","NoJugCL.png"],["maco","WKdzBZN.png"],["maco","pJDcdBi.png"],["Don Duufer","9f9TjSH.png"],
                    ["Don Duufer","OJrzZDR.png"],["jadę podziągię","wcopVcx.png"],["Gellur","K48mHu4.png"],["jadę podziągię","tTZ7Cvb.png"],
                    ["jadę podziągię","4yJtEB1.png"],["z Plastiku","sXZPgkG.png"],["Fuuroki","83w5pr3.png"],["Fuuroki","ecYsklK.png"],
                    ["Fuuroki","kwpIhj0.png"],["Fuuroki","P1vw7Bi.png"],["Fuuroki","sSRQX6Q.png"],["Fuuroki","6WYfMFj.png"],
                    ["Fuuroki","AiNBlzE.png"],["Fuuroki","iSxj29b.png"],["Fuuroki","EMXm0QB.png"],["Fuuroki","psfRa7b.png"],
                    ["Fuuroki","LDTT4ir.png"],["Fuuroki","6GktqjA.png"],["Fuuroki","6QpNUd5.gif"],["Fuuroki","vlxLXow.gif"],
                    ["Volves","uZEOu9q.png"],["Blue Phoenix","gHsONOq.png"],["Blue Phoenix","sP6feZT.png"],["Masusder","th1gd8W.png"],
                    ["Fuur","uBBydCa.png"],["Czitanka","nhscI9g.png"],["Anunnak","GnAp9mQ.png"],["Masusder","e0jIqQG.png"],
                    ["Altan","hr84WJG.png"],["Ominus V","lmOWQAZ.png"],["Altan","wOCX8QV.png"],["Fuuroki","kvrdnVq.png"],
                    ["Fuuroki","k2GfT6O.png"],["Fuuroki","tebJZ6J.png"],["Fuuroki","elSkRlX.png"],["Fuuroki","BZv6bs0.png"],
                    ["Fuuroki","MHU0PjB.png"],["Morsii","d10b8e5.png"],["Korabi","7rk7GrG.png"],["Masusder","RKwWFo8.png"],
                    ["Ridens Moriar","bqQtkdp.gif"],["Ridens Moriar","whKgfXc.png"],["Ridens Moriar","gx45X4H.png"],
                    ["Ridens Moriar","JCYhbMl.png"],["Alexxi","Wp3ipGR.png"],["Cache","QPITM3U.png"],["Cache","9me44Tv.png"],
                    ["Altan","amy7KOb.png"],["Hushovt","L3Di7W7.png"],["Rariry","zAo3bgu.gif"],["szalony czosnek","ZOpI1TD.jpg"],
                    ["Jakubusiowy","Vti8GAE.png"],["Zaiwer","rP6N8we.png"],["Zaiwer","jodAyo1.png"],["Alteon","bwAcxJw.jpg"],
                    ["Aesalion","k0DnbmJ.png"],["Aesalion","rGqAWt3.png"],["Aesalion","5KcZsCI.png"],["zabijakq","UmjW6jx.png"],
                    ["zabijakq","LpGKI7L.png"],["zabijakq","gUTsrIc.png"],["zabijakq","Z5kTn1j.png"],["Ridens Moriar","nsrHO4l.png"],
                    ["Ridens Moriar","AsLxWzk.png"],["zabijakq","6mRayez.png"],["zabijakq","f4dlpwD.png"],["zabijakq","15zrY8v.png"],
                    ["zabijakq","vDCD0nY.png"],["Ridens Moriar","Y526NWm.png"],["Ridens Moriar","OTnJOXo.png"],
                    ["Ridens Moriar","DSUppoE.png"],["Van Gotes","skYMAf5.png"],["Masusder","WdArOtb.png"],["Makarov","naJRmHA.png"],
                    ["Fuur","bEqTc1C.png"],["Fuur","QuTnYsq.png"],["Ridens Moriar","FNzE3ud.png"],["Danio","qGws8tF.png"],
                    ["Zróżnicowany","kcTAciy.png"],["Mr Giguś","wyZZnNU.png"],["Mr Giguś","A5TaTK8.png"],["Mr Giguś","u1nBe7P.png"],
                    ["Mr Giguś","vILSHqz.png"],["Blusiek","kJ8GjT2.png"],["Blusiek","GWv1uMX.png"],["Blusiek","NLiTiyy.png"],
                    ["Fuur","u8RfY8O.png"],["Esechion","Y6nSG6t.png"],["Mortus Zdr","WmJI7bN.png"],["Ridens Furious","qEeoON2.png"],
                    ["Blusiek","W1m2M9t.png"],["Adverkade","sgS7FOZ.png"],["Lil Jon","6JZwJwS.png"],["Esechion","obTjiVb.png"],
                    ["Olden","oUbOSzl.png"],["Precellek","yk3ixxX.png"],["Precellek","SbTDqAm.png"],["The Łysy","mKldU20.png"],
                    ["South Blunt","HjnYfge.png"],["South Blunt","VFm4uVh.png"],["Creative puma","FDKktUW.png"],
                    ["Naćpany Borsuk","HCl7Vao.gif"],["South Blunt","TgQCYwz.gif"],["Ridens Moriar","ljx5KBW.png"]
                ];
                const oldFrameUrl = id => id === 'GAME' ? location.protocol + '//' + location.host + '/img/it_borders.png' : 'https://i.imgur.com/' + id;
                const isOld = () => !safeUrl(cfg.frameUrl) && !!safeUrl(cfg.oldFrame);
                const frameImg = () => safeUrl(cfg.frameUrl) || safeUrl(cfg.oldFrame) || framesSrc;
                const overlayImg = () => safeUrl(cfg.overlayUrl) || (cfg.overlay > 0 ? overlaySrcs[cfg.overlay] : '');
                const rowY = () => isOld() ? 0 : -32 * Math.max(0, Math.min(6, cfg.frame | 0));
                const COL = { 't-norm': 0, 't-uniupg': 1, 't-her': 2, 't-upgraded': 3, 't-leg': 4, 't-art': 5 };
                // klasa rzadkości w treści tooltipa (.item-rarity) -> typ jak w NI
                const RARITY = {
                    common: 't-norm', unique: 't-uniupg', heroic: 't-her', upgraded: 't-upgraded',
                    legendary: 't-leg', artefact: 't-art', artifact: 't-art'
                };
                // klasy ramek w torbach SI (.itemHighlighter) -> kolumna obrazka
                const SI_COL = { t_norm: 0, t_uni: 1, t_her: 2, t_upg: 3, t_leg: 4, t_art: 5 };

                // Prefiks z wyższym priorytetem niż reguły #tip[data-type=t_item] (blokady wyglądu NI w SI)
                const P = '#tip.tip-wrapper.tip-wrapper[data-item-type][data-type]';

                function buildCss() {
                    let css = '';
                    // Tooltip przedmiotu: zdejmij styl SI (game.css + blokady z tipsParser.min.css)
                    css += '#tip.tip-wrapper[data-item-type]{background:none;border:0;padding:0;color:#fff;' +
                           'font-family:Arimo,Arial,sans-serif;font-size:16px;max-width:200px;min-width:0;line-height:14px;}\n';
                    css += '#tip.tip-wrapper[data-item-type] #tip-o1,#tip.tip-wrapper[data-item-type] #tip-o2{display:none;}\n';
                    css += '#tip.tip-wrapper[data-item-type] .content .item-head{margin-top:0;margin-bottom:0;min-height:0;}\n';
                    css += '#tip.tip-wrapper[data-item-type] .content .item-head .item-name,' +
                           '#tip.tip-wrapper[data-item-type] .content .item-head .item-type{text-align:left;}\n';
                    css += '#tip.tip-wrapper[data-item-type] .content .s-9{min-width:0;}\n';
                    // Ikona w nagłówku tooltipa
                    // własna klasa sxni-hl: SI ma globalne .highlight (pomarańczowe tło, opacity 0.7)
                    css += '#tip .sxni-icon .sxni-hl,#tip .sxni-icon img{position:absolute;left:0;top:0;width:32px;height:32px;pointer-events:none;}\n';
                    const ROW_Y = rowY();
                    const ov = overlayImg();
                    css += '#tip .sxni-icon .sxni-hl{background-image:url("' + frameImg() + '");background-color:transparent;opacity:1;}\n';
                    for (const t in COL) {
                        css += '#tip .sxni-icon .sxni-hl.' + t + '{background-position:' + (-32 * COL[t]) + 'px ' + ROW_Y + 'px;}\n';
                    }
                    // Nakładka (poziom ulepszenia przedmiotu): kolumna = rzadkość, wiersz = poziom + 1
                    if (ov) {
                        const after = '{content:"";position:absolute;left:0;top:0;width:32px;height:32px;pointer-events:none;z-index:1;background-image:url("' + ov + '");background-repeat:no-repeat;}\n';
                        css += '#tip .sxni-icon[data-sxup]::after' + after;
                        if (cfg.bags) css += 'body .item[data-sxup]::after' + after;
                        for (let c = 0; c < 6; c++) {
                            css += '#tip .sxni-icon[data-sxr="' + c + '"]::after,body .item[data-sxr="' + c + '"]::after{background-position-x:' + (-32 * c) + 'px;}\n';
                        }
                        for (let l = 0; l <= 5; l++) {
                            css += '#tip .sxni-icon[data-sxup="' + l + '"]::after,body .item[data-sxup="' + l + '"]::after{background-position-y:' + (-32 * (l + 1)) + 'px;}\n';
                        }
                    }
                    // Ramki w torbach (zachowuje podświetlenie nowych/śledzonych przedmiotów: .new, .track)
                    if (cfg.bags) {
                        css += 'body .itemHighlighter[class]{background-image:url("' + frameImg() + '");opacity:1;}\n';
                        for (const c in SI_COL) {
                            css += 'body .itemHighlighter.' + c + '[class]{background-position:' + (-32 * SI_COL[c]) + 'px ' + ROW_Y + 'px;}\n';
                        }
                    }
                    return css;
                }

                // Reguły NI z arkusza gry: każdy selektor zaczynający się od .tip-wrapper dostaje prefiks P
                function splitSel(sel) {
                    const out = [];
                    let depth = 0, cur = '';
                    for (const ch of sel) {
                        if (ch === '(' || ch === '[') depth++;
                        else if (ch === ')' || ch === ']') depth--;
                        if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
                    }
                    if (cur.trim()) out.push(cur.trim());
                    return out;
                }

                function rewriteRules(rules) {
                    let css = '';
                    for (const r of rules) {
                        if (r.selectorText !== undefined && r.style) {
                            const sels = splitSel(r.selectorText)
                                .filter(x => x.indexOf('.tip-wrapper') === 0)
                                .map(x => P + x.slice('.tip-wrapper'.length));
                            if (sels.length) css += sels.join(',') + '{' + r.style.cssText + '}\n';
                        } else if (r.media && r.cssRules) {
                            const inner = rewriteRules(r.cssRules);
                            if (inner) css += '@media ' + r.media.mediaText + '{' + inner + '}\n';
                        }
                    }
                    return css;
                }

                // Gotowe (przepisane) reguły NI trzymane w localStorage, żeby po przeładowaniu były od razu
                const CACHE_KEY = 'sxni_ni_tip_css';

                function readCache() {
                    try { return localStorage.getItem(CACHE_KEY) || ''; } catch (e) { return ''; }
                }

                let niPart = readCache();

                function applyCss(styleEl) {
                    // statyczne poprawki na początku (niższy priorytet), reguły NI po nich
                    if (styleEl.isConnected) styleEl.textContent = buildCss() + niPart;
                }

                // Obrazek ramek NI: zapytanie bez ciasteczek -> serwer oddaje plik NI; zapis jako data URL
                function loadOverlay(n, styleEl) {
                    const url = BASE + 'overlays/' + n + '.png';
                    fetch(url, { credentials: 'omit', cache: 'no-cache' }).then(r => {
                        if (!r.ok) throw new Error('http');
                        return r.blob();
                    }).then(b => {
                        if (!/^image\//.test(b.type)) return;
                        const fr = new FileReader();
                        fr.onload = () => {
                            const du = String(fr.result || '');
                            if (!du || du === overlaySrcs[n]) return;
                            overlaySrcs[n] = du;
                            if (cfg.overlay === n) applyCss(styleEl);
                            try { localStorage.setItem(OVERLAY_KEY(n), du); } catch (e) {}
                        };
                        fr.readAsDataURL(b);
                    }).catch(() => {});
                }

                function loadFrames(styleEl) {
                    fetch(FRAMES_URL, { credentials: 'omit', cache: 'no-cache' }).then(r => {
                        if (!r.ok) throw new Error('http');
                        return r.blob();
                    }).then(b => {
                        if (!/^image\//.test(b.type)) return;
                        const fr = new FileReader();
                        fr.onload = () => {
                            const du = String(fr.result || '');
                            if (!du || du === framesSrc) return;
                            framesSrc = du;
                            applyCss(styleEl);
                            try { localStorage.setItem(FRAMES_KEY, du); } catch (e) {}
                        };
                        fr.readAsDataURL(b);
                    }).catch(() => {});
                }

                function loadNiRules(styleEl) {
                    const link = [...document.querySelectorAll('link[rel="stylesheet"]')]
                        .find(l => /tipsParser[^/]*\.css/.test(l.href));
                    const url = link ? link.href : 'https://commons.margonem.pl/css/tipsParser.min.css';
                    fetch(url).then(r => r.text()).then(text => {
                        const sheet = new CSSStyleSheet();
                        sheet.replaceSync(text);
                        const niCss = rewriteRules(sheet.cssRules);
                        if (!niCss) return;
                        niPart = niCss;
                        applyCss(styleEl);
                        try { localStorage.setItem(CACHE_KEY, niCss); } catch (e) {}
                    }).catch(() => {});
                }

                let lastImg = null; // ikona przedmiotu, nad którym jest myszka
                let lastItem = null; // przedmiot gry (g.item), nad którym jest myszka

                function onOver(e) {
                    const t = e.target;
                    const el = t && t.closest ? t.closest('[tip]') : null;
                    if (!el) return;
                    const img = el.querySelector('img');
                    lastImg = img && img.src ? img.src : null;
                    const id = /^item(\d+)$/.exec(el.id || '');
                    lastItem = id && window.g && window.g.item ? window.g.item[id[1]] || null : null;
                }

                // ---------- poziom ulepszenia i rzadkość na przedmiotach SI (dla nakładek) ----------
                const RARITY_COL = { common: 0, unique: 1, heroic: 2, upgraded: 3, legendary: 4, artefact: 5, artifact: 5 };
                function upgradeOf(it) {
                    const st = String((it && it.stat) || '');
                    const m = /(?:^|;)enhancement_upgrade_lvl=(\d+)/.exec(st);
                    if (!m) return null;
                    const r = /(?:^|;)rarity=(\w+)/.exec(st);
                    return { lvl: Math.min(5, +m[1]), col: RARITY_COL[r ? r[1] : 'common'] || 0 };
                }
                function markItem(el, it) {
                    const u = upgradeOf(it);
                    const lvl = u ? String(u.lvl) : null;
                    if (el.getAttribute('data-sxup') !== lvl) {
                        if (lvl === null) { el.removeAttribute('data-sxup'); el.removeAttribute('data-sxr'); }
                        else { el.setAttribute('data-sxup', lvl); el.setAttribute('data-sxr', String(u.col)); }
                    }
                }
                function markAll() {
                    const items = window.g && window.g.item;
                    if (!items) return;
                    document.querySelectorAll('div.item[id^="item"]').forEach(el => {
                        const it = items[el.id.slice(4)];
                        if (it) markItem(el, it);
                    });
                }

                function decorate() {
                    const tip = document.getElementById('tip');
                    if (!tip) return;
                    const box = tip.querySelector('.tipInnerContainer') || tip;
                    const r = box.querySelector('.item-rarity');
                    if (tip.getAttribute('data-type') !== 't_item' || !r) {
                        if (tip.hasAttribute('data-item-type')) tip.removeAttribute('data-item-type');
                        return;
                    }
                    let type = 't-norm';
                    for (const k in RARITY) {
                        if (r.classList.contains(k)) { type = RARITY[k]; break; }
                    }
                    if (tip.getAttribute('data-item-type') !== type) tip.setAttribute('data-item-type', type);

                    const head = box.querySelector('.item-head');
                    if (head && lastImg && !head.querySelector('.sxni-icon')) {
                        const d = document.createElement('div');
                        d.className = 'item sxni-icon';
                        d.setAttribute('data-item-type', type);
                        const u = upgradeOf(lastItem);
                        if (u) { d.setAttribute('data-sxup', String(u.lvl)); d.setAttribute('data-sxr', String(u.col)); }
                        const h = document.createElement('div');
                        h.className = 'sxni-hl ' + type;
                        const im = document.createElement('img');
                        im.src = lastImg;
                        d.appendChild(h);
                        d.appendChild(im);
                        head.insertBefore(d, head.firstChild);
                    }
                }

                // Podpięcie obserwatora tooltipa, gdy gra utworzy #tip
                function hookTip(tip) {
                    new MutationObserver(decorate).observe(tip, {
                        childList: true, subtree: true, attributes: true, attributeFilter: ['data-type']
                    });
                    decorate();
                }

                function start() {
                    if (document.getElementById('sxni-tip-style')) return;

                    // Style od razu na starcie ładowania strony (zanim gra narysuje torby) - bez mignięcia starych ramek.
                    // Selektory dotyczą tylko elementów SI (#tip, .itemHighlighter), w NI nic nie zmieniają.
                    const style = document.createElement('style');
                    style.id = 'sxni-tip-style';
                    style.textContent = buildCss() + niPart;
                    (document.head || document.documentElement).appendChild(style);

                    document.addEventListener('mouseover', onOver, true);

                    let done = false;
                    const finish = () => {
                        if (done) return;
                        done = true;
                        if (watcher) watcher.disconnect();
                        // NI: wygląd jest wbudowany, sprzątamy
                        if (typeof window.Engine !== 'undefined') {
                            style.remove();
                            document.removeEventListener('mouseover', onOver, true);
                            return;
                        }
                        loadFrames(style);  // obrazek ramek NI (i zapis do pamięci)
                        if (cfg.overlay > 0) loadOverlay(cfg.overlay, style);
                        styleRef = style;
                        // nakładki: oznaczanie przedmiotów poziomem ulepszenia (nowe przedmioty, zmiany ulepszeń)
                        markAll();
                        // każdy nowy kafelek przedmiotu oznaczamy od razu przy jego tworzeniu przez grę (bez ciągłego przeglądania)
                        hjEvents().on('el', (el, it) => markItem(el, it));
                        loadNiRules(style); // odświeżenie reguł NI z serwera gry (i zapis do pamięci)
                        const tip = document.getElementById('tip');
                        if (tip) hookTip(tip);
                    };

                    let watcher = null;
                    if (document.getElementById('tip')) { finish(); return; }
                    watcher = new MutationObserver(() => {
                        if (document.getElementById('tip') || typeof window.Engine !== 'undefined') finish();
                    });
                    watcher.observe(document.documentElement, { childList: true, subtree: true });
                    // zabezpieczenie: po pełnym załadowaniu strony sprawdź jeszcze raz i przestań obserwować
                    window.addEventListener('load', () => setTimeout(finish, 3000));
                }

                // ---------- dostęp dla menedżera dodatków ----------
                let styleRef = null;
                window.RamkiNI = {
                    getCfg: () => Object.assign({}, cfg),
                    setCfg(k, v) {
                        cfg[k] = v;
                        saveCfg();
                        if (k === 'overlay' && v > 0 && styleRef) loadOverlay(v, styleRef);
                        if (styleRef) applyCss(styleRef);
                        markAll();
                    },
                    framesSrc: () => framesSrc,
                    oldFrames: () => OLD_FRAMES.map(([author, id]) => ({ author, url: oldFrameUrl(id) })),
                    overlaySrc: n => overlaySrcs[n] || '',
                    overlayCount: OVERLAY_COUNT
                };

                start();
            })();
            }
        },
        {
            id: 'szukaj_na_aukcji',
            name: 'Szukaj na aukcji',
            desc: 'Pole, na które upuszczasz przedmiot, żeby znaleźć takie same na aukcji; PPM szuka przedmiotów na Twój poziom i profesję.',
            start: function () {
            (function () {
                'use strict';

                const POS_KEY = 'szukaj_na_aukcji_pos';
                const LVL_RANGE = 10;   // zakres poziomów przy wyszukiwaniu pod postać (± tyle)
                const LOCK = 'szukaj_na_aukcji';

                const W = window;
                const jq = () => W.jQuery || W.$;

                function say(t) { try { if (typeof W.message === 'function') W.message(t); } catch (e) { /* nic */ } }

                // ---------- okno aukcji gry ----------
                function auctionOpen() {
                    try { return !!(W.g && W.g.lock && W.g.lock.check('auctions')); } catch (e) { return false; }
                }
                const field = sel => document.querySelector('.auction-window ' + sel + ' input');

                function setInput(sel, value) {
                    const el = field(sel);
                    if (!el) return;
                    el.value = value; // gra sama odczyta pola przy wysłaniu wyszukiwania
                }

                function resetFilters() {
                    ['div.name-item-input', 'div.min-level-input', 'div.max-level-input'].forEach(s => setInput(s, ''));
                    document.querySelectorAll('.auction-window div.item-prof-wrapper option').forEach(o => {
                        o.removeAttribute('selected');
                        o.selected = false;
                    });
                }

                function setProfession(prof) {
                    const opt = document.querySelector('.auction-window div.item-prof-wrapper option[value="' + prof + '"]');
                    if (!opt) return;
                    opt.setAttribute('selected', 'selected');
                    opt.selected = true;
                }

                function firstPage() {
                    W.g.auctions.getAuctionRequest().firstPageOfMainAuctionRequest();
                }

                // Wyszukiwanie w kategorii przedmiotu (cl); bez kategorii – we wszystkich.
                function runSearch(cl) {
                    const $ = jq();
                    const cats = W.g.auctions.getAuctionItemCategory();
                    const tab = cl ? $('.auction-window .one-category-auction.auction-category-' + cl) : $();
                    if (cl && tab.length) {
                        if (cats.getShowCategory() == cl) firstPage(); // ta kategoria jest już otwarta – tylko odśwież
                        else tab.trigger('click');                    // przełączenie kategorii samo wysyła wyszukiwanie
                        return;
                    }
                    if (cats.isShowCategoryExist()) cats.clearItemCategory();
                    firstPage();
                }

                function searchItem(id) {
                    if (!auctionOpen()) return say('Otwórz najpierw okno aukcji');
                    const it = W.g.item[id];
                    if (!it) return;
                    try {
                        resetFilters();
                        setInput('div.name-item-input', it.name);
                        runSearch(parseInt(it.cl, 10));
                    } catch (e) { say('Nie udało się wyszukać na aukcji'); }
                }

                function searchForHero() {
                    if (!auctionOpen()) return say('Otwórz najpierw okno aukcji');
                    const h = W.hero;
                    if (!h) return;
                    try {
                        resetFilters();
                        setInput('div.min-level-input', Math.max(1, h.lvl - LVL_RANGE));
                        setInput('div.max-level-input', h.lvl + LVL_RANGE);
                        setProfession(h.prof);
                        firstPage();
                    } catch (e) { say('Nie udało się wyszukać na aukcji'); }
                }

                // ---------- pole do upuszczania ----------
                function css() {
                    const st = document.createElement('style');
                    st.textContent = `
            #sna-box{position:fixed;z-index:380;width:74px;height:74px;box-sizing:border-box;border-radius:10px;cursor:grab;user-select:none;
             display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;text-align:center;
             background:radial-gradient(circle at 50% 35%,#1d5a2b 0%,#0f2f17 70%,#0a1d0f 100%);border:1px solid #2f7a3e;color:#d9f2dc;
             font:bold 10px/1.15 "Segoe UI",Tahoma,Arial,sans-serif;box-shadow:0 0 6px rgba(60,220,100,.35),0 3px 8px rgba(0,0,0,.6);
             transition:box-shadow .15s,border-color .15s,background .15s}
            #sna-box svg{width:30px;height:30px;filter:drop-shadow(0 0 3px rgba(90,255,130,.6))}
            #sna-box:hover{border-color:#43d465;box-shadow:0 0 11px rgba(90,255,130,.7),0 3px 8px rgba(0,0,0,.6)}
            #sna-box.sna-over{border-color:#b8ff6a;background:radial-gradient(circle at 50% 35%,#2f8a45 0%,#145a26 70%,#0a2e13 100%);
             box-shadow:0 0 16px rgba(160,255,120,.9),0 3px 8px rgba(0,0,0,.6)}
            #sna-box.sna-drag{cursor:grabbing}
            #sna-hint{position:fixed;z-index:10000;width:236px;padding:1px;border-radius:12px;pointer-events:none;opacity:0;transform:translateY(4px);
             transition:opacity .15s,transform .15s;color:#d9f2dc;font:12px/1.35 "Segoe UI",Tahoma,Arial,sans-serif;
             background:linear-gradient(135deg,#2f7a3e,#0e2a16 35%,#43d465 50%,#0e2a16 65%,#2f7a3e) 0 0/300% 300%;
             animation:snaHintB 9s linear infinite;box-shadow:0 10px 26px rgba(0,0,0,.65),0 0 18px rgba(40,200,90,.18)}
            #sna-hint.show{opacity:1;transform:none}
            @keyframes snaHintB{to{background-position:300% 50%}}
            #sna-hint .h-in{border-radius:11px;padding:9px 10px 8px;
             background:radial-gradient(120% 70% at 50% 0%,rgba(60,200,100,.16),transparent 60%),linear-gradient(170deg,#0f1c13 0%,#0a120c 70%,#080d09 100%)}
            #sna-hint b{display:block;color:#b9ffb5;font-size:13px;margin-bottom:6px;text-shadow:0 0 8px rgba(80,255,120,.35)}
            #sna-hint .h-row{display:flex;gap:8px;align-items:flex-start;margin-bottom:6px}
            #sna-hint .h-key{flex:none;min-width:34px;padding:1px 5px;border-radius:6px;text-align:center;font:700 10px "Segoe UI",Tahoma,Arial,sans-serif;
             color:#06200c;background:linear-gradient(180deg,#7dff8f,#2fbf55);box-shadow:0 0 6px rgba(80,255,120,.4)}
            #sna-hint .h-row span:last-child{color:#cfe8d2}
            #sna-hint .h-lvl{color:#ffe08a;font-weight:700}
            #sna-hint .h-note{margin-top:2px;padding-top:6px;border-top:1px solid #24452c;color:#8fb397;font-size:11px}
            #sna-hint .h-note.warn{color:#ffd977}

            `;
                    document.head.appendChild(st);
                }

                const ICON =
                    '<svg viewBox="0 0 32 32" aria-hidden="true">' +
                    '<circle cx="13" cy="13" r="8.5" fill="rgba(120,255,150,.12)" stroke="#8dff8f" stroke-width="2.6"/>' +
                    '<path d="M19.5 19.5l7.5 7.5" stroke="#8dff8f" stroke-width="3.4" stroke-linecap="round"/>' +
                    '<path d="M9 14.5c.6-3 2.6-5 5.4-5.4" stroke="#e7ffd6" stroke-width="1.6" fill="none" stroke-linecap="round"/>' +
                    '</svg>';

                function loadPos() {
                    try {
                        const p = JSON.parse(localStorage.getItem(POS_KEY) || 'null');
                        if (p && isFinite(p.x) && isFinite(p.y)) return p;
                    } catch (e) { /* nic */ }
                    return { x: 8, y: 8 };
                }
                function clampPos(p) {
                    return {
                        x: Math.max(0, Math.min(p.x, window.innerWidth - 74)),
                        y: Math.max(0, Math.min(p.y, window.innerHeight - 74))
                    };
                }

                // ---------- własny dymek po najechaniu ----------
                let hint = null;
                function hintHtml() {
                    const lvl = W.hero ? W.hero.lvl : 0;
                    const from = Math.max(1, lvl - LVL_RANGE), to = lvl + LVL_RANGE;
                    const open = auctionOpen();
                    return '<div class="h-in"><b>Szukaj na aukcji</b>' +
                        '<div class="h-row"><span class="h-key">Upuść</span><span>Przeciągnij tu przedmiot z torby – pokażę na aukcji jego odpowiedniki z tej samej kategorii.</span></div>' +
                        '<div class="h-row"><span class="h-key">PPM</span><span>Oferty dla Ciebie: poziom <span class="h-lvl">' + from + '–' + to + '</span>, Twoja profesja.</span></div>' +
                        '<div class="h-note' + (open ? '' : ' warn') + '">' + (open ? 'Okno aukcji jest otwarte – możesz szukać.' : 'Najpierw otwórz okno aukcji u aukcjonera.') + '</div></div>';
                }
                function showHint(box) {
                    if (!hint) { hint = document.createElement('div'); hint.id = 'sna-hint'; document.body.appendChild(hint); }
                    hint.innerHTML = hintHtml();
                    const r = box.getBoundingClientRect();
                    const w = 238, h = hint.offsetHeight || 140;
                    // obok pola: po prawej, a gdy brak miejsca – po lewej; w pionie przycięte do ekranu
                    let x = r.right + 10;
                    if (x + w > innerWidth) x = r.left - w - 10;
                    let y = r.top + r.height / 2 - h / 2;
                    y = Math.max(6, Math.min(y, innerHeight - h - 6));
                    hint.style.left = Math.max(6, x) + 'px';
                    hint.style.top = y + 'px';
                    hint.classList.add('show');
                }
                function hideHint() { if (hint) hint.classList.remove('show'); }
                function bindHint(box) {
                    box.addEventListener('mouseenter', () => { if (!box.classList.contains('sna-drag')) showHint(box); });
                    box.addEventListener('mouseleave', hideHint);
                    box.addEventListener('mousedown', hideHint);
                }

                function build() {
                    css();
                    const box = document.createElement('div');
                    box.id = 'sna-box';
                    box.innerHTML = ICON + '<span>Szukaj na<br>aukcji</span>';
                    document.body.appendChild(box);
                    bindHint(box);

                    let pos = clampPos(loadPos());
                    const place = () => { box.style.left = pos.x + 'px'; box.style.top = pos.y + 'px'; };
                    place();
                    window.addEventListener('resize', () => { pos = clampPos(pos); place(); });

                    // przesuwanie pola (własne, bez jQuery UI)
                    let drag = false, sx = 0, sy = 0, ox = 0, oy = 0;
                    box.addEventListener('mousedown', e => {
                        if (e.button !== 0) return;
                        drag = true; sx = e.clientX; sy = e.clientY; ox = pos.x; oy = pos.y;
                        box.classList.add('sna-drag');
                        try { W.g.lock.add(LOCK); } catch (er) { /* nic */ }
                        try { if (W.Tip && W.Tip.disable) W.Tip.disable(); } catch (er) { /* nic */ }
                        e.preventDefault(); e.stopPropagation();
                    });
                    document.addEventListener('mousemove', e => {
                        if (!drag) return;
                        pos = clampPos({ x: ox + e.clientX - sx, y: oy + e.clientY - sy });
                        place();
                    });
                    document.addEventListener('mouseup', () => {
                        if (!drag) return;
                        drag = false;
                        box.classList.remove('sna-drag');
                        try { W.g.lock.remove(LOCK); } catch (er) { /* nic */ }
                        try { if (W.Tip && W.Tip.enable) W.Tip.enable(); } catch (er) { /* nic */ }
                        try { localStorage.setItem(POS_KEY, JSON.stringify(pos)); } catch (er) { /* nic */ }
                    });

                    // PPM – wyszukiwanie pod postać
                    box.addEventListener('contextmenu', e => {
                        e.preventDefault();
                        e.stopPropagation();
                        searchForHero();
                    });

                    // upuszczenie przedmiotu (przedmioty gry są przeciągane przez jQuery UI)
                    const $ = jq();
                    if ($ && $.fn && typeof $.fn.droppable === 'function') {
                        $(box).droppable({
                            accept: '.item',
                            tolerance: 'pointer',
                            over() { box.classList.add('sna-over'); },
                            out() { box.classList.remove('sna-over'); },
                            drop(ev, ui) {
                                ev.preventDefault();
                                box.classList.remove('sna-over');
                                const id = parseInt(String(ui.draggable.attr('id') || '').replace('item', ''), 10);
                                if (id) searchItem(id);
                            }
                        });
                    }
                }

                const timer = setInterval(() => {
                    if (!(W.g && W.g.init > 4 && W.hero && document.body && jq())) return;
                    clearInterval(timer);
                    build();
                }, 500);

                window.SzukajNaAukcji = { searchItem, searchForHero };
            })();
            }
        },
        {
            id: 'super_sprzedawca',
            name: 'Super Sprzedawca',
            desc: 'W sklepie przyciski 1, 2, 3 wrzucają do sprzedaży całą torbę poza chronionymi rodzajami przedmiotów; PPM na napisie – ustawienia ochrony.',
            start: function () {
            (function () {
                'use strict';

                // Zapis ustawień pod dotychczasowymi kluczami – wcześniejsze ustawienia działają dalej.
                const KEY = 'SuperSprzedawca';
                const KEY_VER = 'SuperSprzedawcaV';
                const DEFAULT_MASK = 8191; // opcje 1–13 chronione

                // Rodzaje przedmiotów chronionych przed sprzedażą. Kolejność = numer bitu w zapisie (nie zmieniać).
                // Klasy przedmiotów (cl) sprawdzone w grze: 16 konsumpcyjne, 18 klucze, 21 leczące, 22 talizmany,
                // 24 torby, 25 błogosławieństwa, 26 ulepszenia, 32 teleporty.
                const KINDS = [
                    { label: 'Mikstury (leczące)', test: (it, d) => +it.cl === 21 || /^(mikstur|lecz)/.test(d.type) },
                    { label: 'Questowe', test: (it, d) => 'quest' in d.st || /quest/.test(d.type) },
                    { label: 'Konsumpcyjne', test: (it, d) => +it.cl === 16 || /^konsumpcyjn/.test(d.type) },
                    { label: 'Klucze', test: (it, d) => +it.cl === 18 || /^klucz/.test(d.type) },
                    { label: 'Torby', test: (it, d) => +it.cl === 24 || /^torb/.test(d.type) },
                    { label: 'Złoto', test: (it, d) => /^złot/.test(d.type) },
                    { label: 'Ulepszenia', test: (it, d) => +it.cl === 26 || /^ulepszen/.test(d.type) },
                    { label: 'Związane', test: (it, d) => 'soulbound' in d.st || 'permbound' in d.st },
                    { label: 'Legendarne', test: (it, d) => d.rarity === 'legendary' },
                    { label: 'Heroiczne', test: (it, d) => d.rarity === 'heroic' },
                    { label: 'Unikatowe', test: (it, d) => d.rarity === 'unique' },
                    { label: 'Ulepszone', test: (it, d) => d.rarity === 'upgraded' },
                    { label: 'Strzały', test: (it, d) => /^strzał/.test(d.type) },
                    { label: 'Teleporty', test: (it, d) => +it.cl === 32 || /^teleport/.test(d.type) },
                    { label: 'Błogosławieństwa', test: (it, d) => +it.cl === 25 || /^błogosławieństw/.test(d.type) },
                    { label: 'Talizmany', test: (it, d) => +it.cl === 22 || /^talizman/.test(d.type) }
                ];

                // ---------- ustawienia ----------
                function readMask() {
                    let mask = DEFAULT_MASK;
                    try {
                        const raw = localStorage.getItem(KEY);
                        if (raw !== null && raw !== '' && isFinite(parseInt(raw, 10))) mask = parseInt(raw, 10);
                        // Opcje 15 (Błogosławieństwa) i 16 (Talizmany) doszły później – jednorazowo włączamy ich ochronę.
                        if (localStorage.getItem(KEY_VER) !== '2') {
                            mask |= (1 << 14) | (1 << 15);
                            localStorage.setItem(KEY, String(mask));
                            localStorage.setItem(KEY_VER, '2');
                        }
                    } catch (e) { /* nic */ }
                    return mask;
                }
                let mask = readMask();
                function writeMask(m) {
                    mask = m;
                    try { localStorage.setItem(KEY, String(m)); } catch (e) { /* nic */ }
                }

                // ---------- rozpoznawanie przedmiotu ----------
                // Rzadkość, związanie i przedmioty questowe bierzemy z danych przedmiotu (tak jak gra),
                // a z opisu (tip) tylko wiersz „Typ: …”.
                function itemStats(it) {
                    const out = {};
                    String((it && it.stat) || '').split(';').forEach(p => {
                        if (!p) return;
                        const i = p.indexOf('=');
                        out[i < 0 ? p : p.slice(0, i)] = i < 0 ? null : p.slice(i + 1);
                    });
                    return out;
                }
                const RARITIES = ['legendary', 'heroic', 'unique', 'upgraded', 'artefact'];
                function describe(it) {
                    const flat = String(it.tip || '').replace(/<[^>]+>/g, '|');
                    const m = /Typ:\s*([^|]+)/.exec(flat);
                    const st = itemStats(it);
                    // nowe przedmioty mają „rarity=…”, starsze samą nazwę rzadkości jako cechę
                    const rarity = st.rarity || RARITIES.find(r => r in st) || 'common';
                    return { type: m ? m[1].trim().toLowerCase() : '', st, rarity };
                }

                // Te same zasady, które sprawdza gra przy wrzucaniu przedmiotu do sprzedaży – dzięki temu
                // gra nie pokazuje okienka „nie można sprzedać” przy każdym takim przedmiocie.
                const UNSELLABLE = [17, 19, 25, 26, 27, 28];
                function shopTakes(it) {
                    const shop = window.g && window.g.shop;
                    if (!shop) return false;
                    if (UNSELLABLE.indexOf(+it.cl) >= 0) return false;
                    if (shop.purchase === '' || shop.purchase === undefined || shop.purchase === null) return false;
                    if (shop.purchase !== '*' && String(shop.purchase).split(',').indexOf(String(it.cl)) < 0) return false;
                    return true;
                }
                const SELL_SLOTS = 20;
                function sellSlotsUsed() {
                    const s = (window.g && window.g.shop && window.g.shop.s) || {};
                    return Object.keys(s).filter(k => s[k]).length;
                }
                function inSell(id) {
                    const s = (window.g && window.g.shop && window.g.shop.s) || {};
                    return Object.keys(s).some(k => String(s[k]) === String(id));
                }
                function isProtected(it) {
                    const d = describe(it);
                    return KINDS.some((k, bit) => (mask & (1 << bit)) && k.test(it, d));
                }

                // ---------- sprzedaż ----------
                // Torba n (0–2) to wiersze 6n…6n+5. Przedmiot trafia do koszyka sprzedaży kliknięciem, tak jak ręcznie.
                function sellBag(n) {
                    const items = (window.g && window.g.item) || {};
                    const shop = window.g && window.g.shop;
                    if (!shop) return;
                    if (shop.purchase === '' || shop.purchase === undefined || shop.purchase === null) {
                        say('Ten kupiec niczego nie skupuje');
                        return;
                    }
                    let added = 0, skipped = 0, full = false;
                    Object.keys(items).forEach(id => {
                        const it = items[id];
                        if (!it || it.loc !== 'g' || +it.st !== 0) return;
                        if (Math.floor(+it.y / 6) !== n) return;
                        const el = document.getElementById('item' + id);
                        if (!el || !el.parentElement || el.parentElement.id !== 'bag') return;
                        if (isProtected(it) || inSell(id)) return;
                        if (!shopTakes(it)) { skipped++; return; }
                        if (sellSlotsUsed() >= SELL_SLOTS) { full = true; return; }
                        el.click();
                        added++;
                    });
                    if (skipped || full) {
                        say('Do sprzedaży: ' + added + (skipped ? ', pominięto ' + skipped + ' (tego kupiec nie skupuje albo nie da się tego sprzedać)' : '') +
                            (full ? ' – koszyk sprzedaży jest pełny (20 miejsc)' : ''));
                    }
                }
                function say(t) {
                    try { if (typeof window.message === 'function') window.message(t); } catch (e) { /* nic */ }
                }

                // ---------- okno ustawień (szata menedżera H) ----------
                let cfgWin = null, draft = 0;
                const CFG_POS_KEY = 'super_sprzedawca_okno';

                function cfgCss() {
                    if (document.getElementById('ssp-css')) return;
                    const st = document.createElement('style');
                    st.id = 'ssp-css';
                    st.textContent = `
            #ssp-config{position:fixed;z-index:9600;width:440px;max-width:calc(100vw - 20px);display:none;flex-direction:column;
             background:linear-gradient(160deg,#0f1a12 0%,#0b120d 60%,#0a0f0b 100%);border:1px solid #2f7a3e;border-radius:10px;color:#d9f2dc;
             font:13px/1.35 "Segoe UI",Tahoma,Arial,sans-serif;box-shadow:0 0 0 1px rgba(0,0,0,.6),0 10px 40px rgba(0,0,0,.7),0 0 24px rgba(40,200,90,.18)}
            #ssp-config *{box-sizing:border-box}
            #ssp-config .ssp-head{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid #24452c;cursor:move;user-select:none;
             background:linear-gradient(90deg,rgba(40,170,80,.18),rgba(40,170,80,0))}
            #ssp-config .ssp-title{flex:1;font-weight:700;letter-spacing:.5px;color:#9dff9f}
            #ssp-config .ssp-x{cursor:pointer;color:#7fbf8a;font-size:16px;padding:0 4px}
            #ssp-config .ssp-x:hover{color:#fff}
            #ssp-config .ssp-body{padding:10px}
            #ssp-config .ssp-help{color:#9fc3a5;margin-bottom:10px}
            #ssp-config .ssp-help b{color:#e9ffe9}
            #ssp-config .ssp-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px}
            #ssp-config .ssp-opt{display:flex;align-items:center;gap:8px;padding:6px 8px;border:1px solid #23402a;border-radius:7px;
             background:rgba(20,40,25,.55);cursor:pointer;user-select:none;transition:border-color .15s,background .15s}
            #ssp-config .ssp-opt:hover{border-color:#3c8f4f;background:rgba(28,58,34,.65)}
            #ssp-config .ssp-opt.on{border-color:#43d465;background:rgba(30,80,42,.45)}
            #ssp-config .ssp-tgl{flex:none;width:30px;height:16px;border-radius:8px;background:#2a3a2d;position:relative;transition:background .15s}
            #ssp-config .ssp-tgl::after{content:"";position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:#8aa18e;transition:left .15s,background .15s}
            #ssp-config .ssp-opt.on .ssp-tgl{background:#1f8f3c}
            #ssp-config .ssp-opt.on .ssp-tgl::after{left:16px;background:#d8ffd0}
            #ssp-config .ssp-foot{display:flex;gap:6px;align-items:center;padding:0 10px 10px}
            #ssp-config .ssp-foot .ssp-sp{flex:1}
            #ssp-config button{cursor:pointer;padding:6px 14px;border-radius:6px;border:1px solid #2f7a3e;background:#143a1e;color:#d9f2dc;font:12px "Segoe UI",Tahoma,Arial,sans-serif}
            #ssp-config button:hover{background:#1c5129}
            #ssp-config button.ssp-save{background:#1f6a33;border-color:#43d465}
            #ssp-config button.ssp-mini{padding:4px 8px;font-size:11px}
            `;
                    document.head.appendChild(st);
                }

                function paintOptions() {
                    cfgWin.querySelectorAll('.ssp-opt').forEach(el => {
                        el.classList.toggle('on', !!(draft & (1 << +el.dataset.bit)));
                    });
                }
                function buildConfig() {
                    cfgCss();
                    cfgWin = document.createElement('div');
                    cfgWin.id = 'ssp-config';
                    cfgWin.innerHTML =
                        '<div class="ssp-head"><span class="ssp-title">Super Sprzedawca – ochrona przedmiotów</span><span class="ssp-x" title="Zamknij">✕</span></div>' +
                        '<div class="ssp-body"><div class="ssp-help">Włączone rodzaje przedmiotów <b>nie będą sprzedawane</b> przyciskami 1, 2, 3 w sklepie.</div>' +
                        '<div class="ssp-grid">' +
                        KINDS.map((k, bit) => '<div class="ssp-opt" data-bit="' + bit + '"><span class="ssp-tgl"></span><span>' + k.label + '</span></div>').join('') +
                        '</div></div>' +
                        '<div class="ssp-foot"><button class="ssp-mini ssp-all">Zaznacz wszystko</button><button class="ssp-mini ssp-none">Odznacz</button>' +
                        '<span class="ssp-sp"></span><button class="ssp-save">Zapisz</button><button class="ssp-cancel">Anuluj</button></div>';
                    document.body.appendChild(cfgWin);
                    cfgWin.addEventListener('mousedown', e => e.stopPropagation());
                    cfgWin.querySelectorAll('.ssp-opt').forEach(el => el.addEventListener('click', () => {
                        draft ^= 1 << (+el.dataset.bit);
                        paintOptions();
                    }));
                    cfgWin.querySelector('.ssp-all').addEventListener('click', () => { draft = (1 << KINDS.length) - 1; paintOptions(); });
                    cfgWin.querySelector('.ssp-none').addEventListener('click', () => { draft = 0; paintOptions(); });
                    cfgWin.querySelector('.ssp-save').addEventListener('click', () => { writeMask(draft); hideConfig(); });
                    cfgWin.querySelector('.ssp-cancel').addEventListener('click', hideConfig);
                    cfgWin.querySelector('.ssp-x').addEventListener('click', hideConfig);
                    document.addEventListener('keydown', e => {
                        if (e.key === 'Escape' && cfgWin.style.display === 'flex') hideConfig();
                    }, true);
                    // przesuwanie za nagłówek, pozycja zapamiętywana
                    const head = cfgWin.querySelector('.ssp-head');
                    let drag = false, sx = 0, sy = 0, ox = 0, oy = 0;
                    head.addEventListener('mousedown', e => {
                        if (e.target.classList.contains('ssp-x')) return;
                        drag = true; sx = e.clientX; sy = e.clientY; ox = cfgWin.offsetLeft; oy = cfgWin.offsetTop; e.preventDefault();
                    });
                    document.addEventListener('mousemove', e => {
                        if (!drag) return;
                        cfgWin.style.left = (ox + e.clientX - sx) + 'px';
                        cfgWin.style.top = (oy + e.clientY - sy) + 'px';
                    });
                    document.addEventListener('mouseup', () => {
                        if (!drag) return;
                        drag = false;
                        try { localStorage.setItem(CFG_POS_KEY, JSON.stringify({ x: cfgWin.offsetLeft, y: cfgWin.offsetTop })); } catch (er) { /* nic */ }
                    });
                }
                function showConfig() {
                    if (!cfgWin) buildConfig();
                    draft = mask;
                    paintOptions();
                    cfgWin.style.display = 'flex';
                    let p = null;
                    try { p = JSON.parse(localStorage.getItem(CFG_POS_KEY) || 'null'); } catch (e) { /* nic */ }
                    const w = cfgWin.offsetWidth || 440, h = cfgWin.offsetHeight || 420;
                    let x = p ? p.x : (window.innerWidth - w) / 2, y = p ? p.y : (window.innerHeight - h) / 2;
                    x = Math.max(0, Math.min(x, window.innerWidth - w));
                    y = Math.max(0, Math.min(y, window.innerHeight - 40));
                    cfgWin.style.left = x + 'px';
                    cfgWin.style.top = y + 'px';
                }
                function hideConfig() { if (cfgWin) cfgWin.style.display = 'none'; }

                // ---------- przyciski w oknie sklepu ----------
                // Gra przy zamknięciu sklepu czyści $("#shop>DIV") i $("#shop>SPAN"), więc przyciski
                // siedzą w elemencie <section>, którego to nie dotyka.
                function buildShopButtons(shop) {
                    if (document.getElementById('ssp-box')) return;
                    const box = document.createElement('section');
                    box.id = 'ssp-box';
                    Object.assign(box.style, { position: 'absolute', left: '0', top: '0', width: '0', height: '0', overflow: 'visible' });

                    const label = document.createElement('div');
                    label.textContent = 'Wybierz torbę do sprzedaży:';
                    label.setAttribute('tip', 'Prawym klawiszem otwierasz okno konfiguracji');
                    Object.assign(label.style, { position: 'absolute', left: '290px', top: '120px', color: 'gold', width: '70px', fontSize: '11px' });
                    label.addEventListener('contextmenu', e => { e.preventDefault(); showConfig(); });
                    box.appendChild(label);

                    [0, 1, 2].forEach(n => {
                        const b = document.createElement('div');
                        b.textContent = String(n + 1);
                        Object.assign(b.style, {
                            position: 'absolute', left: (370 + n * 30) + 'px', top: '120px', width: '20px',
                            border: '2px solid grey', color: 'white', backgroundColor: 'black', fontSize: '20px',
                            textAlign: 'center', cursor: 'pointer'
                        });
                        b.addEventListener('click', () => sellBag(n));
                        box.appendChild(b);
                    });
                    shop.appendChild(box);
                }

                const timer = setInterval(() => {
                    const shop = document.getElementById('shop');
                    if (!shop || !(window.g && window.g.item)) return;
                    clearInterval(timer);
                    buildShopButtons(shop);
                }, 500);

                window.SuperSprzedawca = {
                    sellBag, isProtected, showConfig,
                    labels: KINDS.map(k => k.label),
                    getMask: () => mask,
                    setMask: m => writeMask(m)
                };
            })();
            }
        },
        {
            id: 'atak_klawiszem',
            name: 'Atak klawiszem',
            desc: 'Atak na potwora stojącego obok jednym klawiszem: walka szybka (domyślnie E) albo turowa (domyślnie R).',
            start: function () {
            (function () {
                'use strict';

                const KEY = 'atak_klawiszem_v1';
                // Ikona: klawisz klawiatury z mieczem, w zielonej szacie menedżera
                const ICON_SVG =
                    '<svg viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
                    '<defs>' +
                    '<linearGradient id="akCap" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a7a3c"/><stop offset="1" stop-color="#0b2e14"/></linearGradient>' +
                    '<linearGradient id="akTop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f6a33"/><stop offset="1" stop-color="#103a1c"/></linearGradient>' +
                    '<linearGradient id="akBlade" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f2ffe6"/><stop offset="1" stop-color="#8dff8f"/></linearGradient>' +
                    // obramowanie z przelewającym się blaskiem (jak w oknach menedżera)
                    '<linearGradient id="akRim" x1="0" y1="0" x2="1" y2="1">' +
                    '<stop offset="0" stop-color="#1f5a2c"/><stop offset=".33" stop-color="#2f7a3e"/><stop offset=".5" stop-color="#d0ffa8"/>' +
                    '<stop offset=".67" stop-color="#2f7a3e"/><stop offset="1" stop-color="#1f5a2c"/>' +
                    '<animateTransform attributeName="gradientTransform" type="rotate" from="0 .5 .5" to="360 .5 .5" dur="6s" repeatCount="indefinite"/>' +
                    '</linearGradient>' +
                    '</defs>' +
                    '<rect x="2" y="3" width="36" height="34" rx="7" fill="url(#akCap)" stroke="url(#akRim)" stroke-width="2"/>' +
                    '<rect x="6" y="5.5" width="28" height="25" rx="5" fill="url(#akTop)" stroke="rgba(160,255,170,.35)" stroke-width="1"/>' +
                    '<g transform="translate(20 18) rotate(45) scale(1.32) translate(-20 -18)">' +
                    '<path d="M20 6.5 L22.2 9 L22.2 21.5 L17.8 21.5 L17.8 9 Z" fill="url(#akBlade)"/>' +
                    '<path d="M20 7.5 L20 21" stroke="#4fbf5f" stroke-width=".8"/>' +
                    '<rect x="14.5" y="21.3" width="11" height="2.4" rx="1.1" fill="#b8ff6a"/>' +
                    '<rect x="18.9" y="23.6" width="2.2" height="4.6" rx=".8" fill="#6fd66f"/>' +
                    '<circle cx="20" cy="29.4" r="1.7" fill="#b8ff6a"/>' +
                    '</g>' +
                    '</svg>';

                // ---------- ustawienia ----------
                function load() {
                    const def = {
                        fast: { code: 'KeyE', ctrl: false, alt: false, shift: false },   // walka szybka
                        turn: { code: 'KeyR', ctrl: false, alt: false, shift: false },   // walka turowa
                        quiet: false,                                                    // bez komunikatu po ataku
                        icon: { x: 12, y: 322 }
                    };
                    try {
                        const saved = localStorage.getItem(KEY);
                        if (saved) return Object.assign(def, JSON.parse(saved));
                        // jednorazowe przejęcie ustawień ze starego dodatku (kody klawiszy liter/cyfr)
                        const old = localStorage.getItem('af_config');
                        if (old) {
                            const [a, t, m] = old.split('|');
                            const toCode = n => { n = +n; if (n >= 65 && n <= 90) return 'Key' + String.fromCharCode(n); if (n >= 48 && n <= 57) return 'Digit' + (n - 48); return null; };
                            if (toCode(a)) def.fast.code = toCode(a);
                            if (toCode(t)) def.turn.code = toCode(t);
                            def.quiet = m === '1';
                        }
                    } catch (e) { /* nic */ }
                    return def;
                }
                const cfg = load();
                const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { /* nic */ } };

                // ---------- atak ----------
                const W = window;
                // Rodzaje NPC, które gra pozwala zaatakować (jak w menu prawego przycisku): 2, 3 i 9.
                const ATTACKABLE = [2, 3, 9];
                function adjacentMonster() {
                    const h = W.hero, npcs = (W.g && W.g.npc) || {};
                    if (!h) return null;
                    const hx = +(h.rx !== undefined ? h.rx : h.x), hy = +(h.ry !== undefined ? h.ry : h.y);
                    let best = null, bestD = 99;
                    for (const id in npcs) {
                        const n = npcs[id];
                        if (!n || ATTACKABLE.indexOf(+n.type) < 0) continue;
                        const dx = Math.abs(hx - n.x), dy = Math.abs(hy - n.y);
                        if (dx > 1 || dy > 1) continue;
                        // najbliższy: najpierw ten sam kafelek, potem obok (góra/dół/bok), na końcu po skosie
                        const d = dx + dy;
                        if (d < bestD) { best = { id, n }; bestD = d; }
                    }
                    return best;
                }
                function attack(turnBased) {
                    const m = adjacentMonster();
                    if (!m) return;
                    // walka szybka: ff=1; turowa: zwykły atak bez dodatkowych parametrów (gra nie zna już „manual”)
                    W._g('fight&a=attack' + (turnBased ? '' : '&ff=1') + '&id=-' + m.id);
                    if (cfg.quiet || typeof W.message !== 'function') return;
                    // poziom „elastyczny” (dopasowany do postaci) – tak jak pokazuje go gra
                    const lvl = m.n.elasticLevelFactor ? W.hero.lvl + m.n.elasticLevelFactor : m.n.lvl;
                    W.message('[color=lime]Atak' + (turnBased ? ' turowy' : '') + ':[/color] ' + m.n.nick + ' (' + lvl + ')');
                }

                const same = (hk, e) => !!hk && e.code === hk.code && !!e.ctrlKey === !!hk.ctrl && !!e.altKey === !!hk.alt && !!e.shiftKey === !!hk.shift;
                function typing(el) {
                    const t = el && el.tagName ? el.tagName.toLowerCase() : '';
                    return t === 'input' || t === 'textarea' || t === 'select' || (el && el.isContentEditable);
                }
                document.addEventListener('keydown', e => {
                    if (e.repeat || typing(e.target) || (W.g && W.g.battle)) return;
                    if (same(cfg.fast, e)) attack(false);
                    else if (same(cfg.turn, e)) attack(true);
                });

                // ---------- ikona (otwiera ustawienia w menedżerze) ----------
                function buildIcon() {
                    const st = document.createElement('style');
                    st.textContent = '#ak-icon{position:fixed;z-index:500;width:34px;height:34px;cursor:pointer;user-select:none;' +
                        'filter:drop-shadow(0 0 4px rgba(60,255,110,.55)) drop-shadow(0 2px 3px rgba(0,0,0,.6));transition:transform .15s,filter .2s}' +
                        '#ak-icon svg{width:100%;height:100%;display:block}' +
                        '#ak-icon:hover{filter:drop-shadow(0 0 9px rgba(90,255,130,.95)) drop-shadow(0 2px 3px rgba(0,0,0,.6))}' +
                        '#ak-icon:active{transform:translateY(2px) scale(.96)}';
                    document.head.appendChild(st);
                    const el = document.createElement('div');
                    el.id = 'ak-icon';
                    el.innerHTML = ICON_SVG;
                    el.setAttribute('tip', 'Atak klawiszem – kliknij, aby otworzyć ustawienia');
                    document.body.appendChild(el);
                    const clamp = p => ({ x: Math.max(0, Math.min(p.x, innerWidth - 34)), y: Math.max(0, Math.min(p.y, innerHeight - 34)) });
                    let pos = clamp(cfg.icon);
                    const place = () => { el.style.left = pos.x + 'px'; el.style.top = pos.y + 'px'; };
                    place();
                    let drag = false, moved = false, sx = 0, sy = 0, ox = 0, oy = 0;
                    el.addEventListener('mousedown', e => {
                        if (e.button !== 0) return;
                        drag = true; moved = false; sx = e.clientX; sy = e.clientY; ox = pos.x; oy = pos.y;
                        e.preventDefault(); e.stopPropagation();
                    });
                    document.addEventListener('mousemove', e => {
                        if (!drag) return;
                        if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 3) moved = true;
                        pos = clamp({ x: ox + e.clientX - sx, y: oy + e.clientY - sy });
                        place();
                    });
                    document.addEventListener('mouseup', () => {
                        if (!drag) return;
                        drag = false;
                        if (moved) { cfg.icon = pos; save(); return; }
                        if (W.HMenedzer && W.HMenedzer.openAddon) W.HMenedzer.openAddon('atak_klawiszem');
                    });
                }

                const timer = setInterval(() => {
                    if (!(W.g && W.g.init > 4 && W.hero && document.body)) return;
                    clearInterval(timer);
                    buildIcon();
                }, 500);

                // dostęp dla menedżera dodatków
                W.AtakKlawiszem = {
                    getCfg: () => cfg,
                    set(k, v) { cfg[k] = v; save(); }
                };
            })();
            }
        },
        {
            id: 'filtr_lupow',
            name: 'Filtr łupów',
            desc: 'W grupie sam zaznacza „Biorę” dla wybranych rodzajów łupów i ceny, resztę oddaje; opcjonalnie akceptuje łup. Ustawienia osobne dla każdej postaci.',
            start: function () {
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

                const KEY = 'filtr_lupow_v1';
                const W = window;

                // ---------- dane przedmiotu ----------
                function statsOf(it) {
                    const out = {};
                    String((it && it.stat) || '').split(';').forEach(p => {
                        if (!p) return;
                        const i = p.indexOf('=');
                        out[i < 0 ? p : p.slice(0, i)] = i < 0 ? '' : p.slice(i + 1);
                    });
                    return out;
                }
                const RARITIES = ['legendary', 'heroic', 'unique', 'upgraded', 'artefact'];
                // nowe przedmioty mają „rarity=…”, starsze samą nazwę rzadkości jako cechę
                const rarityOf = st => st.rarity || RARITIES.find(r => r in st) || 'common';

                // Rodzaje łupów. test(item, stat-tekst, cechy) → czy przedmiot należy do rodzaju.
                // prof: przy tym rodzaju można zaznaczyć „tylko na moją profesję”.
                const KINDS = [
                    { k: 'legendary', label: 'Legendarne', prof: true, test: (it, s, st) => rarityOf(st) === 'legendary' },
                    { k: 'heroic', label: 'Heroiczne', prof: true, test: (it, s, st) => rarityOf(st) === 'heroic' },
                    { k: 'unique', label: 'Unikatowe', test: (it, s, st) => rarityOf(st) === 'unique' },
                    { k: 'upgraded', label: 'Ulepszone', test: (it, s, st) => rarityOf(st) === 'upgraded' },
                    { k: 'potions', label: 'Mikstury leczące', test: (it, s, st) => 'leczy' in st || 'fullheal' in st || 'perheal' in st },
                    { k: 'arrows', label: 'Strzały', prof: true, test: (it, s, st) => +it.cl === 29 || 'ammo' in st },
                    { k: 'teleports', label: 'Teleporty', test: (it, s, st) => +it.cl === 32 || 'teleport' in st || 'custom_teleport' in st },
                    { k: 'gold', label: 'Złoto', test: (it, s, st) => 'gold' in st },
                    { k: 'runes', label: 'Smocze runy', test: (it, s, st) => 'runes' in st },
                    { k: 'runeStones', label: 'Kamienie runiczne', test: (it, s) => s.indexOf('Jeden ze składników legendarnej zbroi wykuwanej przez krasnoludy') >= 0 },
                    { k: 'blessings', label: 'Błogosławieństwa', test: (it, s) => /ttl/.test(s) },
                    { k: 'bags', label: 'Torby', test: (it, s, st) => +it.cl === 24 || 'bag' in st },
                    { k: 'neutral', label: 'Neutralne', test: it => +it.cl === 15 },
                    { k: 'keys', label: 'Klucze', test: it => +it.cl === 18 },
                    { k: 'talismans', label: 'Talizmany', test: it => +it.cl === 22 }
                ];

                // ---------- ustawienia ----------
                // Ustawienia filtra (co zbierać, cena, akceptacja, grupa) są osobne dla każdej postaci: klucz KEY_<id postaci>.
                // Wspólne (KEY) zostają tylko położenie panelu i to, czy jest rozwinięty.
                // acceptMode: 'off' | 'solo' | 'grp' | 'always' – kiedy akceptować łup automatycznie
                // mustOn: w grupie zaznaczać „Bardzo chcę”; mustAll: dla wszystkich chcianych, a nie tylko dla mojej profesji
                // profOnly: { rodzaj: true } – tylko przedmioty na moją profesję;
                // white / black: nazwy (lub ich fragmenty) zawsze brane / nigdy nie brane; groupLegend: w grupie przy legendzie tylko legenda
                const RULES = ['usePrice', 'minPrice', 'take', 'acceptMode', 'offInParty', 'mustOn', 'mustAll',
                    'profOnly', 'white', 'black', 'groupLegend'];
                const ACCEPT_MODES = [['off', 'Wyłączona'], ['solo', 'Tylko solo'], ['grp', 'Tylko w grupie'], ['always', 'Zawsze']];
                function defaults() {
                    const def = { usePrice: false, minPrice: 0, take: {}, acceptMode: 'off', offInParty: false, mustOn: true, mustAll: false,
                        profOnly: {}, white: [], black: [], groupLegend: false,
                        panel: { x: 70, y: 15 }, open: false, scale: 1 };
                    KINDS.forEach(k => { def.take[k.k] = false; });
                    return def;
                }
                const cfg = defaults();
                let charKey = null; // ustawiany, gdy gra poda id postaci
                function readJson(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
                function applyRules(d) {
                    if (!d) return;
                    // dawny włącznik „Akceptuj łup automatycznie” → tryb „Tylko solo” (bezpieczniej dla grupy)
                    if (d.acceptMode === undefined && d.autoAccept !== undefined) d = Object.assign({}, d, { acceptMode: d.autoAccept ? 'solo' : 'off' });
                    RULES.forEach(f => { if (f === 'take') cfg.take = Object.assign(defaults().take, d.take || {}); else if (d[f] !== undefined) cfg[f] = d[f]; });
                    // tylko znane rodzaje (np. usunięte „Zwykłe” znika z zapisu)
                    Object.keys(cfg.take).forEach(k => { if (!KINDS.some(x => x.k === k)) delete cfg.take[k]; });
                }
                // wspólne: panel
                (() => {
                    const d = readJson(KEY);
                    if (d && d.panel) cfg.panel = d.panel;
                    if (d && d.open !== undefined) cfg.open = !!d.open;
                    if (d && d.scale) cfg.scale = clampScale(d.scale);
                })();
                // ustawienia postaci; za pierwszym razem przejmuje dawne wspólne ustawienia (tylko jedna postać) albo stary filtr
                function loadCharacter(id) {
                    charKey = KEY + '_' + id;
                    let d = readJson(charKey);
                    if (!d) {
                        const shared = readJson(KEY);
                        if (shared && shared.take && !shared.rulesMoved) d = shared;
                    }
                    const moved = !!(readJson(KEY) || {}).rulesMoved; // dawne ustawienia już przejęła inna postać
                    if (!d && !moved) {
                        try {
                            const old = localStorage.getItem('plf_config');
                            if (old) {
                                const a = old.split(',');
                                const on = i => a[i] === 'true';
                                d = { minPrice: parseInt(a[0], 10) || 0, usePrice: on(1), take: {}, acceptMode: on(13) ? 'solo' : 'off' };
                                ['legendary', 'heroic', 'unique', 'potions', 'arrows', 'teleports', 'gold', 'runes', 'runeStones', 'blessings', 'bags']
                                    .forEach((k, i) => { d.take[k] = on(i + 2); });
                            }
                        } catch (e) { /* nic */ }
                    }
                    applyRules(d);
                    save();
                }
                const save = () => {
                    try {
                        localStorage.setItem(KEY, JSON.stringify({ panel: cfg.panel, open: !!cfg.open, scale: cfg.scale, rulesMoved: true }));
                        if (charKey) {
                            const r = {};
                            RULES.forEach(f => { r[f] = cfg[f]; });
                            localStorage.setItem(charKey, JSON.stringify(r));
                        }
                    } catch (e) { /* nic */ }
                };

                // ---------- decyzja o przedmiocie ----------
                const onList = (list, name) => {
                    const n = String(name || '').toLowerCase();
                    return (list || []).some(e => { e = String(e || '').trim().toLowerCase(); return e && n.indexOf(e) >= 0; });
                };
                // czy przedmiot pasuje do zaznaczonych reguł (rodzaje, cena, mikstury)
                function matchesRules(item) {
                    const s = String(item.stat || '');
                    if (cfg.usePrice && +item.pr >= (cfg.minPrice || 0)) return true; // cena 0 = każdy przedmiot
                    const st = statsOf(item);
                    return KINDS.some(k => cfg.take[k.k] && k.test(item, s, st));
                }
                // „Tylko moja profesja” wyklucza przedmiot całkowicie: obce strzały / heroiki / legendy nie przejdą też
                // przez inne zaznaczone rodzaje (np. Zwykłe, Unikaty) ani przez cenę
                function wrongProfession(item) {
                    if (!cfg.profOnly) return false;
                    const s = String(item.stat || ''), st = statsOf(item);
                    return KINDS.some(k => k.prof && cfg.take[k.k] && cfg.profOnly[k.k] && k.test(item, s, st)) && !fitsMyProfession(item);
                }
                // decyzja dla jednego przedmiotu; batch – cały łup (potrzebny przy „legendzie w grupie”)
                // Rzadkości „od unikatu w górę” – mają wartość niezależnie od profesji, więc zaznaczona rzadkość
                // bierze przedmiot nawet wtedy, gdy przy jego rodzaju (np. Strzały) jest „Tylko moja profesja”.
                const VALUABLE = ['unique', 'upgraded', 'heroic', 'legendary'];
                // zaznaczona rzadkość przedmiotu: 'take' – bierz, 'prof' – rzadkość ma „tylko moja profesja”, a przedmiot jest obcy, null – nie dotyczy
                function rarityDecision(item) {
                    const r = rarityOf(statsOf(item));
                    if (VALUABLE.indexOf(r) < 0 || !cfg.take[r]) return null;
                    if (cfg.profOnly && cfg.profOnly[r] && !fitsMyProfession(item)) return 'prof';
                    return 'take';
                }
                // Kolejność: listy nazw → legenda w grupie → zaznaczona cenna rzadkość → „tylko moja profesja” → pozostałe rodzaje i cena
                function wanted(item, batch) {
                    if (onList(cfg.black, item.name)) return false;   // „nigdy nie biorę” ma pierwszeństwo
                    if (onList(cfg.white, item.name)) return true;
                    const rd = rarityDecision(item);
                    if (cfg.groupLegend && W.g && W.g.party && batch && batch.some(isLegendary)) return isLegendary(item) && rd !== 'prof';
                    if (rd === 'take') return true;
                    if (rd === 'prof' || wrongProfession(item)) return false;
                    return matchesRules(item);
                }
                function fitsMyProfession(item) {
                    let st = {};
                    try { st = W.parseItemStat(item.stat) || {}; } catch (e) { /* nic */ }
                    return !st.reqp || st.reqp.indexOf(W.hero.prof) >= 0;
                }

                // Przenosi łup `id` na listę `target` (want / not / must); cudze („yours”) przedmioty gra obsługuje sama.
                function moveLoot(id, target) {
                    const L = W.g.loots;
                    if (!L) return;
                    const next = { want: [], not: [], must: [] };
                    ['want', 'not', 'must'].forEach(list => {
                        (L[list] || []).forEach(x => {
                            const el = document.getElementById('loot' + x);
                            if (el && el.classList.contains('yours')) return;
                            next[String(x) === String(id) ? target : list].push(x);
                        });
                    });
                    L.want = next.want; L.not = next.not; L.must = next.must;
                }

                // ---------- automatyczna akceptacja ----------
                function acceptNow() {
                    const m = cfg.acceptMode;
                    if (m === 'always') return true;
                    if (m === 'solo') return !W.g.party;
                    if (m === 'grp') return !!W.g.party;
                    return false;
                }
                function isLegendary(item) {
                    let st = {};
                    try { st = W.parseItemStat(item.stat) || {}; } catch (e) { /* nic */ }
                    return st.rarity === 'legendary' || 'legendary' in st;
                }
                // zabezpieczenia: przy legendzie w łupie i gdy chciane przedmioty nie zmieszczą się w torbach – nie akceptujemy sami
                function safeToAccept(batch) {
                    if (batch.some(isLegendary)) return { ok: false, why: 'w łupie jest legenda' };
                    const want = batch.filter(it => wanted(it, batch)).length;
                    const free = +W.g.freeSlots;
                    if (!isNaN(free) && want > free) return { ok: false, why: 'za mało miejsca w torbach (' + want + ' > ' + free + ')' };
                    return { ok: true };
                }
                function say(t) { try { if (typeof W.message === 'function') W.message(t); } catch (e) { /* nic */ } }

                let sendTimer = null, batch = [];
                function hookLoot() {
                    if (typeof W.lootItem !== 'function' || W.lootItem.__fl) return false;
                    const orig = W.lootItem;
                    const wrapped = function (item) {
                        const ret = orig.apply(this, arguments);
                        try {
                            // „Nie działaj w grupie”: w grupie zostawiamy łup całkowicie graczowi
                            // tylko łup z walki (gra i tak wywołuje lootItem tylko dla walki – to zabezpieczenie na przyszłość)
                            const fightLoot = W.g.loots && (!W.g.loots.source || W.g.loots.source === 'fight');
                            if (item && fightLoot && !(cfg.offInParty && W.g.party)) {
                                batch.push(item);
                                // wszystkie przedmioty z jednego łupu: najpierw zbieramy, potem jedna decyzja i jedno wysłanie wyboru
                                if (!sendTimer) {
                                    sendTimer = setTimeout(() => {
                                        sendTimer = null;
                                        const items = batch;
                                        batch = [];
                                        items.forEach(it => {
                                            if (wanted(it, items)) {
                                                // „Bardzo chcę” gra pokazuje tylko przy łupie grupowym (init > 1)
                                                if (cfg.mustOn && W.g.party && +W.g.loots.init > 1 && (cfg.mustAll || fitsMyProfession(it))) {
                                                    moveLoot(it.id, 'must');
                                                    W.setStateOnOneLootItem(it.id, 2);
                                                }
                                            } else {
                                                moveLoot(it.id, 'not');
                                                W.setStateOnOneLootItem(it.id, 0);
                                            }
                                        });
                                        let fin = acceptNow();
                                        if (fin) {
                                            const safe = safeToAccept(items);
                                            if (!safe.ok) { fin = false; say('Filtr łupów: nie akceptuję sam – ' + safe.why); }
                                        }
                                        try { W.sendLoots(fin ? 1 : 0, false); } catch (e) { /* nic */ }
                                    }, 300);
                                }
                            }
                        } catch (e) { /* błąd filtra nie psuje okna łupów */ }
                        return ret;
                    };
                    wrapped.__fl = true;
                    W.lootItem = wrapped;
                    return true;
                }

                // ---------- panel na ekranie ----------
                const IMG = 'https://micc.garmory-cdn.cloud/obrazki/itemy/';
                // rzadkości jako świecące „klejnoty”, reszta jako kafelki z ikonami przedmiotów gry
                const GEMS = [
                    { k: 'legendary', short: 'L', name: 'Legendarne', label: 'Legendy', c: '#ff7a3d' },
                    { k: 'upgraded', short: '+', name: 'Ulepszone (za walutę specjalną)', label: 'Ulepszone', c: '#ff59af' },
                    { k: 'heroic', short: 'H', name: 'Heroiczne', label: 'Heroiki', c: '#4f8dff' },
                    { k: 'unique', short: 'U', name: 'Unikatowe', label: 'Unikaty', c: '#f3d34a' }
                ];
                // rodzaje z opcją „tylko na moją profesję”
                const PROF_CHIPS = [['legendary', 'Legendy'], ['heroic', 'Heroiki'], ['arrows', 'Strzały']];
                const TILES = [
                    { k: 'potions', name: 'Mikstury', icon: 'pot/pra_m4.gif' },
                    { k: 'arrows', name: 'Strzały', icon: 'arr/strzaly387.gif' },
                    { k: 'teleports', name: 'Teleporty', icon: 'neu/kam10.gif' },
                    { k: 'gold', name: 'Złoto', icon: 'zlo/denar01.gif' },
                    { k: 'runes', name: 'Smocze runy', icon: 'sur/smocza_runa3.gif' },
                    { k: 'runeStones', name: 'Kamienie', icon: 'neu/kam9viv.gif' },
                    { k: 'blessings', name: 'Błogosł.', icon: 'ble/blo73.gif' },
                    { k: 'bags', name: 'Torby', icon: 'bag/toolsbag.gif' },
                    { k: 'neutral', name: 'Neutralne', icon: 'neu/bat_small.gif' },
                    { k: 'keys', name: 'Klucze', icon: 'neu/klucz-kie.gif' },
                    { k: 'talismans', name: 'Talizmany', icon: 'tal/tal85.gif' }
                ];
                const fmt = n => String(n || 0).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
                let panel = null;
                function css() {
                    const st = document.createElement('style');
                    st.textContent = `
            #fl-panel{position:fixed;z-index:400;width:288px;border-radius:14px;padding:1px;user-select:none;color:#d9f2dc;
             font:12px/1.3 "Segoe UI",Tahoma,Arial,sans-serif;
             background:linear-gradient(135deg,#2f7a3e,#0e2a16 35%,#43d465 50%,#0e2a16 65%,#2f7a3e) 0 0/300% 300%;
             animation:flBorder 9s linear infinite;box-shadow:0 10px 30px rgba(0,0,0,.65),0 0 22px rgba(40,200,90,.18)}
            @keyframes flBorder{0%{background-position:0% 50%}100%{background-position:300% 50%}}
            #fl-panel .fl-in{border-radius:13px;overflow:hidden;
             background:radial-gradient(120% 70% at 50% 0%,rgba(60,200,100,.16),transparent 60%),linear-gradient(170deg,#0f1c13 0%,#0a120c 70%,#080d09 100%)}
            #fl-panel .fl-head{display:flex;align-items:center;gap:8px;padding:8px 10px;cursor:move}
            #fl-panel .fl-logo{width:22px;height:22px;flex:none;filter:drop-shadow(0 0 4px rgba(90,255,130,.7))}
            #fl-panel .fl-title{flex:1;font-weight:700;letter-spacing:.4px;color:#b9ffb5;text-shadow:0 0 8px rgba(80,255,120,.35)}
            #fl-panel .fl-state{padding:2px 8px;border-radius:999px;font-size:10px;font-weight:700;letter-spacing:.3px;text-transform:uppercase;
             border:1px solid #2f7a3e;background:rgba(20,60,30,.7);color:#9dff9f}
            #fl-panel .fl-state.on{background:linear-gradient(90deg,#1f8f3c,#2fbf55);color:#05210b;border-color:#7dff8f;box-shadow:0 0 10px rgba(80,255,120,.45)}
            #fl-panel .fl-state.pause{background:rgba(90,70,10,.7);border-color:#c9a13a;color:#ffd977}
            #fl-panel .fl-chev{width:18px;height:18px;cursor:pointer;color:#7fbf8a;transition:transform .25s,color .15s;flex:none}
            #fl-panel .fl-chev:hover{color:#fff}
            #fl-panel.open .fl-chev{transform:rotate(180deg)}
            #fl-panel .fl-mini{display:flex;gap:4px;flex-wrap:wrap;padding:0 10px 8px;min-height:0}
            #fl-panel .fl-mini:empty{display:none}
            #fl-panel .fl-mini img,#fl-panel .fl-mini b{width:18px;height:18px;border-radius:5px}
            #fl-panel .fl-mini img{background:rgba(67,212,101,.15);box-shadow:0 0 0 1px rgba(67,212,101,.5)}
            #fl-panel .fl-mini b{display:flex;align-items:center;justify-content:center;font-size:10px;color:#0a0f0b}
            #fl-panel .fl-mini .fl-mprice{width:auto;padding:0 6px;background:rgba(240,200,60,.18);color:#ffd977;box-shadow:0 0 0 1px rgba(240,200,60,.5);font-weight:700}
            #fl-panel.open .fl-mini{display:none}
            #fl-panel .fl-body{display:none;padding:0 10px 10px}
            #fl-panel.open .fl-body{display:block;animation:flIn .22s ease-out}
            @keyframes flIn{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
            #fl-panel .fl-sec{margin:8px 0 5px;font-size:10px;letter-spacing:1px;text-transform:uppercase;color:#6fae7a;display:flex;align-items:center;gap:6px}
            #fl-panel .fl-sec::after{content:"";flex:1;height:1px;background:linear-gradient(90deg,#24452c,transparent)}
            #fl-panel .fl-gems{display:grid;grid-template-columns:repeat(2,1fr);gap:6px}
            #fl-panel .fl-gem{--c:#fff;position:relative;display:flex;align-items:center;gap:6px;padding:6px 5px;min-width:0;border-radius:9px;cursor:pointer;
             border:1px solid rgba(255,255,255,.08);background:rgba(255,255,255,.03);transition:all .18s}
            #fl-panel .fl-gem i{width:18px;height:18px;flex:none;transform:rotate(45deg);border-radius:4px;display:flex;align-items:center;justify-content:center;
             background:linear-gradient(135deg,rgba(255,255,255,.35),transparent 55%),var(--c);opacity:.35;transition:all .18s}
            #fl-panel .fl-gem i span{transform:rotate(-45deg);font:900 11px Georgia,serif;color:#120d05}
            #fl-panel .fl-gem em{font-style:normal;font-size:11px;color:#a9c7ae;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
            #fl-panel .fl-gem:hover{border-color:var(--c)}
            #fl-panel .fl-gem.on{border-color:var(--c);background:color-mix(in srgb,var(--c) 16%,transparent);box-shadow:0 0 12px color-mix(in srgb,var(--c) 45%,transparent)}
            #fl-panel .fl-gem.on i{opacity:1;box-shadow:0 0 10px var(--c)}
            #fl-panel .fl-gem.on em{color:#fff}
            #fl-panel .fl-tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
            #fl-panel .fl-tile{position:relative;display:flex;flex-direction:column;align-items:center;gap:3px;padding:6px 2px 5px;border-radius:9px;cursor:pointer;
             border:1px solid #1d3824;background:rgba(15,35,20,.6);transition:transform .15s,border-color .15s,background .15s,box-shadow .15s}
            #fl-panel .fl-tile img{width:30px;height:30px;object-fit:contain;filter:grayscale(.85) brightness(.75);transition:filter .2s,transform .2s}
            #fl-panel .fl-tile span{font-size:10px;color:#8fb397;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}
            #fl-panel .fl-tile:hover{transform:translateY(-2px);border-color:#3c8f4f}
            #fl-panel .fl-tile.on{border-color:#43d465;background:radial-gradient(circle at 50% 35%,rgba(67,212,101,.28),rgba(15,40,22,.8) 70%);box-shadow:0 0 12px rgba(67,212,101,.35)}
            #fl-panel .fl-tile.on img{filter:none;transform:scale(1.08)}
            #fl-panel .fl-tile.on span{color:#d8ffd0}
            #fl-panel .fl-tile.on::after{content:"✓";position:absolute;top:3px;right:5px;font-size:10px;font-weight:900;color:#7dff8f;text-shadow:0 0 6px #43d465}
            #fl-panel .fl-price{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:9px;border:1px solid #1d3824;background:rgba(15,35,20,.6)}
            #fl-panel .fl-price.on{border-color:#c9a13a;box-shadow:0 0 10px rgba(240,200,60,.18)}
            #fl-panel .fl-price img{width:20px;height:20px}
            #fl-panel .fl-price input{flex:1;min-width:0;background:transparent;border:none;border-bottom:1px dashed #3c6f47;color:#ffe08a;
             font:700 13px "Segoe UI",Tahoma,Arial,sans-serif;padding:2px 0;outline:none;text-align:right}
            #fl-panel .fl-price input:focus{border-bottom-color:#ffd24a}
            #fl-panel .fl-price small{color:#c9a13a;font-weight:700}
            #fl-panel .fl-prof{display:flex;flex-wrap:nowrap;align-items:center;gap:3px;white-space:nowrap;margin-top:6px;font-size:10px;color:#8fb397}
            #fl-panel .fl-prof span{margin-right:2px}
            #fl-panel .fl-prof b{font-weight:normal;padding:1px 6px;border-radius:8px;border:1px solid #2f6b3c;cursor:pointer;color:#9fc7a6}
            #fl-panel .fl-prof b.on{background:#1f8f3c;border-color:#43d465;color:#e2ffd8}
            #fl-panel .fl-prof b.dis{opacity:.4}
            #fl-panel .fl-sw{display:flex;align-items:center;gap:9px;padding:5px 2px;cursor:pointer}
            #fl-panel .fl-sw.fl-sub{padding-left:18px;font-size:11px}
            #fl-panel .fl-sw.fl-sub.dis{opacity:.4;pointer-events:none}
            #fl-panel .fl-acc{display:flex;align-items:center;gap:8px;padding:5px 2px;color:#cfe8d2}
            #fl-panel .fl-seg{display:flex;flex:1;border:1px solid #2f6b3c;border-radius:6px;overflow:hidden}
            #fl-panel .fl-seg b{flex:1;text-align:center;padding:3px 2px;font-size:10px;font-weight:normal;cursor:pointer;color:#9fc7a6;border-left:1px solid #2f6b3c}
            #fl-panel .fl-seg b:first-child{border-left:0}
            #fl-panel .fl-seg b.on{background:#1f8f3c;color:#e2ffd8;font-weight:bold}
            #fl-panel .fl-sw > span:last-child{flex:1;color:#cfe8d2}
            #fl-panel .fl-tg{width:32px;height:17px;border-radius:9px;background:#26362a;position:relative;flex:none;transition:background .18s;box-shadow:inset 0 1px 3px rgba(0,0,0,.6)}
            #fl-panel .fl-tg::after{content:"";position:absolute;top:2px;left:2px;width:13px;height:13px;border-radius:50%;background:#8aa18e;transition:left .18s,background .18s}
            #fl-panel .fl-sw.on .fl-tg,#fl-panel .fl-price.on .fl-tg{background:#1f8f3c;box-shadow:0 0 8px rgba(67,212,101,.5)}
            #fl-panel .fl-sw.on .fl-tg::after,#fl-panel .fl-price.on .fl-tg::after{left:17px;background:#e2ffd8}
            #fl-panel .fl-price.on .fl-tg{background:#a5821f;box-shadow:0 0 8px rgba(240,200,60,.5)}
            #fl-panel .fl-sw.warn.on .fl-tg{background:#a5821f;box-shadow:0 0 8px rgba(240,200,60,.5)}
            `;
                    document.head.appendChild(st);
                }
                const LOGO = '<svg class="fl-logo" viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="flG" x1="0" y1="0" x2="0" y2="1">' +
                    '<stop offset="0" stop-color="#d8ffb0"/><stop offset="1" stop-color="#22c34a"/></linearGradient></defs>' +
                    '<path fill="url(#flG)" d="M3 9h18l-2 11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM8 9V7a4 4 0 0 1 8 0v2h-2V7a2 2 0 0 0-4 0v2z"/>' +
                    '<path fill="#06200c" d="M12 12l1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.4z"/></svg>';
                const CHEV = '<svg class="fl-chev" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 10l5 5 5-5z"/></svg>';

                function buildPanel() {
                    css();
                    panel = document.createElement('div');
                    panel.id = 'fl-panel';
                    panel.innerHTML =
                        '<div class="fl-in">' +
                        '<div class="fl-head">' + LOGO + '<span class="fl-title">Filtr łupów</span><span class="fl-state"></span>' + CHEV + '</div>' +
                        '<div class="fl-mini"></div>' +
                        '<div class="fl-body">' +
                        '<div class="fl-sec">Rzadkość</div><div class="fl-gems">' +
                        GEMS.map(g => '<div class="fl-gem" data-k="' + g.k + '" style="--c:' + g.c + '" title="' + g.name + '"><i><span>' + g.short + '</span></i><em>' + g.label + '</em></div>').join('') +
                        '</div>' +
                        '<div class="fl-prof" title="Przy tych rodzajach biorę tylko przedmioty, które może nosić moja profesja"><span>Tylko moja profesja:</span>' +
                        PROF_CHIPS.map(([k, l]) => '<b data-k="' + k + '">' + l + '</b>').join('') + '</div>' +
                        '<div class="fl-sec">Przedmioty</div><div class="fl-tiles">' +
                        TILES.map(t => '<div class="fl-tile" data-k="' + t.k + '" title="' + t.name + '"><img src="' + IMG + t.icon + '" alt=""><span>' + t.name + '</span></div>').join('') +
                        '</div>' +
                        '<div class="fl-sec">Wartość</div>' +
                        '<div class="fl-price" title="Biorę każdy przedmiot wart co najmniej tyle (0 = wszystkie)"><span class="fl-tg"></span>' +
                        '<img src="' + IMG + 'zlo/patr_coin01.gif" alt=""><span>od</span><input type="text" class="fl-min" inputmode="numeric"><small>zł</small></div>' +
                        '<div class="fl-sec">Zachowanie</div>' +
                        '<div class="fl-acc" title="Kiedy akceptować łup automatycznie. Nigdy sam przy legendzie ani gdy łup nie zmieści się w torbach.">' +
                        '<span>Akceptuj sam</span><div class="fl-seg">' +
                        ACCEPT_MODES.map(([v, l]) => '<b data-v="' + v + '">' + l.replace('Tylko ', '').replace('w grupie', 'grupa') + '</b>').join('') + '</div></div>' +
                        '<div class="fl-sw" data-f="mustOn" title="W grupie przy chcianych przedmiotach zaznacza „Bardzo chcę”"><span class="fl-tg"></span><span>„Bardzo chcę” w grupie</span></div>' +
                        '<div class="fl-sw fl-sub" data-f="mustAll" title="Włączone: dla wszystkich chcianych przedmiotów. Wyłączone: tylko dla przedmiotów Twojej profesji"><span class="fl-tg"></span><span>dla wszystkich (nie tylko mojej profesji)</span></div>' +
                        '<div class="fl-sw" data-f="groupLegend" title="W grupie, gdy w łupie jest legenda, zaznacza tylko legendę, a resztę oddaje"><span class="fl-tg"></span><span>Legenda w grupie – tylko ona</span></div>' +
                        '<div class="fl-sw warn" data-f="offInParty" title="W grupie filtr niczego nie zaznacza ani nie akceptuje – łupy dzielisz ręcznie"><span class="fl-tg"></span><span>Nie działaj w grupie</span></div>' +
                        '</div></div>';
                    document.body.appendChild(panel);
                    wheelScale(panel, () => cfg.scale, v => { cfg.scale = v; save(); applyScale(panel, v); });

                    panel.querySelectorAll('.fl-gem, .fl-tile').forEach(el => el.addEventListener('click', () => {
                        cfg.take[el.dataset.k] = !cfg.take[el.dataset.k]; save(); sync();
                    }));
                    panel.querySelectorAll('.fl-sw').forEach(el => el.addEventListener('click', () => {
                        cfg[el.dataset.f] = !cfg[el.dataset.f]; save(); sync();
                    }));
                    panel.querySelectorAll('.fl-seg b').forEach(el => el.addEventListener('click', () => {
                        cfg.acceptMode = el.dataset.v; save(); sync();
                    }));
                    panel.querySelectorAll('.fl-prof b').forEach(el => el.addEventListener('click', () => {
                        cfg.profOnly = Object.assign({}, cfg.profOnly);
                        cfg.profOnly[el.dataset.k] = !cfg.profOnly[el.dataset.k]; save(); sync();
                    }));
                    const price = panel.querySelector('.fl-price');
                    const min = panel.querySelector('.fl-min');
                    price.querySelector('.fl-tg').addEventListener('click', () => { cfg.usePrice = !cfg.usePrice; save(); sync(); });
                    min.addEventListener('change', () => { cfg.minPrice = parseInt(min.value.replace(/\D/g, ''), 10) || 0; save(); sync(); });
                    ['keydown', 'keyup', 'keypress'].forEach(t => min.addEventListener(t, e => e.stopPropagation()));
                    panel.querySelector('.fl-chev').addEventListener('click', () => { cfg.open = !cfg.open; save(); sync(); });

                    // przesuwanie za nagłówek
                    const head = panel.querySelector('.fl-head');
                    let drag = false, sx = 0, sy = 0, ox = 0, oy = 0;
                    head.addEventListener('mousedown', e => {
                        if (e.target.closest('.fl-chev')) return;
                        drag = true; sx = e.clientX; sy = e.clientY; ox = panel.offsetLeft; oy = panel.offsetTop; e.preventDefault();
                    });
                    document.addEventListener('mousemove', e => {
                        if (!drag) return;
                        panel.style.left = Math.max(0, Math.min(innerWidth - 60, ox + e.clientX - sx)) + 'px';
                        panel.style.top = Math.max(0, Math.min(innerHeight - 30, oy + e.clientY - sy)) + 'px';
                    });
                    document.addEventListener('mouseup', () => {
                        if (!drag) return;
                        drag = false;
                        cfg.panel = { x: panel.offsetLeft, y: panel.offsetTop };
                        save();
                    });
                    panel.addEventListener('mousedown', e => e.stopPropagation());
                    panel.style.left = Math.min(cfg.panel.x, innerWidth - 60) + 'px';
                    panel.style.top = Math.min(cfg.panel.y, innerHeight - 30) + 'px';
                    sync();
                }

                // odświeża panel (także po zmianie w menedżerze dodatków)
                function sync() {
                    if (!panel) return;
                    applyScale(panel, cfg.scale);
                    panel.classList.toggle('open', !!cfg.open);
                    panel.querySelectorAll('.fl-gem, .fl-tile').forEach(el => el.classList.toggle('on', !!cfg.take[el.dataset.k]));
                    panel.querySelectorAll('.fl-sw').forEach(el => el.classList.toggle('on', !!cfg[el.dataset.f]));
                    panel.querySelectorAll('.fl-seg b').forEach(el => el.classList.toggle('on', el.dataset.v === cfg.acceptMode));
                    const sub = panel.querySelector('.fl-sub');
                    if (sub) sub.classList.toggle('dis', !cfg.mustOn);
                    panel.querySelector('.fl-price').classList.toggle('on', !!cfg.usePrice);
                    const min = panel.querySelector('.fl-min');
                    if (document.activeElement !== min) min.value = fmt(cfg.minPrice);
                    panel.querySelectorAll('.fl-prof b').forEach(el => {
                        el.classList.toggle('on', !!(cfg.profOnly && cfg.profOnly[el.dataset.k]));
                        el.classList.toggle('dis', !cfg.take[el.dataset.k]); // działa tylko przy zaznaczonym rodzaju
                    });

                    const n = KINDS.filter(k => cfg.take[k.k]).length + (cfg.usePrice ? 1 : 0) + ((cfg.white || []).length ? 1 : 0);
                    const paused = cfg.offInParty && W.g && W.g.party;
                    const st = panel.querySelector('.fl-state');
                    st.className = 'fl-state' + (paused ? ' pause' : (n ? ' on' : ''));
                    st.textContent = paused ? 'grupa – pauza' : (n ? 'aktywny · ' + n : 'wyłączony');

                    // zwinięty panel: podgląd aktywnych filtrów
                    const mini = panel.querySelector('.fl-mini');
                    let html = '';
                    GEMS.forEach(g => { if (cfg.take[g.k]) html += '<b style="background:' + g.c + ';box-shadow:0 0 6px ' + g.c + '" title="' + g.name + '">' + g.short + '</b>'; });
                    TILES.forEach(t => { if (cfg.take[t.k]) html += '<img src="' + IMG + t.icon + '" title="' + t.name + '" alt="">'; });
                    if (cfg.usePrice) html += '<b class="fl-mprice" title="Od ceny">≥ ' + fmt(cfg.minPrice) + '</b>';
                    mini.innerHTML = html;
                }

                const timer = setInterval(() => {
                    if (!(W.g && W.g.init > 4 && W.hero && W.hero.id && document.body)) return;
                    if (!charKey) loadCharacter(W.hero.id);
                    if (!hookLoot() && !(W.lootItem && W.lootItem.__fl)) return;
                    clearInterval(timer);
                    buildPanel();
                    // dołączenie do grupy / wyjście z niej zmienia podpis „grupa – pauza”
                    hjEvents().on('data', d => { if ('party' in d) setTimeout(sync, 0); });
                    setInterval(sync, 10000); // zapasowo
                }, 500);

                // dostęp dla menedżera dodatków
                W.FiltrLupow = {
                    kinds: KINDS.map(k => ({ k: k.k, label: k.label, prof: !!k.prof })),
                    getCfg: () => cfg,
                    acceptModes: ACCEPT_MODES,
                    set(k, v) { cfg[k] = v; save(); sync(); },
                    setTake(k, v) { cfg.take[k] = !!v; save(); sync(); },
                    wanted
                };
            })();
            }
        },
        {
            id: 'lepszy_czat',
            name: 'Lepszy czat',
            desc: 'Własne kolory kanałów czatu, mniejsze karty, ukrywanie kart i wybór wiadomości na czacie ogólnym (⚙ przy kartach czatu).',
            start: function () {
            (function () {
                'use strict';

                const KEY = 'lepszy_czat_v1';
                const W = window;

                const DEFAULTS = {
                    colors: {
                        global: '#e2a7a7', local: '#ffffdd', trade: '#49cfe4', clan: '#ffa500', group: '#b554ff',
                        privIncoming: '#ccff00', privOutgoing: '#ffcc00',
                        global_nick: '#ffdbdb', local_nick: '#e7d798', trade_nick: '#9ef2ff', clan_nick: '#ffa500', group_nick: '#b554ff'
                    },
                    look: { smallTabs: true, hideSystemTab: true, hideLocalTab: false, hideGlobalTab: false },
                    general: { local: true, global: false, trade: false, group: true, clan: true, system: true, private: true }
                };

                const COLOR_LABELS = [
                    ['global', 'Globalny'], ['local', 'Lokalny'], ['trade', 'Handlowy'], ['group', 'Grupowy'], ['clan', 'Klanowy'],
                    ['privIncoming', 'Prywatny – odebrane'], ['privOutgoing', 'Prywatny – wysłane'],
                    ['global_nick', 'Globalny – nick'], ['local_nick', 'Lokalny – nick'], ['trade_nick', 'Handlowy – nick'],
                    ['group_nick', 'Grupowy – nick'], ['clan_nick', 'Klanowy – nick']
                ];
                const LOOK_LABELS = [
                    ['smallTabs', 'Mniejsze karty czatu (same napisy)'], ['hideSystemTab', 'Ukryj kartę Systemowy'],
                    ['hideGlobalTab', 'Ukryj kartę Globalny'], ['hideLocalTab', 'Ukryj kartę Lokalny']
                ];
                const GENERAL_LABELS = [
                    ['local', 'Wiadomości z lokalnego'], ['global', 'Wiadomości z globalnego'], ['trade', 'Wiadomości z handlowego'],
                    ['group', 'Wiadomości z grupowego'], ['clan', 'Wiadomości z klanowego'], ['system', 'Wiadomości systemowe'],
                    ['private', 'Wiadomości prywatne']
                ];

                // ---------- ustawienia ----------
                const clone = o => JSON.parse(JSON.stringify(o));
                function merge(base, add) {
                    Object.keys(base).forEach(g => { if (add && add[g]) Object.assign(base[g], add[g]); });
                    return base;
                }
                function load() {
                    const s = clone(DEFAULTS);
                    try {
                        const saved = localStorage.getItem(KEY);
                        if (saved) return merge(s, JSON.parse(saved));
                    } catch (e) { /* nic */ }
                    return s;
                }
                const cfg = load();
                const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { /* nic */ } };

                // ---------- style czatu ----------
                const TAB_NAMES = { GENERAL: 'Ogólny', GLOBAL: 'Global', LOCAL: 'Local', TRADE: 'Handel', GROUP: 'Grupa', CLAN: 'Klan', PRIVATE: 'Priv', SYSTEM: 'System' };
                let styleEl = null;
                function applyStyle() {
                    const out = [];
                    // kolory kanałów i nicków (muszą wygrać ze stylem wpisanym przez grę)
                    COLOR_LABELS.forEach(([key]) => {
                        const [chan, part] = key.split('_');
                        let sel = '.chat-' + chan.toUpperCase() + '-message';
                        if (key === 'privIncoming') sel = '.chat-PRIVATE-message[style*="color: rgb(204, 255, 0)"]';
                        if (key === 'privOutgoing') sel = '.chat-PRIVATE-message[style*="color: rgb(255, 204, 0)"]';
                        if (part === 'nick') sel += ' .author-section';
                        out.push(sel + '{color:' + cfg.colors[key] + '!important}');
                    });
                    out.push('#chattabs .chat-channel-card.active{background:rgba(0,0,0,.5)!important}');

                    let tabsH = 64;
                    [['hideSystemTab', 'SYSTEM'], ['hideGlobalTab', 'GLOBAL'], ['hideLocalTab', 'LOCAL']].forEach(([opt, ch]) => {
                        if (cfg.look[opt]) { tabsH = 40; out.push('.chat-channel-card.' + ch + '-channel{display:none!important}'); }
                    });
                    // „body > #chat” – zmiany tylko dla dużego czatu (mały czat jest w #centerbox)
                    if (cfg.look.smallTabs) {
                        tabsH = 16;
                        out.push('body > #chat .chat-channel-card-icon{display:none!important}');
                        out.push('body > #chat #chattabs{display:flex!important;background-color:rgba(0,0,0,.2)!important;background-image:none!important;padding-left:0!important;margin:5px 0 0 5px!important}');
                        out.push('body > #chat #chattabs .chat-channel-card{width:auto!important;flex-grow:1;cursor:pointer;padding:0!important;margin:0!important}');
                        out.push('body > #chat .chat-channel-card.active::before{color:gold}');
                        Object.keys(TAB_NAMES).forEach(ch => out.push('body > #chat .chat-channel-card.' + ch + '-channel::before{font-size:12px;content:"' + TAB_NAMES[ch] + '"}'));
                    }
                    out.push('body > #chat #chattabs{height:' + tabsH + 'px!important}');
                    if (tabsH !== 64) {
                        if (!cfg.look.smallTabs) out.push('body > #chat #chattabs{border-bottom:1px solid rgba(0,0,0,.5)}');
                        out.push('body > #chat #chattxt{height:' + (460 + 64 - tabsH - 2) + 'px!important}');
                    }
                    // czat ogólny: ukrywanie wybranych rodzajów wiadomości
                    GENERAL_LABELS.forEach(([t]) => {
                        if (!cfg.general[t]) out.push('.GENERAL-message-wrapper .chat-' + t.toUpperCase() + '-message{display:none}');
                    });
                    out.push('#chatTxtContainer:not(:last-child){display:none}'); // poprawka podwójnego okna czatu
                    styleEl.textContent = out.join('\n');
                }

                // ---------- okno ustawień ----------
                let win = null, tab = 'colors';
                function uiCss() {
                    const st = document.createElement('style');
                    st.textContent = `
            #lc-win{position:fixed;z-index:9000;width:440px;max-width:calc(100vw - 20px);display:none;flex-direction:column;
             background:linear-gradient(160deg,#0f1a12 0%,#0b120d 60%,#0a0f0b 100%);border:1px solid #2f7a3e;border-radius:10px;color:#d9f2dc;
             font:13px/1.35 "Segoe UI",Tahoma,Arial,sans-serif;box-shadow:0 0 0 1px rgba(0,0,0,.6),0 10px 40px rgba(0,0,0,.7),0 0 24px rgba(40,200,90,.18)}
            #lc-win *{box-sizing:border-box}
            #lc-win .lc-head{display:flex;align-items:center;padding:8px 10px;border-bottom:1px solid #24452c;cursor:move;user-select:none;
             background:linear-gradient(90deg,rgba(40,170,80,.18),rgba(40,170,80,0))}
            #lc-win .lc-head b{flex:1;color:#9dff9f}
            #lc-win .lc-x{cursor:pointer;color:#7fbf8a;font-size:16px;padding:0 4px}
            #lc-win .lc-x:hover{color:#fff}
            #lc-win .lc-main{display:flex;min-height:300px}
            #lc-win .lc-nav{width:120px;padding:8px;border-right:1px solid #24452c;display:flex;flex-direction:column;gap:4px}
            #lc-win .lc-nav button{all:unset;cursor:pointer;padding:6px 9px;border-radius:6px;color:#a9cfae}
            #lc-win .lc-nav button:hover{background:rgba(60,200,100,.08);color:#e3ffe5}
            #lc-win .lc-nav button.on{background:rgba(60,200,100,.16);color:#b9ffb5;box-shadow:inset 2px 0 0 #43d465}
            #lc-win .lc-body{flex:1;padding:8px;max-height:60vh;overflow:auto;display:flex;flex-direction:column;gap:5px}
            #lc-win .lc-row{display:flex;align-items:center;gap:10px;padding:6px 9px;border:1px solid #23402a;border-radius:7px;background:rgba(20,40,25,.55)}
            #lc-win .lc-row > span:last-child{flex:1}
            #lc-win .lc-row.lc-sw{cursor:pointer;user-select:none}
            #lc-win .lc-row.lc-sw.on{border-color:#43d465;background:rgba(30,80,42,.45)}
            #lc-win input[type=color]{width:42px;height:24px;padding:0;border:1px solid #2a5a35;border-radius:5px;background:#07100a;cursor:pointer}
            #lc-win .lc-tgl{flex:none!important;width:30px;height:16px;border-radius:8px;background:#2a3a2d;position:relative;transition:background .15s}
            #lc-win .lc-tgl::after{content:"";position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:#8aa18e;transition:left .15s,background .15s}
            #lc-win .lc-sw.on .lc-tgl{background:#1f8f3c}
            #lc-win .lc-sw.on .lc-tgl::after{left:16px;background:#d8ffd0}
            #lc-win .lc-foot{display:flex;justify-content:flex-end;gap:6px;padding:8px 10px;border-top:1px solid #24452c}
            #lc-win button.lc-btn{cursor:pointer;padding:5px 12px;border-radius:6px;border:1px solid #2f7a3e;background:#143a1e;color:#d9f2dc;font:12px "Segoe UI",Tahoma,Arial,sans-serif}
            #lc-win button.lc-btn:hover{background:#1c5129}
            #lc-gear{position:absolute;top:-10px;left:-10px;font-size:22px;line-height:1;cursor:pointer;color:#7dff8f;text-shadow:0 0 5px rgba(60,255,110,.7);z-index:5}
            #lc-gear:hover{color:#d8ffd0}
            `;
                    document.head.appendChild(st);
                }
                function render() {
                    win.querySelectorAll('.lc-nav button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
                    const body = win.querySelector('.lc-body');
                    body.innerHTML = '';
                    if (tab === 'colors') {
                        COLOR_LABELS.forEach(([k, l]) => {
                            const r = document.createElement('label');
                            r.className = 'lc-row';
                            r.innerHTML = '<span>' + l + '</span><input type="color">';
                            const inp = r.querySelector('input');
                            inp.value = cfg.colors[k];
                            inp.addEventListener('input', () => { cfg.colors[k] = inp.value; save(); applyStyle(); });
                            body.appendChild(r);
                        });
                        return;
                    }
                    const [group, list] = tab === 'look' ? ['look', LOOK_LABELS] : ['general', GENERAL_LABELS];
                    list.forEach(([k, l]) => {
                        const r = document.createElement('div');
                        r.className = 'lc-row lc-sw' + (cfg[group][k] ? ' on' : '');
                        r.innerHTML = '<span class="lc-tgl"></span><span>' + l + '</span>';
                        r.addEventListener('click', () => {
                            cfg[group][k] = !cfg[group][k];
                            r.classList.toggle('on', cfg[group][k]);
                            save(); applyStyle();
                        });
                        body.appendChild(r);
                    });
                }
                function lock(on) {
                    try { if (W.g && W.g.lock) W.g.lock[on ? 'add' : 'remove']('lepszy_czat'); } catch (e) { /* nic */ }
                }
                function show(open) {
                    if (!win) build();
                    win.style.display = open ? 'flex' : 'none';
                    lock(open);
                    if (open) {
                        render();
                        const w = win.offsetWidth || 440, h = win.offsetHeight || 380;
                        if (!win.dataset.moved) { win.style.left = Math.max(0, (innerWidth - w) / 2) + 'px'; win.style.top = Math.max(0, (innerHeight - h) / 2) + 'px'; }
                    }
                }
                const toggle = () => show(!win || win.style.display !== 'flex');
                function build() {
                    win = document.createElement('div');
                    win.id = 'lc-win';
                    win.innerHTML =
                        '<div class="lc-head"><b>Czat – ustawienia</b><span class="lc-x" title="Zamknij">✕</span></div>' +
                        '<div class="lc-main"><div class="lc-nav"><button data-t="colors">Kolory</button><button data-t="look">Wygląd</button><button data-t="general">Czat ogólny</button></div>' +
                        '<div class="lc-body"></div></div>' +
                        '<div class="lc-foot"><button class="lc-btn lc-reset">Przywróć domyślne</button><button class="lc-btn lc-close">Zamknij</button></div>';
                    document.body.appendChild(win);
                    win.addEventListener('mousedown', e => e.stopPropagation());
                    win.querySelectorAll('.lc-nav button').forEach(b => b.addEventListener('click', () => { tab = b.dataset.t; render(); }));
                    win.querySelector('.lc-x').addEventListener('click', () => show(false));
                    win.querySelector('.lc-close').addEventListener('click', () => show(false));
                    win.querySelector('.lc-reset').addEventListener('click', () => {
                        const d = clone(DEFAULTS);
                        Object.keys(d).forEach(g => { cfg[g] = d[g]; });
                        save(); applyStyle(); render();
                    });
                    document.addEventListener('keydown', e => { if (e.key === 'Escape' && win.style.display === 'flex') show(false); }, true);
                    const head = win.querySelector('.lc-head');
                    let drag = false, sx = 0, sy = 0, ox = 0, oy = 0;
                    head.addEventListener('mousedown', e => {
                        if (e.target.classList.contains('lc-x')) return;
                        drag = true; sx = e.clientX; sy = e.clientY; ox = win.offsetLeft; oy = win.offsetTop; e.preventDefault();
                    });
                    document.addEventListener('mousemove', e => {
                        if (!drag) return;
                        win.style.left = (ox + e.clientX - sx) + 'px'; win.style.top = (oy + e.clientY - sy) + 'px';
                        win.dataset.moved = '1';
                    });
                    document.addEventListener('mouseup', () => { drag = false; });
                }

                function start() {
                    styleEl = document.createElement('style');
                    styleEl.id = 'lepszy-czat';
                    document.head.appendChild(styleEl);
                    applyStyle();
                    uiCss();
                    const tabs = document.getElementById('chattabs');
                    if (tabs && !document.getElementById('lc-gear')) {
                        const gear = document.createElement('div');
                        gear.id = 'lc-gear';
                        gear.textContent = '⚙';
                        gear.setAttribute('tip', 'Ustawienia czatu');
                        gear.addEventListener('click', toggle);
                        tabs.appendChild(gear);
                    }
                }

                const timer = setInterval(() => {
                    if (!document.head || !document.getElementById('chattabs')) return;
                    clearInterval(timer);
                    start();
                }, 500);

                W.LepszyCzat = { open: () => show(true), getCfg: () => cfg };
            })();
            }
        },
        {
            id: 'ile_expa',
            name: 'Ile expa',
            desc: 'Po walce pokazuje zdobyte doświadczenie także w procentach poziomu; żółte komunikaty wyświetla wyżej.',
            start: function () {
            (function () {
                'use strict';

                const W = window;
                const RAISE_PX = 250;   // o tyle wyżej pokazywane są żółte komunikaty gry

                const round = (v, d) => { const m = Math.pow(10, d); return Math.round(v * m) / m; };

                // Procent poziomu, jaki daje `gain` doświadczenia (progi jak w grze: poziom^4 + 10, na 1. poziomie od zera).
                function percentOfLevel(gain) {
                    const h = W.hero;
                    const lvl = +h.lvl || 1;
                    const from = lvl <= 1 ? 0 : Math.round(Math.pow(lvl - 1, 4) + 10), to = Math.round(Math.pow(lvl, 4) + 10);
                    const span = to - from;
                    if (!span) return 0;
                    const before = round((h.exp - from) / span * 100, 5);
                    const after = round((h.exp + gain - from) / span * 100, 5);
                    return round(after - before, 2);
                }

                function raiseMessages() {
                    const box = document.getElementById('msg');
                    if (!box) return;
                    const top = parseInt(getComputedStyle(box).top, 10);
                    if (isFinite(top)) box.style.top = (top - RAISE_PX) + 'px';
                }

                function hook() {
                    if (typeof W.battleMsg !== 'function' || typeof W.message !== 'function' || typeof W.fadeMsg !== 'function') return false;

                    // 1) doświadczenie z walki: „+1234 (0.57%)”
                    const origBattleMsg = W.battleMsg;
                    W.battleMsg = function (text) {
                        const ret = origBattleMsg.apply(this, arguments);
                        try {
                            const m = /\+exp=(\d+)/.exec(String(text));
                            if (m) {
                                const gain = parseInt(m[1], 10);
                                W.message('+' + gain + ' (' + percentOfLevel(gain) + '%)');
                            }
                        } catch (e) { /* nic */ }
                        return ret;
                    };

                    // 2) komunikaty wyżej: po pokazaniu nowego i po zniknięciu starego (gra wtedy znów je wyśrodkowuje)
                    const origMessage = W.message;
                    W.message = function (text) {
                        const ret = origMessage.apply(this, arguments);
                        try {
                            if (typeof W.log === 'function') W.log(text); // kopia w konsoli gry, jak dotąd
                            raiseMessages();
                        } catch (e) { /* nic */ }
                        return ret;
                    };
                    const origFade = W.fadeMsg;
                    W.fadeMsg = function () {
                        const before = W.g && W.g.msg ? Object.keys(W.g.msg).length : 0;
                        const ret = origFade.apply(this, arguments);
                        try {
                            const after = W.g && W.g.msg ? Object.keys(W.g.msg).length : 0;
                            if (after < before) raiseMessages();
                        } catch (e) { /* nic */ }
                        return ret;
                    };
                    return true;
                }

                const timer = setInterval(() => {
                    if (!(W.g && W.g.init > 4 && W.hero)) return;
                    if (hook()) clearInterval(timer);
                }, 500);
            })();
            }
        },
        {
            id: 'procenty_na_paskach',
            name: 'Procenty na paskach',
            desc: 'Procent życia i doświadczenia wypisany na paskach HP i EXP.',
            start: function () {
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
                const round1 = v => Math.round(v * 10) / 10;
                // progi doświadczenia tak jak liczy je gra: poziom^4 + 10 (na 1. poziomie od zera)
                function expRange(lvl) {
                    lvl = +lvl || 1;
                    return { from: lvl <= 1 ? 0 : Math.round(Math.pow(lvl - 1, 4) + 10), to: Math.round(Math.pow(lvl, 4) + 10) };
                }

                function makeLabel(bar, id) {
                    const s = document.createElement('span');
                    s.id = id;
                    Object.assign(s.style, { position: 'absolute', zIndex: '303', width: '114px', textAlign: 'center', fontSize: '10px', pointerEvents: 'none' });
                    bar.appendChild(s);
                    return s;
                }

                function start(life, exp) {
                    const hp = makeLabel(life, 'pnp-hp');
                    const xp = makeLabel(exp, 'pnp-exp');
                    let lastHp = '', lastXp = '';
                    const update = () => {
                        const h = W.hero;
                        if (!h || !h.maxhp) return;
                        const r = expRange(h.lvl);
                        const hpTxt = round1(h.hp / h.maxhp * 100) + '%';
                        const xpTxt = round1(Math.min(1, Math.max(0, r.to > r.from ? (h.exp - r.from) / (r.to - r.from) : 0)) * 100) + '%';
                        if (hpTxt !== lastHp) { hp.textContent = hpTxt; lastHp = hpTxt; }
                        if (xpTxt !== lastXp) { xp.textContent = xpTxt; lastXp = xpTxt; }
                    };
                    update();
                    // odświeżamy tylko wtedy, gdy serwer przyśle nowe dane postaci
                    hjEvents().on('data', d => { if (d.h) update(); });
                }

                const timer = setInterval(() => {
                    const life = document.getElementById('life1'), exp = document.getElementById('exp1');
                    if (!life || !exp || !W.hero) return;
                    clearInterval(timer);
                    start(life, exp);
                }, 500);
            })();
            }
        },
        {
            id: 'ostatnia_walka',
            name: 'Ostatnia walka',
            desc: 'PPM na ikonie koloru mapy (obok czatu) otwiera ponownie okno ostatniej walki – także po odświeżeniu gry (np. po śmierci). Kolory obrażeń i przycisk kopiowania zapisu.',
            start: function () {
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
            }
        },
        {
            id: 'usuwanie_reklamy_ni',
            name: 'Usuwanie reklamy NI',
            desc: 'Usuwa z ekranu gry reklamę nowego interfejsu.',
            start: function () {
            (function () {
                'use strict';

                // Styl chowa reklamę od razu, a obserwator usuwa ją, gdy gra ją doda (także później).
                const st = document.createElement('style');
                st.textContent = '#ni-promo{display:none!important}';
                (document.head || document.documentElement).appendChild(st);

                const removeAd = () => {
                    const ad = document.getElementById('ni-promo');
                    if (ad) ad.remove();
                };
                removeAd();
                const obs = new MutationObserver(removeAd);
                obs.observe(document.documentElement, { childList: true, subtree: true });
                // po minucie gra jest już wczytana – kończymy obserwację, styl zostaje
                setTimeout(() => obs.disconnect(), 60000);
            })();
            }
        },
        {
            id: 'menu_przedmiotow',
            name: 'Menu przedmiotów',
            desc: 'Prawy przycisk myszy na przedmiocie w torbie, ekwipunku lub depozycie: „Skopiuj nazwę” i „Skopiuj numerki” (kod przedmiotu do wklejenia na czacie).',
            start: function () {
            (function () {
                'use strict';

                const W = window;

                function say(t) { try { if (typeof W.message === 'function') W.message(t); } catch (e) { /* nic */ } }
                function worldName() {
                    try { if (W.g && W.g.worldConfig && W.g.worldConfig.getWorldName) return W.g.worldConfig.getWorldName(); } catch (e) { /* nic */ }
                    return location.hostname.split('.')[0];
                }
                // kopiowanie do schowka: najpierw nowym sposobem, a gdy przeglądarka nie pozwoli – starym
                function copy(text) {
                    const old = () => {
                        const ta = document.createElement('textarea');
                        ta.value = text;
                        ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
                        document.body.appendChild(ta);
                        ta.select();
                        let ok = false;
                        try { ok = document.execCommand('copy'); } catch (e) { /* nic */ }
                        ta.remove();
                        return ok;
                    };
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        navigator.clipboard.writeText(text).then(() => say('Skopiowano do schowka'), () => say(old() ? 'Skopiowano do schowka' : 'Nie udało się skopiować'));
                    } else {
                        say(old() ? 'Skopiowano do schowka' : 'Nie udało się skopiować');
                    }
                }
                const itemById = id => W.g && W.g.item && W.g.item[id];
                // „numerki” – kod przedmiotu w tej samej postaci, jakiej używa gra (ITEM#numer.świat); wklejony na czacie pokazuje przedmiot
                function code(it) { return 'ITEM#' + it.hid + '.' + worldName(); }

                W.MenuPrzedmiotow = {
                    copyName(id) {
                        const it = itemById(id);
                        if (it) copy(String(it.name || ''));
                        try { W.hideMenu(); } catch (e) { /* nic */ }
                    },
                    copyCode(id) {
                        const it = itemById(id);
                        if (it && it.hid) copy(code(it)); else say('Ten przedmiot nie ma numeru');
                        try { W.hideMenu(); } catch (e) { /* nic */ }
                    }
                };

                function onMenu(e) {
                    const el = e.target && e.target.closest && e.target.closest('.item');
                    // tylko torby, założony ekwipunek i depozyt – inne okna gry (np. rzemiosło) mają pod prawym przyciskiem własne menu
                    if (!el || !el.closest('#bag, #panel, #depo') || e.defaultPrevented) return;
                    const id = parseInt(String(el.id || '').replace('item', ''), 10);
                    const it = id && itemById(id);
                    if (!it || typeof W.showMenu !== 'function') return;
                    e.preventDefault();
                    const menu = [['Skopiuj nazwę', 'window.MenuPrzedmiotow.copyName(' + id + ')']];
                    if (it.hid) menu.push(['Skopiuj numerki', 'window.MenuPrzedmiotow.copyCode(' + id + ')']);
                    try { W.showMenu({ target: el }, menu, true); } catch (err) { /* nic */ }
                }

                const timer = setInterval(() => {
                    if (!(W.g && W.g.init > 4 && document.body)) return;
                    clearInterval(timer);
                    document.addEventListener('contextmenu', onMenu);
                }, 500);
            })();
            }
        },
        {
            id: 'menu_gracza_czat',
            name: 'Menu gracza na czacie',
            desc: 'Prawy przycisk myszy na nicku na czacie: dodaj do przyjaciół lub wrogów, zaproś do grupy, przekaż dowodzenie, a także „Wyszukaj profil” i „Pokaż EQ”, jeśli te dodatki są włączone.',
            start: function () {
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

                // ---------- kim jest autor wiadomości ----------
                // Gra przysyła z czatem „wizytówki” graczy (id, konto, poziom, profesja, nick). Zapamiętujemy je,
                // żeby z samego nicku na czacie wiedzieć, kogo zaprosić albo czyj profil i EQ pokazać.
                const cards = {};   // id -> wizytówka
                const byNick = {};  // nick -> id
                function remember(list) {
                    Object.keys(list || {}).forEach(k => {
                        const c = list[k];
                        if (!c || !c.id) return;
                        const card = cards[c.id] = Object.assign(cards[c.id] || {}, c);
                        if (card.nick) byNick[card.nick] = c.id;
                    });
                }
                function findPlayer(nick) {
                    const id = byNick[nick];
                    if (id && cards[id]) {
                        const c = cards[id];
                        return { id: +c.id, account: c.acc, nick, lvl: c.lvl, prof: c.prof };
                    }
                    // gracz na tej samej mapie
                    const others = (W.g && W.g.other) || {};
                    for (const k in others) {
                        const o = others[k];
                        if (o && o.nick === nick) return { id: +o.id, account: o.account, nick, lvl: o.lvl, prof: o.prof };
                    }
                    return { id: 0, account: 0, nick, lvl: '', prof: '' };
                }

                // ---------- akcje ----------
                let target = null;
                const nickParam = n => encodeURIComponent(String(n).replace(/ /g, '_'));
                const party = () => (W.g && W.g.party) || null;
                const iAmLeader = () => { const p = party(); return !!(p && W.hero && p[W.hero.id] && p[W.hero.id].r); };
                const ACTIONS = {
                    friend: p => W._g('friends&a=finvite&nick=' + nickParam(p.nick)),
                    enemy: p => W._g('friends&a=eadd&nick=' + nickParam(p.nick)),
                    invite: p => W._g('party&a=inv&id=' + p.id),
                    leader: p => W._g('party&a=give&id=' + p.id),
                    profile: p => W.SzukajProfilu && W.SzukajProfilu.open(p),
                    eq: p => W.PodgladEQ && W.PodgladEQ.open(p)
                };
                W.MenuGraczaNaCzacie = {
                    act(name) {
                        try { W.hideMenu(); } catch (e) { /* nic */ }
                        if (target && ACTIONS[name]) { try { ACTIONS[name](target); } catch (e) { /* nic */ } }
                    }
                };

                function buildMenu(p) {
                    const m = [];
                    const item = (label, name) => m.push([label, 'window.MenuGraczaNaCzacie.act("' + name + '")']);
                    item('Dodaj do przyjaciół', 'friend');
                    item('Dodaj do wrogów', 'enemy');
                    const pt = party();
                    if (p.id) {
                        if (!(pt && pt[p.id])) item('Zaproś do grupy', 'invite');
                        else if (iAmLeader()) item('Przekaż dowodzenie', 'leader');
                    }
                    // opcje innych dodatków – tylko gdy są włączone
                    if (W.SzukajProfilu && typeof W.SzukajProfilu.open === 'function') item('Wyszukaj profil', 'profile');
                    if (p.id && W.PodgladEQ && typeof W.PodgladEQ.open === 'function') item('Pokaż EQ', 'eq');
                    return m;
                }

                function onMenu(e) {
                    const el = e.target && e.target.closest && e.target.closest('.author-section, .receiver-section');
                    if (!el || !el.closest('#chat')) return;
                    // moderatorzy mają pod prawym przyciskiem własne narzędzia gry – nie przeszkadzamy
                    if (W.hero && +W.hero.uprawnienia) return;
                    const nick = String(el.textContent || '').replace(/->|[«»,:]/g, '').trim();
                    if (!nick || nick === 'null' || (W.hero && nick === W.hero.nick) || nick === 'System') return;
                    if (typeof W.showMenu !== 'function') return;
                    e.preventDefault();
                    target = findPlayer(nick);
                    try { W.showMenu({ target: el }, buildMenu(target), true); } catch (err) { /* nic */ }
                }

                hjEvents().on('data', d => { if (d.businessCards) remember(d.businessCards); });
                const timer = setInterval(() => {
                    if (!(W.g && W.g.init > 4 && document.body)) return;
                    clearInterval(timer);
                    document.addEventListener('contextmenu', onMenu);
                }, 500);
            })();
            }
        },
        {
            id: 'new_depo',
            name: 'New Depo',
            desc: 'Depozyt prywatny i klanowy: zamiana miejscami, łączenie stosów, sortowanie, wyszukiwanie, zaznaczanie grup; w prywatnym także przydziały zakładek (przycisk ND).',
            start: function () {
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

                // ===================== stałe =====================
                const KEY = 'new_depo_v1';
                const CELL = 33;            // rozmiar pola w pikselach
                const TAB_W = 14;           // kolumn w zakładce
                const TAB_H = 8;            // wierszy w zakładce
                const TABS = 16;            // zakładek w depozycie
                const ROW_TABS = 8;         // zakładek w jednym „pasie" (1–8, 9–16)
                const BAND_W = TAB_W * ROW_TABS; // 112
                const BAG_ROWS = 18;
                const EST_LATENCY_MS = 180; // szacowany czas odpowiedzi gry na ruch
                const RARITY = { common: 1, unique: 2, heroic: 3, upgraded: 4, legendary: 5, artefact: 6 };
                const SORT_KEYS = {
                    cl: 'Typ',
                    rarity: 'Rzadkość',
                    lvl: 'Poziom',
                    name: 'Nazwa',
                    ess: 'Esencje',
                    enh: 'Ulepsz.'
                };

                // ===================== ustawienia =====================
                function loadCfg() {
                    const def = {
                        enabled: true,
                        delay: 100,
                        key1: 'cl', dir1: 'asc',
                        key2: 'rarity', dir2: 'asc',
                        btn: { x: 10, y: 280 },
                        barOff: null, // przesunięcie paska względem okna depozytu (null = domyślnie nad oknem)
                        rules: {},    // przydziały zakładek: { numerZakładki(0-15): { cat, rar } }
                        evict: false, // „wyrzuć resztę"
                        rareFirst: true,
                        profOrder: ['w', 'p', 'b', 'h', 't', 'm'],
                        rulesWin: { x: 300, y: 120 }
                    };
                    try { return Object.assign(def, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return def; }
                }
                const cfg = loadCfg();
                const saveCfg = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { /* nic */ } };

                // ===================== pomocnicze =====================
                const sleep = ms => new Promise(r => setTimeout(r, ms));
                const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
                function msg(t) { try { if (typeof window.message === 'function') window.message(t); } catch (e) { /* nic */ } }

                function stats(it) {
                    const out = {};
                    String((it && it.stat) || '').split(';').forEach(p => {
                        if (!p) return;
                        const i = p.indexOf('=');
                        if (i === -1) out[p] = ''; else out[p.slice(0, i)] = p.slice(i + 1);
                    });
                    return out;
                }

                const depoOpen = () => !!(window.g && window.g.depo && window.g.depo.vis);
                // depozyt klanowy: przedmioty mają loc „c” i gra używa poleceń clan&a=depo&op=item_…
                const isClan = () => !!(window.g && window.g.depo && window.g.depo.clan);
                const DLOC = () => (isClan() ? 'c' : 'd');
                function depoCmd(op, id, x, y) {
                    const xy = (x === undefined ? '' : '&x=' + x + '&y=' + y);
                    return isClan() ? 'clan&a=depo&op=item_' + op + '&id=' + id + xy : 'depo&' + op + '=' + id + xy;
                }
                const isActive = () => cfg.enabled && depoOpen();

                // Współrzędne: „serwerowe" (x, y) jak w g.item oraz „ekranowe" (dx, row):
                // zakładki 1–8 leżą obok siebie (dx 0–111), zakładki 9–16 to drugi pas (dx 112–223 ↔ y 8–15).
                function toDisp(x, y) {
                    x = +x; y = +y;
                    return y >= TAB_H ? { dx: x + BAND_W, row: y - TAB_H } : { dx: x, row: y };
                }
                function toSrv(dx, row) {
                    return dx >= BAND_W ? { x: dx - BAND_W, y: row + TAB_H } : { x: dx, y: row };
                }
                const cellKey = (dx, row) => dx + ':' + row;
                const tabOf = dx => Math.floor(dx / TAB_W);

                function depoItems() {
                    const g = window.g;
                    if (!g || !g.item) return [];
                    return Object.values(g.item).filter(it => it && it.loc === DLOC());
                }
                function itemDisp(it) { return toDisp(it.x, it.y); }

                function sectionEls() { return Array.from(document.querySelectorAll('#depo-sections .d-section')); }
                function unlockedTabs() {
                    const els = sectionEls();
                    let n = els.length
                        ? els.filter(e => !e.classList.contains('notExists') && !e.classList.contains('depoUpgrade')).length
                        : Math.max(1, +(window.g.depo.size || 1));
                    // w klanowym tylko zakładki, które ranga pozwala oglądać
                    if (isClan() && +window.g.depo.visibleTabs > 0) n = Math.min(n, +window.g.depo.visibleTabs);
                    return n;
                }
                function tabUsable(tab) {
                    if (tab < 0 || tab >= TABS || tab >= unlockedTabs()) return false;
                    const el = sectionEls()[tab];
                    return !(el && el.classList.contains('not-loaded-items'));
                }
                const curTab = () => Math.max(0, (+window.g.depo.section || 1) - 1);

                // Mapa zajętości: klucz pola -> id przedmiotu
                function occupancy() {
                    const m = new Map();
                    depoItems().forEach(it => { const d = itemDisp(it); m.set(cellKey(d.dx, d.row), String(it.id)); });
                    return m;
                }

                function freeCells(preferTab) {
                    const occ = occupancy();
                    const out = [];
                    const tabs = [];
                    if (preferTab !== undefined) tabs.push(preferTab);
                    for (let t = 0; t < TABS; t++) if (t !== preferTab) tabs.push(t);
                    tabs.forEach(t => {
                        if (!tabUsable(t)) return;
                        for (let row = 0; row < TAB_H; row++) {
                            for (let c = 0; c < TAB_W; c++) {
                                const dx = t * TAB_W + c;
                                if (!occ.has(cellKey(dx, row))) out.push({ dx, row });
                            }
                        }
                    });
                    return out;
                }

                // ===================== komunikacja z grą =====================
                let origG = null;
                let internal = false;

                function request(task) {
                    return new Promise(resolve => {
                        let done = false;
                        const fin = () => { if (!done) { done = true; resolve(); } };
                        internal = true;
                        try { origG(task, fin); } catch (e) { fin(); } finally { internal = false; }
                        setTimeout(fin, 4000);
                    });
                }

                let abortFlag = false;
                class StopError extends Error {}

                function nameOf(id) {
                    const it = window.g.item[id];
                    return it ? it.name : 'przedmiot';
                }

                // Wysyła ruch, sprawdza czy gra go przyjęła; po dwóch odrzuceniach przerywa.
                async function verified(task, check, id) {
                    for (let attempt = 0; attempt < 2; attempt++) {
                        if (abortFlag) throw new StopError('Przerwano');
                        await request(task);
                        if (cfg.delay > 0) await sleep(cfg.delay);
                        if (check()) return;
                        await sleep(150);
                        if (check()) return;
                    }
                    throw new StopError('Gra odrzuciła ruch przedmiotu: ' + nameOf(id));
                }

                function moveInDepo(id, dx, row) {
                    const s = toSrv(dx, row);
                    return verified(depoCmd('move', id, s.x, s.y), () => {
                        const it = window.g.item[id];
                        return !!it && it.loc === DLOC() && +it.x === s.x && +it.y === s.y;
                    }, id);
                }
                function depoToBag(id, bx, by) {
                    return verified(depoCmd('get', id, bx, by), () => {
                        const it = window.g.item[id];
                        return !!it && it.loc === 'g';
                    }, id);
                }
                function bagToDepo(id, dx, row) {
                    const s = toSrv(dx, row);
                    return verified(depoCmd('put', id, s.x, s.y), () => {
                        const it = window.g.item[id];
                        return !!it && it.loc === DLOC() && +it.x === s.x && +it.y === s.y;
                    }, id);
                }

                function freeBagSlots(n) {
                    const b = (window.g && window.g.bags) || [];
                    const used = new Set(Object.values(window.g.item)
                        .filter(it => it && it.loc === 'g' && +it.st === 0 && +it.y < BAG_ROWS)
                        .map(it => it.x + ':' + it.y));
                    const out = [];
                    for (let bag = 0; bag < 3 && out.length < n; bag++) {
                        const capRaw = Array.isArray(b[bag]) ? +b[bag][0] : +b[bag];
                        const cap = isFinite(capRaw) ? Math.min(capRaw, 42) : 0;
                        for (let i = 0; i < cap && out.length < n; i++) {
                            const x = i % 7, y = Math.floor(i / 7) + bag * 6;
                            if (!used.has(x + ':' + y)) out.push({ x, y });
                        }
                    }
                    return out;
                }

                // ===================== planowanie przestawień =====================
                // plan: Map id -> {dx,row}. Zwraca listę ruchów [{id, dx, row}] albo rzuca błąd, gdy brak wolnego pola.
                function planMoves(plan, bufferTab) {
                    const pos = new Map();     // id -> key
                    const at = new Map();      // key -> id
                    depoItems().forEach(it => {
                        const d = itemDisp(it); const k = cellKey(d.dx, d.row);
                        pos.set(String(it.id), k); at.set(k, String(it.id));
                    });
                    const dest = new Map();
                    plan.forEach((d, id) => dest.set(String(id), cellKey(d.dx, d.row)));
                    const destKeys = new Set(dest.values());
                    const free = freeCells(bufferTab).map(c => cellKey(c.dx, c.row));
                    const moves = [];
                    const parse = k => { const [dx, row] = k.split(':').map(Number); return { dx, row }; };
                    const doMove = (id, k) => {
                        const from = pos.get(id);
                        at.delete(from); at.set(k, id); pos.set(id, k);
                        const p = parse(k);
                        moves.push({ id, dx: p.dx, row: p.row });
                    };
                    let guard = 0;
                    for (;;) {
                        if (++guard > 5000) throw new Error('Zbyt skomplikowane przestawienie');
                        const pending = [...dest.entries()].filter(([id, k]) => pos.get(id) !== k);
                        if (!pending.length) break;
                        const ready = pending.find(([, k]) => !at.has(k));
                        if (ready) { doMove(ready[0], ready[1]); continue; }
                        // cykl – jeden przedmiot odkładamy na wolne pole spoza celów
                        const buf = free.find(k => !at.has(k) && !destKeys.has(k));
                        if (!buf) throw new Error('Potrzebne jest co najmniej jedno wolne pole w depozycie');
                        doMove(pending[0][0], buf);
                    }
                    return moves;
                }

                async function runMoves(moves, onStep) {
                    for (let i = 0; i < moves.length; i++) {
                        const m = moves[i];
                        await moveInDepo(m.id, m.dx, m.row);
                        if (onStep) onStep(i + 1, moves.length);
                    }
                }

                let busy = false;
                async function job(fn) {
                    if (busy) { msg('New Depo: poczekaj, trwa poprzednia operacja'); return; }
                    busy = true;
                    abortFlag = false;
                    try {
                        await fn();
                    } catch (e) {
                        msg('New Depo: ' + (e && e.message ? e.message : 'błąd'));
                    } finally {
                        busy = false;
                        abortFlag = false;
                        refreshSortButton();
                        refreshRulesButton();
                    }
                }

                // ===================== zamiana i łączenie =====================
                function canStack(a, b) {
                    if (!a || !b || a.id === b.id || String(a.tpl) !== String(b.tpl)) return false;
                    const sa = stats(a), sb = stats(b);
                    if (sa.cansplit !== '1' || sb.cansplit !== '1') return false;
                    if (!sb.amount || !sb.capacity) return false;
                    return +sb.amount < +sb.capacity;
                }

                function swapItems(idA, idB) {
                    return job(async () => {
                        const a = window.g.item[idA], b = window.g.item[idB];
                        if (!a || !b) return;
                        const da = itemDisp(a), db = itemDisp(b);
                        const plan = new Map([[String(idA), db], [String(idB), da]]);
                        const moves = planMoves(plan, tabOf(da.dx));
                        await runMoves(moves);
                    });
                }

                function mergeItems(srcId, dstId) {
                    return job(async () => {
                        const src = window.g.item[srcId], dst = window.g.item[dstId];
                        if (!src || !dst) return;
                        const slots = freeBagSlots(2);
                        if (slots.length < 2) throw new Error('Do łączenia stosów potrzebne są 2 wolne miejsca w torbie');
                        const ds = itemDisp(src), dd = itemDisp(dst);
                        msg('New Depo: łączę stosy');
                        await depoToBag(dstId, slots[0].x, slots[0].y);
                        await depoToBag(srcId, slots[1].x, slots[1].y);
                        const before = +stats(window.g.item[dstId]).amount;
                        const t = window.g.item[dstId];
                        await request('moveitem&st=0&id=' + srcId + '&x=' + t.x + '&y=' + t.y);
                        if (cfg.delay > 0) await sleep(cfg.delay);
                        await sleep(150);
                        const after = window.g.item[dstId] ? +stats(window.g.item[dstId]).amount : before;
                        // stos docelowy wraca na swoje pole
                        await bagToDepo(dstId, dd.dx, dd.row);
                        // reszta (jeśli się nie zmieściła) wraca na pole źródłowe
                        const rest = window.g.item[srcId];
                        if (rest && rest.loc === 'g') await bagToDepo(srcId, ds.dx, ds.row);
                        if (after <= before) throw new Error('Gra nie połączyła stosów – przedmioty wróciły na swoje miejsca');
                        msg('New Depo: połączono');
                    });
                }

                // ===================== sortowanie =====================
                function sortValue(it, key) {
                    const s = stats(it);
                    switch (key) {
                        case 'cl': return +it.cl || 0;
                        case 'rarity': return RARITY[s.rarity] || 1;
                        case 'lvl': return s.lvl !== undefined ? +s.lvl : null;
                        case 'name': return String(it.name || '');
                        case 'ess':
                            if (typeof it.salvageItems === 'number') return it.salvageItems;
                            if (/esencj/i.test(it.name || '') && s.amount) return +s.amount;
                            return null;
                        case 'enh':
                            return typeof it.enhancementPoints === 'number' ? it.enhancementPoints : null;
                        default: return null;
                    }
                }
                function compareBy(key, dir) {
                    const d = dir === 'desc' ? -1 : 1;
                    return (a, b) => {
                        const va = sortValue(a, key), vb = sortValue(b, key);
                        // brak wartości (np. dla esencji) – zawsze na końcu, niezależnie od kierunku
                        const na = va === null || va === undefined, nb = vb === null || vb === undefined;
                        if (na || nb) return na === nb ? 0 : (na ? 1 : -1);
                        if (typeof va === 'string') return va.localeCompare(vb, 'pl') * d;
                        return (va - vb) * d;
                    };
                }
                function sorter() {
                    const c1 = compareBy(cfg.key1, cfg.dir1);
                    const c2 = cfg.key2 ? compareBy(cfg.key2, cfg.dir2) : () => 0;
                    const byName = compareBy('name', 'asc');
                    return (a, b) => c1(a, b) || c2(a, b) || byName(a, b) || ((+a.id) - (+b.id));
                }

                function planSort() {
                    const tab = curTab();
                    if (!tabUsable(tab)) throw new Error('Ta zakładka nie jest dostępna');
                    const items = depoItems().filter(it => tabOf(itemDisp(it).dx) === tab).sort(sorter());
                    if (items.length >= TAB_W * TAB_H) throw new Error('Sortowanie wymaga co najmniej jednego wolnego pola w zakładce');
                    const plan = new Map();
                    items.forEach((it, i) => {
                        plan.set(String(it.id), { dx: tab * TAB_W + (i % TAB_W), row: Math.floor(i / TAB_W) });
                    });
                    const moves = planMoves(plan, tab);
                    return { count: items.length, moves };
                }

                function startSort() {
                    if (busy) { abortFlag = true; msg('New Depo: przerywam…'); return; }
                    let p;
                    try { p = planSort(); } catch (e) { msg('New Depo: ' + e.message); return; }
                    if (!p.moves.length) { msg('New Depo: zakładka jest już posortowana'); return; }
                    const secs = Math.ceil(p.moves.length * (cfg.delay + EST_LATENCY_MS) / 1000);
                    confirmBox(
                        'Sortowanie zakładki ' + (curTab() + 1) + '<br>' +
                        '<small>Przedmiotów: <b>' + p.count + '</b> · ruchów: <b>' + p.moves.length + '</b> · około <b>' + fmtTime(secs) + '</b></small>',
                        'Sortuj',
                        () => job(async () => {
                            // plan liczymy jeszcze raz – depozyt mógł się zmienić w międzyczasie
                            const fresh = planSort();
                            await runMoves(fresh.moves, (i, n) => setSortProgress(i, n));
                            msg('New Depo: sortowanie zakończone');
                        })
                    );
                }
                function fmtTime(s) { return s < 60 ? s + ' s' : Math.floor(s / 60) + ' min ' + (s % 60) + ' s'; }

                // ===================== przydziały zakładek =====================
                // Typy wg numeru klasy przedmiotu (cl) – sprawdzone w grze.
                const EQ_TYPES = [
                    [1, 'Jednoręczne'], [2, 'Dwuręczne'], [3, 'Półtoraręczne'], [5, 'Pomocnicze'], [6, 'Różdżki'],
                    [7, 'Orby magiczne'], [4, 'Dystansowe'], [14, 'Tarcze'], [29, 'Strzały'], [8, 'Zbroje'],
                    [9, 'Hełmy'], [10, 'Buty'], [11, 'Rękawice'], [12, 'Pierścienie'], [13, 'Naszyjniki']
                ];
                const OTHER_TYPES = [
                    [25, 'Błogosławieństwa'], [16, 'Konsumpcyjne'], [21, 'Leczące'], [32, 'Teleporty'], [26, 'Ulepszenia'],
                    [22, 'Talizmany'], [15, 'Neutralne'], [18, 'Klucze'], [24, 'Torby']
                ];
                const EQ_CL = EQ_TYPES.map(t => t[0]);
                const TYPE_ORDER = new Map([...EQ_TYPES, ...OTHER_TYPES].map((t, i) => [t[0], i]));
                const RARITY_NAMES = [['', 'dowolna'], ['common', 'pospolite'], ['unique', 'unikatowe'], ['heroic', 'heroiczne'],
                    ['upgraded', 'ulepszone'], ['legendary', 'legendarne'], ['artefact', 'artefakty']];
                const PROFS = { w: 'Wojownik', p: 'Paladyn', b: 'Tancerz ostrzy', h: 'Łowca', t: 'Tropiciel', m: 'Mag' };

                function catOptions() {
                    return '<option value="">— brak —</option>' +
                        '<option value="eq">Ekwipunek (wszystko)</option>' +
                        '<optgroup label="Ekwipunek">' + EQ_TYPES.map(([c, n]) => '<option value="cl:' + c + '">' + n + '</option>').join('') + '</optgroup>' +
                        '<optgroup label="Inne">' + OTHER_TYPES.map(([c, n]) => '<option value="cl:' + c + '">' + n + '</option>').join('') + '</optgroup>';
                }
                function ruleMatches(rule, it) {
                    if (!rule || !rule.cat) return false;
                    const cl = +it.cl;
                    if (rule.cat === 'eq') { if (!EQ_CL.includes(cl)) return false; }
                    else if (rule.cat.startsWith('cl:')) { if (cl !== +rule.cat.slice(3)) return false; }
                    else return false;
                    if (rule.rar && (stats(it).rarity || 'common') !== rule.rar) return false;
                    return true;
                }
                const ruleScore = r => (r.cat === 'eq' ? 1 : 2) + (r.rar ? 1 : 0);
                function activeRules() {
                    const out = [];
                    Object.entries(cfg.rules || {}).forEach(([t, r]) => {
                        const tab = +t;
                        if (r && r.cat && tab < unlockedTabs()) out.push({ tab, rule: r });
                    });
                    return out;
                }
                // Najbardziej szczegółowy przydział wygrywa (np. „Hełmy legendarne" przed „Ekwipunek").
                function ruleTabFor(it, rules) {
                    let best = null;
                    rules.forEach(r => {
                        if (!ruleMatches(r.rule, it)) return;
                        if (!best || ruleScore(r.rule) > ruleScore(best.rule) || (ruleScore(r.rule) === ruleScore(best.rule) && r.tab < best.tab)) best = r;
                    });
                    return best ? best.tab : -1;
                }
                function profIndex(it) {
                    const req = stats(it).reqp;
                    if (!req) return cfg.profOrder.length; // dla wszystkich klas – na końcu
                    let best = cfg.profOrder.length;
                    for (const ch of req) { const i = cfg.profOrder.indexOf(ch); if (i >= 0 && i < best) best = i; }
                    return best;
                }
                // Kolejność w zakładce z przydziałem: typ → rzadkość → klasa → poziom → nazwa
                function ruleSorter() {
                    return (a, b) => {
                        const ta = TYPE_ORDER.has(+a.cl) ? TYPE_ORDER.get(+a.cl) : 100 + (+a.cl);
                        const tb = TYPE_ORDER.has(+b.cl) ? TYPE_ORDER.get(+b.cl) : 100 + (+b.cl);
                        if (ta !== tb) return ta - tb;
                        const ra = RARITY[stats(a).rarity] || 1, rb = RARITY[stats(b).rarity] || 1;
                        if (ra !== rb) return cfg.rareFirst ? rb - ra : ra - rb;
                        const pa = profIndex(a), pb = profIndex(b);
                        if (pa !== pb) return pa - pb;
                        const la = +stats(a).lvl || 0, lb = +stats(b).lvl || 0;
                        if (la !== lb) return lb - la;
                        return String(a.name).localeCompare(String(b.name), 'pl') || ((+a.id) - (+b.id));
                    };
                }
                function tabCells(tab) {
                    const out = [];
                    for (let row = 0; row < TAB_H; row++) for (let c = 0; c < TAB_W; c++) out.push({ dx: tab * TAB_W + c, row });
                    return out;
                }

                function planRules() {
                    const rules = activeRules();
                    if (!rules.length) throw new Error('Nie ustawiono żadnego przydziału zakładek');
                    const skipped = rules.filter(r => !tabUsable(r.tab)).map(r => r.tab + 1);
                    const usable = rules.filter(r => tabUsable(r.tab));
                    if (!usable.length) throw new Error('Zakładki z przydziałem nie są wczytane – otwórz je raz');
                    const ruleTabs = new Set(usable.map(r => r.tab));
                    const items = depoItems().filter(it => tabUsable(tabOf(itemDisp(it).dx)));
                    const assigned = new Map(); // tab -> items
                    const home = new Map();     // id -> tab z przydziałem
                    usable.forEach(r => assigned.set(r.tab, []));
                    items.forEach(it => {
                        const t = ruleTabFor(it, usable);
                        if (t >= 0) { assigned.get(t).push(it); home.set(String(it.id), t); }
                    });
                    assigned.forEach(list => list.sort(ruleSorter()));
                    const evict = !!cfg.evict;
                    const posKey = it => { const d = itemDisp(it); return cellKey(d.dx, d.row); };

                    // Przedmioty, które zostają na swoim polu w zakładce z przydziałem (bez „wyrzuć resztę").
                    let stay = new Set();
                    if (!evict) items.forEach(it => {
                        const t = tabOf(itemDisp(it).dx);
                        if (ruleTabs.has(t) && !home.has(String(it.id))) stay.add(String(it.id));
                    });
                    let plan, overflow, guard = 0;
                    for (;;) {
                        plan = new Map(); overflow = [];
                        const stayKeys = new Set(items.filter(it => stay.has(String(it.id))).map(posKey));
                        assigned.forEach((list, tab) => {
                            const cells = tabCells(tab).filter(c => !stayKeys.has(cellKey(c.dx, c.row)));
                            list.forEach((it, i) => {
                                if (stay.has(String(it.id))) return;
                                if (i < cells.length) plan.set(String(it.id), cells[i]);
                                else overflow.push(it);
                            });
                        });
                        // nadmiar leżący w cudzej zakładce z przydziałem – bez „wyrzuć resztę" zostaje na miejscu
                        const add = evict ? [] : overflow.filter(it => ruleTabs.has(tabOf(itemDisp(it).dx)) && !stay.has(String(it.id)));
                        if (!add.length || ++guard > 10) break;
                        add.forEach(it => stay.add(String(it.id)));
                    }

                    // „Wyrzuć resztę": obce przedmioty z zakładek z przydziałem idą na wolne pola pozostałych zakładek, od zakładki 1.
                    let evicted = 0;
                    if (evict) {
                        const overflowIds = new Set(overflow.map(it => String(it.id)));
                        const toEvict = items.filter(it => {
                            const id = String(it.id);
                            if (plan.has(id)) return false;
                            return ruleTabs.has(tabOf(itemDisp(it).dx)) && (!home.has(id) || overflowIds.has(id));
                        });
                        if (toEvict.length) {
                            const destKeys = new Set([...plan.values()].map(c => cellKey(c.dx, c.row)));
                            const stillThere = new Set(items.filter(it => !plan.has(String(it.id)) && !toEvict.includes(it)).map(posKey));
                            const cells = [];
                            for (let t = 0; t < TABS && cells.length < toEvict.length; t++) {
                                if (ruleTabs.has(t) || !tabUsable(t)) continue;
                                tabCells(t).forEach(c => {
                                    const k = cellKey(c.dx, c.row);
                                    if (!stillThere.has(k) && !destKeys.has(k)) cells.push(c);
                                });
                            }
                            if (cells.length < toEvict.length) {
                                throw new Error('Za mało miejsca w zakładkach bez przydziału, żeby wyrzucić resztę (brakujące pola: ' + (toEvict.length - cells.length) + ')');
                            }
                            toEvict.forEach((it, i) => plan.set(String(it.id), cells[i]));
                            evicted = toEvict.length;
                        }
                    }
                    const overflowLeft = overflow.filter(it => !plan.has(String(it.id))).length;
                    const moves = planMoves(plan, usable[0].tab);
                    const placed = [...plan.keys()].filter(id => home.has(id)).length;
                    return { moves, placed, evicted, overflow: overflowLeft, skipped };
                }

                function startRules() {
                    if (busy) { abortFlag = true; msg('New Depo: przerywam…'); return; }
                    if (isClan()) { msg('New Depo: przydziały zakładek działają tylko w depozycie prywatnym'); return; }
                    let p;
                    try { p = planRules(); } catch (e) { msg('New Depo: ' + e.message); return; }
                    if (!p.moves.length) {
                        msg('New Depo: wszystko jest już na swoim miejscu' + (p.overflow ? ' (nie zmieściło się: ' + p.overflow + ')' : ''));
                        return;
                    }
                    const secs = Math.ceil(p.moves.length * (cfg.delay + EST_LATENCY_MS) / 1000);
                    confirmBox(
                        'Rozmieszczenie według przydziałów<br><small>' +
                        'Do zakładek z przydziałem: <b>' + p.placed + '</b>' +
                        (cfg.evict ? ' · wyrzucone: <b>' + p.evicted + '</b>' : '') +
                        '<br>Ruchów: <b>' + p.moves.length + '</b> · około <b>' + fmtTime(secs) + '</b>' +
                        (p.overflow ? '<br>Nie zmieści się (zostanie na miejscu): <b>' + p.overflow + '</b>' : '') +
                        (p.skipped.length ? '<br>Pominięte niewczytane zakładki: ' + p.skipped.join(', ') : '') +
                        '</small>',
                        'Rozmieść',
                        () => job(async () => {
                            const fresh = planRules();
                            await runMoves(fresh.moves, (i, n) => setRulesProgress(i, n));
                            msg('New Depo: rozmieszczanie zakończone');
                        })
                    );
                }

                let rulesBtn = null, rulesWin = null;
                function setRulesProgress(i, n) {
                    if (!rulesBtn) return;
                    rulesBtn.classList.add('dp-running');
                    rulesBtn.textContent = 'Przerwij (' + i + '/' + n + ')';
                }
                function refreshRulesButton() {
                    if (!rulesBtn) return;
                    rulesBtn.classList.toggle('dp-running', busy);
                    rulesBtn.textContent = busy ? 'Przerwij' : 'Rozmieść';
                }

                function rulesSummary() {
                    const r = activeRules();
                    if (!r.length) return 'brak przydziałów';
                    const name = rule => {
                        const all = [['eq', 'Ekwipunek'], ...[...EQ_TYPES, ...OTHER_TYPES].map(([c, n]) => ['cl:' + c, n])];
                        const n = (all.find(a => a[0] === rule.cat) || [, '?'])[1];
                        const rr = RARITY_NAMES.find(x => x[0] === rule.rar);
                        return n + (rule.rar ? ' (' + rr[1] + ')' : '');
                    };
                    return r.map(x => (x.tab + 1) + ': ' + name(x.rule)).join(' · ');
                }

                function buildRulesWindow() {
                    rulesWin = document.createElement('div');
                    rulesWin.id = 'dp-rules';
                    rulesWin.style.left = cfg.rulesWin.x + 'px';
                    rulesWin.style.top = cfg.rulesWin.y + 'px';
                    document.body.appendChild(rulesWin);
                    rulesWin.addEventListener('mousedown', e => e.stopPropagation());
                    rulesWin.addEventListener('keydown', e => e.stopPropagation());
                    renderRulesWindow();
                }
                function renderRulesWindow() {
                    const n = Math.max(1, unlockedTabs());
                    let rows = '';
                    for (let t = 0; t < n; t++) {
                        rows += '<div class="dp-rrow" data-tab="' + t + '"><span>Zakł. ' + (t + 1) + '</span>' +
                            '<select class="dp-rcat">' + catOptions() + '</select>' +
                            '<select class="dp-rrar">' + RARITY_NAMES.map(([v, l]) => '<option value="' + v + '">' + l + '</option>').join('') + '</select></div>';
                    }
                    const profs = cfg.profOrder.map((p, i) =>
                        '<div class="dp-prof" data-i="' + i + '"><span>' + (i + 1) + '. ' + PROFS[p] + '</span>' +
                        '<button class="dp-up" title="Wyżej">▲</button><button class="dp-down" title="Niżej">▼</button></div>').join('');
                    rulesWin.innerHTML =
                        '<div class="dp-rhead"><b>Przydziały zakładek</b><span class="dp-rx" title="Zamknij">✕</span></div>' +
                        '<div class="dp-rbody">' + rows +
                        '<label class="dp-chk"><input type="checkbox" class="dp-rare"> Najpierw najrzadsze (np. legendarne)</label>' +
                        '<div class="dp-sub">Kolejność klas:</div>' + profs +
                        '<small>W zakładce z przydziałem przedmioty układają się według typu (hełm, naszyjnik…), potem rzadkości, potem klasy, a na końcu poziomu. ' +
                        'Przy kilku pasujących przydziałach wygrywa dokładniejszy (np. „Hełmy, legendarne" przed „Ekwipunek").</small>' +
                        '</div>';
                    rulesWin.querySelectorAll('.dp-rrow').forEach(row => {
                        const t = +row.dataset.tab;
                        const cat = row.querySelector('.dp-rcat'), rar = row.querySelector('.dp-rrar');
                        const r = (cfg.rules || {})[t] || {};
                        cat.value = r.cat || ''; rar.value = r.rar || '';
                        rar.disabled = !cat.value;
                        const upd = () => {
                            cfg.rules = cfg.rules || {};
                            if (cat.value) cfg.rules[t] = { cat: cat.value, rar: rar.value };
                            else delete cfg.rules[t];
                            rar.disabled = !cat.value;
                            saveCfg(); paintRulesLine();
                        };
                        cat.addEventListener('change', upd); rar.addEventListener('change', upd);
                    });
                    const rare = rulesWin.querySelector('.dp-rare');
                    rare.checked = !!cfg.rareFirst;
                    rare.addEventListener('change', () => { cfg.rareFirst = rare.checked; saveCfg(); });
                    rulesWin.querySelectorAll('.dp-prof').forEach(row => {
                        const i = +row.dataset.i;
                        const swap = j => {
                            if (j < 0 || j >= cfg.profOrder.length) return;
                            const o = cfg.profOrder; [o[i], o[j]] = [o[j], o[i]];
                            saveCfg(); renderRulesWindow();
                        };
                        row.querySelector('.dp-up').addEventListener('click', () => swap(i - 1));
                        row.querySelector('.dp-down').addEventListener('click', () => swap(i + 1));
                    });
                    rulesWin.querySelector('.dp-rx').addEventListener('click', () => { rulesWin.style.display = 'none'; });
                    // przesuwanie okna
                    const head = rulesWin.querySelector('.dp-rhead');
                    let drag = false, sx = 0, sy = 0, ox = 0, oy = 0;
                    head.addEventListener('mousedown', e => {
                        if (e.target.classList.contains('dp-rx')) return;
                        drag = true; sx = e.clientX; sy = e.clientY; ox = rulesWin.offsetLeft; oy = rulesWin.offsetTop; e.preventDefault();
                    });
                    const mm = e => { if (!drag) return; rulesWin.style.left = (ox + e.clientX - sx) + 'px'; rulesWin.style.top = (oy + e.clientY - sy) + 'px'; };
                    const mu = () => { if (!drag) return; drag = false; cfg.rulesWin = { x: rulesWin.offsetLeft, y: rulesWin.offsetTop }; saveCfg(); };
                    document.removeEventListener('mousemove', renderRulesWindow._mm || (() => {}));
                    document.removeEventListener('mouseup', renderRulesWindow._mu || (() => {}));
                    renderRulesWindow._mm = mm; renderRulesWindow._mu = mu;
                    document.addEventListener('mousemove', mm);
                    document.addEventListener('mouseup', mu);
                }
                function toggleRulesWindow() {
                    if (!rulesWin) buildRulesWindow();
                    const show = rulesWin.style.display !== 'block';
                    if (show) renderRulesWindow();
                    rulesWin.style.display = show ? 'block' : 'none';
                }
                let rulesInfo = null;
                function paintRulesLine() { if (rulesInfo) { rulesInfo.textContent = rulesSummary(); rulesInfo.title = rulesInfo.textContent; } }

                // ===================== zaznaczanie =====================
                const selected = new Set();
                function setSelected(ids, add) {
                    if (!add) selected.clear();
                    ids.forEach(id => selected.add(String(id)));
                    paintSelection();
                }
                function toggleSelected(id) {
                    id = String(id);
                    if (selected.has(id)) selected.delete(id); else selected.add(id);
                    paintSelection();
                }
                function clearSelection() { selected.clear(); paintSelection(); }
                function paintSelection() {
                    [...selected].forEach(id => { const it = window.g.item[id]; if (!it || it.loc !== DLOC()) selected.delete(id); });
                    document.querySelectorAll('#depo-items .item').forEach(el => {
                        el.classList.toggle('dp-sel', selected.has(el.id.slice(4)));
                    });
                }

                // pole pod kursorem (ekranowe) albo null
                function cellAt(clientX, clientY) {
                    const wrap = document.getElementById('depo-items-wrapper');
                    if (!wrap) return null;
                    const r = wrap.getBoundingClientRect();
                    if (clientX < r.left || clientX >= r.right || clientY < r.top || clientY >= r.bottom) return null;
                    const col = Math.min(TAB_W - 1, Math.floor((clientX - r.left) / CELL));
                    const row = Math.min(TAB_H - 1, Math.floor((clientY - r.top) / CELL));
                    return { dx: curTab() * TAB_W + col, row };
                }

                // ===================== ramka zaznaczania =====================
                let marquee = null;
                function startMarquee(e) {
                    const start = cellAt(e.clientX, e.clientY);
                    if (!start) return false;
                    const box = document.createElement('div');
                    box.className = 'dp-marquee';
                    document.body.appendChild(box);
                    marquee = { x0: e.clientX, y0: e.clientY, box, moved: false, add: e.shiftKey };
                    updateMarquee(e);
                    return true;
                }
                function updateMarquee(e) {
                    if (!marquee) return;
                    const x1 = Math.min(marquee.x0, e.clientX), y1 = Math.min(marquee.y0, e.clientY);
                    const w = Math.abs(e.clientX - marquee.x0), h = Math.abs(e.clientY - marquee.y0);
                    if (w + h > 4) marquee.moved = true;
                    Object.assign(marquee.box.style, { left: x1 + 'px', top: y1 + 'px', width: w + 'px', height: h + 'px', display: marquee.moved ? 'block' : 'none' });
                }
                function endMarquee(e, cancel) {
                    if (!marquee) return;
                    const m = marquee;
                    marquee = null;
                    m.box.remove();
                    if (cancel) return;
                    if (!m.moved) { if (!m.add) clearSelection(); return; }
                    const wrap = document.getElementById('depo-items-wrapper');
                    const r = wrap.getBoundingClientRect();
                    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
                    const xa = clamp(Math.min(m.x0, e.clientX), r.left, r.right - 1), xb = clamp(Math.max(m.x0, e.clientX), r.left, r.right - 1);
                    const ya = clamp(Math.min(m.y0, e.clientY), r.top, r.bottom - 1), yb = clamp(Math.max(m.y0, e.clientY), r.top, r.bottom - 1);
                    const c0 = cellAt(xa, ya), c1 = cellAt(xb, yb);
                    if (!c0 || !c1) return;
                    const ids = depoItems().filter(it => {
                        const d = itemDisp(it);
                        return d.dx >= c0.dx && d.dx <= c1.dx && d.row >= c0.row && d.row <= c1.row;
                    }).map(it => it.id);
                    setSelected(ids, m.add);
                }

                // ===================== przeciąganie (grupy, podgląd) =====================
                let drag = null;   // {id, group:[ids], cancelled}
                let lastDrop = null;

                function groupFor(id) {
                    id = String(id);
                    return selected.has(id) && selected.size > 1 ? [...selected] : [id];
                }

                // Cele dla grupy przy przesunięciu chwytanego przedmiotu na pole `target`
                function groupTargets(group, grabId, target) {
                    const g0 = itemDisp(window.g.item[grabId]);
                    const offX = target.dx - g0.dx, offY = target.row - g0.row;
                    return group.map(id => {
                        const d = itemDisp(window.g.item[id]);
                        const t = { dx: d.dx + offX, row: d.row + offY };
                        const ok = t.row >= 0 && t.row < TAB_H && t.dx >= 0 && t.dx < TABS * TAB_W && tabUsable(tabOf(t.dx));
                        return { id: String(id), t, ok };
                    });
                }

                function showPreview(targets) {
                    clearPreview();
                    const host = document.getElementById('depo-items');
                    if (!host) return;
                    targets.forEach(({ t, ok }) => {
                        if (t.row < 0 || t.row >= TAB_H || t.dx < 0) return;
                        const d = document.createElement('div');
                        d.className = 'dp-target ' + (ok ? 'dp-ok' : 'dp-bad');
                        d.style.left = (t.dx * CELL) + 'px';
                        d.style.top = (t.row * CELL) + 'px';
                        host.appendChild(d);
                    });
                }
                function clearPreview() { document.querySelectorAll('.dp-target').forEach(e => e.remove()); }

                let badge = null;
                function showBadge(e, n) {
                    if (n < 2) { hideBadge(); return; }
                    if (!badge) { badge = document.createElement('div'); badge.className = 'dp-badge'; document.body.appendChild(badge); }
                    badge.textContent = '× ' + n;
                    badge.style.left = (e.clientX + 14) + 'px';
                    badge.style.top = (e.clientY + 14) + 'px';
                }
                function hideBadge() { if (badge) { badge.remove(); badge = null; } }

                function moveGroup(group, grabId, target) {
                    return job(async () => {
                        const targets = groupTargets(group, grabId, target);
                        if (targets.some(t => !t.ok)) throw new Error('Grupa nie zmieści się w tym miejscu');
                        const groupSet = new Set(group.map(String));
                        const occ = occupancy();
                        const targetKeys = new Set(targets.map(({ t }) => cellKey(t.dx, t.row)));
                        const plan = new Map();
                        targets.forEach(({ id, t }) => plan.set(id, t));
                        // przedmioty z pól docelowych idą na pola zwolnione przez grupę
                        const vacated = group.map(id => itemDisp(window.g.item[id]))
                            .filter(d => !targetKeys.has(cellKey(d.dx, d.row)))
                            .sort((a, b) => a.dx - b.dx || a.row - b.row);
                        const displaced = targets
                            .map(({ t }) => occ.get(cellKey(t.dx, t.row)))
                            .filter(id => id && !groupSet.has(id));
                        displaced.forEach((id, i) => plan.set(id, vacated[i]));
                        const moves = planMoves(plan, tabOf(target.dx));
                        await runMoves(moves);
                    });
                }

                function repositionEl(id) {
                    const it = window.g.item[id];
                    const el = document.getElementById('item' + id);
                    if (!it || !el) return;
                    const d = itemDisp(it);
                    el.style.left = (d.dx * CELL) + 'px';
                    el.style.top = (d.row * CELL) + 'px';
                    el.style.opacity = '';
                }

                // Przechwycenie ruchu wysłanego przez grę po upuszczeniu przedmiotu w depozycie.
                function interceptMove(task) {
                    const m = /^(?:depo&move=(\d+)|clan&a=depo&op=item_move&id=(\d+))&x=(\d+)&y=(\d+)$/.exec(task);
                    if (!m) return false;
                    const id = m[1] || m[2];
                    const target = toDisp(+m[3], +m[4]);
                    const it = window.g.item[id];
                    if (!it) return false;

                    if (drag && drag.cancelled) { setTimeout(() => repositionEl(id), 0); return true; }

                    const group = groupFor(id);
                    if (group.length > 1) {
                        setTimeout(() => repositionEl(id), 0);
                        moveGroup(group, id, target);
                        return true;
                    }
                    const occId = occupancy().get(cellKey(target.dx, target.row));
                    if (!occId || occId === String(id)) return false; // puste pole – jak w grze
                    setTimeout(() => repositionEl(id), 0);
                    const other = window.g.item[occId];
                    if (canStack(it, other)) mergeItems(id, occId);
                    else swapItems(id, occId);
                    return true;
                }

                function sectionUnderCursor(x, y) {
                    const els = sectionEls();
                    for (let i = 0; i < els.length; i++) {
                        const r = els[i].getBoundingClientRect();
                        if (x >= r.left && x < r.right && y >= r.top && y < r.bottom) return i;
                    }
                    return -1;
                }

                function bindDrag() {
                    const $ = window.jQuery || window.$;
                    if (!$) return;
                    $(document).on('dragstart', '#depo-items .item', function (e) {
                        if (!isActive()) return;
                        const id = this.id.slice(4);
                        drag = { id, group: groupFor(id), cancelled: false };
                    });
                    $(document).on('drag', '#depo-items .item', function (e) {
                        if (!drag || drag.cancelled || !isActive()) return;
                        const ev = e.originalEvent || e;
                        const cx = ev.clientX, cy = ev.clientY;
                        showBadge(ev, drag.group.length);
                        const cell = cellAt(cx, cy);
                        if (cell) showPreview(groupTargets(drag.group, drag.id, cell));
                        else clearPreview();
                    });
                    $(document).on('dragstop', '#depo-items .item', function (e) {
                        clearPreview();
                        hideBadge();
                        if (!drag || !isActive()) { drag = null; return; }
                        const ev = e.originalEvent || e;
                        const d = drag;
                        // drag zostawiamy do końca bieżącego zdarzenia, bo zaraz gra wyśle ruch (interceptMove)
                        setTimeout(() => { if (drag === d) drag = null; }, 0);
                        if (d.cancelled) { setTimeout(() => repositionEl(d.id), 0); return; }
                        // upuszczenie na kartę zakładki: te same pola w wybranej zakładce
                        const sec = sectionUnderCursor(ev.clientX, ev.clientY);
                        if (sec >= 0) {
                            setTimeout(() => repositionEl(d.id), 0);
                            if (!tabUsable(sec)) { msg('New Depo: ta zakładka nie jest dostępna'); return; }
                            const g0 = itemDisp(window.g.item[d.id]);
                            const target = { dx: sec * TAB_W + (g0.dx % TAB_W), row: g0.row };
                            if (sec === tabOf(g0.dx)) return;
                            moveGroup(d.group, d.id, target);
                        }
                    });
                }

                // ===================== zdarzenia myszy i klawiatury =====================
                function depoItemFromEvent(e) {
                    const el = e.target && e.target.closest ? e.target.closest('#depo-items .item') : null;
                    return el && /^item\d+$/.test(el.id) ? el : null;
                }

                function bindMouse() {
                    // Ctrl/Shift + klik: zaznaczanie zamiast wyjmowania do plecaka
                    document.addEventListener('click', e => {
                        if (!isActive()) return;
                        const el = depoItemFromEvent(e);
                        if (!el || !(e.ctrlKey || e.shiftKey || e.metaKey)) return;
                        e.preventDefault();
                        e.stopPropagation();
                        const id = el.id.slice(4);
                        if (e.ctrlKey || e.metaKey) toggleSelected(id); else setSelected([id], true);
                    }, true);

                    document.addEventListener('mousedown', e => {
                        if (!isActive() || e.button !== 0 || busy) return;
                        const wrap = document.getElementById('depo-items-wrapper');
                        if (!wrap || !wrap.contains(e.target)) return;
                        const el = depoItemFromEvent(e);
                        if (el && !e.altKey) return; // zwykłe chwycenie przedmiotu – przeciąganie gry
                        if (el && e.altKey) { e.preventDefault(); e.stopPropagation(); }
                        if (startMarquee(e) && !el) e.preventDefault();
                    }, true);
                    document.addEventListener('mousemove', e => { if (marquee) updateMarquee(e); }, true);
                    document.addEventListener('mouseup', e => { if (marquee) endMarquee(e, false); }, true);

                    document.addEventListener('keydown', e => {
                        if (e.key !== 'Escape' || !isActive()) return;
                        if (e.target && e.target.closest && e.target.closest('#dp-bar')) return;
                        if (marquee) { endMarquee(e, true); e.stopPropagation(); return; }
                        if (drag && !drag.cancelled) { drag.cancelled = true; clearPreview(); hideBadge(); e.stopPropagation(); return; }
                        if (selected.size) { clearSelection(); e.stopPropagation(); }
                    }, true);
                }

                // ===================== wyszukiwanie (wszystkie zakładki) =====================
                let searchText = '';
                let searchHits = [];          // numery zakładek (0-15) z trafieniami, rosnąco
                let searchCursor = -1;

                function matches(it) {
                    return !!searchText && String(it.name || '').toLowerCase().includes(searchText);
                }
                function runSearch(text) {
                    searchText = String(text || '').trim().toLowerCase();
                    searchCursor = -1;
                    paintSearch();
                    if (searchText && searchHits.length) {
                        // od razu pokaż pierwszą zakładkę z trafieniem (bieżąca, jeśli ma trafienia)
                        const cur = curTab();
                        const first = searchHits.includes(cur) ? cur : searchHits[0];
                        searchCursor = searchHits.indexOf(first);
                        goTab(first);
                    }
                }
                function nextHit() {
                    if (!searchHits.length) return;
                    searchCursor = (searchCursor + 1) % searchHits.length;
                    goTab(searchHits[searchCursor]);
                }
                function goTab(tab) {
                    if (tab === curTab()) return;
                    try { if (typeof window.depoSwitchSection === 'function') window.depoSwitchSection(tab + 1); } catch (e) { /* nic */ }
                }
                // Przyciemnia niepasujące przedmioty, liczy trafienia i oznacza karty zakładek.
                function paintSearch() {
                    const counts = new Array(TABS).fill(0);
                    let total = 0;
                    const hit = new Set();
                    if (searchText) {
                        depoItems().forEach(it => {
                            if (!matches(it)) return;
                            hit.add(String(it.id));
                            counts[tabOf(itemDisp(it).dx)]++;
                            total++;
                        });
                    }
                    document.querySelectorAll('#depo-items .item').forEach(el => {
                        el.style.filter = searchText && !hit.has(el.id.slice(4)) ? 'brightness(0.3) grayscale(0.6)' : '';
                    });
                    const unlocked = unlockedTabs();
                    let unknown = 0;
                    sectionEls().forEach((el, i) => {
                        let b = el.querySelector('.dp-cnt');
                        const notLoaded = i < unlocked && el.classList.contains('not-loaded-items');
                        if (notLoaded && searchText) unknown++;
                        const txt = !searchText ? '' : (notLoaded ? '?' : (counts[i] ? String(counts[i]) : ''));
                        if (!txt) { if (b) b.remove(); return; }
                        if (!b) { b = document.createElement('span'); b.className = 'dp-cnt'; el.appendChild(b); }
                        b.textContent = txt;
                        b.title = notLoaded ? 'Zakładka jeszcze niewczytana – otwórz ją, żeby przeszukać' : 'Trafień: ' + txt;
                    });
                    searchHits = counts.map((c, i) => c ? i : -1).filter(i => i >= 0);
                    if (searchInfo) {
                        searchInfo.textContent = !searchText ? '' :
                            (total ? total + ' szt. w ' + searchHits.length + ' zakł.' : 'brak') + (unknown ? ' (+' + unknown + ' niewczytane)' : '');
                    }
                }

                // ===================== interfejs =====================
                function css() {
                    const st = document.createElement('style');
                    st.textContent = `
            #depo-items .item.dp-sel{outline:2px solid #ffd24a;outline-offset:-2px;box-shadow:0 0 6px #ffd24a inset}
            .dp-target{position:absolute;width:${CELL}px;height:${CELL}px;box-sizing:border-box;pointer-events:none;z-index:5}
            .dp-ok{background:rgba(70,200,90,.35);border:1px solid #5fd36f}
            .dp-bad{background:rgba(220,60,60,.4);border:1px solid #e05555}
            .dp-marquee{position:fixed;z-index:9999;border:1px dashed #ffd24a;background:rgba(255,210,74,.12);pointer-events:none}
            .dp-badge{position:fixed;z-index:9999;background:#2c2820;border:1px solid #c9a96a;color:#ffd24a;font:bold 12px Arial;padding:1px 6px;
             border-radius:10px;pointer-events:none}
            #dp-bar{position:fixed;z-index:600;display:none;flex-direction:column;align-items:stretch;gap:3px;background:#1d1b18;border:1px solid #6b5a3a;border-radius:4px;
             padding:3px 6px;color:#e6dcc8;font:12px Arial;box-shadow:0 2px 8px rgba(0,0,0,.6);white-space:nowrap}
            #dp-bar select,#dp-bar button{background:#0f0e0c;color:#e6dcc8;border:1px solid #6b5a3a;border-radius:3px;font:12px Arial;padding:1px 3px;cursor:pointer}
            #dp-bar button:hover{filter:brightness(1.3)}
            #dp-bar .dp-go{background:#2f4a26}
            #dp-bar .dp-go.dp-running{background:#5a2424}
            #dp-btn{position:fixed;z-index:600;width:26px;height:26px;border-radius:50%;background:#2c2820;border:1px solid #6b5a3a;color:#e6dcc8;
             font:bold 10px Arial;display:flex;align-items:center;justify-content:center;cursor:pointer;user-select:none;box-shadow:0 2px 6px rgba(0,0,0,.5)}
            #dp-btn.off{opacity:.5}
            #dp-set{position:fixed;z-index:601;width:200px;background:#1d1b18;border:1px solid #6b5a3a;border-radius:4px;color:#e6dcc8;font:12px Arial;
             padding:8px;box-shadow:0 3px 10px rgba(0,0,0,.6);display:none}
            #dp-set b{display:block;text-align:center;margin-bottom:6px}
            #dp-set label{display:flex;gap:6px;align-items:center;margin-bottom:6px}
            #dp-set input[type=number]{width:70px;background:#0f0e0c;color:#e6dcc8;border:1px solid #6b5a3a;border-radius:3px;padding:2px}
            #dp-set small{color:#a89c84;display:block;line-height:1.3}
            .dp-confirm{position:fixed;z-index:10000;left:50%;top:30%;transform:translateX(-50%);width:260px;background:#1d1b18;border:1px solid #6b5a3a;
             border-radius:4px;color:#e6dcc8;font:12px Arial;padding:10px;text-align:center;box-shadow:0 4px 14px rgba(0,0,0,.7)}
            .dp-confirm small{color:#c9bfa8}
            .dp-confirm .dp-row{display:flex;gap:6px;margin-top:8px}
            .dp-confirm button{flex:1;padding:4px;color:#e6dcc8;border:1px solid #6b5a3a;border-radius:3px;background:#3a3326;cursor:pointer;font:12px Arial}
            .dp-confirm button.dp-yes{background:#2f4a26}
            .dp-line{display:flex;align-items:center;gap:4px}
            .dp-line2 .dp-rinfo{color:#a89c84;font-size:11px;max-width:330px;overflow:hidden;text-overflow:ellipsis}
            #dp-bar label.dp-ev{display:flex;align-items:center;gap:3px;cursor:pointer}
            #dp-rules{position:fixed;z-index:9000;width:290px;background:#1d1b18;border:1px solid #6b5a3a;border-radius:4px;color:#e6dcc8;font:12px Arial;
             box-shadow:0 3px 12px rgba(0,0,0,.7);display:none}
            #dp-rules .dp-rhead{display:flex;justify-content:space-between;align-items:center;padding:3px 6px;background:#2c2820;border-bottom:1px solid #6b5a3a;
             cursor:move;border-radius:4px 4px 0 0;user-select:none}
            #dp-rules .dp-rx{cursor:pointer;color:#c9a96a;font-weight:bold}
            #dp-rules .dp-rbody{padding:6px;max-height:70vh;overflow:auto}
            #dp-rules .dp-rrow{display:flex;gap:4px;align-items:center;margin-bottom:3px}
            #dp-rules .dp-rrow span{width:48px;flex:none}
            #dp-rules select{flex:1;min-width:0;background:#0f0e0c;color:#e6dcc8;border:1px solid #6b5a3a;border-radius:3px;font:11px Arial}
            #dp-rules .dp-chk{display:flex;gap:5px;align-items:center;margin:6px 0}
            #dp-rules .dp-sub{margin:4px 0 2px;color:#c9a96a}
            #dp-rules .dp-prof{display:flex;align-items:center;gap:3px;margin-bottom:2px}
            #dp-rules .dp-prof span{flex:1}
            #dp-rules .dp-prof button{background:#0f0e0c;color:#e6dcc8;border:1px solid #6b5a3a;border-radius:3px;font:9px Arial;padding:0 4px;cursor:pointer}
            #dp-rules small{display:block;color:#a89c84;margin-top:6px;line-height:1.3}
            #dp-bar input.dp-q{width:110px;background:#0f0e0c;color:#e6dcc8;border:1px solid #6b5a3a;border-radius:3px;font:12px Arial;padding:1px 4px}
            #dp-bar .dp-info{color:#a89c84;font-size:11px;min-width:10px}
            #dp-bar .dp-sep{width:1px;height:16px;background:#6b5a3a;margin:0 4px}
            #depo-sections .d-section{position:relative}
            .dp-grip{cursor:move;color:#c9a96a;padding:0 4px 0 0;font-size:13px;user-select:none;line-height:1}
            .dp-grip:hover{color:#fff}
            .dp-cnt{position:absolute;top:-6px;right:-4px;min-width:14px;height:14px;padding:0 3px;box-sizing:border-box;border-radius:7px;background:#ffd24a;
             color:#1d1b18;font:bold 10px/14px Arial;text-align:center;pointer-events:auto;z-index:3}
            `;
                    document.head.appendChild(st);
                }

                function confirmBox(html, yesLabel, onYes) {
                    const old = document.querySelector('.dp-confirm');
                    if (old) old.remove();
                    const box = document.createElement('div');
                    box.className = 'dp-confirm';
                    box.innerHTML = '<div>' + html + '</div><div class="dp-row"><button class="dp-yes">' + esc(yesLabel) + '</button><button>Anuluj</button></div>';
                    document.body.appendChild(box);
                    const [yes, no] = box.querySelectorAll('button');
                    yes.addEventListener('click', () => { box.remove(); onYes(); });
                    no.addEventListener('click', () => box.remove());
                }

                let bar = null, goBtn = null, searchInfo = null;
                function keyOptions(withNone) {
                    return (withNone ? '<option value="">—</option>' : '') +
                        Object.entries(SORT_KEYS).map(([k, v]) => '<option value="' + k + '">' + v + '</option>').join('');
                }
                function buildBar() {
                    bar = document.createElement('div');
                    bar.id = 'dp-bar';
                    bar.innerHTML = '<div class="dp-line">' +
                        '<span class="dp-grip" title="Przeciągnij, aby przesunąć pasek. Dwuklik – wróć na domyślne miejsce">⠿</span>' +
                        'Sortuj: <select class="dp-k1">' + keyOptions(false) + '</select><button class="dp-d1" title="Kierunek"></button>' +
                        ' potem <select class="dp-k2">' + keyOptions(true) + '</select><button class="dp-d2" title="Kierunek"></button>' +
                        ' <button class="dp-go">Sortuj</button>' +
                        '<span class="dp-sep"></span>' +
                        '<input type="text" class="dp-q" placeholder="Szukaj w depozycie…" title="Enter – następna zakładka z trafieniem, Esc – wyczyść">' +
                        '<span class="dp-info"></span></div>' +
                        '<div class="dp-line dp-line2">Zakładki: <button class="dp-rset" title="Ustaw, co ma leżeć w której zakładce">Przydziały…</button>' +
                        '<button class="dp-go dp-rgo" title="Przenieś przedmioty do zakładek według przydziałów">Rozmieść</button>' +
                        '<label class="dp-ev" title="Przedmioty, które nie pasują do zakładki z przydziałem, trafią na wolne pola pozostałych zakładek (od zakładki 1)">' +
                        '<input type="checkbox" class="dp-evict"> wyrzuć resztę</label>' +
                        '<span class="dp-rinfo"></span></div>';
                    document.body.appendChild(bar);
                    rulesBtn = bar.querySelector('.dp-rgo');
                    rulesInfo = bar.querySelector('.dp-rinfo');
                    const evictChk = bar.querySelector('.dp-evict');
                    evictChk.checked = !!cfg.evict;
                    evictChk.addEventListener('change', () => { cfg.evict = evictChk.checked; saveCfg(); });
                    bar.querySelector('.dp-rset').addEventListener('click', toggleRulesWindow);
                    rulesBtn.addEventListener('click', startRules);
                    paintRulesLine();
                    const k1 = bar.querySelector('.dp-k1'), k2 = bar.querySelector('.dp-k2');
                    const d1 = bar.querySelector('.dp-d1'), d2 = bar.querySelector('.dp-d2');
                    goBtn = bar.querySelector('.dp-go');
                    const arrow = d => d === 'desc' ? '↓' : '↑';
                    const paint = () => {
                        k1.value = cfg.key1; k2.value = cfg.key2 || '';
                        d1.textContent = arrow(cfg.dir1); d2.textContent = arrow(cfg.dir2);
                        d1.title = cfg.dir1 === 'desc' ? 'malejąco' : 'rosnąco';
                        d2.title = cfg.dir2 === 'desc' ? 'malejąco' : 'rosnąco';
                        d2.disabled = !cfg.key2;
                    };
                    paint();
                    k1.addEventListener('change', () => { cfg.key1 = k1.value; saveCfg(); paint(); });
                    k2.addEventListener('change', () => { cfg.key2 = k2.value; saveCfg(); paint(); });
                    d1.addEventListener('click', () => { cfg.dir1 = cfg.dir1 === 'desc' ? 'asc' : 'desc'; saveCfg(); paint(); });
                    d2.addEventListener('click', () => { cfg.dir2 = cfg.dir2 === 'desc' ? 'asc' : 'desc'; saveCfg(); paint(); });
                    goBtn.addEventListener('click', startSort);
                    const q = bar.querySelector('.dp-q');
                    searchInfo = bar.querySelector('.dp-info');
                    let qt;
                    q.addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => runSearch(q.value), 250); });
                    q.addEventListener('keydown', e => {
                        e.stopPropagation();
                        if (e.key === 'Enter') { clearTimeout(qt); if (searchText !== q.value.trim().toLowerCase()) runSearch(q.value); else nextHit(); }
                        if (e.key === 'Escape') { q.value = ''; runSearch(''); q.blur(); }
                    });
                    q.addEventListener('keyup', e => e.stopPropagation());
                    q.addEventListener('keypress', e => e.stopPropagation());
                    bar.addEventListener('mousedown', e => e.stopPropagation());

                    // przesuwanie paska za uchwyt ⠿ (pozycja zapamiętywana względem okna depozytu)
                    const grip = bar.querySelector('.dp-grip');
                    let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
                    grip.addEventListener('mousedown', e => {
                        if (e.button !== 0) return;
                        dragging = true;
                        sx = e.clientX; sy = e.clientY; ox = bar.offsetLeft; oy = bar.offsetTop;
                        e.preventDefault();
                        e.stopPropagation();
                    });
                    document.addEventListener('mousemove', e => {
                        if (!dragging) return;
                        const depo = document.getElementById('depo');
                        if (!depo) return;
                        const r = depo.getBoundingClientRect();
                        const left = ox + e.clientX - sx, top = oy + e.clientY - sy;
                        bar.style.left = left + 'px';
                        bar.style.top = top + 'px';
                        cfg.barOff = { x: Math.round(left - r.left), y: Math.round(top - r.top) };
                    });
                    document.addEventListener('mouseup', () => {
                        if (!dragging) return;
                        dragging = false;
                        saveCfg();
                    });
                    grip.addEventListener('dblclick', () => { cfg.barOff = null; saveCfg(); placeBar(); });
                    barDragging = () => dragging;
                }
                let barDragging = () => false;
                function setSortProgress(i, n) {
                    if (!goBtn) return;
                    goBtn.classList.add('dp-running');
                    goBtn.textContent = 'Przerwij (' + i + '/' + n + ')';
                }
                function refreshSortButton() {
                    if (!goBtn) return;
                    goBtn.classList.toggle('dp-running', busy);
                    goBtn.textContent = busy ? 'Przerwij' : 'Sortuj';
                }
                function placeBar() {
                    if (!bar) return;
                    const depo = document.getElementById('depo');
                    const show = isActive() && depo && depo.offsetParent !== null;
                    bar.style.display = show ? 'flex' : 'none';
                    if (!show) return;
                    const l2 = bar.querySelector('.dp-line2');
                    if (l2) l2.style.display = isClan() ? 'none' : '';
                    if (barDragging()) return;
                    const r = depo.getBoundingClientRect();
                    let left, top;
                    if (cfg.barOff) {
                        left = r.left + cfg.barOff.x;
                        top = r.top + cfg.barOff.y;
                    } else {
                        left = r.left;
                        top = r.top - bar.offsetHeight - 4;
                    }
                    // pilnujemy, żeby pasek nie uciekł poza ekran
                    left = Math.max(0, Math.min(left, window.innerWidth - Math.min(bar.offsetWidth || 200, window.innerWidth)));
                    top = Math.max(0, Math.min(top, window.innerHeight - (bar.offsetHeight || 24)));
                    bar.style.left = left + 'px';
                    bar.style.top = top + 'px';
                }

                function buildSettings() {
                    const btn = document.createElement('div');
                    btn.id = 'dp-btn';
                    btn.textContent = 'ND';
                    btn.title = 'New Depo (przeciągnij, aby przesunąć)';
                    btn.style.left = cfg.btn.x + 'px';
                    btn.style.top = cfg.btn.y + 'px';
                    const set = document.createElement('div');
                    set.id = 'dp-set';
                    set.innerHTML =
                        '<b>New Depo</b>' +
                        '<label><input type="checkbox" class="dp-en"> Włączony</label>' +
                        '<label>Przerwa między ruchami (ms) <input type="number" class="dp-delay" min="0" max="500" step="10"></label>' +
                        '<small>Jeśli gra pokazuje komunikat o zbyt częstych połączeniach, zwiększ przerwę. 0 = bez przerwy.</small>';
                    document.body.appendChild(btn);
                    document.body.appendChild(set);
                    const en = set.querySelector('.dp-en'), dl = set.querySelector('.dp-delay');
                    const paint = () => { en.checked = cfg.enabled; dl.value = cfg.delay; btn.classList.toggle('off', !cfg.enabled); };
                    paint();
                    ndPaint = paint;
                    en.addEventListener('change', () => { cfg.enabled = en.checked; saveCfg(); paint(); if (!cfg.enabled) clearSelection(); });
                    dl.addEventListener('change', () => {
                        let v = parseInt(dl.value, 10);
                        if (!isFinite(v)) v = 100;
                        cfg.delay = Math.max(0, Math.min(500, v));
                        saveCfg(); paint();
                    });
                    dl.addEventListener('keydown', e => e.stopPropagation());

                    let dragging = false, moved = false, sx = 0, sy = 0, ox = 0, oy = 0;
                    btn.addEventListener('mousedown', e => { dragging = true; moved = false; sx = e.clientX; sy = e.clientY; ox = btn.offsetLeft; oy = btn.offsetTop; e.preventDefault(); });
                    document.addEventListener('mousemove', e => {
                        if (!dragging) return;
                        const dx = e.clientX - sx, dy = e.clientY - sy;
                        if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
                        btn.style.left = (ox + dx) + 'px'; btn.style.top = (oy + dy) + 'px';
                    });
                    document.addEventListener('mouseup', () => {
                        if (!dragging) return;
                        dragging = false;
                        if (moved) { cfg.btn = { x: btn.offsetLeft, y: btn.offsetTop }; saveCfg(); return; }
                        const show = set.style.display !== 'block';
                        set.style.display = show ? 'block' : 'none';
                        set.style.left = (btn.offsetLeft + 32) + 'px';
                        set.style.top = btn.offsetTop + 'px';
                    });
                }

                // ===================== start =====================
                function hookG() {
                    if (typeof window._g !== 'function' || window._g.__dp) return false;
                    origG = window._g;
                    const wrapped = function (task) {
                        try {
                            if (!internal && isActive() && typeof task === 'string' && interceptMove(task)) return;
                        } catch (e) { /* w razie błędu gra działa jak zwykle */ }
                        return origG.apply(this, arguments);
                    };
                    wrapped.__dp = true;
                    window._g = wrapped;
                    return true;
                }

                const timer = setInterval(() => {
                    const g = window.g;
                    if (!(g && g.init > 4 && g.item && typeof window._g === 'function')) return;
                    clearInterval(timer);
                    hookG();
                    css();
                    buildBar();
                    buildSettings();
                    bindDrag();
                    bindMouse();
                    // Pętla odświeżania działa tylko wtedy, gdy depozyt jest otwarty. Uruchamia ją otwarcie depozytu
                    // (dane „depo” / „clan_depo” z serwera), a po zamknięciu okna sama się zatrzymuje.
                    let loop = null;
                    const tick = () => {
                        placeBar();
                        if (depoOpen()) { paintSelection(); if (searchText) paintSearch(); paintRulesLine(); return; }
                        if (selected.size) selected.clear();
                        if (searchText) {
                            searchText = '';
                            const q = bar && bar.querySelector('.dp-q');
                            if (q) q.value = '';
                            if (searchInfo) searchInfo.textContent = '';
                            paintSearch(); // zdejmuje przyciemnienie i liczniki z kart
                        }
                        const depo = document.getElementById('depo');
                        if (!depo || depo.offsetParent === null) { clearInterval(loop); loop = null; }
                    };
                    const startLoop = () => { if (!loop) loop = setInterval(tick, 300); tick(); };
                    hjEvents().on('data', d => { if (d.depo || d.clan_depo) setTimeout(startLoop, 0); });
                    if (depoOpen()) startLoop();
                }, 500);

                // dostęp do testów
                let ndPaint = null;
                window.NewDepo = {
                    setEnabled(v) { cfg.enabled = !!v; saveCfg(); if (ndPaint) ndPaint(); if (!cfg.enabled) clearSelection(); },
                    setDelay(n) {
                        n = parseInt(n, 10);
                        cfg.delay = Math.max(0, Math.min(500, isFinite(n) ? n : 100));
                        saveCfg(); if (ndPaint) ndPaint();
                    },
                    setRareFirst(v) { cfg.rareFirst = !!v; saveCfg(); },
                    openRules: () => toggleRulesWindow(),
                    planRules, startRules, cfg, runSearch, nextHit, planMoves, toDisp, toSrv, planSort, swapItems, mergeItems, moveGroup, interceptMove, selected, isBusy: () => busy };
            })();
            }
        }
    ];

    // ===================== Wspólne ustawienia na wszystkich światach =====================
    // Każdy świat (np. gordion.margonem.pl, aether.margonem.pl) ma osobną pamięć przeglądarki.
    // Ustawienia dodatków trzymamy więc dodatkowo w pamięci commons.margonem.pl – przez to samo
    // okienko „cross-storage”, którego używa gra – i przy każdym wejściu do gry wczytujemy najnowsze.
    const HM_SYNC_ORIGIN = 'https://commons.margonem.pl';
    // Profile w pamięci commons: wspólny (dla zaznaczonych postaci) i osobne dla pozostałych postaci.
    const HM_SYNC_REMOTE = 'hmenedzer_sync_v1';      // wspólny profil: { ts, data: { klucz: wartość } }
    const HM_SYNC_CHAR = id => 'hmenedzer_char_' + id; // własny profil postaci (ten sam format)
    const HM_SYNC_SEL = 'hmenedzer_chars_v1';        // { all: true } albo { all: false, ids: [id, …] } – kto ma wspólne ustawienia
    const HM_SYNC_TS = 'hmenedzer_sync_ts';          // ten świat: { p: profil wczytany do pamięci świata, ts }
    // id postaci, na której jesteśmy – gra trzyma je w ciasteczku mchar_id
    const hmCharId = (() => { const m = /(?:^|;\s*)mchar_id=(\d+)/.exec(document.cookie || ''); return m ? m[1] : ''; })();
    // tylko ustawienia (bez zapisów walk, obrazków ramek itp.)
    const HM_SYNC_KEYS = ['hmenedzer_v1', 'menedzer_toreb_v1', 'new_depo_v1', 'atak_klawiszem_v1', 'filtr_lupow_v1',
        'jedna_konfiguracja_v1', 'lepszy_czat_v1', 'sxni_cfg', 'SuperSprzedawca', 'SuperSprzedawcaV', 'super_sprzedawca_okno',
        'szukaj_na_aukcji_pos', 'podglad_eq_pozycja'];
    const hmSync = { state: 'off', last: 0, client: null, snap: null, profile: HM_SYNC_REMOTE, sel: { all: true } };
    function hmLocalTs() { try { const t = JSON.parse(hmLs(HM_SYNC_TS) || 'null'); return t && typeof t === 'object' ? t : { p: HM_SYNC_REMOTE, ts: +t || 0 }; } catch (e) { return { p: HM_SYNC_REMOTE, ts: 0 }; } }
    function hmSelShared(sel, id) { return !sel || sel.all !== false || (Array.isArray(sel.ids) && sel.ids.indexOf(String(id)) >= 0); }

    function hmLs(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function hmLsSet(k, v) { try { if (v === null || v === undefined) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* nic */ } }
    function hmLocalData() { const d = {}; HM_SYNC_KEYS.forEach(k => { const v = hmLs(k); if (v !== null) d[k] = v; }); return d; }

    // Mały klient protokołu cross-storage (zendesk/cross-storage), z którego korzysta hub gry.
    function hmHubClient(timeoutMs) {
        return new Promise((resolve, reject) => {
            const frame = document.createElement('iframe');
            frame.src = HM_SYNC_ORIGIN + '/cross-storage/hub.html';
            frame.style.cssText = 'display:none;width:0;height:0;border:0;position:absolute';
            frame.setAttribute('aria-hidden', 'true');
            const pending = {};
            let ready = false, seq = 0;
            const api = {
                req(method, params) {
                    return new Promise((res, rej) => {
                        const id = 'hm' + Date.now().toString(36) + (++seq);
                        pending[id] = { res, rej };
                        setTimeout(() => { if (pending[id]) { delete pending[id]; rej('timeout'); } }, 1500);
                        try { frame.contentWindow.postMessage(JSON.stringify({ id, method: 'cross-storage:' + method, params }), HM_SYNC_ORIGIN); }
                        catch (e) { delete pending[id]; rej(e); }
                    });
                },
                get: k => api.req('get', { keys: [k] }),
                set: (k, v) => api.req('set', { key: k, value: v })
            };
            window.addEventListener('message', e => {
                // tylko nasze okienko – gra ma własne okienko tej samej pamięci i jego sygnały nas nie dotyczą
                if (e.origin !== HM_SYNC_ORIGIN || e.source !== frame.contentWindow) return;
                if (e.data === 'cross-storage:ready') { if (!ready) { ready = true; clearInterval(poll); resolve(api); } return; }
                if (e.data === 'cross-storage:unavailable') { clearInterval(poll); reject('unavailable'); return; }
                let r;
                try { r = JSON.parse(e.data); } catch (x) { return; }
                const p = r && pending[r.id];
                if (!p) return;
                delete pending[r.id];
                if (r.error) p.rej(r.error); else p.res(r.result);
            });
            const poll = setInterval(() => { try { frame.contentWindow.postMessage('cross-storage:poll', HM_SYNC_ORIGIN); } catch (e) { /* nic */ } }, 40);
            setTimeout(() => { if (!ready) { clearInterval(poll); reject('timeout'); } }, timeoutMs);
            (document.body || document.documentElement).appendChild(frame);
        });
    }
    function hmParseRemote(s) { try { const r = JSON.parse(s || 'null'); return r && r.data && typeof r.data === 'object' ? r : null; } catch (e) { return null; } }

    // Wysyła ustawienia tego świata; zmiany z innych światów (nowsze) zostają, nadpisujemy tylko to, co tu się zmieniło.
    async function hmSyncPush(force) {
        const c = hmSync.client;
        if (!c) return;
        const local = hmLocalData();
        const changed = HM_SYNC_KEYS.filter(k => (local[k] === undefined ? null : local[k]) !== (hmSync.snap[k] === undefined ? null : hmSync.snap[k]));
        if (!force && !changed.length) return;
        const remote = hmParseRemote(await c.get(hmSync.profile));
        let data;
        if (force || !remote) data = local;
        else {
            data = Object.assign({}, remote.data);
            changed.forEach(k => { if (local[k] === undefined) delete data[k]; else data[k] = local[k]; });
        }
        const ts = Date.now();
        await c.set(hmSync.profile, JSON.stringify({ ts, data }));
        hmLsSet(HM_SYNC_TS, JSON.stringify({ p: hmSync.profile, ts }));
        hmSync.snap = local;
        hmSync.last = ts;
    }

    // Przed startem dodatków: wczytaj najnowsze ustawienia z pamięci wspólnej (najdłużej ~1,2 s).
    async function hmSyncBoot(main) {
        hmSync.snap = hmLocalData();
        try {
            hmSync.client = await hmHubClient(1200);
            try { const sel = JSON.parse(await hmSync.client.get(HM_SYNC_SEL) || 'null'); if (sel && typeof sel === 'object') hmSync.sel = sel; } catch (e) { /* nic */ }
            // postać zaznaczona (albo nieznana) → wspólny profil; inaczej własny profil postaci
            hmSync.profile = !hmCharId || hmSelShared(hmSync.sel, hmCharId) ? HM_SYNC_REMOTE : HM_SYNC_CHAR(hmCharId);
            const remote = hmParseRemote(await hmSync.client.get(hmSync.profile));
            const lt = hmLocalTs();
            // w pamięci świata leży inny profil (np. inna postać z tego świata) → zawsze bierzemy profil tej postaci
            const localTs = lt.p === hmSync.profile ? lt.ts : -1;
            if (remote && remote.ts > localTs) {
                HM_SYNC_KEYS.forEach(k => hmLsSet(k, remote.data[k] === undefined ? null : remote.data[k]));
                hmLsSet(HM_SYNC_TS, JSON.stringify({ p: hmSync.profile, ts: remote.ts }));
                hmSync.snap = hmLocalData();
                hmSync.last = remote.ts;
            } else if (!remote || remote.ts < localTs) {
                if (Object.keys(hmSync.snap).length) await hmSyncPush(true);
            } else hmSync.last = remote.ts;
            hmSync.state = 'on';
        } catch (e) {
            hmSync.state = 'error';
        }
        main();
        if (!hmSync.client) return;
        // Zmiana ustawienia dodatku = wysyłka po ułamku sekundy (bez czekania), co 2 s dodatkowe sprawdzenie.
        let pushT = null;
        const pushSoon = () => { clearTimeout(pushT); pushT = setTimeout(() => { hmSyncPush(false).catch(() => {}); }, 150); };
        try {
            const origSet = Storage.prototype.setItem;
            Storage.prototype.setItem = function (k, v) {
                origSet.call(this, k, v);
                try { if (this === window.localStorage && HM_SYNC_KEYS.indexOf(k) >= 0) pushSoon(); } catch (e) { /* nic */ }
            };
        } catch (e) { /* nic */ }
        setInterval(() => { hmSyncPush(false).catch(() => {}); }, 2000);
        // przy zamykaniu/przeładowaniu strony od razu wysyłamy niewysłane zmiany
        window.addEventListener('pagehide', () => { hmSyncPush(false).catch(() => {}); });
    }
    hmSyncBoot(hmMain);

    function hmMain() {
    // ===================== Menedżer dodatków =====================
    const HM_KEY = 'hmenedzer_v1';
    // Numer wersji wstawiany automatycznie przy budowaniu pliku – z nagłówka @version.
    const HM_VERSION = '1.4.0';
    const HM_REPO = 'https://github.com/Haju1337/Margonem-Dodatki-Haju';
    const HM_ICON_DEFAULT = { x: 12, y: 140 };

    // Pierwsze uruchomienie = brak zapisu menedżera w tej przeglądarce.
    const hmFirstRun = (() => { try { return localStorage.getItem(HM_KEY) === null; } catch (e) { return false; } })();

    function hmLoad() {
        const def = {
            enabled: {},
            openKey: { code: 'KeyG', ctrl: false, alt: true, shift: false },
            resetKey: null,
            icon: Object.assign({}, HM_ICON_DEFAULT),
            win: null,
            tab: 'addons',
            visible: {},
            scale: 1
        };
        try {
            const d = Object.assign(def, JSON.parse(localStorage.getItem(HM_KEY) || '{}'));
            // dodatki domyślnie wyłączone – użytkownik sam wybiera, co włączyć
            ADDONS.forEach(a => { if (typeof d.enabled[a.id] !== 'boolean') d.enabled[a.id] = false; });
            if (!d.visible || typeof d.visible !== 'object') d.visible = {};
            return d;
        } catch (e) {
            ADDONS.forEach(a => { def.enabled[a.id] = false; });
            return def;
        }
    }
    const hm = hmLoad();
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

    // ===================== Motywy =====================
    // Własne motywy autorstwa Haju – panel, czat, dolny pasek i ramka gry rysowane w całości kodem (SVG + CSS),
    // bez obrazków z innych dodatków. Paleta kolorów decyduje o wariancie.
    function hmThemeNiDark(pal) {
        const P = Object.assign({
            goldHi: '#f7e7a6', goldLo: '#8a6a24',
            bg1: '#1d2024', bg2: '#141619',      // tło panelu (góra → dół)
            box: '#22262a', boxLine: '#3a3f45',  // ramki sekcji
            slot: '#101214', slotLine: '#33383d', slotHi: 'rgba(255,255,255,.05)',
            head1: '#353a40', head2: '#24282c', headLine: '#4b5159',
            accent: '#c8b27a',                   // złoty akcent (linie, aktywna zakładka)
            label: '#9aa1a8', tabOn: '#2f3439',
            frameMid: '#30353b', frameLine: '#5d646c',    // ramka gry: środek i jasna linia
            text: '#d8d2c0', textSoft: '#e6e2d6', textHi: '#f0e6cf', muted: '#6d747b', danger: '#e7a39b', gold: '#e8c869',
            friend: '#8fe0a2', enemy: '#f09a92', friendTint: '#3cc864',
            hover: 'rgba(200,178,122,.08)', glow: 'rgba(200,178,122,.35)',
            font: 'Arial,Helvetica,sans-serif', numFont: 'Georgia,serif',
            edge: null,          // paski ramki gry (7 kolorów od zewnątrz) – null = z frameMid/frameLine
            lux: false           // ozdoby: złote gradienty, narożniki, wyśrodkowane tytuły
        }, pal || {});
        // złoto: gradient (w trybie lux) albo zwykły kolor akcentu
        const GD = P.lux ? '<linearGradient id="gd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + P.goldHi + '"/>' +
            '<stop offset=".5" stop-color="' + P.accent + '"/><stop offset="1" stop-color="' + P.goldLo + '"/></linearGradient>' : '';
        const GOLD = P.lux ? 'url(#gd)' : P.accent;
        const dia = (x, y, r, fill) => '<path d="M' + x + ' ' + (y - r) + 'L' + (x + r) + ' ' + y + 'L' + x + ' ' + (y + r) + 'L' + (x - r) + ' ' + y + 'z" fill="' + (fill || GOLD) + '"/>';
        // narożniki okna: podwójny złoty kątownik z rombem
        const orn = (w, h, i) => {
            if (!P.lux) return '';
            i = i || 6;
            let o = '';
            [[i, i, 1, 1], [w - i, i, -1, 1], [i, h - i, 1, -1], [w - i, h - i, -1, -1]].forEach(([x, y, dx, dy]) => {
                o += '<path d="M' + (x + dx * 18) + ' ' + (y + .5 * dy) + 'H' + (x + .5 * dx) + 'V' + (y + dy * 18) + '" fill="none" stroke="' + GOLD + '" stroke-width="1.2"/>' +
                    '<path d="M' + (x + dx * 11) + ' ' + (y + 3.5 * dy) + 'H' + (x + 3.5 * dx) + 'V' + (y + dy * 11) + '" fill="none" stroke="' + P.accent + '" stroke-opacity=".55"/>' +
                    dia(x + 3.5 * dx, y + 3.5 * dy, 2.2);
            });
            return o;
        };
        // linia pod nagłówkiem: w lux złota z rombem pośrodku
        const hline = (x1, x2, y) => P.lux
            ? '<line x1="' + x1 + '" y1="' + y + '" x2="' + ((x1 + x2) / 2 - 7) + '" y2="' + y + '" stroke="' + GOLD + '" stroke-opacity=".8"/>' +
              '<line x1="' + ((x1 + x2) / 2 + 7) + '" y1="' + y + '" x2="' + x2 + '" y2="' + y + '" stroke="' + GOLD + '" stroke-opacity=".8"/>' + dia((x1 + x2) / 2, y, 3)
            : '<line x1="' + x1 + '" y1="' + y + '" x2="' + x2 + '" y2="' + y + '" stroke="' + P.accent + '" stroke-opacity=".35"/>';
        const rect = (x, y, w, h, rx, fill, stroke) =>
            '<rect x="' + (x + .5) + '" y="' + (y + .5) + '" width="' + (w - 1) + '" height="' + (h - 1) + '" rx="' + rx + '" fill="' + fill + '"' +
            (stroke ? ' stroke="' + stroke + '"' : '') + '/>';
        const slot = (x, y) => rect(x - 1, y - 1, 34, 34, 3, P.slot, P.slotLine) +
            '<line x1="' + (x + 1) + '" y1="' + (y + .5) + '" x2="' + (x + 31) + '" y2="' + (y + .5) + '" stroke="' + P.slotHi + '"/>';
        const frame = (w, h) => rect(0, 0, w, h, 0, 'none', '#000') +
            '<rect x="2" y="2" width="' + (w - 4) + '" height="' + (h - 4) + '" fill="none" stroke="' + P.frameMid + '" stroke-width="2"/>' +
            rect(3, 3, w - 6, h - 6, 0, 'none', P.lux ? GOLD : P.frameLine);
        let s = '<svg xmlns="http://www.w3.org/2000/svg" width="274" height="537" viewBox="0 0 274 537">' +
            '<defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + P.bg1 + '"/><stop offset="1" stop-color="' + P.bg2 + '"/></linearGradient>' +
            '<linearGradient id="h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + P.head1 + '"/><stop offset="1" stop-color="' + P.head2 + '"/></linearGradient>' + GD + '</defs>' +
            '<rect width="274" height="537" fill="url(#b)"/>' +
            frame(274, 537) +
            // nagłówek z nickiem
            rect(4, 4, 266, 22, 3, 'url(#h)', P.headLine) +
            hline(20, 254, 25.5) + (P.lux ? dia(12, 15, 3) + dia(262, 15, 3) : '') +
            // życie, doświadczenie, złoto
            rect(12, 36, 130, 64, 4, P.box, P.boxLine) +
            rect(19, 43, 118, 12, 2, P.slot, P.slotLine) + rect(19, 55, 118, 12, 2, P.slot, P.slotLine) +
            rect(19, 77, 118, 16, 2, P.slot, P.slotLine) +
            // siła / zręczność / intelekt
            rect(146, 36, 122, 62, 4, P.box, P.boxLine) +
            // atak, pancerz… (zakładki I–V na górze)
            rect(146, 101, 122, 98, 4, P.box, P.boxLine) +
            // przyciski
            rect(146, 201, 122, 56, 4, P.box, P.boxLine) +
            // ekwipunek
            rect(12, 105, 130, 152, 4, P.box, P.boxLine);
        [111, 147, 183, 219].forEach(y => [18, 55, 92].forEach(x => { s += slot(x, y); }));
        // torby: siatka 7 × 6
        s += rect(19, 261, 242, 208, 4, P.box, P.boxLine);
        for (let j = 0; j < 6; j++) for (let i = 0; i < 7; i++) s += slot(25 + 33 * i, 266 + 33 * j);
        // miejsca na torby
        s += rect(19, 464, 242, 42, 4, P.box, P.boxLine);
        [25, 58, 91, 223].forEach(x => { s += slot(x, 469); });
        // dolny pasek
        s += rect(4, 508, 266, 26, 3, 'url(#h)', P.headLine);
        // napisy, które w grze są częścią obrazka panelu
        const t = (x, y, txt, anchor) => '<text x="' + x + '" y="' + y + '"' + (anchor ? ' text-anchor="' + anchor + '"' : '') + '>' + txt + '</text>';
        s += '<g font-family="' + P.font + '" font-size="9" font-weight="bold" fill="' + P.label + '" letter-spacing=".3">' +
            t(153, 58, 'SIŁA:') + t(153, 72, 'ZRĘCZNOŚĆ:') + t(153, 85, 'INTELEKT:') +
            t(23, 89, 'złoto:') + '</g>';
        s += orn(274, 537, 5) + '</svg>';
        const svg = 'url("data:image/svg+xml,' + encodeURIComponent(s) + '")';

        // statystyki: 5 zakładek (I, II, III, IV, muzyka) – obrazek 117 × 490, gra sama przesuwa go o 98 px na zakładkę
        const TABS = [
            ['ATAK:', 'PANCERZ:', 'SZYBKOŚĆ:', 'ODPORNOŚCI:'],
            ['P. HONORU:', 'SMOCZE ŁUS.:', 'WYCZERPANIE:'],
            ['KRYTYK:', 'MOC KRYTYKA:', 'K. MAGICZNY:', 'UNIK:', 'BLOK:'],
            ['LECZENIE:', 'ABSORPCJA:', 'A. MAGICZNA:', 'ENERGIA:', 'MANA:'],
            null // muzyka
        ];
        const NOTE = (x, y, col) => '<path transform="translate(' + x + ',' + y + ')" fill="' + col + '" d="M3 1.5 9 0v7.2a1.9 1.6 0 1 1-1-1.4V2.2L4 3v5.2a1.9 1.6 0 1 1-1-1.4z"/>';
        let st = '<svg xmlns="http://www.w3.org/2000/svg" width="117" height="490" viewBox="0 0 117 490">';
        TABS.forEach((labels, k) => {
            const oy = k * 98;
            ['I', 'II', 'III', 'IV', ''].forEach((n, i) => {
                const x = 3 + i * 22, on = i === k;
                st += rect(x, oy + 1, 21, 15, 2, on ? P.tabOn : P.slot, on ? P.accent : P.slotLine);
                st += n ? '<text x="' + (x + 10.5) + '" y="' + (oy + 12) + '" text-anchor="middle" font-family="' + P.numFont + '" font-size="9" font-weight="bold" fill="' + (on ? P.accent : P.label) + '">' + n + '</text>'
                    : NOTE(x + 5, oy + 3.5, on ? P.accent : P.label);
            });
            st += '<line x1="4" y1="' + (oy + 19.5) + '" x2="113" y2="' + (oy + 19.5) + '" stroke="' + P.boxLine + '"/>';
            if (labels) {
                st += '<g font-family="' + P.font + '" font-size="9" font-weight="bold" fill="' + P.label + '" letter-spacing=".3">';
                labels.forEach((l, i) => { st += '<text x="5" y="' + (oy + 39 + i * 13) + '">' + l + '</text>'; });
                st += '</g>';
            } else {
                // muzyka: drabinka głośności po prawej (suwak gry leży nad nią)
                for (let i = 0; i < 12; i++) {
                    const w = 4 + i, y = oy + 30 + i * 5;
                    st += '<rect x="' + (112 - w) + '" y="' + y + '" width="' + w + '" height="2" rx="1" fill="' + (i < 12 ? P.frameLine : P.slotLine) + '" fill-opacity="' + (0.35 + i * 0.05) + '"/>';
                }
            }
        });
        st += '</svg>';
        const statsSvg = 'url("data:image/svg+xml,' + encodeURIComponent(st) + '")';
        const icon = svgTxt => 'url("data:image/svg+xml,' + encodeURIComponent(svgTxt) + '")';
        const ICO_NEWS = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="' + P.accent + '" d="M4 4h13v14a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2zm15 4h2v10a1 1 0 0 1-2 0zM7 7v4h7V7zm0 6v1.6h7V13zm0 3v1.6h7V16z"/></svg>';
        const ICO_ADDONS = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="' + P.accent + '" d="M10 3a2 2 0 0 1 2 2v1h4a1 1 0 0 1 1 1v4h1a2 2 0 1 1 0 4h-1v4a1 1 0 0 1-1 1h-4v-1a2 2 0 1 0-4 0v1H4a1 1 0 0 1-1-1v-4h1a2 2 0 1 0 0-4H3V7a1 1 0 0 1 1-1h4V5a2 2 0 0 1 2-2z"/></svg>';
        // dolny pasek 512 × 25: segmenty
        let b = '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="25" viewBox="0 0 512 25">' +
            '<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + P.head1 + '"/><stop offset="1" stop-color="' + P.head2 + '"/></linearGradient>' + GD + '</defs>' +
            '<rect width="512" height="25" fill="url(#g)"/><line x1="0" y1=".5" x2="512" y2=".5" stroke="#000"/><line x1="0" y1="1.5" x2="512" y2="1.5" stroke="' + (P.lux ? GOLD : P.frameLine) + '" stroke-opacity="' + (P.lux ? '.9' : '.6') + '"/>';
        [[6, 23], [29, 58], [88, 321], [422, 59], [492, 16]].forEach(([x, w]) => { b += rect(x, 4, w, 21, 3, P.slot, P.slotLine); });
        b += '</svg>';
        const bottomSvg = 'url("data:image/svg+xml,' + encodeURIComponent(b) + '")';
        // ta sama ramka 4 px dla czatu, mapy, dolnego paska i panelu – razem tworzą ramkę całej gry
        // „schodki” pingu: 5 kresek, zapalone n pierwszych
        const lag = (n, col) => icon('<svg xmlns="http://www.w3.org/2000/svg" width="11" height="15" viewBox="0 0 11 15">' +
            [0, 1, 2, 3, 4].map(i => { const h = 3 + i * 3; return '<rect x="' + (i * 2.2) + '" y="' + (15 - h) + '" width="1.6" height="' + h + '" rx=".5" fill="' + (i < n ? col : '#3a3f45') + '"/>'; }).join('') + '</svg>');
        // pas ramki 7 px: czarny brzeg, ciemny środek z lekkim gradientem, jasna linia i czarny brzeg od strony gry
        const edge = side => {
            const v = side === 'l' || side === 'r';
            const stripes = P.edge || ['#000', P.frameMid, P.head1, P.frameMid, P.frameMid, P.frameLine, '#000'];
            const order = side === 'u' || side === 'l' ? stripes : stripes.slice().reverse();
            const r = order.map((c, i) => v ? '<rect x="' + i + '" y="0" width="1" height="1" fill="' + c + '"/>' : '<rect x="0" y="' + i + '" width="1" height="1" fill="' + c + '"/>').join('');
            return icon('<svg xmlns="http://www.w3.org/2000/svg" width="' + (v ? 7 : 1) + '" height="' + (v ? 1 : 7) + '" viewBox="0 0 ' + (v ? '7 1' : '1 7') + '" preserveAspectRatio="none" shape-rendering="crispEdges">' + r + '</svg>');
        };
        // okno przyjaciół i wrogów (512 × 512)
        const frw = (() => {
            let f = '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">' +
                '<defs><linearGradient id="fb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + P.bg1 + '"/><stop offset="1" stop-color="' + P.bg2 + '"/></linearGradient>' +
                '<linearGradient id="fh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + P.head1 + '"/><stop offset="1" stop-color="' + P.head2 + '"/></linearGradient>' + GD + '</defs>' +
                '<rect width="512" height="512" fill="url(#fb)"/>' + frame(512, 512) +
                rect(4, 4, 504, 30, 3, 'url(#fh)', P.headLine) +
                '<line x1="256.5" y1="8" x2="256.5" y2="30" stroke="' + P.boxLine + '"/>' +
                // listy: lekko zielona i lekko czerwona
                rect(6, 37, 247, 431, 4, P.box, P.boxLine) + '<rect x="7" y="38" width="245" height="429" rx="3" fill="' + P.friendTint + '" fill-opacity=".04"/>' +
                rect(259, 37, 247, 431, 4, P.box, P.boxLine) + '<rect x="260" y="38" width="245" height="429" rx="3" fill="#e04848" fill-opacity=".05"/>' +
                // pola dodawania
                rect(6, 471, 247, 36, 4, P.box, P.boxLine) + rect(259, 471, 247, 36, 4, P.box, P.boxLine) +
                '<g font-family="' + P.font + '" font-size="11" font-weight="bold" letter-spacing=".8">' +
                '<text x="34" y="24" fill="' + P.friend + '">PRZYJACIELE</text><text x="288" y="24" fill="' + P.enemy + '">NIEPRZYJACIELE</text></g>' +
                // ikonki: dwie postacie (przyjaciele) i czaszka (wrogowie)
                '<g fill="' + P.friend + '"><circle cx="17" cy="14" r="3.2"/><path d="M11 24c0-4 2.6-6 6-6s6 2 6 6z"/><circle cx="24" cy="15" r="2.6" fill-opacity=".7"/><path d="M21 24c.4-3.3 2-4.8 4.6-4.8 2.7 0 4.4 1.7 4.4 4.8z" fill-opacity=".7"/></g>' +
                '<g fill="' + P.enemy + '"><path d="M272 9c-4.5 0-7.5 3-7.5 7 0 2.4 1 3.8 2.3 4.7V24h10.4v-3.3c1.3-.9 2.3-2.3 2.3-4.7 0-4-3-7-7.5-7z"/>' +
                '<circle cx="269" cy="16" r="1.7" fill="' + P.head2 + '"/><circle cx="275" cy="16" r="1.7" fill="' + P.head2 + '"/></g>';
            return 'url("data:image/svg+xml,' + encodeURIComponent(f + orn(512, 512, 5) + '</svg>') + '")';
        })();
        // przyciski 22 × 22 przy postaciach: ikonka w kolorze, ciemne tło
        const frBtn = (path, col) => icon('<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22"><path fill="' + col + '" d="' + path + '"/></svg>');
        const FR_ICO = {
            del: frBtn('M7.2 6 11 9.8 14.8 6 16 7.2 12.2 11l3.8 3.8-1.2 1.2-3.8-3.8L7.2 16 6 14.8 9.8 11 6 7.2z', '#ff7a6e'),
            chat: frBtn('M5 6h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-6l-3.5 3v-3H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z', P.accent),
            party: frBtn('M10 5h2v5h5v2h-5v5h-2v-5H5v-2h5z', '' + P.friend + ''),
            up: frBtn('M11 5.5 16.5 12H13v4.5H9V12H5.5z', P.accent),
            down: frBtn('M11 16.5 5.5 10H9V5.5h4V10h3.5z', P.accent),
            add: frBtn('M10 5h2v5h5v2h-5v5h-2v-5H5v-2h5z', '' + P.friend + ''),
            addEn: frBtn('M10 5h2v5h5v2h-5v5h-2v-5H5v-2h5z', '' + P.enemy + '')
        };
        const BTN = 'background-color:transparent!important;border:1px solid ' + P.headLine + ';border-radius:4px;box-sizing:border-box;' +
            'background-position:center!important;background-repeat:no-repeat!important;cursor:pointer;' +
            'background-image:linear-gradient(180deg,' + P.head1 + ',' + P.head2 + ')!important;';
        // okna boczne (klany, mapa świata) 274 × 512 i okno questów 404 × 450 – rysowane od zera
        const winSvg = (w, h, title, draw) => {
            let f = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">' +
                '<defs><linearGradient id="wb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + P.bg1 + '"/><stop offset="1" stop-color="' + P.bg2 + '"/></linearGradient>' +
                '<linearGradient id="wh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + P.head1 + '"/><stop offset="1" stop-color="' + P.head2 + '"/></linearGradient>' + GD + '</defs>' +
                '<rect width="' + w + '" height="' + h + '" fill="url(#wb)"/>' + frame(w, h) +
                rect(4, 4, w - 8, 28, 3, 'url(#wh)', P.headLine) +
                hline(16, w - 16, 31.5) +
                (P.lux
                    ? dia(w / 2 - title.length * 5.2 - 14, 18, 2.5) + dia(w / 2 + title.length * 5.2 + 14, 18, 2.5) +
                      '<text x="' + (w / 2) + '" y="23" text-anchor="middle" font-family="' + P.font + '" font-size="13" font-weight="bold" letter-spacing="2.2" fill="' + GOLD + '">' + title + '</text>'
                    : '<text x="14" y="23" font-family="' + P.font + '" font-size="12" font-weight="bold" letter-spacing="1" fill="' + P.accent + '">' + title + '</text>');
            f += (draw ? draw() : '') + orn(w, h, 5);
            return 'url("data:image/svg+xml,' + encodeURIComponent(f + '</svg>') + '")';
        };
        const rows = (x, y, w, n, texts) => {
            let r = rect(x - 3, y - 3, w + 6, n * 34 + 6, 4, P.box, P.boxLine);
            for (let i = 1; i < n; i++) r += '<line x1="' + (x + 6) + '" y1="' + (y + i * 34 + .5) + '" x2="' + (x + w - 6) + '" y2="' + (y + i * 34 + .5) + '" stroke="' + P.boxLine + '"/>';
            (texts || []).forEach((t, i) => {
                r += '<text x="' + (x + 13) + '" y="' + (y + i * 34 + 22) + '" font-family="' + P.font + '" font-size="13" font-weight="bold" fill="' + (i === texts.length - 1 ? '' + P.danger + '' : '' + P.text + '') + '">' + t + '</text>';
            });
            return r;
        };
        const clanSvg = winSvg(274, 512, 'KLANY', () => rows(15, 40, 245, 12));
        const mapSvg = winSvg(274, 512, 'MAPA ŚWIATA', () => rows(15, 40, 245, 3, ['Mapa całego Margonem', 'Mapa bieżącej lokacji', 'Zamknij']) +
            rect(21, 155, 232, 287, 4, P.slot, P.slotLine) +
            '<text x="21" y="468" font-family="' + P.font + '" font-size="10" font-weight="bold" letter-spacing=".5" fill="' + P.label + '">WYSZUKIWANIE LOKACJI:</text>');
        const questSvg = winSvg(404, 450, 'TWOJE QUESTY', () => rect(12, 37, 384, 407, 4, P.box, P.boxLine));
        const cfgSvg = winSvg(400, 660, 'KONFIGURACJA', () => rect(12, 36, 376, 564, 4, P.box, P.boxLine));
        const CHK = (on) => icon('<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22">' +
            '<rect x="2.5" y="2.5" width="17" height="17" rx="3" fill="' + P.slot + '" stroke="' + (on ? P.accent : P.slotLine) + '"/>' +
            (on ? '<path d="M6 11.2 9.3 14.5 16 7.5" fill="none" stroke="' + P.accent + '" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' : '') + '</svg>');
        const BTN_TXT = BTN + 'display:flex!important;align-items:center;justify-content:center;font:bold 11px ' + P.font + ';color:' + P.accent + ';text-shadow:0 1px 1px #000;';
        const FRAME = 'inset 0 0 0 1px #000,inset 0 0 0 3px ' + P.frameMid + ',inset 0 0 0 4px ' + P.frameLine;
        const flat = 'filter:' + (P.btnFilter || 'grayscale(.85) brightness(1.05) contrast(1.05)');
        return [
            '#panel{background:' + svg + ' no-repeat!important}',
            '#stats{background-image:' + statsSvg + '!important;background-repeat:no-repeat!important}',
            // dodatkowe wiersze, które gra dopisuje tekstem (np. „Smocze Runy:”) – w tym samym stylu co podpisy z obrazka
            '#stats .golden-text{color:' + P.label + '!important;font:bold 9px ' + P.font + '!important;letter-spacing:.3px!important;' +
                'text-transform:uppercase;text-shadow:none!important;padding-left:5px;box-sizing:border-box}',
            // odtwarzacz muzyki (zakładka z nutą)
            '#startbutton,#shufflebutton,#hdbutton{background:linear-gradient(180deg,' + P.head1 + ',' + P.head2 + ')!important;border:1px solid ' + P.headLine + '!important;' +
                'border-radius:4px;box-sizing:border-box;display:flex!important;align-items:center;justify-content:center;gap:7px;cursor:pointer;' +
                'font:bold 10px ' + P.font + ';letter-spacing:.5px;color:' + P.accent + ';text-shadow:0 1px 1px #000;box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 1px 2px #000}',
            '#startbutton:hover,#shufflebutton:hover,#hdbutton:hover{border-color:' + P.accent + '!important;filter:brightness(1.2)}',
            '#startbutton::before{content:"▶  GRAJ"}',
            '#startbutton.active::before{content:"❚❚  PAUZA"}',
            '#startbutton.active{border-color:' + P.accent + '!important;box-shadow:0 0 6px ' + P.glow + '}',
            '#shufflebutton::before{content:"LOSUJ"}',
            '#hdbutton::before{content:"HD"}',
            '#shufflebutton::after,#hdbutton::after{content:"";width:7px;height:7px;border-radius:50%;background:' + P.slot + ';box-shadow:inset 0 0 0 1px ' + P.slotLine + '}',
            '#shufflebutton.active::after,#hdbutton.active::after{background:#5ef08a;box-shadow:0 0 5px #5ef08a}',
            '#volumeSlider .marker{background:' + icon('<svg xmlns="http://www.w3.org/2000/svg" width="25" height="25" viewBox="0 0 25 25"><path d="M3 12.5 11 7v11z" fill="' + P.accent + '" stroke="#000" stroke-width="1"/><rect x="11" y="11" width="11" height="3" rx="1.5" fill="' + P.accent + '" stroke="#000" stroke-width=".8"/></svg>') + ' no-repeat!important}',
            '#nick{color:' + P.textHi + '!important;text-shadow:0 1px 2px #000!important}',
            '#gold{color:' + P.gold + '!important}',
            '#base3,#stats{color:' + P.textSoft + '!important}',
            // przyciski panelu w szarościach NI
            '#panel #b_quests,#panel #b_clans,#panel #b_recipes,#panel #b_config,#panel #b_map,#panel #b_skills,#panel #b_friends,#panel #b_matchmaking{' + flat + '}',
            // przyciski na dole panelu: Premium, wyloguj, aktualności, dodatki – rysowane kodem
            '#premiumbut,#logoutbut{background:linear-gradient(180deg,' + P.head1 + ',' + P.head2 + ')!important;border:1px solid ' + P.headLine + '!important;border-radius:4px!important;' +
                'box-sizing:border-box!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 1px 2px #000!important;display:flex!important;align-items:center;justify-content:center;' +
                'font:bold 11px ' + P.font + '!important;color:' + P.accent + '!important;text-shadow:0 1px 1px #000;cursor:pointer}',
            '#premiumbut::before{content:"Premium"}',
            '#logoutbut::before{content:"wyloguj";color:' + P.danger + '}',
            '#premiumbut:hover,#logoutbut:hover{filter:brightness(1.25);border-color:' + P.accent + '!important}',
            '#panel #b_news,#panel #b_addons{border-radius:4px!important;border:1px solid ' + P.headLine + '!important;box-sizing:border-box!important;filter:none!important;' +
                'background:' + icon(ICO_NEWS) + ' center/14px no-repeat,linear-gradient(180deg,' + P.head1 + ',' + P.head2 + ')!important}',
            '#panel #b_addons{background:' + icon(ICO_ADDONS) + ' center/14px no-repeat,linear-gradient(180deg,' + P.head1 + ',' + P.head2 + ')!important}',
            '#panel #b_news:hover,#panel #b_addons:hover{border-color:' + P.accent + '!important;filter:brightness(1.2)!important}',
            '#panel #b_news.notif{box-shadow:0 0 6px ' + P.accent + ',inset 0 0 4px ' + P.accent + '!important;border-color:' + P.accent + '!important}',
            // czat
            '#chat{background:linear-gradient(180deg,' + P.bg1 + ',' + P.bg2 + ')!important;box-shadow:inset 0 0 0 1px #000}',
            '#chat.left{box-shadow:' + FRAME + '}',
            '#chattabs{background:' + P.box + '!important;border-bottom:1px solid ' + P.boxLine + '}',
            '#chattxt{color:' + P.textSoft + '!important}',
            // dolny pasek pod mapą
            // dolny pasek pod mapą podzielony na segmenty: kolor mapy | czat | wiadomości | położenie | koniec
            '#bottombar{background:' + bottomSvg + ' no-repeat!important}',
            // kolor mapy: kwadrat z gradientem w kolorze trybu mapy (zielony / żółty / pomarańczowy / czerwony)
            '#pvpmode{border-radius:3px!important;box-sizing:border-box;border:1px solid #000;box-shadow:inset 0 1px 0 rgba(255,255,255,.35),0 0 0 1px ' + P.boxLine + ';' +
                'background-image:linear-gradient(180deg,#8ff06a,#3a9d22 55%,#1f6510)!important}',
            '#pvpmode[style*="-34px"]{background-image:linear-gradient(180deg,#ffe98a,#e0b31c 55%,#9a7406)!important}',
            '#pvpmode[style*="-17px"]{background-image:linear-gradient(180deg,#ffc27a,#e07a1c 55%,#9a4806)!important}',
            '#pvpmode[style*="0px 0px"]{background-image:linear-gradient(180deg,#ff8a80,#d32a22 55%,#8a0e0a)!important}',
            '#pvpmode:hover{filter:brightness(1.15)}',
            '#bchat{height:16px!important}',

            // ping: własne „schodki” – im większe opóźnienie, tym wyższa kreska i cieplejszy kolor
            '#lagmeter{width:11px!important;height:15px!important;margin:1px 0 0 -2px;background-position:0 0!important;background-repeat:no-repeat!important;' +
                'background-image:' + lag(1, '#5ef08a') + '!important;filter:drop-shadow(0 0 2px rgba(94,240,138,.55))}',
            '#lagmeter[style*="-17px"]{background-image:' + lag(2, '#b6f05e') + '!important;filter:drop-shadow(0 0 2px rgba(182,240,94,.5))}',
            '#lagmeter[style*="-34px"]{background-image:' + lag(3, '#f0d85e') + '!important;filter:drop-shadow(0 0 2px rgba(240,216,94,.5))}',
            '#lagmeter[style*="-51px"]{background-image:' + lag(4, '#f0a05e') + '!important;filter:drop-shadow(0 0 2px rgba(240,160,94,.55))}',
            '#lagmeter[style*="-68px"],#lagmeter[style*="-85px"]{background-image:' + lag(5, '#ff5a4e') + '!important;animation:hmLagPulse 1s ease-in-out infinite}',
            '@keyframes hmLagPulse{0%,100%{filter:drop-shadow(0 0 1px rgba(255,90,78,.5))}50%{filter:drop-shadow(0 0 4px rgba(255,90,78,1))}}',
            // czat pod mapą: zakładki od góry do dołu, w ramce
            '#chat:not(.left) #chattabs{top:1px!important;bottom:1px!important;left:1px!important;height:auto!important;width:85px!important;box-sizing:border-box;border-right:1px solid ' + P.boxLine + '}',
            '#bchat{background:linear-gradient(180deg,' + P.head1 + ',' + P.head2 + ')!important;border:1px solid ' + P.headLine + ';border-radius:3px;box-sizing:border-box;' +
                'display:flex!important;align-items:center;justify-content:center;font:bold 10px ' + P.font + ';color:' + P.accent + ';text-shadow:0 1px 1px #000;filter:none!important}',
            '#bchat::before{content:"Czat"}',
            '#bchat:hover{border-color:' + P.accent + ';filter:brightness(1.2)!important}',
            '#bottxt,#botloc{color:' + P.text + '!important}',
            // ramka wokół mapy, czatu i panelu zamiast drewnianej
            // ramka gry: te same elementy co drewniana ramka gry (7 px wokół mapy i panelu), tylko z naszym wyglądem
            '#corners .border-u{content:' + edge('u') + '!important;width:799px!important;height:7px!important}',
            '#corners .border-d{content:' + edge('d') + '!important;width:799px!important;height:7px!important}',
            '#corners .border-l{content:' + edge('l') + '!important;width:7px!important;height:537px!important}',
            '#corners .border-r{content:' + edge('r') + '!important;width:6px!important;height:537px!important}',
            '#leorn1,#leorn2{display:none!important}',
            '#corners .lt-hor,#corners .lt-ver,#corners .ld-hor,#corners .ld-ver,#corners .rt-hor,#corners .rt-ver,#corners .rd-hor,#corners .rd-ver{display:none!important}',
            // ramka mapy rysowana do środka (nie wychodzi poza okno gry)
            // przyjaciele i wrogowie
            '#friends{background:' + frw + ' no-repeat!important;color:' + P.textSoft + '!important}',
            '#friends .frbox{border-bottom:1px solid ' + P.boxLine + ';margin:0 4px;border-radius:3px;transition:background .15s}',
            '#friends .frbox:hover{background:rgba(255,255,255,.04)}',
            '#friends .frbox b{color:' + P.textHi + '}',
            '#friends .frchar{border-radius:4px;background-color:' + P.slot + ';box-shadow:inset 0 0 0 1px ' + P.slotLine + '}',
            '#friends .frloc{color:' + P.accent + '!important}',
            '#friends .delfr,#friends .delen,#friends .chatfr,#friends .frparty,#friends .frup,#friends .frdn,#fradd,#enadd{' + BTN + 'margin-left:2px}',
            '#friends .delfr,#friends .delen{background-image:' + FR_ICO.del + ',linear-gradient(180deg,' + P.head1 + ',' + P.head2 + ')!important}',
            '#friends .chatfr{background-image:' + FR_ICO.chat + ',linear-gradient(180deg,' + P.head1 + ',' + P.head2 + ')!important}',
            '#friends .frparty{background-image:' + FR_ICO.party + ',linear-gradient(180deg,' + P.head1 + ',' + P.head2 + ')!important}',
            '#friends .frup{background-image:' + FR_ICO.up + ',linear-gradient(180deg,' + P.head1 + ',' + P.head2 + ')!important}',
            '#friends .frdn{background-image:' + FR_ICO.down + ',linear-gradient(180deg,' + P.head1 + ',' + P.head2 + ')!important}',
            '#fradd{background-image:' + FR_ICO.add + ',linear-gradient(180deg,' + P.head1 + ',' + P.head2 + ')!important}',
            '#enadd{background-image:' + FR_ICO.addEn + ',linear-gradient(180deg,' + P.head1 + ',' + P.head2 + ')!important}',
            '#friends .delfr:hover,#friends .delen:hover,#friends .chatfr:hover,#friends .frparty:hover,#friends .frup:hover,#friends .frdn:hover,#fradd:hover,#enadd:hover{border-color:' + P.accent + ';filter:brightness(1.25)}',
            '#frsort{' + BTN + 'display:flex;align-items:center;justify-content:center;font:bold 10px ' + P.font + ';color:' + P.accent + ';text-shadow:0 1px 1px #000}',
            '#frsort::before{content:"sortuj"}',
            '#frsort:hover{border-color:' + P.accent + ';filter:brightness(1.25)}',
            '#friends .frinp{background:' + P.slot + '!important;border:1px solid ' + P.slotLine + '!important;border-radius:4px;color:' + P.textSoft + '!important;height:22px!important;box-sizing:border-box;padding:3px 6px!important;outline:none}',
            '#friends .frinp:focus{border-color:' + P.accent + '!important}',
            '#friends .closebut{' + BTN + 'background-image:' + FR_ICO.del + ',linear-gradient(180deg,' + P.head1 + ',' + P.head2 + ')!important}',
            '#friends .closebut:hover{border-color:#ff7a6e;filter:brightness(1.2)}',
            '#friends #myfriends::-webkit-scrollbar,#friends #myenemies::-webkit-scrollbar{width:8px}',
            '#friends #myfriends::-webkit-scrollbar-thumb,#friends #myenemies::-webkit-scrollbar-thumb{background:' + P.frameLine + '!important;border-radius:4px;border:2px solid ' + P.box + '}',
            // okna klanów, mapy świata i questów
            '#clanmenu{background:' + clanSvg + ' no-repeat!important}',
            '#mappanel{background:' + mapSvg + ' no-repeat!important}',
            '#clanmenu ul.boxhover li,#mappanel ul.boxhover li{border-radius:3px;box-shadow:none!important}',
            '#clanmenu ul.boxhover li:not(.disabled):hover,#mappanel ul.boxhover li:hover{background:' + P.hover + '!important;box-shadow:inset 3px 0 0 ' + P.accent + '!important}',
            '#clanmenu .gfont{color:' + P.text + '!important;font:bold 13px ' + P.font + '!important;text-shadow:0 1px 1px #000!important;letter-spacing:.3px}',
            '#clanmenu .gfont::before,#clanmenu .gfont::after{display:none!important}',
            '#clanmenu li.disabled .gfont{color:' + P.muted + '!important}',
            '#create_new_clan{' + BTN_TXT + '}',
            '#create_new_clan::before{content:"ZAŁÓŻ KLAN"}',
            '#create_new_clan:hover{border-color:' + P.accent + ';filter:brightness(1.25)}',
            '#maplist B{color:' + P.text + '!important;font-family:' + P.font + '!important;border-radius:3px}',
            '#maplist B:hover{color:' + P.accent + '!important;background:rgba(255,255,255,.06)!important}',
            '#mapfilter{background:' + P.slot + '!important;border:1px solid ' + P.slotLine + '!important;border-radius:4px;color:' + P.textSoft + '!important;box-sizing:border-box;padding:2px 6px;outline:none}',
            '#mapfilter:focus{border-color:' + P.accent + '!important}',
            '#inmap,#inmap2wrapper{background:' + P.bg2 + '!important;box-shadow:inset 0 0 0 1px #000,inset 0 0 0 2px ' + P.frameLine + '}',
            '#clanbox{background:linear-gradient(180deg,' + P.bg1 + ',' + P.bg2 + ')!important;color:' + P.textSoft + '!important;box-shadow:' + 'inset 0 0 0 1px #000,inset 0 0 0 3px ' + P.frameMid + ',inset 0 0 0 4px ' + P.frameLine + '}',
            '#clanbox table{border-collapse:collapse}',
            '#clanbox td,#clanbox th{color:' + P.textSoft + '!important;border-color:' + P.boxLine + '!important;background-color:transparent!important}',
            '#clanbox .table-header,#clanbox th{background:linear-gradient(180deg,' + P.head1 + ',' + P.head2 + ')!important;color:' + P.accent + '!important;font-family:' + P.font + '!important;font-weight:bold}',
            '#clanbox tr:nth-child(even) td{background-color:rgba(255,255,255,.03)!important}',
            '#clanbox tr.hover:hover td{background-color:' + P.hover + '!important}',
            '#clanbox input,#clanbox textarea,#clanbox select{background:' + P.slot + '!important;border:1px solid ' + P.slotLine + '!important;border-radius:4px;color:' + P.textSoft + '!important}',
            '#clanbox .SI-button .left,#clanbox .SI-button .right,#clanmenu .SI-button .left,#clanmenu .SI-button .right{display:none!important}',
            '#clanbox .SI-button .label,#clanmenu .SI-button .label{background:linear-gradient(180deg,' + P.head1 + ',' + P.head2 + ')!important;border:1px solid ' + P.headLine + ';border-radius:4px;box-sizing:border-box}',
            '#clanbox .SI-button:hover .label,#clanmenu .SI-button:hover .label{border-color:' + P.accent + ';filter:brightness(1.2)}',
            '#clanbox .SI-button .gfont,#clanmenu .SI-button .gfont{color:' + P.accent + '!important;font:bold 11px ' + P.font + '!important;text-shadow:0 1px 1px #000!important}',
            '#clanbox .SI-button .gfont::before,#clanbox .SI-button .gfont::after,#clanmenu .SI-button .gfont::before,#clanmenu .SI-button .gfont::after{display:none!important}',
            '#clanbox .gfont{color:' + P.accent + '!important;text-shadow:0 1px 1px #000!important}',
            '#clanbox .gfont::before,#clanbox .gfont::after{display:none!important}',
            '#quest-window{background:' + questSvg + ' no-repeat!important;color:' + P.textSoft + '!important}',
            '#quest-window .quest-window-close-but{' + BTN + 'background-image:' + FR_ICO.del + ',linear-gradient(180deg,' + P.head1 + ',' + P.head2 + ')!important;top:7px!important;margin-top:0!important}',
            '#quest-window .quest-window-close-but:hover{border-color:#ff7a6e;filter:brightness(1.2)}',
            '#quest-window .one-new-quests{background:none!important;border-bottom:1px solid ' + P.boxLine + ';padding:6px 8px 8px!important;margin:0 4px 6px!important}',
            '#quest-window .quest-name{color:' + P.textHi + '!important}',
            '#quest-window .quest-level{color:' + P.accent + '!important}',
            '#quest-window .quest-description{color:#7fd88f!important}',
            '#quest-window .one-quest-mission.mission-type-2 .text-wrapper,#quest-window .one-quest-mission.mission-type-3 .text-wrapper,' +
                '#quest-window .one-quest-mission.mission-type-4 .text-wrapper,#quest-window .one-quest-mission.mission-type-5 .text-wrapper{color:#f08a7e!important}',
            '#quest-window ::-webkit-scrollbar{width:8px}',
            '#quest-window ::-webkit-scrollbar-thumb{background:' + P.frameLine + ';border-radius:4px;border:2px solid ' + P.box + '}',
            '#config{background:' + cfgSvg + ' no-repeat!important}',
            '#config .conf-title{background:none!important}',
            '#config .close-but{' + BTN + 'background-image:' + FR_ICO.del + ',linear-gradient(180deg,' + P.head1 + ',' + P.head2 + ')!important;top:7px!important;right:auto!important;left:370px!important}',
            '#config .close-but:hover{border-color:#ff7a6e;filter:brightness(1.2)}',
            '#cfg_options .server-opt,#cfg_options .option-description{font-family:' + P.font + '!important;font-size:12px!important;color:' + P.text + '!important}',
            '#cfg_options .server-opt:hover{color:#fff!important}',
            '#cfg_options .server-opt::before{background:' + CHK(false) + ' no-repeat!important}',
            '#cfg_options .server-opt.active::before{background:' + CHK(true) + ' no-repeat!important}',
            '#cfg_options .option-description{color:' + P.label + '!important;font-weight:bold;padding-left:4px}',
            '#cfg_options select{background:' + P.slot + '!important;color:' + P.textSoft + '!important;border:1px solid ' + P.slotLine + '!important;border-radius:3px;font:12px ' + P.font + '!important}',
            '#config .changeClient{' + BTN_TXT + 'background-image:linear-gradient(180deg,' + P.head1 + ',' + P.head2 + ')!important}',
            '#config .changeClient::before{content:"NOWY INTERFEJS"}',
            '#config .changeClient:hover{border-color:' + P.accent + ';filter:brightness(1.2)}'
        ].join('\n');
    }
    const HM_THEMES = [
        { id: '', name: 'Wygląd gry', author: 'Margonem', desc: 'Zwykły wygląd starego interfejsu, bez zmian.', sw: ['#1f4a1f', '#6b5a3a', '#c9a96a'] },
        { id: 'ni-dark', name: 'NI Ciemny', author: 'Haju', desc: 'Ciemny, grafitowy wygląd w stylu nowego interfejsu: panel postaci, czat, dolny pasek i ramka gry.',
            sw: ['#1d2024', '#3a3f45', '#c8b27a'], css: () => hmThemeNiDark() },
        { id: 'haju-green', name: 'Haju Zielony', author: 'Haju', desc: 'Ten sam układ co NI Ciemny, w zielonych kolorach menedżera dodatków.',
            sw: ['#0f1c13', '#2f7a3e', '#9dff9f'], css: () => hmThemeNiDark({
                bg1: '#101d14', bg2: '#0a120c', box: '#122318', boxLine: '#2a5a35', slot: '#08110b', slotLine: '#1f4429',
                slotHi: 'rgba(120,255,150,.06)', head1: '#1c3a24', head2: '#10241a', headLine: '#2f7a3e', accent: '#7ef08f',
                label: '#8fc79a', tabOn: '#173a22', frameMid: '#143020', frameLine: '#3f8f52'
            }) },
        { id: 'royal-sapphire', name: 'Królewski Szafir', author: 'Haju', desc: 'Granat, biel i złoto: szeryfowe litery, złote ramki z narożnikami i rombami. Styl z klasą.',
            sw: ['#13264d', '#ffffff', '#e3c06a'], css: () => hmThemeNiDark({
                bg1: '#13264d', bg2: '#08132b', box: '#0d1b3a', boxLine: '#2c4478', slot: '#060e22', slotLine: '#233a69', slotHi: 'rgba(255,255,255,.07)',
                head1: '#1d3a75', head2: '#0f2149', headLine: '#b8954a', accent: '#e3c06a', goldHi: '#fff1b8', goldLo: '#9c7428',
                label: '#aebddb', tabOn: '#1a3366', frameMid: '#0c1a38', frameLine: '#c9a24a',
                text: '#eef2fb', textSoft: '#e6ecf8', textHi: '#ffffff', muted: '#5d6f96', danger: '#f2a69c', gold: '#f2d27a',
                friend: '#d6e4ff', enemy: '#f2a69c', friendTint: '#9fc0ff',
                hover: 'rgba(227,192,106,.10)', glow: 'rgba(227,192,106,.45)',
                font: "'Palatino Linotype','Book Antiqua',Palatino,Georgia,serif", numFont: "'Palatino Linotype',Georgia,serif",
                edge: ['#000', '#0c1a38', '#e3c06a', '#0c1a38', '#16306a', '#9c7428', '#000'],
                btnFilter: 'grayscale(1) sepia(.35) hue-rotate(180deg) saturate(1.8) brightness(1.12)', lux: true
            }) }
    ];
    let hmThemeEl = null;
    function applyTheme() {
        const t = HM_THEMES.find(x => x.id === (hm.theme || '')) || HM_THEMES[0];
        if (!hmThemeEl) { hmThemeEl = document.createElement('style'); hmThemeEl.id = 'hm-theme'; }
        // okno konfiguracji gry trochę dłuższe na dole – we wszystkich motywach, także w wyglądzie gry
        const base = '#config{height:660px!important}\n#config .changeClient{top:612px!important}\n';
        hmThemeEl.textContent = base + (t.css ? t.css() : '');
        if (!hmThemeEl.isConnected) (document.head || document.documentElement).appendChild(hmThemeEl);
    }
    applyTheme();
    const hmSave = () => { try { localStorage.setItem(HM_KEY, JSON.stringify(hm)); } catch (e) { /* nic */ } };

    // ---------- uruchamianie dodatków ----------
    const started = new Set();
    function startAddon(a) {
        if (started.has(a.id)) return;
        started.add(a.id);
        try { a.start(); } catch (e) { /* błąd jednego dodatku nie zatrzymuje reszty */ }
    }
    ADDONS.forEach(a => { if (hm.enabled[a.id]) startAddon(a); });

    // ---------- skróty ----------
    function keyName(code) {
        if (!code) return '?';
        if (/^Key[A-Z]$/.test(code)) return code.slice(3);
        if (/^Digit\d$/.test(code)) return code.slice(5);
        if (/^Numpad\d$/.test(code)) return 'Num' + code.slice(6);
        const names = { Space: 'Spacja', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
            Semicolon: ';', Quote: "'", Backslash: '\\', Comma: ',', Period: '.', Slash: '/', Tab: 'Tab', Enter: 'Enter',
            Escape: 'Esc', Home: 'Home', End: 'End', Insert: 'Insert', Delete: 'Delete', PageUp: 'PgUp', PageDown: 'PgDn' };
        return names[code] || code;
    }
    function hkLabel(hk) {
        if (!hk) return 'brak';
        return (hk.ctrl ? 'Ctrl+' : '') + (hk.alt ? 'Alt+' : '') + (hk.shift ? 'Shift+' : '') + keyName(hk.code);
    }
    function hkMatch(hk, e) {
        return !!hk && e.code === hk.code && !!e.ctrlKey === !!hk.ctrl && !!e.altKey === !!hk.alt && !!e.shiftKey === !!hk.shift;
    }
    function isTyping(el) {
        if (!el) return false;
        const tag = (el.tagName || '').toLowerCase();
        return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
    }
    const hasMod = hk => !!hk && (hk.ctrl || hk.alt || /^F([1-9]|1[0-2])$/.test(hk.code));

    // ---------- wygląd ----------
    const HM_FLAME_SVG =
        '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
        '<defs>' +
        '<linearGradient id="hmF1" x1="0" y1="1" x2="0" y2="0">' +
        '<stop offset="0" stop-color="#0a5d1c"/><stop offset=".45" stop-color="#22c34a"/><stop offset="1" stop-color="#b8ff6a"/></linearGradient>' +
        '<linearGradient id="hmF2" x1="0" y1="1" x2="0" y2="0">' +
        '<stop offset="0" stop-color="#4dff7a"/><stop offset="1" stop-color="#eaffc8"/></linearGradient>' +
        '<filter id="hmGlow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="2.2" result="b"/>' +
        '<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
        '</defs>' +
        '<g class="hm-flame" filter="url(#hmGlow)">' +
        '<path fill="url(#hmF1)" d="M32 62C18 62 9 52 10 40c1-9 6-14 9-21 2 5 4 8 7 9-1-8 2-18 8-26 2 9 8 13 12 20 2-4 3-7 3-11 6 8 7 18 6 27-1 14-10 24-23 24z"/>' +
        '<path fill="url(#hmF2)" opacity=".9" d="M32 58c-8 0-13-6-12-13 1-6 5-9 7-14 1 4 3 6 5 6 0-5 2-10 6-14 2 6 7 10 7 19 0 9-6 16-13 16z"/>' +
        '</g>' +
        '<text x="32" y="54" text-anchor="middle" font-family="Georgia,\'Times New Roman\',serif" font-weight="900" font-size="30" ' +
        'fill="#03200a" stroke="#d8ffb0" stroke-width="1.2" paint-order="stroke">H</text>' +
        '</svg>';

    function hmCss() {
        const st = document.createElement('style');
        st.textContent = `
#hm-icon{position:fixed;z-index:9500;width:44px;height:44px;cursor:pointer;user-select:none;filter:drop-shadow(0 0 4px rgba(60,255,110,.55))}
#hm-icon svg{width:100%;height:100%;overflow:visible}
#hm-icon .hm-flame{transform-origin:32px 60px;animation:hmFlick 1.6s ease-in-out infinite}
#hm-icon:hover{filter:drop-shadow(0 0 9px rgba(90,255,130,.9))}
@keyframes hmFlick{0%,100%{transform:scale(1,1)}25%{transform:scale(1.03,.97)}50%{transform:scale(.97,1.05)}75%{transform:scale(1.02,.98)}}
#hm-win{position:fixed;z-index:9600;width:640px;max-width:calc(100vw - 20px);height:430px;max-height:calc(100vh - 20px);display:none;flex-direction:column;
 background:linear-gradient(160deg,#0f1a12 0%,#0b120d 60%,#0a0f0b 100%);border:1px solid #2f7a3e;border-radius:10px;color:#d9f2dc;
 font:13px/1.35 "Segoe UI",Tahoma,Arial,sans-serif;box-shadow:0 0 0 1px rgba(0,0,0,.6),0 10px 40px rgba(0,0,0,.7),0 0 24px rgba(40,200,90,.18)}
#hm-win *{box-sizing:border-box}
#hm-head{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid #24452c;cursor:move;user-select:none;
 background:linear-gradient(90deg,rgba(40,170,80,.18),rgba(40,170,80,0))}
#hm-head .hm-logo{width:22px;height:22px}
#hm-head .hm-title{font-weight:700;letter-spacing:.5px;color:#9dff9f;flex:1}
#hm-head .hm-close{cursor:pointer;color:#7fbf8a;font-size:16px;padding:0 4px}
#hm-head .hm-close:hover{color:#fff}
#hm-main{display:flex;flex:1;min-height:0}
#hm-nav{width:140px;padding:8px;border-right:1px solid #24452c;display:flex;flex-direction:column;gap:4px}
#hm-nav button{all:unset;cursor:pointer;padding:7px 10px;border-radius:6px;color:#a9cfae}
#hm-nav button:hover{background:rgba(60,200,100,.08);color:#e3ffe5}
#hm-nav button.on{background:rgba(60,200,100,.16);color:#b9ffb5;box-shadow:inset 2px 0 0 #43d465}
#hm-body{flex:1;min-width:0;padding:10px;overflow:auto}
#hm-search{width:100%;padding:7px 10px;margin-bottom:10px;background:#07100a;border:1px solid #2a5a35;border-radius:6px;color:#d9f2dc;font:13px inherit;outline:none}
#hm-search:focus{border-color:#43d465;box-shadow:0 0 0 2px rgba(67,212,101,.2)}
.hm-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.hm-card{display:flex;gap:10px;padding:10px;border:1px solid #23402a;border-radius:8px;background:rgba(20,40,25,.55);cursor:pointer;transition:border-color .15s,background .15s}
.hm-card:hover{border-color:#3c8f4f;background:rgba(28,58,34,.65)}
.hm-card.on{border-color:#43d465;background:rgba(30,80,42,.45)}
.hm-card .hm-name{font-weight:700;color:#e9ffe9;margin-bottom:3px}
.hm-card .hm-desc{color:#9fc3a5;font-size:12px}
.hm-tgl{flex:none;width:34px;height:18px;border-radius:9px;background:#2a3a2d;position:relative;margin-top:1px;transition:background .15s}
.hm-tgl::after{content:"";position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:#8aa18e;transition:left .15s,background .15s}
.hm-card.on .hm-tgl{background:#1f8f3c}
.hm-card.on .hm-tgl::after{left:18px;background:#d8ffd0}
.hm-note{margin:0 0 10px;padding:8px 10px;border:1px solid #6b5a22;background:rgba(80,64,10,.35);border-radius:6px;color:#f0dc9a;display:none;align-items:center;gap:8px}
.hm-note button,.hm-set button{cursor:pointer;padding:5px 10px;border-radius:6px;border:1px solid #2f7a3e;background:#143a1e;color:#d9f2dc;font:12px inherit}
.hm-note button:hover,.hm-set button:hover{background:#1c5129}
.hm-empty{color:#7f9f85;text-align:center;padding:20px}
.hm-set{display:flex;flex-direction:column;gap:12px}
.hm-set .hm-row{padding:10px;border:1px solid #23402a;border-radius:8px;background:rgba(20,40,25,.55)}
.hm-set .hm-row b{display:block;color:#e9ffe9;margin-bottom:3px}
.hm-set .hm-row small{display:block;color:#9fc3a5;margin-bottom:8px}
.hm-set .hm-keys{display:flex;gap:6px;align-items:center}
.hm-set .hm-rec{min-width:120px;text-align:center}
.hm-set .hm-rec.rec{background:#5a4a14;border-color:#b5952b}
.hm-card{position:relative}
.hm-card.hm-has-tools .hm-txt{padding-right:46px}
.hm-tools{position:absolute;top:7px;right:7px;display:flex;gap:4px}
.hm-tool{all:unset;width:20px;height:20px;border-radius:5px;display:flex;align-items:center;justify-content:center;cursor:pointer;color:#7fbf8a;
 background:rgba(10,25,14,.7);border:1px solid #24452c;transition:color .15s,border-color .15s,background .15s}
.hm-tool svg{width:13px;height:13px}
.hm-tool:hover{color:#e9ffe9;border-color:#43d465}
.hm-tool-vis.active{color:#b9ffb5;border-color:#2f7a3e;background:rgba(30,90,45,.6)}
.hm-sethead{display:flex;align-items:center;gap:10px;margin-bottom:10px}
.hm-sethead .hm-settitle{font-weight:700;color:#9dff9f}
.hm-back{cursor:pointer;padding:5px 10px;border-radius:6px;border:1px solid #2f7a3e;background:#143a1e;color:#d9f2dc;font:12px inherit}
.hm-back:hover{background:#1c5129}
.hm-swrow{display:flex;gap:10px;align-items:flex-start;cursor:pointer}
.hm-swrow .hm-tgl{margin-top:2px}
.hm-swrow.on{border-color:#43d465}
.hm-swrow.on .hm-tgl{background:#1f8f3c}
.hm-swrow.on .hm-tgl::after{left:18px;background:#d8ffd0}
.hm-swrow small{margin-bottom:0!important}
.hm-sel,.hm-num{padding:5px 8px;border-radius:6px;border:1px solid #2a5a35;background:#07100a;color:#d9f2dc;font:12px inherit;outline:none}
.hm-sel:focus,.hm-num:focus{border-color:#43d465}
.hm-num{width:90px}
.hm-range{accent-color:#2fbf55;vertical-align:middle}
.hm-rangeval{display:inline-block;color:#9fe0ae;font-weight:bold;text-align:right}
.hm-keys{flex-wrap:wrap}
.hm-themes{display:flex;flex-direction:column;gap:8px}
.hm-theme{position:relative;display:flex;gap:12px;align-items:center;padding:10px 34px 10px 10px;border-radius:10px;border:1px solid #1d3824;background:rgba(8,18,11,.6);cursor:pointer}
.hm-theme:hover{border-color:#2f7a3e}
.hm-theme.on{border-color:#43d465;box-shadow:0 0 8px rgba(67,212,101,.25);background:rgba(25,70,35,.5)}
.hm-theme.on .hm-char-chk{background:#43d465;border-color:#9dff9f;box-shadow:0 0 6px #43d465}
.hm-theme.on .hm-char-chk::after{content:"";position:absolute;left:4px;top:1px;width:3px;height:7px;border:solid #06200c;border-width:0 2px 2px 0;transform:rotate(45deg)}
.hm-tsw{display:flex;flex:none;border-radius:8px;overflow:hidden;border:1px solid #000;box-shadow:0 0 0 1px #2a4a31}
.hm-tsw i{width:16px;height:40px}
.hm-tinfo{display:flex;flex-direction:column;min-width:0}
.hm-tinfo b{color:#d9f2dc;font-size:13px}
.hm-tinfo small{font-size:10px!important;color:#7fbf8a!important;margin:1px 0 3px!important}
.hm-tinfo p{margin:0;font-size:11px;color:#9fc3a5;line-height:1.35}
.hm-chars{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:6px;width:100%;margin-top:6px}
.hm-char{position:relative;display:flex;align-items:center;gap:8px;padding:5px 28px 5px 6px;border-radius:9px;border:1px solid #1d3824;background:rgba(8,18,11,.6);cursor:pointer}
.hm-char:hover{border-color:#2f7a3e}
.hm-char.on{border-color:#43d465;box-shadow:0 0 8px rgba(67,212,101,.25);background:rgba(25,70,35,.5)}
.hm-char.me .hm-char-txt b{color:#b9ffb5}
.hm-char-out{width:32px;height:48px;flex:none;background-repeat:no-repeat;background-position:0 0;image-rendering:pixelated}
.hm-char-txt{display:flex;flex-direction:column;min-width:0}
.hm-char-txt b{font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#d9f2dc}
.hm-char-txt small{font-size:10px!important;color:#9fc3a5!important;margin:0!important}
.hm-char-chk{position:absolute;right:8px;top:50%;width:14px;height:14px;margin-top:-7px;border-radius:4px;border:1px solid #3c7a4a;box-sizing:border-box}
.hm-char.on .hm-char-chk{background:#43d465;border-color:#9dff9f;box-shadow:0 0 6px #43d465}
.hm-char.on .hm-char-chk::after{content:"";position:absolute;left:4px;top:1px;width:3px;height:7px;border:solid #06200c;border-width:0 2px 2px 0;transform:rotate(45deg)}
.hm-frows{display:flex;flex-direction:column;gap:4px;margin-top:6px}
.hm-frow{display:flex;align-items:center;gap:8px;padding:4px 6px;border-radius:8px;border:1px solid #1d3824;background:rgba(8,18,11,.6);cursor:pointer}
.hm-frow:hover{border-color:#2f7a3e}
.hm-frow.on{border-color:#43d465;box-shadow:0 0 8px rgba(67,212,101,.3);background:rgba(25,70,35,.55)}
.hm-frow .hm-fdot{width:12px;height:12px;border-radius:50%;border:1px solid #3c7a4a;flex:none;box-sizing:border-box}
.hm-frow.on .hm-fdot{background:#43d465;box-shadow:0 0 6px #43d465;border-color:#9dff9f}
.hm-frow .hm-fname{width:70px;font-size:11px;color:#9fc3a5;flex:none}
.hm-fprev{display:flex;gap:3px}
.hm-fone{position:relative;width:32px;height:32px;background-repeat:no-repeat}
.hm-fone img{position:absolute;left:0;top:0;width:32px;height:32px;object-fit:contain}
.hm-fone i{position:absolute;left:0;top:0;width:32px;height:32px;background-repeat:no-repeat;z-index:1}
.hm-furl{display:flex;gap:6px;width:100%}
.hm-oldgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(212px,1fr));gap:6px;margin-top:8px;width:100%;max-height:420px;overflow-y:auto;padding-right:2px}
.hm-oldone{display:flex;flex-direction:column;align-items:center;gap:3px;padding:6px 4px 4px;border-radius:8px;border:1px solid #1d3824;background:rgba(8,18,11,.6);cursor:pointer}
.hm-oldone:hover{border-color:#2f7a3e}
.hm-oldone.on{border-color:#43d465;box-shadow:0 0 8px rgba(67,212,101,.3);background:rgba(25,70,35,.55)}
.hm-oldone small{font-size:10px!important;color:#9fc3a5!important;margin:0!important}
.hm-oldone small b{color:#d9f2dc;display:inline!important}
.hm-oldgrid::-webkit-scrollbar{width:6px}
.hm-oldgrid::-webkit-scrollbar-thumb{background:#24452c;border-radius:3px}
.hm-frow.dim{opacity:.55}
.hm-furl input{flex:1;min-width:0;padding:5px 8px;border-radius:6px;border:1px solid #2a5a35;background:#07100a;color:#d9f2dc;font:12px inherit;outline:none}
.hm-furl input:focus{border-color:#43d465}
.hm-ver .hm-verline{display:flex;gap:10px;align-items:center}
.hm-ver .hm-vlogo{width:34px;height:34px;flex:none;filter:drop-shadow(0 0 5px rgba(60,255,110,.6))}
.hm-ver .hm-vlogo svg{width:100%;height:100%}
.hm-ver small{margin-bottom:0!important}
.hm-ver .hm-vnum{color:#9dff9f;font-weight:700}
.hm-ver .hm-keys{margin-top:8px}
.hm-optgrid{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.hm-opt{display:flex;align-items:center;gap:8px;padding:6px 8px;border:1px solid #23402a;border-radius:7px;background:rgba(10,25,14,.5);cursor:pointer;user-select:none}
.hm-opt:hover{border-color:#3c8f4f}
.hm-opt.on{border-color:#43d465;background:rgba(30,80,42,.45)}
.hm-opt.on .hm-tgl{background:#1f8f3c}
.hm-opt.on .hm-tgl::after{left:18px;background:#d8ffd0}
/* przyciski dodatków (JK, MT, ND) w zielonej szacie menedżera */
#jk-btn,#mt-btn,#dp-btn{background:radial-gradient(circle at 35% 30%,#2f8a45 0%,#145a26 55%,#0a2e13 100%)!important;
 border:1px solid #43d465!important;color:#e2ffd8!important;text-shadow:0 0 4px rgba(120,255,150,.7);
 box-shadow:0 0 6px rgba(60,220,100,.45),0 2px 6px rgba(0,0,0,.5)!important;transition:box-shadow .15s,filter .15s}
#jk-btn:hover,#mt-btn:hover,#dp-btn:hover{box-shadow:0 0 11px rgba(90,255,130,.85),0 2px 6px rgba(0,0,0,.5)!important;filter:brightness(1.12)}
#jk-btn.off,#mt-btn.off,#dp-btn.off{filter:grayscale(.7);opacity:.55}
/* ===== zielona szata dla okien dodatków (Menedżer toreb, New Depo, Jedna konfiguracja) ===== */
.mt-win,.mt-quick,.mt-confirm,#dp-bar,#dp-set,#dp-rules,.dp-confirm,#jk-panel{
border:1px solid #2f7a3e!important;border-radius:9px!important;
 color:#d9f2dc!important;font-family:"Segoe UI",Tahoma,Arial,sans-serif!important;
 box-shadow:0 0 0 1px rgba(0,0,0,.6),0 8px 28px rgba(0,0,0,.65),0 0 18px rgba(40,200,90,.15)!important}
.mt-win .mt-head,.mt-quick .mt-head,#dp-rules .dp-rhead{background:linear-gradient(90deg,rgba(40,170,80,.2),rgba(40,170,80,0))!important;
 border-bottom:1px solid #24452c!important;border-radius:9px 9px 0 0!important}
.mt-win .mt-head b,.mt-quick .mt-head b,#dp-rules .dp-rhead b,#dp-set b,#jk-panel b{color:#9dff9f!important}
.mt-x,#dp-rules .dp-rx{color:#7fbf8a!important}
.mt-x:hover,#dp-rules .dp-rx:hover{color:#fff!important}
.mt-win label,.mt-quick small,#dp-set small,#jk-panel small,#dp-rules small,#dp-bar .dp-info,#dp-bar .dp-rinfo,.mt-confirm small,.dp-confirm small{color:#9fc3a5!important}
#dp-rules .dp-sub{color:#9dff9f!important}
.mt-win input,.mt-win select,.mt-quick input,#dp-bar select,#dp-bar input.dp-q,#dp-set input[type=number],#dp-rules select{
 background:#07100a!important;color:#d9f2dc!important;border:1px solid #2a5a35!important;border-radius:6px!important;outline:none!important}
.mt-win input:focus,.mt-win select:focus,.mt-quick input:focus,#dp-bar select:focus,#dp-bar input.dp-q:focus,#dp-set input:focus,#dp-rules select:focus{
 border-color:#43d465!important;box-shadow:0 0 0 2px rgba(67,212,101,.18)!important}
.mt-win button,.mt-confirm button,#dp-bar button,#dp-rules .dp-prof button,.dp-confirm button,#jk-panel button{
 background:#143a1e!important;color:#d9f2dc!important;border:1px solid #2f7a3e!important;border-radius:6px!important;
 font-family:"Segoe UI",Tahoma,Arial,sans-serif!important;filter:none!important}
.mt-win button:hover,.mt-confirm button:hover,#dp-bar button:hover,#dp-rules .dp-prof button:hover,.dp-confirm button:hover,#jk-panel button:hover{background:#1c5129!important}
.mt-win .mt-ok,#dp-bar .dp-go,.dp-confirm button.dp-yes{background:#1f6a33!important;border-color:#43d465!important}
.mt-win .mt-ok:hover,#dp-bar .dp-go:hover,.dp-confirm button.dp-yes:hover{background:#278a41!important}
.mt-win .mt-danger,.mt-confirm .mt-danger,#dp-bar .dp-go.dp-running{background:#4a1a1a!important;border-color:#a33!important;color:#ffd9d9!important}
.mt-win .mt-danger:hover,.mt-confirm .mt-danger:hover,#dp-bar .dp-go.dp-running:hover{background:#6a2222!important}
.mt-win .mt-rec,#dp-bar button[disabled]{opacity:1}
.mt-win .mt-rec{background:#5a4a14!important;border-color:#b5952b!important}
.mt-confirm,.dp-confirm{border-color:#43d465!important}
.mt-confirm .mt-danger{border-color:#a33!important}
#dp-bar .dp-grip{color:#43d465!important}
#dp-bar .dp-grip:hover{color:#b9ffb5!important}
#dp-bar .dp-sep{background:#2f7a3e!important}
#dp-bar input[type=checkbox],#dp-set input[type=checkbox],#jk-panel input[type=checkbox],#dp-rules input[type=checkbox]{accent-color:#2fbf55}
.dp-badge{background:#0f2f17!important;border-color:#43d465!important;color:#b9ffb5!important}
.dp-cnt{background:#43d465!important;color:#06200c!important}
.dp-marquee{border-color:#43d465!important;background:rgba(67,212,101,.12)!important}
#depo-items .item.dp-sel{outline-color:#5dff7e!important;box-shadow:0 0 6px #5dff7e inset!important}
/* ===== styl „premium”: przelewające się zielone obramowanie + poświata pod nagłówkiem ===== */
@keyframes hmBorder{0%{background-position:0 0,0 0,0% 50%}100%{background-position:0 0,0 0,300% 50%}}
html body #hm-win,html body .mt-win,html body .mt-quick,html body .mt-confirm,html body #dp-bar,html body #dp-set,html body #dp-rules,html body .dp-confirm,html body #jk-panel,html body #ssp-config,html body #lc-win{
 border:1px solid transparent!important;
 background:
  radial-gradient(120% 60% at 50% 0%,rgba(60,200,100,.15),transparent 60%) padding-box,
  linear-gradient(170deg,#0f1c13 0%,#0a120c 70%,#080d09 100%) padding-box,
  linear-gradient(135deg,#2f7a3e,#0e2a16 35%,#43d465 50%,#0e2a16 65%,#2f7a3e) border-box;
 background-size:auto,auto,300% 300%;
 background-origin:padding-box,padding-box,border-box;
 animation:hmBorder 9s linear infinite!important;
 box-shadow:0 10px 30px rgba(0,0,0,.65),0 0 22px rgba(40,200,90,.18)!important}
#hm-win,#ssp-config,#lc-win{border-radius:14px!important}
.mt-win,.mt-quick,#dp-set,#dp-rules,#jk-panel,.mt-confirm,.dp-confirm{border-radius:12px!important}
#dp-bar{border-radius:10px!important}
#hm-head,#ssp-config .ssp-head,#lc-win .lc-head,.mt-win .mt-head,.mt-quick .mt-head,#dp-rules .dp-rhead{background:transparent!important}
#hm-head .hm-title,#ssp-config .ssp-title,#lc-win .lc-head b,.mt-win .mt-head b,.mt-quick .mt-head b,#dp-rules .dp-rhead b{
 color:#b9ffb5!important;text-shadow:0 0 8px rgba(80,255,120,.35)}
/* pole „Szukaj na aukcji” */
html body #sna-box{border:1px solid transparent!important;
 background:radial-gradient(circle at 50% 35%,#1d5a2b 0%,#0f2f17 70%,#0a1d0f 100%) padding-box,
  linear-gradient(135deg,#2f7a3e,#0e2a16 35%,#43d465 50%,#0e2a16 65%,#2f7a3e) border-box;
 background-size:auto,300% 300%;background-origin:padding-box,border-box;animation:hmBorder2 9s linear infinite}
html body #sna-box.sna-over{background:radial-gradient(circle at 50% 35%,#2f8a45 0%,#145a26 70%,#0a2e13 100%) padding-box,
  linear-gradient(135deg,#b8ff6a,#43d465 50%,#b8ff6a) border-box;background-size:auto,100% 100%}
@keyframes hmBorder2{0%{background-position:0 0,0% 50%}100%{background-position:0 0,300% 50%}}
/* Menedżer toreb – pełny styl premium */
body .mt-win{width:236px!important}
body .mt-win .mt-head{display:flex!important;align-items:center;gap:8px;padding:8px 10px!important;border-bottom:none!important}
body .mt-win .mt-head b{flex:1;font-size:13px}
body .mt-win .mt-logo{width:20px;height:20px;flex:none;filter:drop-shadow(0 0 4px rgba(90,255,130,.7))}
body .mt-win .mt-logo svg{width:100%;height:100%;display:block}
body .mt-win .mt-x{font-size:14px}
body .mt-win .mt-body{padding:2px 10px 10px!important}
body .mt-win .mt-body label{display:flex!important;align-items:center;gap:6px;margin:9px 0 5px!important;font-size:10px!important;
 letter-spacing:1px;text-transform:uppercase;color:#6fae7a!important}
body .mt-win .mt-body label::after{content:"";flex:1;height:1px;background:linear-gradient(90deg,#24452c,transparent)}
body .mt-win .mt-body input,body .mt-win .mt-body select,body .mt-quick input{
 border-radius:9px!important;border:1px solid #1d3824!important;background:rgba(15,35,20,.7)!important;color:#d9f2dc!important;
 padding:6px 9px!important;font:12px "Segoe UI",Tahoma,Arial,sans-serif!important;margin-bottom:0!important;transition:border-color .15s,box-shadow .15s}
body .mt-win .mt-body select{cursor:pointer}
body .mt-win .mt-body input:focus,body .mt-win .mt-body select:focus,body .mt-quick input:focus{border-color:#43d465!important;box-shadow:0 0 0 2px rgba(67,212,101,.18),0 0 10px rgba(67,212,101,.2)!important}
body .mt-win .mt-body input.mt-search,body .mt-quick .mt-qbody input{padding-left:28px!important;
 background:rgba(15,35,20,.7) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Ccircle cx='10' cy='10' r='6.5' fill='none' stroke='%2343d465' stroke-width='2.4'/%3E%3Cpath d='M15 15l6 6' stroke='%2343d465' stroke-width='2.6' stroke-linecap='round'/%3E%3C/svg%3E") 9px 50%/13px no-repeat!important}
body .mt-win .mt-hk{gap:6px!important;margin:0!important}
body .mt-win .mt-hk-set{background:linear-gradient(180deg,#1b3a23,#10261a)!important;border:1px solid #2f7a3e!important;border-radius:9px!important;
 color:#ffe08a!important;font:700 13px Consolas,"Segoe UI",monospace!important;letter-spacing:.5px;padding:6px!important;
 box-shadow:inset 0 -3px 0 rgba(0,0,0,.45),0 0 8px rgba(67,212,101,.12)!important}
body .mt-win .mt-hk-set.mt-rec{color:#ffd24a!important;border-color:#c9a13a!important;animation:mtPulse 1s ease-in-out infinite}
@keyframes mtPulse{50%{box-shadow:inset 0 -3px 0 rgba(0,0,0,.45),0 0 14px rgba(240,200,60,.6)}}
body .mt-win .mt-hk-clear{border-radius:9px!important;background:rgba(15,35,20,.7)!important;border:1px solid #1d3824!important;color:#8fb397!important}
body .mt-win .mt-hk-clear:hover{color:#ffb3b3!important;border-color:#a33!important}
body .mt-win .mt-body .mt-sort{margin-top:12px!important}
body .mt-win .mt-ok,body .mt-win .mt-danger{display:flex!important;align-items:center;justify-content:center;gap:7px;padding:7px 8px!important;
 border-radius:10px!important;font-weight:600!important;transition:transform .15s,box-shadow .15s,filter .15s!important;margin-top:6px!important}
body .mt-win .mt-ok{background:linear-gradient(180deg,#24803c,#155a28)!important;border:1px solid #43d465!important;color:#eaffe6!important;
 box-shadow:0 0 10px rgba(67,212,101,.2),inset 0 1px 0 rgba(255,255,255,.12)!important}
body .mt-win .mt-danger{background:linear-gradient(180deg,#6a2222,#3d1212)!important;border:1px solid #c44!important;color:#ffdede!important;
 box-shadow:0 0 10px rgba(220,60,60,.2),inset 0 1px 0 rgba(255,255,255,.1)!important}
body .mt-win .mt-ok:hover,body .mt-win .mt-danger:hover{transform:translateY(-1px);filter:brightness(1.12)!important}
body .mt-win .mt-ok:hover{box-shadow:0 0 16px rgba(67,212,101,.45),inset 0 1px 0 rgba(255,255,255,.12)!important}
body .mt-win .mt-danger:hover{box-shadow:0 0 16px rgba(220,60,60,.45),inset 0 1px 0 rgba(255,255,255,.1)!important}
body .mt-win .mt-i{font-style:normal;font-size:13px;width:16px;text-align:center;opacity:.9}
body .mt-quick{width:220px!important}
body .mt-quick .mt-head{padding:6px 9px!important;border-bottom:none!important}
body .mt-quick .mt-qbody{padding:2px 9px 9px!important}
body .mt-quick small{color:#8fd39a!important}
/* karty w menedżerze – delikatniejsze, „szklane” */
.hm-card{background:linear-gradient(160deg,rgba(28,58,34,.55),rgba(12,26,16,.6))!important;border-radius:10px!important}
.hm-card.on{box-shadow:0 0 14px rgba(67,212,101,.18)}
.hm-row{background:linear-gradient(160deg,rgba(24,50,30,.5),rgba(10,22,14,.55))!important;border-radius:10px!important}
`;
        document.head.appendChild(st);
    }

    // ---------- ikona ----------
    let icon = null;
    function clampIcon() {
        const maxX = Math.max(0, window.innerWidth - 44), maxY = Math.max(0, window.innerHeight - 44);
        hm.icon.x = Math.max(0, Math.min(maxX, hm.icon.x));
        hm.icon.y = Math.max(0, Math.min(maxY, hm.icon.y));
    }
    function placeIcon() {
        clampIcon();
        icon.style.left = hm.icon.x + 'px';
        icon.style.top = hm.icon.y + 'px';
    }
    function resetIcon() {
        hm.icon = Object.assign({}, HM_ICON_DEFAULT);
        hmSave();
        placeIcon();
    }
    function buildIcon() {
        icon = document.createElement('div');
        icon.id = 'hm-icon';
        icon.title = 'Menedżer dodatków (' + hkLabel(hm.openKey) + ')';
        icon.innerHTML = HM_FLAME_SVG;
        document.body.appendChild(icon);
        placeIcon();
        let drag = false, moved = false, sx = 0, sy = 0, ox = 0, oy = 0;
        icon.addEventListener('mousedown', e => {
            if (e.button !== 0) return;
            drag = true; moved = false; sx = e.clientX; sy = e.clientY; ox = icon.offsetLeft; oy = icon.offsetTop;
            e.preventDefault(); e.stopPropagation();
        });
        document.addEventListener('mousemove', e => {
            if (!drag) return;
            const dx = e.clientX - sx, dy = e.clientY - sy;
            if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
            hm.icon = { x: ox + dx, y: oy + dy };
            placeIcon();
        });
        document.addEventListener('mouseup', () => {
            if (!drag) return;
            drag = false;
            if (moved) hmSave(); else toggleWin();
        });
        window.addEventListener('resize', placeIcon);
    }

    // ---------- okno ----------
    let win = null, needReload = false;
    function buildWin() {
        win = document.createElement('div');
        win.id = 'hm-win';
        win.innerHTML =
            '<div id="hm-head"><span class="hm-logo">' + HM_FLAME_SVG + '</span><span class="hm-title">Menedżer dodatków</span>' +
            '<span class="hm-close" title="Zamknij">✕</span></div>' +
            '<div id="hm-main"><div id="hm-nav">' +
            '<button data-tab="addons">Dodatki</button><button data-tab="themes">Motywy</button><button data-tab="settings">Ustawienia</button></div>' +
            '<div id="hm-body"></div></div>';
        document.body.appendChild(win);
        wheelScale(win, () => hm.scale, v => { hm.scale = v; hmSave(); scaleHmWin(v); });
        win.addEventListener('mousedown', e => e.stopPropagation());
        win.addEventListener('keydown', e => { if (e.key !== 'Escape') e.stopPropagation(); });
        win.addEventListener('keyup', e => e.stopPropagation());
        win.querySelector('.hm-close').addEventListener('click', () => showWin(false));
        win.querySelectorAll('#hm-nav button').forEach(b => b.addEventListener('click', () => { hm.tab = b.dataset.tab; addonView = null; hmSave(); render(); }));
        // przesuwanie
        const head = win.querySelector('#hm-head');
        let drag = false, sx = 0, sy = 0, ox = 0, oy = 0;
        head.addEventListener('mousedown', e => {
            if (e.target.closest('.hm-close')) return;
            drag = true; sx = e.clientX; sy = e.clientY; ox = win.offsetLeft; oy = win.offsetTop; e.preventDefault();
        });
        document.addEventListener('mousemove', e => {
            if (!drag) return;
            win.style.left = (ox + e.clientX - sx) + 'px';
            win.style.top = (oy + e.clientY - sy) + 'px';
        });
        document.addEventListener('mouseup', () => {
            if (!drag) return;
            drag = false;
            hm.win = { x: win.offsetLeft, y: win.offsetTop };
            hmSave();
        });
    }
    function placeWin() {
        const w = win.offsetWidth || 640, h = win.offsetHeight || 430;
        let x, y;
        if (hm.win) { x = hm.win.x; y = hm.win.y; } else { x = (window.innerWidth - w) / 2; y = (window.innerHeight - h) / 2; }
        x = Math.max(0, Math.min(x, window.innerWidth - Math.min(w, window.innerWidth)));
        y = Math.max(0, Math.min(y, window.innerHeight - 40));
        win.style.left = x + 'px';
        win.style.top = y + 'px';
        scaleHmWin(hm.scale);
    }
    function showWin(show) {
        if (!win) buildWin();
        win.style.display = show ? 'flex' : 'none';
        if (show) { render(); placeWin(); const s = win.querySelector('#hm-search'); if (s) s.focus(); }
        else stopRecording();
    }
    const toggleWin = () => showWin(!win || win.style.display !== 'flex');

    let searchTxt = '';
    let addonView = null; // id dodatku, którego ustawienia są otwarte (null = lista)
    function render() {
        win.querySelectorAll('#hm-nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === hm.tab && !addonView));
        const body = win.querySelector('#hm-body');
        recording = null;
        body.scrollTop = 0;
        if (addonView) return renderAddonSettings(body, addonView);
        if (hm.tab === 'settings') return renderSettings(body);
        if (hm.tab === 'themes') return renderThemes(body);
        body.innerHTML =
            '<input id="hm-search" type="text" placeholder="Szukaj dodatków…">' +
            '<div class="hm-note"><span>Wyłączenie dodatku zadziała po odświeżeniu gry.</span><button class="hm-reload">Odśwież teraz</button></div>' +
            '<div class="hm-grid"></div>';
        const input = body.querySelector('#hm-search');
        input.value = searchTxt;
        input.addEventListener('input', () => { searchTxt = input.value; paintCards(); });
        body.querySelector('.hm-reload').addEventListener('click', () => location.reload());
        paintCards();
    }

    // ---------- widoczność pływających przycisków dodatków ----------
    let visStyle = null;
    function isVisible(id) {
        const u = ADDON_UI[id];
        if (!u || !u.buttons) return true;
        return typeof hm.visible[id] === 'boolean' ? hm.visible[id] : !!u.defaultVisible;
    }
    function applyVisibility() {
        if (!visStyle) {
            visStyle = document.createElement('style');
            visStyle.id = 'hm-visibility';
            (document.head || document.documentElement).appendChild(visStyle);
        }
        visStyle.textContent = Object.keys(ADDON_UI)
            .filter(id => ADDON_UI[id].buttons && !isVisible(id))
            .map(id => ADDON_UI[id].buttons.join(',') + '{display:none!important}')
            .join('\n');
    }

    const ICO_GEAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M19.4 13a7.7 7.7 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.6 7.6 0 0 0-1.7-1L15 3.3h-4l-.4 2.6a7.6 7.6 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.7 7.7 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1c.5.4 1.1.7 1.7 1l.4 2.6h4l.4-2.6c.6-.3 1.2-.6 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)"/></svg>';
    const ICO_BTN = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="11" height="11" rx="2" fill="currentColor" opacity=".55"/><rect x="9" y="9" width="12" height="12" rx="2" fill="currentColor"/></svg>';

    function paintCards() {
        const grid = win.querySelector('.hm-grid');
        if (!grid) return;
        const q = searchTxt.trim().toLowerCase();
        // lista zawsze alfabetycznie (także po dodaniu nowych dodatków)
        const list = ADDONS.filter(a => !q || (a.name + ' ' + a.desc).toLowerCase().includes(q))
            .slice().sort((a, b) => a.name.localeCompare(b.name, 'pl', { sensitivity: 'base' }));
        grid.innerHTML = list.length ? '' : '<div class="hm-empty" style="grid-column:1/-1">Brak dodatków pasujących do „' + hmEsc(searchTxt) + '”</div>';
        list.forEach(a => {
            const ui = ADDON_UI[a.id] || {};
            const card = document.createElement('div');
            card.className = 'hm-card' + (hm.enabled[a.id] ? ' on' : '') + (ui.settings || ui.buttons ? ' hm-has-tools' : '');
            card.title = hm.enabled[a.id] ? 'Kliknij, aby wyłączyć' : 'Kliknij, aby włączyć';
            let tools = '';
            if (ui.buttons) {
                tools += '<button class="hm-tool hm-tool-vis' + (isVisible(a.id) ? ' active' : '') + '" title="' +
                    (isVisible(a.id) ? 'Przycisk dodatku jest widoczny na ekranie – kliknij, aby go schować' : 'Przycisk dodatku jest schowany – kliknij, aby go pokazać') +
                    '">' + ICO_BTN + '</button>';
            }
            if (ui.settings) tools += '<button class="hm-tool hm-tool-set" title="Ustawienia dodatku">' + ICO_GEAR + '</button>';
            card.innerHTML = '<span class="hm-tgl"></span><div class="hm-txt"><div class="hm-name">' + hmEsc(a.name) + '</div><div class="hm-desc">' + hmEsc(a.desc) + '</div></div>' +
                (tools ? '<div class="hm-tools">' + tools + '</div>' : '');
            card.addEventListener('click', () => {
                const on = !hm.enabled[a.id];
                hm.enabled[a.id] = on;
                hmSave();
                if (on) startAddon(a); // włączenie działa od razu (jeśli dodatek jeszcze nie działa)
                needReload = needReloadCheck();
                paintCards();
            });
            const vis = card.querySelector('.hm-tool-vis');
            if (vis) vis.addEventListener('click', e => {
                e.stopPropagation();
                hm.visible[a.id] = !isVisible(a.id);
                hmSave();
                applyVisibility();
                paintCards();
            });
            const set = card.querySelector('.hm-tool-set');
            if (set) set.addEventListener('click', e => {
                e.stopPropagation();
                addonView = a.id;
                render();
            });
            grid.appendChild(card);
        });
        const note = win.querySelector('.hm-note');
        if (note) note.style.display = needReload ? 'flex' : 'none';
    }
    // odświeżenie potrzebne, gdy działa dodatek, który użytkownik wyłączył
    function needReloadCheck() { return ADDONS.some(a => started.has(a.id) && !hm.enabled[a.id]); }
    function hmEsc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

    // ---------- nagrywanie skrótów (wspólne dla menedżera i dodatków) ----------
    let recording = null; // { set(hk), paint() } albo null
    function stopRecording() { const r = recording; recording = null; if (r && r.paint) r.paint(); }
    // przycisk nagrywania skrótu: get() – bieżący skrót, set(hk) – zapis
    function recButton(get, set) {
        const b = document.createElement('button');
        b.className = 'hm-rec';
        const rec = { set, paint: () => paint() };
        const paint = () => {
            const on = recording === rec;
            b.textContent = on ? 'naciśnij klawisz…' : hkLabel(get());
            b.classList.toggle('rec', on);
        };
        b.addEventListener('click', () => { const prev = recording; recording = rec; if (prev && prev.paint) prev.paint(); paint(); });
        paint();
        b.repaint = paint;
        return b;
    }

    // ---------- elementy widoku ustawień ----------
    function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }
    function row(title, desc) {
        const r = el('div', 'hm-row');
        r.appendChild(el('b', '', hmEsc(title)));
        if (desc) r.appendChild(el('small', '', desc));
        const c = el('div', 'hm-keys');
        r.appendChild(c);
        return { r, c };
    }
    function switchRow(title, desc, get, set) {
        const r = el('div', 'hm-row hm-swrow' + (get() ? ' on' : ''));
        r.innerHTML = '<span class="hm-tgl"></span><div><b>' + hmEsc(title) + '</b>' + (desc ? '<small>' + desc + '</small>' : '') + '</div>';
        r.addEventListener('click', () => { set(!get()); r.classList.toggle('on', !!get()); });
        return r;
    }
    function button(label, fn, cls) { const b = el('button', cls || '', hmEsc(label)); b.addEventListener('click', fn); return b; }
    // okno menedżera: skala i dopasowanie największego rozmiaru, żeby po powiększeniu mieściło się na ekranie
    function scaleHmWin(v) {
        if (!win) return;
        const sc = clampScale(v);
        win.style.maxWidth = 'calc((100vw - 20px) / ' + sc + ')';
        win.style.maxHeight = 'calc((100vh - 20px) / ' + sc + ')';
        applyScale(win, sc);
        const r = win.getBoundingClientRect();
        if (r.height && r.bottom > window.innerHeight) win.style.top = Math.max(0, window.innerHeight - r.height - 10) + 'px';
    }
    // suwak rozmiaru okna 70–150 %
    function scaleRow(title, desc, get, set) {
        const r = row(title, desc);
        const inp = el('input', 'hm-range');
        inp.type = 'range'; inp.min = '70'; inp.max = '150'; inp.step = '5';
        inp.value = Math.round((get() || 1) * 100);
        inp.style.width = '180px';
        const lab = el('span', 'hm-rangeval', inp.value + '%');
        lab.style.minWidth = '42px';
        inp.addEventListener('input', () => { lab.textContent = inp.value + '%'; set(clampScale(inp.value / 100)); });
        r.c.appendChild(inp);
        r.c.appendChild(lab);
        r.c.appendChild(button('100%', () => { inp.value = 100; lab.textContent = '100%'; set(1); }));
        return r.r;
    }
    function select(options, value, onChange) {
        const s = el('select', 'hm-sel');
        options.forEach(([v, l]) => { const o = el('option', '', hmEsc(l)); o.value = v; s.appendChild(o); });
        s.value = String(value);
        s.addEventListener('change', () => onChange(s.value));
        return s;
    }

    // ---------- ustawienia poszczególnych dodatków ----------
    function renderAddonSettings(body, id) {
        const a = ADDONS.find(x => x.id === id);
        body.innerHTML = '';
        const head = el('div', 'hm-sethead');
        const back = button('‹ Dodatki', () => { addonView = null; render(); }, 'hm-back');
        head.appendChild(back);
        head.appendChild(el('span', 'hm-settitle', hmEsc(a.name) + ' – ustawienia'));
        body.appendChild(head);
        const wrap = el('div', 'hm-set');
        body.appendChild(wrap);
        const api = ADDON_UI[id].api();
        if (!hm.enabled[id] || !api) {
            wrap.appendChild(el('div', 'hm-empty', hm.enabled[id]
                ? 'Dodatek jeszcze się uruchamia – poczekaj, aż gra się wczyta, i otwórz ustawienia ponownie.'
                : 'Ten dodatek jest wyłączony. Włącz go na liście dodatków, aby zmienić jego ustawienia.'));
            return;
        }
        ADDON_UI[id].render(wrap, api);
    }

    const ADDON_UI = {
        jedna_konfiguracja: {
            settings: true, buttons: ['#jk-btn', '#jk-panel'], defaultVisible: false,
            api: () => window.JednaKonfiguracja,
            render(wrap, api) {
                wrap.appendChild(switchRow('Aktywny',
                    'Po wejściu na postać ustawienia gry są nakładane z zapisu, a każda Twoja zmiana w ustawieniach gry trafia do zapisu.',
                    () => api.isActive(), v => api.setActive(v)));
                const r = row('Zapis ustawień gry', 'Zapisanych ustawień: ' + api.savedCount() + '. „Zapisz” bierze ustawienia tej postaci, „Zastosuj” nakłada zapis na tę postać.');
                r.c.appendChild(button('Zapisz teraz', () => api.save()));
                r.c.appendChild(button('Zastosuj zapis', () => api.apply()));
                wrap.appendChild(r.r);
                hmSyncRows(wrap);
            }
        },
        menedzer_toreb: {
            settings: true, buttons: ['#mt-btn'], defaultVisible: true,
            api: () => window.MenedzerToreb && window.MenedzerToreb.getCfg ? window.MenedzerToreb : null,
            render(wrap, api) {
                const cfg = api.getCfg();
                wrap.appendChild(scaleRow('Rozmiar okien', 'Powiększa lub pomniejsza okno menedżera toreb, szybkie wyszukiwanie i Sortownik. Możesz też przytrzymać Ctrl i kręcić kółkiem myszy nad oknem.',
                    () => api.getCfg().scale, v => api.setCfg('scale', v)));
                const s = row('Sortowanie toreb', 'Tak będą układane przedmioty po kliknięciu „Sortuj torby”.');
                s.c.appendChild(select([['cl', 'po typie'], ['rarity', 'po rzadkości'], ['name', 'po nazwie']], cfg.sortKey, v => api.setCfg('sortKey', v)));
                s.c.appendChild(select([['asc', 'rosnąco'], ['desc', 'malejąco']], cfg.sortDir, v => api.setCfg('sortDir', v)));
                s.c.appendChild(select([['all', 'wszystkie torby razem'], ['each', 'każda torba osobno'], ['0', 'tylko torba 1'], ['1', 'tylko torba 2'], ['2', 'tylko torba 3']],
                    cfg.sortScope, v => api.setCfg('sortScope', v)));
                wrap.appendChild(s.r);
                const h = row('Skrót szybkiego wyszukiwania', 'Otwiera małe okienko wyszukiwania w torbach. Skrót z Ctrl/Alt albo F1–F12 zamyka je drugim naciśnięciem.');
                const rb = recButton(() => api.getCfg().hotkey, hk => api.setCfg('hotkey', hk));
                h.c.appendChild(rb);
                h.c.appendChild(button('Usuń', () => { api.setCfg('hotkey', null); stopRecording(); rb.repaint(); }));
                wrap.appendChild(h.r);
                const o = row('Okno menedżera toreb', 'Wyszukiwanie, sortowanie, łączenie stosów i usuwanie przeterminowanych przedmiotów.');
                o.c.appendChild(button('Otwórz okno', () => { api.openWindow(); showWin(false); }));
                wrap.appendChild(o.r);
                const sh = row('Skrót sortownika', 'Otwiera Sortownik z kursorem w wyszukiwarce. Skrót z Ctrl/Alt albo F1–F12 zamyka go drugim naciśnięciem.');
                const srb = recButton(() => api.getCfg().sorterHotkey, hk => api.setCfg('sorterHotkey', hk));
                sh.c.appendChild(srb);
                sh.c.appendChild(button('Usuń', () => { api.setCfg('sorterHotkey', null); stopRecording(); srb.repaint(); }));
                wrap.appendChild(sh.r);
                const so = row('Sortownik', 'Szybki podział toreb: teleporty, teleporty Czerwonego Smoka, leczące, błogosławieństwa, akcje walki i inne. Podwójne kliknięcie używa przedmiotu jak w torbie.');
                so.c.appendChild(button('Otwórz sortownik', () => { if (api.openSorter) api.openSorter(); showWin(false); }));
                wrap.appendChild(so.r);
            }
        },
        new_depo: {
            settings: true, buttons: ['#dp-btn', '#dp-set'], defaultVisible: false,
            api: () => window.NewDepo && window.NewDepo.setDelay ? window.NewDepo : null,
            render(wrap, api) {
                wrap.appendChild(switchRow('Włączony', 'Pasek sortowania i wyszukiwania, zamiana miejscami, łączenie stosów i zaznaczanie w depozycie.',
                    () => api.cfg.enabled, v => api.setEnabled(v)));
                const d = row('Przerwa między ruchami (ms)', 'Jeśli gra pokazuje komunikat o zbyt częstych połączeniach, zwiększ przerwę. 0 = bez przerwy, najwięcej 500.');
                const inp = el('input', 'hm-num');
                inp.type = 'number'; inp.min = '0'; inp.max = '500'; inp.step = '10'; inp.value = api.cfg.delay;
                inp.addEventListener('change', () => { api.setDelay(inp.value); inp.value = api.cfg.delay; });
                d.c.appendChild(inp);
                wrap.appendChild(d.r);
                wrap.appendChild(switchRow('Najpierw najrzadsze', 'W zakładkach z przydziałem: legendarne przed heroicznymi itd.',
                    () => !!api.cfg.rareFirst, v => api.setRareFirst(v)));
                const p = row('Przydziały zakładek', 'Co ma leżeć w której zakładce depozytu i w jakiej kolejności klas.');
                p.c.appendChild(button('Ustaw przydziały…', () => { api.openRules(); showWin(false); }));
                wrap.appendChild(p.r);
            }
        },
        ramki_ni_si: {
            settings: true,
            api: () => window.RamkiNI && window.RamkiNI.getCfg ? window.RamkiNI : null,
            render(wrap, api) {
                const SAMPLE = 'https://micc.garmory-cdn.cloud/obrazki/itemy/nas/naswilka5.gif';
                const cssUrl = u => 'url("' + String(u).replace(/["\\\n\r]/g, '') + '")';
                // podgląd: 6 pól (rzadkości: zwykły, unikat, heroik, ulepszony, legenda, artefakt)
                const preview = (frameRow, overlayN) => {
                    const box = el('div', 'hm-fprev');
                    const cfg = api.getCfg();
                    const fsrc = (cfg.frameUrl || '').trim() || api.framesSrc();
                    for (let c = 0; c < 6; c++) {
                        const one = el('div', 'hm-fone');
                        one.style.backgroundImage = cssUrl(fsrc);
                        one.style.backgroundPosition = (-32 * c) + 'px ' + (-32 * frameRow) + 'px';
                        const img = el('img');
                        img.src = SAMPLE;
                        one.appendChild(img);
                        if (overlayN) {
                            const o = el('i');
                            o.style.backgroundImage = cssUrl(overlayN === 'url' ? cfg.overlayUrl.trim() : api.overlaySrc(overlayN));
                            o.style.backgroundPosition = (-32 * c) + 'px ' + (-32 * (c + 1)) + 'px';
                            one.appendChild(o);
                        }
                        box.appendChild(one);
                    }
                    return box;
                };
                const redraw = () => { wrap.innerHTML = ''; ADDON_UI.ramki_ni_si.render(wrap, api); };
                const cfg = api.getCfg();

                wrap.appendChild(switchRow('Ramki w torbach i ekwipunku', 'Wyłączone = ramki i nakładki tylko w dymkach przedmiotów, torby wyglądają jak na zwykłym SI.',
                    () => api.getCfg().bags, v => api.setCfg('bags', v)));

                const fr = row('Styl ramek', 'Te same ramki co w ustawieniach nowego interfejsu (Ekwipunek → Ramki).');
                const frows = el('div', 'hm-frows');
                for (let i = 0; i <= 6; i++) {
                    const r = el('div', 'hm-frow' + (cfg.frame === i && !cfg.oldFrame ? ' on' : '') + (cfg.oldFrame ? ' dim' : ''));
                    r.appendChild(el('span', 'hm-fdot'));
                    r.appendChild(el('span', 'hm-fname', 'Styl ' + (i + 1)));
                    r.appendChild(preview(i, cfg.overlay || 0));
                    r.addEventListener('click', () => { api.setCfg('frame', i); api.setCfg('oldFrame', ''); redraw(); });
                    frows.appendChild(r);
                }
                fr.c.appendChild(frows);
                wrap.appendChild(fr.r);

                // ----- stare ramki SI (z podpisami autorów) -----
                const self = ADDON_UI.ramki_ni_si;
                const olds = api.oldFrames ? api.oldFrames() : [];
                const cur = olds.find(o => o.url === cfg.oldFrame);
                const od = row('Stare ramki', cfg.oldFrame
                    ? 'Wybrana: ramka autora <b>' + hmEsc(cur ? cur.author : '?') + '</b>. Kliknięcie stylu NI wyżej wraca do ramek NI.'
                    : 'Ramki ze starego interfejsu stworzone przez graczy (' + olds.length + '). Obrazki wczytują się z ich oryginalnych adresów.');
                od.c.appendChild(button(self._showOld ? 'Ukryj stare ramki' : 'Pokaż stare ramki', () => { self._showOld = !self._showOld; redraw(); }, 'hm-oldbtn'));
                if (cfg.oldFrame) od.c.appendChild(button('Wróć do ramek NI', () => { api.setCfg('oldFrame', ''); redraw(); }));
                if (self._showOld) {
                    const grid = el('div', 'hm-oldgrid');
                    olds.forEach(o => {
                        const card = el('div', 'hm-oldone' + (o.url === cfg.oldFrame ? ' on' : ''));
                        const box = el('div', 'hm-fprev');
                        for (let c = 0; c < 6; c++) {
                            const one = el('div', 'hm-fone');
                            one.style.backgroundImage = cssUrl(o.url);
                            one.style.backgroundPosition = (-32 * c) + 'px 0px';
                            const img = el('img');
                            img.src = SAMPLE;
                            img.loading = 'lazy';
                            one.appendChild(img);
                            box.appendChild(one);
                        }
                        card.appendChild(box);
                        card.appendChild(el('small', '', 'Autor: <b>' + hmEsc(o.author) + '</b>'));
                        card.addEventListener('click', () => {
                            const sc = grid.scrollTop;
                            api.setCfg('oldFrame', o.url);
                            redraw();
                            const ng = wrap.querySelector('.hm-oldgrid');
                            if (ng) ng.scrollTop = sc;
                        });
                        grid.appendChild(card);
                    });
                    od.c.appendChild(grid);
                }
                wrap.appendChild(od.r);

                const ov = row('Nakładki', 'Znaczek poziomu ulepszenia przedmiotu (+0 do +5) w kolorze jego rzadkości – tylko na ulepszonych przedmiotach.');
                const orows = el('div', 'hm-frows');
                for (let n = 0; n <= api.overlayCount; n++) {
                    const r = el('div', 'hm-frow' + (cfg.overlay === n ? ' on' : ''));
                    r.appendChild(el('span', 'hm-fdot'));
                    r.appendChild(el('span', 'hm-fname', n ? 'Nakładka ' + n : 'Brak'));
                    r.appendChild(preview(cfg.frame, n));
                    r.addEventListener('click', () => { api.setCfg('overlay', n); redraw(); });
                    orows.appendChild(r);
                }
                ov.c.appendChild(orows);
                wrap.appendChild(ov.r);

                const urlRow = (title, desc, key) => {
                    const r = row(title, desc);
                    const line = el('div', 'hm-furl');
                    const inp = el('input');
                    inp.type = 'text';
                    inp.placeholder = 'https://…/obrazek.png';
                    inp.value = api.getCfg()[key] || '';
                    inp.addEventListener('keydown', e => e.stopPropagation());
                    inp.addEventListener('keyup', e => e.stopPropagation());
                    line.appendChild(inp);
                    line.appendChild(button('Zastosuj', () => { api.setCfg(key, inp.value.trim()); redraw(); }));
                    line.appendChild(button('Usuń', () => { api.setCfg(key, ''); redraw(); }));
                    r.c.appendChild(line);
                    wrap.appendChild(r.r);
                };
                urlRow('Własny obrazek ramek', 'Jak „Dodaj ramkę” na NI: adres obrazka 192×224 (6 rzadkości × 7 stylów). Pusty = ramki gry.', 'frameUrl');
                urlRow('Własny obrazek nakładek', 'Adres obrazka nakładek 192×224 (kolumny = rzadkość, wiersze = poziom ulepszenia). Pusty = nakładka wybrana wyżej.', 'overlayUrl');
            }
        },
        atak_klawiszem: {
            settings: true, buttons: ['#ak-icon'], defaultVisible: false,
            api: () => window.AtakKlawiszem,
            render(wrap, api) {
                const cfg = api.getCfg();
                const keyRow = (title, desc, key, def) => {
                    const r = row(title, desc);
                    const rb = recButton(() => api.getCfg()[key], hk => {
                        const other = api.getCfg()[key === 'fast' ? 'turn' : 'fast'];
                        if (other && other.code === hk.code && !!other.ctrl === !!hk.ctrl && !!other.alt === !!hk.alt && !!other.shift === !!hk.shift) {
                            try { window.message('Ten klawisz jest już ustawiony na drugi rodzaj walki'); } catch (e) { /* nic */ }
                            return;
                        }
                        api.set(key, hk);
                    });
                    r.c.appendChild(rb);
                    r.c.appendChild(button('Domyślny', () => { api.set(key, { code: def, ctrl: false, alt: false, shift: false }); stopRecording(); rb.repaint(); }));
                    wrap.appendChild(r.r);
                };
                keyRow('Walka szybka', 'Klawisz ataku na potwora stojącego obok postaci (walka automatyczna). Domyślnie E.', 'fast', 'KeyE');
                keyRow('Walka turowa', 'Klawisz ataku z walką turową. Domyślnie R.', 'turn', 'KeyR');
                wrap.appendChild(switchRow('Bez komunikatu po ataku', 'Nie pokazuje żółtej wiadomości z nazwą i poziomem zaatakowanego potwora.',
                    () => !!api.getCfg().quiet, v => api.set('quiet', v)));
            }
        },
        filtr_lupow: {
            settings: true, buttons: ['#fl-panel'], defaultVisible: true,
            api: () => window.FiltrLupow,
            render(wrap, api) {
                const cfg = api.getCfg();
                wrap.appendChild(scaleRow('Rozmiar panelu', 'Powiększa lub pomniejsza panel filtra na ekranie. Możesz też przytrzymać Ctrl i kręcić kółkiem myszy nad panelem.',
                    () => api.getCfg().scale, v => api.set('scale', v)));
                wrap.appendChild(switchRow('Biorę przedmioty od ceny', 'Zaznacza „Biorę” dla każdego przedmiotu wartego co najmniej tyle złota (0 = wszystkie).',
                    () => !!api.getCfg().usePrice, v => api.set('usePrice', v)));
                const p = row('Cena minimalna', 'Wartość przedmiotu w złocie.');
                const inp = el('input', 'hm-num');
                inp.type = 'number'; inp.min = '0'; inp.step = '1000'; inp.value = cfg.minPrice || 0;
                inp.style.width = '140px';
                inp.addEventListener('change', () => { api.set('minPrice', Math.max(0, parseInt(inp.value, 10) || 0)); inp.value = api.getCfg().minPrice; });
                p.c.appendChild(inp);
                wrap.appendChild(p.r);
                const box = el('div', 'hm-row');
                box.innerHTML = '<b>Biorę te rodzaje przedmiotów</b><small>Przy pasujących przedmiotach zaznacza „Biorę” (w grupie „Bardzo chcę”, zależnie od ustawień niżej), resztę oddaje.</small>';
                const grid = el('div', 'hm-optgrid');
                const paint = () => grid.querySelectorAll('.hm-opt').forEach(o => o.classList.toggle('on', !!api.getCfg().take[o.dataset.k]));
                api.kinds.forEach(k => {
                    const o = el('div', 'hm-opt', '<span class="hm-tgl"></span><span>' + hmEsc(k.label) + '</span>');
                    o.dataset.k = k.k;
                    o.addEventListener('click', () => { api.setTake(k.k, !api.getCfg().take[k.k]); paint(); });
                    grid.appendChild(o);
                });
                box.appendChild(grid);
                wrap.appendChild(box);
                paint();
                const pr = el('div', 'hm-row');
                pr.innerHTML = '<b>Tylko na moją profesję</b><small>Przy tych rodzajach filtr bierze tylko przedmioty, które może nosić Twoja profesja.</small>';
                const pgrid = el('div', 'hm-optgrid');
                const ppaint = () => pgrid.querySelectorAll('.hm-opt').forEach(o => o.classList.toggle('on', !!(api.getCfg().profOnly || {})[o.dataset.k]));
                api.kinds.filter(k => k.prof).forEach(k => {
                    const o = el('div', 'hm-opt', '<span class="hm-tgl"></span><span>' + hmEsc(k.label) + '</span>');
                    o.dataset.k = k.k;
                    o.addEventListener('click', () => { const po = Object.assign({}, api.getCfg().profOnly); po[k.k] = !po[k.k]; api.set('profOnly', po); ppaint(); });
                    pgrid.appendChild(o);
                });
                pr.appendChild(pgrid);
                wrap.appendChild(pr);
                ppaint();
                const listRow = (title, desc, key) => {
                    const r = row(title, desc);
                    const ta = el('textarea', 'hm-num');
                    ta.rows = 3; ta.style.width = '100%'; ta.style.resize = 'vertical';
                    ta.placeholder = 'jedna nazwa w wierszu';
                    ta.value = (api.getCfg()[key] || []).join('\n');
                    ta.addEventListener('change', () => api.set(key, ta.value.split('\n').map(x => x.trim()).filter(Boolean)));
                    ['keydown', 'keyup', 'keypress'].forEach(t => ta.addEventListener(t, e => e.stopPropagation()));
                    r.c.appendChild(ta);
                    wrap.appendChild(r.r);
                };
                listRow('Zawsze biorę', 'Przedmioty, których nazwa zawiera wpisany tekst, filtr zawsze bierze – niezależnie od reszty ustawień.', 'white');
                listRow('Nigdy nie biorę', 'Przedmioty, których nazwa zawiera wpisany tekst, filtr zawsze oddaje. Ta lista ma pierwszeństwo przed „Zawsze biorę”.', 'black');
                wrap.appendChild(switchRow('Legenda w grupie – tylko ona', 'W grupie, gdy w łupie jest legenda, filtr zaznacza tylko legendę, a resztę oddaje.',
                    () => !!api.getCfg().groupLegend, v => api.set('groupLegend', v)));
                const acc = row('Akceptuj łup automatycznie', 'Kiedy filtr ma sam zaakceptować łup. Nigdy nie akceptuje sam, gdy w łupie jest legenda albo gdy chciane przedmioty nie zmieszczą się w torbach – wtedy tylko zaznacza wybory.');
                acc.c.appendChild(select(api.acceptModes || [['off', 'Wyłączona'], ['solo', 'Tylko solo'], ['grp', 'Tylko w grupie'], ['always', 'Zawsze']],
                    api.getCfg().acceptMode || 'off', v => api.set('acceptMode', v)));
                wrap.appendChild(acc.r);
                wrap.appendChild(switchRow('„Bardzo chcę” w grupie', 'W grupie przy chcianych przedmiotach zaznacza „Bardzo chcę” zamiast „Biorę”.',
                    () => !!api.getCfg().mustOn, v => api.set('mustOn', v)));
                wrap.appendChild(switchRow('„Bardzo chcę” dla wszystkich przedmiotów', 'Włączone: dla każdego chcianego przedmiotu. Wyłączone: tylko dla przedmiotów Twojej profesji.',
                    () => !!api.getCfg().mustAll, v => api.set('mustAll', v)));
                wrap.appendChild(switchRow('Nie działaj w grupie', 'Gdy jesteś w grupie, filtr niczego nie zaznacza ani nie akceptuje – np. na herosie w dużej grupie łupy dzielisz ręcznie.',
                    () => !!api.getCfg().offInParty, v => api.set('offInParty', v)));
            }
        },
        super_sprzedawca: {
            settings: true,
            api: () => window.SuperSprzedawca && window.SuperSprzedawca.getMask ? window.SuperSprzedawca : null,
            render(wrap, api) {
                const info = el('div', 'hm-row');
                info.innerHTML = '<b>Ochrona przed sprzedażą</b><small>Włączone rodzaje przedmiotów nie będą sprzedawane przyciskami 1, 2, 3 w sklepie.</small>';
                const grid = el('div', 'hm-optgrid');
                const paint = () => grid.querySelectorAll('.hm-opt').forEach(o => o.classList.toggle('on', !!(api.getMask() & (1 << +o.dataset.bit))));
                api.labels.forEach((l, bit) => {
                    const o = el('div', 'hm-opt', '<span class="hm-tgl"></span><span>' + hmEsc(l) + '</span>');
                    o.dataset.bit = bit;
                    o.addEventListener('click', () => { api.setMask(api.getMask() ^ (1 << bit)); paint(); });
                    grid.appendChild(o);
                });
                info.appendChild(grid);
                const k = el('div', 'hm-keys');
                k.style.marginTop = '8px';
                k.appendChild(button('Zaznacz wszystko', () => { api.setMask((1 << api.labels.length) - 1); paint(); }));
                k.appendChild(button('Odznacz', () => { api.setMask(0); paint(); }));
                info.appendChild(k);
                wrap.appendChild(info);
                paint();
            }
        }
    };

    // wiersze ustawień wspólnej pamięci (pokazywane w ustawieniach dodatku Jedna konfiguracja)
    // lista postaci konta (publiczne API gry, to samo, z którego korzystają inne dodatki do zmiany postaci)
    let hmCharList = null;
    function hmLoadChars() {
        if (hmCharList) return Promise.resolve(hmCharList);
        const m = /(?:^|;\s*)hs3=([^;]*)/.exec(document.cookie || '');
        if (!m) return Promise.reject('brak');
        return fetch('https://public-api.margonem.pl/account/charlist?hs3=' + encodeURIComponent(decodeURIComponent(m[1])), { credentials: 'include' })
            .then(r => r.json())
            .then(j => { hmCharList = (Array.isArray(j) ? j : Object.values(j || {})).filter(c => c && c.id); return hmCharList; });
    }
    const HM_PROF = { w: 'Wojownik', p: 'Paladyn', b: 'Tancerz ostrzy', h: 'Łowca', t: 'Tropiciel', m: 'Mag' };

    // wiersze ustawień wspólnej pamięci (pokazywane w ustawieniach dodatku Jedna konfiguracja)
    function hmSyncRows(wrap) {
        const r = row('Wspólne ustawienia na postaciach', hmSync.state === 'error'
            ? 'Nie udało się połączyć z pamięcią wspólną gry – ustawienia działają tylko na tym świecie. Spróbuj odświeżyć grę.'
            : 'Zaznaczone postacie mają wspólne ustawienia dodatków (na każdym świecie). Odznaczone mają własne. Zmiana działa po odświeżeniu gry.' +
              (hmSync.last ? ' Ostatnia synchronizacja: ' + new Date(hmSync.last).toLocaleString('pl-PL') + '.' : ''));
        wrap.appendChild(r.r);
        if (!hmSync.client) return;
        const box = el('div', 'hm-chars');
        box.appendChild(el('div', 'hm-empty', 'Wczytywanie postaci…'));
        r.c.appendChild(box);
        const saveSel = () => hmSync.client.set(HM_SYNC_SEL, JSON.stringify(hmSync.sel)).catch(() => {});
        const world = w => { w = String(w || ''); return w.charAt(0).toUpperCase() + w.slice(1); };
        const cards = [];
        // zaznaczanie bez przerysowania okna (pasek przewijania zostaje na miejscu)
        const paint = list => cards.forEach(({ card, c }) => {
            const on = hmSelShared(hmSync.sel, c.id);
            card.classList.toggle('on', on);
            card.title = (HM_PROF[c.prof] || '') + ' – kliknij, aby ' + (on ? 'dać tej postaci własne ustawienia' : 'dołączyć ją do wspólnych ustawień');
        });
        hmLoadChars().then(list => {
            box.innerHTML = '';
            list.slice().sort((a, b) => String(a.world).localeCompare(String(b.world)) || (+b.lvl - +a.lvl)).forEach(c => {
                const on = hmSelShared(hmSync.sel, c.id);
                const card = el('div', 'hm-char' + (on ? ' on' : '') + (String(c.id) === hmCharId ? ' me' : ''));
                const out = el('div', 'hm-char-out');
                out.style.backgroundImage = 'url("https://micc.garmory-cdn.cloud/obrazki/postacie/' + String(c.icon || '').replace(/^\/+/, '').replace(/["\\\n\r]/g, '') + '")';
                card.appendChild(out);
                card.appendChild(el('div', 'hm-char-txt', '<b>' + hmEsc(c.nick) + '</b><small>' + hmEsc(c.lvl) + hmEsc(c.prof) + ' · ' + hmEsc(world(c.world)) +
                    (String(c.id) === hmCharId ? ' · teraz' : '') + '</small>'));
                card.appendChild(el('span', 'hm-char-chk'));
                cards.push({ card, c });
                card.addEventListener('click', () => {
                    const ids = list.filter(x => hmSelShared(hmSync.sel, x.id)).map(x => String(x.id));
                    const i = ids.indexOf(String(c.id));
                    if (i >= 0) ids.splice(i, 1); else ids.push(String(c.id));
                    hmSync.sel = ids.length === list.length ? { all: true } : { all: false, ids };
                    saveSel();
                    paint(list);
                });
                box.appendChild(card);
            });
            paint(list);
            const k = el('div', 'hm-keys');
            k.appendChild(button('Zaznacz wszystkie', () => { hmSync.sel = { all: true }; saveSel(); paint(list); }));
            k.appendChild(button('Odznacz wszystkie', () => { hmSync.sel = { all: false, ids: [] }; saveSel(); paint(list); }));
            // działa też dla postaci z własnymi ustawieniami – wtedy kopiuje je do wspólnych (jej własne zostają bez zmian)
            k.appendChild(button('Wyślij ustawienia tej postaci do wspólnych', () => {
                const done = () => { if (typeof window.message === 'function') window.message('Ustawienia wysłane do wspólnych'); };
                if (hmSync.profile === HM_SYNC_REMOTE) { hmSyncPush(true).then(done).catch(() => {}); return; }
                hmSync.client.set(HM_SYNC_REMOTE, JSON.stringify({ ts: Date.now(), data: hmLocalData() })).then(done).catch(() => {});
            }));
            r.c.appendChild(k);
        }).catch(() => { box.innerHTML = ''; box.appendChild(el('div', 'hm-empty', 'Nie udało się wczytać listy postaci – odśwież grę i spróbuj ponownie.')); });
    }

    function renderThemes(body) {
        body.innerHTML = '';
        const wrap = el('div', 'hm-set');
        body.appendChild(wrap);
        wrap.appendChild(el('div', 'hm-note', '<span>Motyw zmienia wygląd panelu postaci, czatu, dolnego paska i ramki gry. Działa od razu.</span>'));
        const grid = el('div', 'hm-themes');
        const paint = () => grid.querySelectorAll('.hm-theme').forEach(c => c.classList.toggle('on', c.dataset.id === (hm.theme || '')));
        HM_THEMES.forEach(t => {
            const c = el('div', 'hm-theme');
            c.dataset.id = t.id;
            c.innerHTML = '<div class="hm-tsw">' + t.sw.map(col => '<i style="background:' + col + '"></i>').join('') + '</div>' +
                '<div class="hm-tinfo"><b>' + hmEsc(t.name) + '</b><small>Autor: ' + hmEsc(t.author) + '</small><p>' + hmEsc(t.desc) + '</p></div><span class="hm-char-chk"></span>';
            c.addEventListener('click', () => { hm.theme = t.id; hmSave(); applyTheme(); paint(); });
            grid.appendChild(c);
        });
        wrap.appendChild(grid);
        paint();
    }

    function renderSettings(body) {
        body.innerHTML = '';
        const wrap = el('div', 'hm-set');
        body.appendChild(wrap);
        wrap.appendChild(scaleRow('Rozmiar okna menedżera', 'Powiększa lub pomniejsza to okno. Możesz też przytrzymać Ctrl i kręcić kółkiem myszy nad oknem.',
            () => hm.scale, v => { hm.scale = v; hmSave(); scaleHmWin(v); }));
        const o = row('Skrót otwierający menedżer', 'Naciśnij go, żeby otworzyć lub zamknąć to okno. Domyślnie Alt+G.');
        const ob = recButton(() => hm.openKey, hk => { hm.openKey = hk; hmSave(); updIconTitle(); });
        o.c.appendChild(ob);
        o.c.appendChild(button('Domyślny', () => { hm.openKey = { code: 'KeyG', ctrl: false, alt: true, shift: false }; hmSave(); stopRecording(); ob.repaint(); updIconTitle(); }));
        wrap.appendChild(o.r);
        const r = row('Skrót resetujący pozycję ikony', 'Przenosi płonące H z powrotem w lewy górny róg, gdy zginie poza ekranem. Domyślnie brak.');
        const rb = recButton(() => hm.resetKey, hk => { hm.resetKey = hk; hmSave(); });
        r.c.appendChild(rb);
        r.c.appendChild(button('Usuń', () => { hm.resetKey = null; hmSave(); stopRecording(); rb.repaint(); }));
        r.c.appendChild(button('Resetuj teraz', resetIcon));
        wrap.appendChild(r.r);
        const v = el('div', 'hm-row hm-ver');
        v.innerHTML = '<div class="hm-verline"><span class="hm-vlogo">' + HM_FLAME_SVG + '</span><div><b>Menedżer dodatków Haju</b>' +
            '<small>Wersja <span class="hm-vnum">' + hmEsc(HM_VERSION) + '</span> · Autor: Haju · aktualizacje automatycznie przez Tampermonkey</small></div></div>';
        const vk = el('div', 'hm-keys');
        vk.appendChild(button('Strona projektu na GitHubie', () => window.open(HM_REPO, '_blank')));
        v.appendChild(vk);
        wrap.appendChild(v);
        wrap.appendChild(row('Jak ustawić skrót', 'Kliknij przycisk ze skrótem i naciśnij klawisz albo kombinację (np. Alt+G, Ctrl+Shift+H, F8). Esc anuluje. ' +
            'Skróty nie działają, gdy piszesz na czacie lub w polu tekstowym.').r);
    }
    function updIconTitle() { if (icon) icon.title = 'Menedżer dodatków (' + hkLabel(hm.openKey) + ')'; }

    window.addEventListener('keydown', e => {
        if (recording) {
            // stopImmediatePropagation: inne dodatki (np. skrót Menedżera toreb) nie mogą zareagować na nagrywany klawisz
            e.preventDefault(); e.stopImmediatePropagation();
            if (e.code === 'Escape') { stopRecording(); return; }
            if (/^(Control|Shift|Alt|Meta)(Left|Right)$/.test(e.code)) return;
            const r = recording;
            recording = null;
            r.set({ code: e.code, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey });
            if (r.paint) r.paint();
            return;
        }
        const typing = isTyping(e.target);
        const inWin = win && win.contains(e.target);
        if (hkMatch(hm.openKey, e) && (!typing || (inWin && hasMod(hm.openKey)))) {
            e.preventDefault(); e.stopPropagation();
            toggleWin();
            return;
        }
        if (hkMatch(hm.resetKey, e) && !typing) {
            e.preventDefault(); e.stopPropagation();
            resetIcon();
            return;
        }
        if (e.key === 'Escape' && win && win.style.display === 'flex' && (inWin || !typing)) {
            showWin(false);
        }
    }, true);

    function hmInit() {
        if (!document.body) { setTimeout(hmInit, 200); return; }
        hmCss();
        applyVisibility();
        buildIcon();
        if (hmFirstRun) {
            hmSave();          // kolejne wczytania gry już nie otworzą menu same
            showWin(true);     // za pierwszym razem menu wyskakuje samo
        }
    }
    hmInit();
    // otwiera menedżer od razu na ustawieniach danego dodatku (np. z ikony dodatku)
    function openAddon(id) {
        if (!ADDON_UI[id]) return;
        addonView = id;
        showWin(true);
    }
    window.HMenedzer = { open: () => showWin(true), close: () => showWin(false), openAddon, resetIcon, cfg: hm, started };
    }
})();
