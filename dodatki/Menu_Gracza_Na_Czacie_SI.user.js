// ==UserScript==
// @name         Menu gracza na czacie (SI)
// @author       Haju
// @version      1.0.0
// @description  Prawy przycisk myszy na nicku gracza na czacie: przyjaciele, wrogowie, zaproszenie do grupy, a także „Wyszukaj profil” i „Pokaż EQ”, jeśli te dodatki są włączone.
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

    // ---------- kim jest autor wiadomości ----------
    // Gra przysyła z czatem „wizytówki” graczy (id, konto, poziom, profesja, nick). Zapamiętujemy je,
    // żeby z samego nicku na czacie wiedzieć, kogo zaprosić albo czyj profil i EQ pokazać.
    const cards = {};   // id -> wizytówka
    const byNick = {};  // nick -> id
    function remember(list) {
        Object.keys(list || {}).forEach(k => {
            const c = list[k];
            if (!c || !c.id) return;
            const card = cards[c.id] = Object.assign(cards[c.id] || {}, c);
            if (card.nick) byNick[card.nick] = c.id;
        });
    }
    function findPlayer(nick) {
        const id = byNick[nick];
        if (id && cards[id]) {
            const c = cards[id];
            return { id: +c.id, account: c.acc, nick, lvl: c.lvl, prof: c.prof };
        }
        // gracz na tej samej mapie
        const others = (W.g && W.g.other) || {};
        for (const k in others) {
            const o = others[k];
            if (o && o.nick === nick) return { id: +o.id, account: o.account, nick, lvl: o.lvl, prof: o.prof };
        }
        return { id: 0, account: 0, nick, lvl: '', prof: '' };
    }

    // ---------- akcje ----------
    let target = null;
    const nickParam = n => encodeURIComponent(String(n).replace(/ /g, '_'));
    const party = () => (W.g && W.g.party) || null;
    const iAmLeader = () => { const p = party(); return !!(p && W.hero && p[W.hero.id] && p[W.hero.id].r); };
    const ACTIONS = {
        friend: p => W._g('friends&a=finvite&nick=' + nickParam(p.nick)),
        enemy: p => W._g('friends&a=eadd&nick=' + nickParam(p.nick)),
        invite: p => W._g('party&a=inv&id=' + p.id),
        leader: p => W._g('party&a=give&id=' + p.id),
        profile: p => W.SzukajProfilu && W.SzukajProfilu.open(p),
        eq: p => W.PodgladEQ && W.PodgladEQ.open(p)
    };
    W.MenuGraczaNaCzacie = {
        act(name) {
            try { W.hideMenu(); } catch (e) { /* nic */ }
            if (target && ACTIONS[name]) { try { ACTIONS[name](target); } catch (e) { /* nic */ } }
        }
    };

    function buildMenu(p) {
        const m = [];
        const item = (label, name) => m.push([label, 'window.MenuGraczaNaCzacie.act("' + name + '")']);
        item('Dodaj do przyjaciół', 'friend');
        item('Dodaj do wrogów', 'enemy');
        const pt = party();
        if (p.id) {
            if (!(pt && pt[p.id])) item('Zaproś do grupy', 'invite');
            else if (iAmLeader()) item('Przekaż dowodzenie', 'leader');
        }
        // opcje innych dodatków – tylko gdy są włączone
        if (W.SzukajProfilu && typeof W.SzukajProfilu.open === 'function') item('Wyszukaj profil', 'profile');
        if (p.id && W.PodgladEQ && typeof W.PodgladEQ.open === 'function') item('Pokaż EQ', 'eq');
        return m;
    }

    function onMenu(e) {
        const el = e.target && e.target.closest && e.target.closest('.author-section, .receiver-section');
        if (!el || !el.closest('#chat')) return;
        // moderatorzy mają pod prawym przyciskiem własne narzędzia gry – nie przeszkadzamy
        if (W.hero && +W.hero.uprawnienia) return;
        const nick = String(el.textContent || '').replace(/->|[«»,:]/g, '').trim();
        if (!nick || nick === 'null' || (W.hero && nick === W.hero.nick) || nick === 'System') return;
        if (typeof W.showMenu !== 'function') return;
        e.preventDefault();
        target = findPlayer(nick);
        try { W.showMenu({ target: el }, buildMenu(target), true); } catch (err) { /* nic */ }
    }

    hjEvents().on('data', d => { if (d.businessCards) remember(d.businessCards); });
    const timer = setInterval(() => {
        if (!(W.g && W.g.init > 4 && document.body)) return;
        clearInterval(timer);
        document.addEventListener('contextmenu', onMenu);
    }, 500);
})();
