// ==UserScript==
// @name         Menu przedmiotów (SI)
// @author       Haju
// @version      1.0.0
// @description  Prawy przycisk myszy na przedmiocie: „Skopiuj nazwę” i „Skopiuj numerki” (kod przedmiotu do wklejenia na czacie).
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

    function say(t) { try { if (typeof W.message === 'function') W.message(t); } catch (e) { /* nic */ } }
    function worldName() {
        try { if (W.g && W.g.worldConfig && W.g.worldConfig.getWorldName) return W.g.worldConfig.getWorldName(); } catch (e) { /* nic */ }
        return location.hostname.split('.')[0];
    }
    // kopiowanie do schowka: najpierw nowym sposobem, a gdy przeglądarka nie pozwoli – starym
    function copy(text) {
        const old = () => {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
            document.body.appendChild(ta);
            ta.select();
            let ok = false;
            try { ok = document.execCommand('copy'); } catch (e) { /* nic */ }
            ta.remove();
            return ok;
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => say('Skopiowano do schowka'), () => say(old() ? 'Skopiowano do schowka' : 'Nie udało się skopiować'));
        } else {
            say(old() ? 'Skopiowano do schowka' : 'Nie udało się skopiować');
        }
    }
    const itemById = id => W.g && W.g.item && W.g.item[id];
    // „numerki” – kod przedmiotu w tej samej postaci, jakiej używa gra (ITEM#numer.świat); wklejony na czacie pokazuje przedmiot
    function code(it) { return 'ITEM#' + it.hid + '.' + worldName(); }

    W.MenuPrzedmiotow = {
        copyName(id) {
            const it = itemById(id);
            if (it) copy(String(it.name || ''));
            try { W.hideMenu(); } catch (e) { /* nic */ }
        },
        copyCode(id) {
            const it = itemById(id);
            if (it && it.hid) copy(code(it)); else say('Ten przedmiot nie ma numeru');
            try { W.hideMenu(); } catch (e) { /* nic */ }
        }
    };

    function onMenu(e) {
        const el = e.target && e.target.closest && e.target.closest('.item');
        // tylko torby, założony ekwipunek i depozyt – inne okna gry (np. rzemiosło) mają pod prawym przyciskiem własne menu
        if (!el || !el.closest('#bag, #panel, #depo') || e.defaultPrevented) return;
        const id = parseInt(String(el.id || '').replace('item', ''), 10);
        const it = id && itemById(id);
        if (!it || typeof W.showMenu !== 'function') return;
        e.preventDefault();
        const menu = [['Skopiuj nazwę', 'window.MenuPrzedmiotow.copyName(' + id + ')']];
        if (it.hid) menu.push(['Skopiuj numerki', 'window.MenuPrzedmiotow.copyCode(' + id + ')']);
        try { W.showMenu({ target: el }, menu, true); } catch (err) { /* nic */ }
    }

    const timer = setInterval(() => {
        if (!(W.g && W.g.init > 4 && document.body)) return;
        clearInterval(timer);
        document.addEventListener('contextmenu', onMenu);
    }, 500);
})();
