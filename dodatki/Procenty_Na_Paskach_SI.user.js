// ==UserScript==
// @name         Procenty na paskach (SI)
// @author       Haju
// @version      1.0.0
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

    const W = window;
    const round1 = v => Math.round(v * 10) / 10;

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
        setInterval(() => {
            const h = W.hero;
            if (!h || !h.maxhp) return;
            const from = Math.pow(h.lvl - 1, 4), to = Math.pow(h.lvl, 4);
            const hpTxt = round1(h.hp / h.maxhp * 100) + '%';
            const xpTxt = round1(to > from ? (h.exp - from) / (to - from) * 100 : 0) + '%';
            if (hpTxt !== lastHp) { hp.textContent = hpTxt; lastHp = hpTxt; }
            if (xpTxt !== lastXp) { xp.textContent = xpTxt; lastXp = xpTxt; }
        }, 200);
    }

    const timer = setInterval(() => {
        const life = document.getElementById('life1'), exp = document.getElementById('exp1');
        if (!life || !exp || !W.hero) return;
        clearInterval(timer);
        start(life, exp);
    }, 500);
})();
