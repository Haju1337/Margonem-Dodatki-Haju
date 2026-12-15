// ==UserScript==
// @name         Atak klawiszem (SI)
// @author       Haju
// @version      1.3.0
// @description  Atak na potwora stojącego obok postaci jednym klawiszem: walka szybka albo turowa.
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
