// ==UserScript==
// @name         Super Sprzedawca (SI)
// @author       Haju
// @version      1.3.0
// @description  W sklepie: przyciski 1, 2, 3 wrzucają do sprzedaży wszystko z wybranej torby poza chronionymi rodzajami przedmiotów (PPM na napisie – ustawienia).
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
