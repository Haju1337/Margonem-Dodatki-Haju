// ==UserScript==
// @name         Ostatnia walka (SI)
// @author       Haju
// @version      1.0.0
// @description  Prawy przycisk myszy na ikonie trybu PvP otwiera z powrotem okno ostatniej walki.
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

    function bind(el) {
        el.addEventListener('contextmenu', e => {
            e.preventDefault();
            const battle = document.getElementById('battle');
            if (battle) battle.style.display = 'block';
        });
    }

    const timer = setInterval(() => {
        const pvp = document.getElementById('pvpmode');
        if (!pvp) return;
        clearInterval(timer);
        bind(pvp);
    }, 500);
})();
