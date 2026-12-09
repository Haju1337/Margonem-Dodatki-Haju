// ==UserScript==
// @name         Menu z daleka (SI)
// @author       Haju
// @version      1.0.0
// @description  Otwiera menu innego gracza bez podchodzenia do niego (domyślnie prawym przyciskiem myszy).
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
