// ==UserScript==
// @name         Filtr łupów (SI)
// @author       Haju
// @version      1.4.1
// @description  Automatyczny wybór łupów w grupie: zaznacza „Biorę” dla wybranych rodzajów przedmiotów, resztę oddaje; opcjonalnie sam akceptuje łup. Ustawienia filtra są osobne dla każdej postaci.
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

    const KEY = 'filtr_lupow_v1';
    const W = window;

    // Rodzaje łupów. test(item, stat-tekst) → czy przedmiot należy do rodzaju.
    const KINDS = [
        { k: 'legendary', label: 'Legendarne', color: '#ff6a5c', test: (it, s) => /legendary/.test(s) },
        { k: 'heroic', label: 'Heroiczne', color: '#5f8dff', test: (it, s) => /heroic/.test(s) },
        { k: 'unique', label: 'Unikatowe', color: '#5fd35a', test: (it, s) => /unique/.test(s) },
        { k: 'upgraded', label: 'Ulepszone', color: '#ff59af', test: (it, s) => /rarity=upgraded/.test(s) },
        { k: 'potions', label: 'Mikstury leczące', test: (it, s) => /fullheal|leczy|perheal/.test(s) },
        { k: 'arrows', label: 'Strzały', test: (it, s) => /ammo/.test(s) },
        { k: 'teleports', label: 'Teleporty', test: (it, s) => /teleport/.test(s) },
        { k: 'gold', label: 'Złoto', test: (it, s) => /gold/.test(s) },
        { k: 'runes', label: 'Smocze runy', test: (it, s) => /runes/.test(s) },
        { k: 'runeStones', label: 'Kamienie runiczne', test: (it, s) => s.indexOf('Jeden ze składników legendarnej zbroi wykuwanej przez krasnoludy') >= 0 },
        { k: 'blessings', label: 'Błogosławieństwa', test: (it, s) => /ttl/.test(s) },
        { k: 'bags', label: 'Torby', test: (it, s) => /bag/.test(s) }
    ];

    // ---------- ustawienia ----------
    // Ustawienia filtra (co zbierać, cena, akceptacja, grupa) są osobne dla każdej postaci: klucz KEY_<id postaci>.
    // Wspólne (KEY) zostają tylko położenie panelu i to, czy jest rozwinięty.
    const RULES = ['usePrice', 'minPrice', 'take', 'autoAccept', 'offInParty'];
    function defaults() {
        const def = { usePrice: false, minPrice: 0, take: {}, autoAccept: false, offInParty: false, panel: { x: 70, y: 15 }, open: false };
        KINDS.forEach(k => { def.take[k.k] = false; });
        return def;
    }
    const cfg = defaults();
    let charKey = null; // ustawiany, gdy gra poda id postaci
    function readJson(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
    function applyRules(d) {
        if (!d) return;
        RULES.forEach(f => { if (f === 'take') cfg.take = Object.assign(defaults().take, d.take || {}); else if (d[f] !== undefined) cfg[f] = d[f]; });
    }
    // wspólne: panel
    (() => {
        const d = readJson(KEY);
        if (d && d.panel) cfg.panel = d.panel;
        if (d && d.open !== undefined) cfg.open = !!d.open;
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
                    d = { minPrice: parseInt(a[0], 10) || 0, usePrice: on(1), take: {}, autoAccept: on(13) };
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
            localStorage.setItem(KEY, JSON.stringify({ panel: cfg.panel, open: !!cfg.open, rulesMoved: true }));
            if (charKey) {
                const r = {};
                RULES.forEach(f => { r[f] = cfg[f]; });
                localStorage.setItem(charKey, JSON.stringify(r));
            }
        } catch (e) { /* nic */ }
    };

    // ---------- decyzja o przedmiocie ----------
    function wanted(item) {
        const s = String(item.stat || '');
        if (cfg.usePrice && +item.pr >= (cfg.minPrice || 0)) return true; // cena 0 = każdy przedmiot
        return KINDS.some(k => cfg.take[k.k] && k.test(item, s));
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

    let sendTimer = null;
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
                    if (wanted(item)) {
                        // „Bardzo chcę” gra pokazuje tylko przy łupie grupowym (init > 1)
                        if (W.g.party && +W.g.loots.init > 1 && fitsMyProfession(item)) {
                            moveLoot(item.id, 'must');
                            W.setStateOnOneLootItem(item.id, 2);
                        }
                    } else {
                        moveLoot(item.id, 'not');
                        W.setStateOnOneLootItem(item.id, 0);
                    }
                    // wszystkie przedmioty z jednego łupu → jedno wysłanie wyboru
                    if (!sendTimer) {
                        sendTimer = setTimeout(() => {
                            sendTimer = null;
                            try { W.sendLoots(cfg.autoAccept ? 1 : 0, false); } catch (e) { /* nic */ }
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
    const TILES = [
        { k: 'potions', name: 'Mikstury', icon: 'pot/pra_m4.gif' },
        { k: 'arrows', name: 'Strzały', icon: 'arr/strzaly387.gif' },
        { k: 'teleports', name: 'Teleporty', icon: 'neu/kam10.gif' },
        { k: 'gold', name: 'Złoto', icon: 'zlo/denar01.gif' },
        { k: 'runes', name: 'Smocze runy', icon: 'sur/smocza_runa3.gif' },
        { k: 'runeStones', name: 'Kamienie', icon: 'neu/kam9viv.gif' },
        { k: 'blessings', name: 'Błogosł.', icon: 'ble/blo73.gif' },
        { k: 'bags', name: 'Torby', icon: 'bag/toolsbag.gif' }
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
#fl-panel .fl-sw{display:flex;align-items:center;gap:9px;padding:5px 2px;cursor:pointer}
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
            '<div class="fl-sec">Przedmioty</div><div class="fl-tiles">' +
            TILES.map(t => '<div class="fl-tile" data-k="' + t.k + '" title="' + t.name + '"><img src="' + IMG + t.icon + '" alt=""><span>' + t.name + '</span></div>').join('') +
            '</div>' +
            '<div class="fl-sec">Wartość</div>' +
            '<div class="fl-price" title="Biorę każdy przedmiot wart co najmniej tyle (0 = wszystkie)"><span class="fl-tg"></span>' +
            '<img src="' + IMG + 'zlo/patr_coin01.gif" alt=""><span>od</span><input type="text" class="fl-min" inputmode="numeric"><small>zł</small></div>' +
            '<div class="fl-sec">Zachowanie</div>' +
            '<div class="fl-sw" data-f="autoAccept"><span class="fl-tg"></span><span>Akceptuj łup automatycznie</span></div>' +
            '<div class="fl-sw warn" data-f="offInParty" title="W grupie filtr niczego nie zaznacza ani nie akceptuje – łupy dzielisz ręcznie"><span class="fl-tg"></span><span>Nie działaj w grupie</span></div>' +
            '</div></div>';
        document.body.appendChild(panel);

        panel.querySelectorAll('.fl-gem, .fl-tile').forEach(el => el.addEventListener('click', () => {
            cfg.take[el.dataset.k] = !cfg.take[el.dataset.k]; save(); sync();
        }));
        panel.querySelectorAll('.fl-sw').forEach(el => el.addEventListener('click', () => {
            cfg[el.dataset.f] = !cfg[el.dataset.f]; save(); sync();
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
        panel.classList.toggle('open', !!cfg.open);
        panel.querySelectorAll('.fl-gem, .fl-tile').forEach(el => el.classList.toggle('on', !!cfg.take[el.dataset.k]));
        panel.querySelectorAll('.fl-sw').forEach(el => el.classList.toggle('on', !!cfg[el.dataset.f]));
        panel.querySelector('.fl-price').classList.toggle('on', !!cfg.usePrice);
        const min = panel.querySelector('.fl-min');
        if (document.activeElement !== min) min.value = fmt(cfg.minPrice);

        const n = KINDS.filter(k => cfg.take[k.k]).length + (cfg.usePrice ? 1 : 0);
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
        kinds: KINDS.map(k => ({ k: k.k, label: k.label })),
        getCfg: () => cfg,
        set(k, v) { cfg[k] = v; save(); sync(); },
        setTake(k, v) { cfg.take[k] = !!v; save(); sync(); },
        wanted
    };
})();
