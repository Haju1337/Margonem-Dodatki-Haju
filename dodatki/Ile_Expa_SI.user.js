// ==UserScript==
// @name         Ile expa (SI)
// @author       Haju
// @version      1.0.1
// @description  Po walce pokazuje zdobyte doświadczenie także w procentach poziomu; żółte komunikaty gry wyświetla wyżej, żeby nie zasłaniały środka mapy.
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
