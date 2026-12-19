// ==UserScript==
// @name         Szukaj profilu (SI)
// @author       Haju
// @version      1.1.0
// @description  Dodaje opcję "Wyszukaj profil" w menu innego gracza (mapa i walka).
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
