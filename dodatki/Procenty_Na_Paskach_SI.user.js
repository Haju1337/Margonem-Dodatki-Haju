// ==UserScript==
// @name         Procenty na paskach (SI)
// @author       Haju
// @version      1.1.0
// @description  Pokazuje procent życia i doświadczenia bezpośrednio na paskach HP i EXP.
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
