// ==UserScript==
// @name         Szukaj na aukcji (SI)
// @author       Haju
// @version      1.0.0
// @description  Upuść przedmiot na pole „Szukaj na aukcji”, aby znaleźć takie same przedmioty; PPM – przedmioty na Twój poziom i profesję.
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

    const POS_KEY = 'szukaj_na_aukcji_pos';
    const LVL_RANGE = 10;   // zakres poziomów przy wyszukiwaniu pod postać (± tyle)
    const LOCK = 'szukaj_na_aukcji';

    const W = window;
    const jq = () => W.jQuery || W.$;

    function say(t) { try { if (typeof W.message === 'function') W.message(t); } catch (e) { /* nic */ } }

    // ---------- okno aukcji gry ----------
    function auctionOpen() {
        try { return !!(W.g && W.g.lock && W.g.lock.check('auctions')); } catch (e) { return false; }
    }
    const field = sel => document.querySelector('.auction-window ' + sel + ' input');

    function setInput(sel, value) {
        const el = field(sel);
        if (!el) return;
        el.value = value; // gra sama odczyta pola przy wysłaniu wyszukiwania
    }

    function resetFilters() {
        ['div.name-item-input', 'div.min-level-input', 'div.max-level-input'].forEach(s => setInput(s, ''));
        document.querySelectorAll('.auction-window div.item-prof-wrapper option').forEach(o => {
            o.removeAttribute('selected');
            o.selected = false;
        });
    }

    function setProfession(prof) {
        const opt = document.querySelector('.auction-window div.item-prof-wrapper option[value="' + prof + '"]');
        if (!opt) return;
        opt.setAttribute('selected', 'selected');
        opt.selected = true;
    }

    function firstPage() {
        W.g.auctions.getAuctionRequest().firstPageOfMainAuctionRequest();
    }

    // Wyszukiwanie w kategorii przedmiotu (cl); bez kategorii – we wszystkich.
    function runSearch(cl) {
        const $ = jq();
        const cats = W.g.auctions.getAuctionItemCategory();
        const tab = cl ? $('.auction-window .one-category-auction.auction-category-' + cl) : $();
        if (cl && tab.length) {
            if (cats.getShowCategory() == cl) firstPage(); // ta kategoria jest już otwarta – tylko odśwież
            else tab.trigger('click');                    // przełączenie kategorii samo wysyła wyszukiwanie
            return;
        }
        if (cats.isShowCategoryExist()) cats.clearItemCategory();
        firstPage();
    }

    function searchItem(id) {
        if (!auctionOpen()) return say('Otwórz najpierw okno aukcji');
        const it = W.g.item[id];
        if (!it) return;
        try {
            resetFilters();
            setInput('div.name-item-input', it.name);
            runSearch(parseInt(it.cl, 10));
        } catch (e) { say('Nie udało się wyszukać na aukcji'); }
    }

    function searchForHero() {
        if (!auctionOpen()) return say('Otwórz najpierw okno aukcji');
        const h = W.hero;
        if (!h) return;
        try {
            resetFilters();
            setInput('div.min-level-input', Math.max(1, h.lvl - LVL_RANGE));
            setInput('div.max-level-input', h.lvl + LVL_RANGE);
            setProfession(h.prof);
            firstPage();
        } catch (e) { say('Nie udało się wyszukać na aukcji'); }
    }

    // ---------- pole do upuszczania ----------
    function css() {
        const st = document.createElement('style');
        st.textContent = `
#sna-box{position:fixed;z-index:380;width:74px;height:74px;box-sizing:border-box;border-radius:10px;cursor:grab;user-select:none;
 display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;text-align:center;
 background:radial-gradient(circle at 50% 35%,#1d5a2b 0%,#0f2f17 70%,#0a1d0f 100%);border:1px solid #2f7a3e;color:#d9f2dc;
 font:bold 10px/1.15 "Segoe UI",Tahoma,Arial,sans-serif;box-shadow:0 0 6px rgba(60,220,100,.35),0 3px 8px rgba(0,0,0,.6);
 transition:box-shadow .15s,border-color .15s,background .15s}
#sna-box svg{width:30px;height:30px;filter:drop-shadow(0 0 3px rgba(90,255,130,.6))}
#sna-box:hover{border-color:#43d465;box-shadow:0 0 11px rgba(90,255,130,.7),0 3px 8px rgba(0,0,0,.6)}
#sna-box.sna-over{border-color:#b8ff6a;background:radial-gradient(circle at 50% 35%,#2f8a45 0%,#145a26 70%,#0a2e13 100%);
 box-shadow:0 0 16px rgba(160,255,120,.9),0 3px 8px rgba(0,0,0,.6)}
#sna-box.sna-drag{cursor:grabbing}
`;
        document.head.appendChild(st);
    }

    const ICON =
        '<svg viewBox="0 0 32 32" aria-hidden="true">' +
        '<circle cx="13" cy="13" r="8.5" fill="rgba(120,255,150,.12)" stroke="#8dff8f" stroke-width="2.6"/>' +
        '<path d="M19.5 19.5l7.5 7.5" stroke="#8dff8f" stroke-width="3.4" stroke-linecap="round"/>' +
        '<path d="M9 14.5c.6-3 2.6-5 5.4-5.4" stroke="#e7ffd6" stroke-width="1.6" fill="none" stroke-linecap="round"/>' +
        '</svg>';

    function loadPos() {
        try {
            const p = JSON.parse(localStorage.getItem(POS_KEY) || 'null');
            if (p && isFinite(p.x) && isFinite(p.y)) return p;
        } catch (e) { /* nic */ }
        return { x: 8, y: 8 };
    }
    function clampPos(p) {
        return {
            x: Math.max(0, Math.min(p.x, window.innerWidth - 74)),
            y: Math.max(0, Math.min(p.y, window.innerHeight - 74))
        };
    }

    function build() {
        css();
        const box = document.createElement('div');
        box.id = 'sna-box';
        box.innerHTML = ICON + '<span>Szukaj na<br>aukcji</span>';
        const lvl = W.hero ? W.hero.lvl : 0;
        const help = '<div style="text-align:center;padding:3px 6px">' +
            'Upuść tu przedmiot, aby znaleźć takie same na aukcji (w jego kategorii).<br>' +
            'PPM – przedmioty na poziom ' + Math.max(1, lvl - LVL_RANGE) + '–' + (lvl + LVL_RANGE) + ' dla Twojej profesji.<br>' +
            'Okno aukcji musi być otwarte.</div>';
        box.setAttribute('tip', help);
        document.body.appendChild(box);

        let pos = clampPos(loadPos());
        const place = () => { box.style.left = pos.x + 'px'; box.style.top = pos.y + 'px'; };
        place();
        window.addEventListener('resize', () => { pos = clampPos(pos); place(); });

        // przesuwanie pola (własne, bez jQuery UI)
        let drag = false, sx = 0, sy = 0, ox = 0, oy = 0;
        box.addEventListener('mousedown', e => {
            if (e.button !== 0) return;
            drag = true; sx = e.clientX; sy = e.clientY; ox = pos.x; oy = pos.y;
            box.classList.add('sna-drag');
            try { W.g.lock.add(LOCK); } catch (er) { /* nic */ }
            try { if (W.Tip && W.Tip.disable) W.Tip.disable(); } catch (er) { /* nic */ }
            e.preventDefault(); e.stopPropagation();
        });
        document.addEventListener('mousemove', e => {
            if (!drag) return;
            pos = clampPos({ x: ox + e.clientX - sx, y: oy + e.clientY - sy });
            place();
        });
        document.addEventListener('mouseup', () => {
            if (!drag) return;
            drag = false;
            box.classList.remove('sna-drag');
            try { W.g.lock.remove(LOCK); } catch (er) { /* nic */ }
            try { if (W.Tip && W.Tip.enable) W.Tip.enable(); } catch (er) { /* nic */ }
            try { localStorage.setItem(POS_KEY, JSON.stringify(pos)); } catch (er) { /* nic */ }
        });

        // PPM – wyszukiwanie pod postać
        box.addEventListener('contextmenu', e => {
            e.preventDefault();
            e.stopPropagation();
            searchForHero();
        });

        // upuszczenie przedmiotu (przedmioty gry są przeciągane przez jQuery UI)
        const $ = jq();
        if ($ && $.fn && typeof $.fn.droppable === 'function') {
            $(box).droppable({
                accept: '.item',
                tolerance: 'pointer',
                over() { box.classList.add('sna-over'); },
                out() { box.classList.remove('sna-over'); },
                drop(ev, ui) {
                    ev.preventDefault();
                    box.classList.remove('sna-over');
                    const id = parseInt(String(ui.draggable.attr('id') || '').replace('item', ''), 10);
                    if (id) searchItem(id);
                }
            });
        }
    }

    const timer = setInterval(() => {
        if (!(W.g && W.g.init > 4 && W.hero && document.body && jq())) return;
        clearInterval(timer);
        build();
    }, 500);

    window.SzukajNaAukcji = { searchItem, searchForHero };
})();
