// ==UserScript==
// @name         Usuwanie reklamy NI (SI)
// @author       Haju
// @version      1.0.0
// @description  Usuwa z ekranu gry reklamę nowego interfejsu (NI).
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
