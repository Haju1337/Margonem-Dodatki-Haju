// ==UserScript==
// @name         Fluid SI NG
// @author       Haju
// @version      2.4.0
// @description  Płynny stary interfejs (SI): płynna postać, kamera, inni gracze, łagodny teleport.
// @match        https://*.margonem.pl/*
// @exclude      https://commons.margonem.pl/*
// @exclude      https://www.margonem.pl/*
// @exclude      https://forum.margonem.pl/*
// @exclude      https://addons2.margonem.pl/*
// @run-at       document-idle
// @noframes
// @grant        none
// ==/UserScript==

/*
 * Fluid SI NG – napisany od nowa, inspirowany "Fluid SI" (Jack of all trades).
 *
 * Układ okna SI (sprawdzony diagnostyką):
 *  - #base: okno 512x512 (overflow hidden); kamerę gra przesuwa przewijaniem
 *    #base (scrollLeft/scrollTop),
 *  - #bground: obraz mapy wielkości okna, gra ustawia go na pozycji kamery,
 *  - #hero, #other<ID>: pozycja = kratka*32 (góra: -16 px).
 *
 * Jak działa:
 *  - jedna pętla requestAnimationFrame, jeden zegar (performance.now),
 *  - postać: płynny ruch kratka->kratka, czas kroku dopasowany do tempa gry,
 *  - kamera: liczona wprost z pozycji postaci (postać na środku okna,
 *    przycięte do krawędzi mapy) – nie może się trząść ani przeskoczyć,
 *  - inni gracze: płynny ruch w stałym tempie marszu (serwer przysyła pozycje
 *    nierówno, po kilka kratek); przyspieszenie tylko gdy zostają w tyle,
 *  - chowańce: zamiast skoków po 8 px – płynny ruch w tempie marszu,
 *  - teleport w obrębie mapy: krótkie płynne rozjaśnienie zamiast przeskoku,
 *  - pozycje przez zmienne CSS + stały arkusz z !important: gra nie może ich
 *    nadpisać w trakcie klatki, przeliczany jest tylko ruszany element.
 * Zero wypisywania do konsoli.
 */
(function () {
    'use strict';

    // ===== Ustawienia =====
    const CFG = {
        TILE: 32,
        STEP_MS: 200,        // domyślny odstęp kroków w grze (zmierzony: ~200 ms)
        STEP_MIN: 120,       // granice dopasowanego odstępu
        STEP_MAX: 400,
        SLACK: 1.075,        // ruch o tyle wolniejszy niż rytm gry -> brak przystanków
        CATCH: 0.5,          // siła przyspieszania, gdy obiekt zostaje w tyle
        WALK_GAP: 450,       // przerwa dłuższa niż to = obiekt stał (ms)
        TELEPORT: 5,         // od tylu kratek – bez animacji ruchu
        FADE_MS: 180         // rozjaśnienie przy teleporcie (0 = wyłączone)
    };

    const ELEM_SL = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollLeft');
    const ELEM_ST = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
    const now = () => performance.now();

    // ===== Tor ruchu: od (x0,y0) do (x1,y1) w czasie [t0, t1] =====
    function track(x, y) { return { x0: x, y0: y, x1: x, y1: y, t0: 0, t1: 0 }; }
    function pos(tr, t) {
        if (!tr.t1 || t >= tr.t1) return [tr.x1, tr.y1];
        const p = Math.max(0, (t - tr.t0) / (tr.t1 - tr.t0));
        return [Math.round(tr.x0 + (tr.x1 - tr.x0) * p), Math.round(tr.y0 + (tr.y1 - tr.y0) * p)];
    }
    function moveTo(tr, x, y, t, endT) {
        const c = pos(tr, t);
        tr.x0 = c[0]; tr.y0 = c[1]; tr.x1 = x; tr.y1 = y;
        tr.t0 = t; tr.t1 = endT > t ? endT : 0;
    }
    function snap(tr, x, y) { tr.x0 = tr.x1 = x; tr.y0 = tr.y1 = y; tr.t0 = tr.t1 = 0; }

    // Wspólne sterowanie ruchem (postać, gracze, chowańce).
    // Zmierzone na żywo: gra wysyła krok co ~200 ms (przy skręcie ~250 ms).
    // st.gap = średni odstęp kroków danego obiektu (mierzony na żywo).
    // Czas dojścia = kratki * gap * SLACK, skrócony gdy obiekt jest w tyle:
    //   d = tiles * S / (1 + CATCH * (tiles - 1)),  S = gap * SLACK
    // Przy rytmie 200 ms opóźnienie ustala się na ~0,15 kratki (~5 px),
    // a obiekt dochodzi ok. 230 ms po kroku – nie staje między krokami.
    function follow(st, t, tx, ty) {
        const gap = t - st.last;
        if (st.last && gap < CFG.WALK_GAP) {
            st.gap = Math.min(CFG.STEP_MAX, Math.max(CFG.STEP_MIN, st.gap * 0.7 + gap * 0.3));
        }
        st.last = t;
        const c = pos(st.tr, t);
        const tiles = (Math.abs(tx - c[0]) + Math.abs(ty - c[1])) / CFG.TILE;
        if (tiles >= CFG.TELEPORT) { snap(st.tr, tx, ty); return true; }
        const S = st.gap * CFG.SLACK;
        const d = tiles * S / (1 + CFG.CATCH * Math.max(0, tiles - 1));
        moveTo(st.tr, tx, ty, t, t + d);
        return false;
    }

    const tilePx = (x, y) => [x * CFG.TILE, y * CFG.TILE - 16];

    // Pozycja przez zmienne CSS (--fsi-x/--fsi-y) + stały arkusz z !important.
    // Gra pisze tylko left/top inline – nie może nadpisać naszej pozycji,
    // a zmiana zmiennej przelicza styl tylko tego jednego elementu.
    const FSI_CSS =
        '#base #hero[data-fsi], #base .other[data-fsi], #base .pet[data-fsi] {' +
        ' left: var(--fsi-x)!important; top: var(--fsi-y)!important; transition: none!important; }' +
        '#base #bground[data-fsi] {' +
        ' left: var(--fsi-x)!important; top: var(--fsi-y)!important;' +
        ' background-position: var(--fsi-bp)!important; transition: none!important; }';

    function setXY(el, x, y, cache) {
        const l = x + 'px', tp = y + 'px';
        if (cache.l !== l) { el.style.setProperty('--fsi-x', l); cache.l = l; }
        if (cache.t !== tp) { el.style.setProperty('--fsi-y', tp); cache.t = tp; }
        if (!cache.on) { el.setAttribute('data-fsi', ''); cache.on = true; }
    }
    function unsetXY(el) {
        if (!el) return;
        el.removeAttribute('data-fsi');
        el.style.removeProperty('--fsi-x');
        el.style.removeProperty('--fsi-y');
        el.style.removeProperty('--fsi-bp');
    }

    // Płynność działa zawsze, gdy dodatek jest włączony (bez skrótu wł./wył.).
    const enabled = true;

    // ===== Postać =====
    const hero = { tr: track(0, 0), hx: -1, hy: -1, last: 0, gap: CFG.STEP_MS, el: null, c: {} };

    function heroUpdate(t) {
        const hx = window.hero.x, hy = window.hero.y;
        if (hx === hero.hx && hy === hero.hy) return;
        const tg = tilePx(hx, hy);
        const first = hero.hx < 0;
        const diff = Math.abs(hero.hx - hx) + Math.abs(hero.hy - hy);
        hero.hx = hx; hero.hy = hy;
        if (first || diff >= CFG.TELEPORT) {
            snap(hero.tr, tg[0], tg[1]);
            hero.last = t;
            if (!first) fade();
            return;
        }
        follow(hero, t, tg[0], tg[1]);
    }

    function heroEl() {
        if (!hero.el || !hero.el.isConnected) { hero.el = document.getElementById('hero'); hero.c = {}; }
        return hero.el;
    }

    // ===== Kamera =====
    const cam = {
        base: null, bg: null, bgc: {},
        offX: 256, offY: 256, gx: 0, gy: 0,
        limX: 0, limY: 0, limT: 0,
        lastX: null, lastY: null
    };

    function refreshLimits(t) {
        if (t - cam.limT < 500 && cam.limT) return;
        cam.limT = t;
        let w = 0, h = 0;
        const gr = document.getElementById('ground');
        if (gr) { w = gr.offsetWidth; h = gr.offsetHeight; }
        if ((!w || !h) && window.map) { w = (window.map.x || 0) * CFG.TILE; h = (window.map.y || 0) * CFG.TILE; }
        const vw = cam.base.clientWidth || 512, vh = cam.base.clientHeight || 512;
        cam.limX = w - vw; cam.limY = h - vh;
        // gra centruje postać: kamera = pozycja - połowa okna (zmierzone na żywo;
        // gra sama dochodzi do tej wartości skokami po 8 px)
        cam.offX = vw >> 1; cam.offY = vh >> 1;
    }

    function camFor(px, py) {
        const x = cam.limX <= 0 ? cam.gx : Math.max(0, Math.min(cam.limX, px - cam.offX));
        const y = cam.limY <= 0 ? cam.gy : Math.max(0, Math.min(cam.limY, py - cam.offY));
        return [x, y];
    }

    function onGameScroll(axis, v) {
        v = Math.round(Number(v) || 0);
        if (axis === 0) cam.gx = v; else cam.gy = v;
        if (!enabled) (axis === 0 ? ELEM_SL : ELEM_ST).set.call(cam.base, v);
    }

    function hookBase(base) {
        if (cam.base === base) return;
        cam.base = base;
        cam.gx = ELEM_SL.get.call(base);
        cam.gy = ELEM_ST.get.call(base);
        cam.lastX = cam.lastY = null;
        cam.limT = 0;
        refreshLimits(now());
        // gra ustawia scrollLeft/scrollTop -> zapamiętujemy (kalibracja);
        // odczyt zwraca kamerę dla docelowej kratki – spójnie z logiką gry
        Object.defineProperty(base, 'scrollLeft', {
            configurable: true,
            get() {
                if (!enabled) return ELEM_SL.get.call(base);
                const tg = tilePx(window.hero.x, window.hero.y); return camFor(tg[0], tg[1])[0];
            },
            set(v) { onGameScroll(0, v); }
        });
        Object.defineProperty(base, 'scrollTop', {
            configurable: true,
            get() {
                if (!enabled) return ELEM_ST.get.call(base);
                const tg = tilePx(window.hero.x, window.hero.y); return camFor(tg[0], tg[1])[1];
            },
            set(v) { onGameScroll(1, v); }
        });
    }

    function camApply(x, y) {
        const base = cam.base;
        if (x !== cam.lastX) { ELEM_SL.set.call(base, x); cam.lastX = x; }
        if (y !== cam.lastY) { ELEM_ST.set.call(base, y); cam.lastY = y; }
        if (!cam.bg || !cam.bg.isConnected) { cam.bg = document.getElementById('bground'); cam.bgc = {}; }
        const bg = cam.bg;
        if (bg) {
            const bp = (-x) + 'px ' + (-y) + 'px';
            if (cam.bgc.bp !== bp) { bg.style.setProperty('--fsi-bp', bp); cam.bgc.bp = bp; }
            setXY(bg, x, y, cam.bgc);
        }
    }

    // ===== Inni gracze =====
    const others = new Map();   // id -> { tr, x, y, last, dur, el, c }

    function othersFrame(t) {
        const oth = (window.g && window.g.other) || {};
        for (const id in oth) {
            const o = oth[id];
            if (!o || typeof o.x !== 'number' || typeof o.y !== 'number') continue;
            let s = others.get(id);
            const tg = tilePx(o.x, o.y);
            if (!s) {
                s = { tr: track(tg[0], tg[1]), x: o.x, y: o.y, last: 0, gap: CFG.STEP_MS, el: null, c: {} };
                others.set(id, s);
            } else if (o.x !== s.x || o.y !== s.y) {
                const diff = Math.abs(o.x - s.x) + Math.abs(o.y - s.y);
                s.x = o.x; s.y = o.y;
                if (diff >= CFG.TELEPORT) { snap(s.tr, tg[0], tg[1]); s.last = t; }
                else follow(s, t, tg[0], tg[1]);
            }
            if (!s.el || !s.el.isConnected) { s.el = document.getElementById('other' + id); s.c = {}; }
            if (s.el) {
                const p = pos(s.tr, t);
                setXY(s.el, p[0], p[1], s.c);
            }
        }
        for (const id of others.keys()) if (!(id in oth)) others.delete(id);
    }

    // ===== Chowańce (obiekty Pet gry, element div.pet) =====
    // Gra przesuwa je skokami po 1/4 kratki (8 px) co tik i przerzuca o 2 kratki,
    // gdy zostaną w tyle. My: płynny tor do docelowej kratki (pet.x, pet.y)
    // w stałym tempie marszu, pozycja na ekranie liczona wzorem gry.
    const pets = new Map();   // Pet -> { tr, x, y, c }

    function petPx(pt, x, y) {
        const fw = Number(pt.fw) || 32, fh = Number(pt.fh) || 48;
        let u = 0;
        try {
            const w = window.map && window.map.water;
            if (w) u = Number(w[Math.round(x) + Math.round(y) * 256]) || 0;
        } catch (e) { /* cicho */ }
        return [x * CFG.TILE + 16 - (fw >> 1), y * CFG.TILE + 32 - fh + (u / 4 > 8 ? 0 : u)];
    }

    function petList() {
        const list = [];
        const add = (pt) => {
            if (pt && pt.domElement && pt.domElement[0] && typeof pt.x === 'number' && typeof pt.y === 'number') list.push(pt);
        };
        const oth = (window.g && window.g.other) || {};
        for (const id in oth) if (oth[id]) add(oth[id].pet);
        if (window.hero) add(window.hero.pet);
        if (window.g) add(window.g.pet);
        return list;
    }

    function petsFrame(t) {
        const list = petList();
        const seen = new Set();
        for (const pt of list) {
            seen.add(pt);
            const el = pt.domElement[0];
            let s = pets.get(pt);
            const tg = petPx(pt, pt.x, pt.y);
            if (!s) {
                // start z miejsca, w którym gra właśnie go narysowała (bez skoku)
                const l = parseFloat(el.style.left), tp = parseFloat(el.style.top);
                s = { tr: track(isNaN(l) ? tg[0] : l, isNaN(tp) ? tg[1] : tp), x: null, y: null, last: 0, gap: CFG.STEP_MS, c: {} };
                pets.set(pt, s);
            }
            if (pt.x !== s.x || pt.y !== s.y) {
                s.x = pt.x; s.y = pt.y;
                follow(s, t, tg[0], tg[1]);
            }
            const p = pos(s.tr, t);
            setXY(el, p[0], p[1], s.c);
        }
        for (const pt of pets.keys()) if (!seen.has(pt)) pets.delete(pt);
    }

    // ===== Teleport: łagodne rozjaśnienie =====
    function fade() {
        if (!CFG.FADE_MS || !cam.base || typeof cam.base.animate !== 'function') return;
        try {
            cam.base.animate([{ opacity: 0.2 }, { opacity: 1 }],
                { duration: CFG.FADE_MS, easing: 'ease-out' });
        } catch (e) { /* cicho */ }
    }

    // ===== Pętla =====
    function frame() {
        try {
            const base = document.getElementById('base');
            if (base) {
                hookBase(base);
                if (enabled) {
                    const t = now();
                    // najpierw odczyty
                    refreshLimits(t);
                    heroUpdate(t);
                    const hp = pos(hero.tr, t);
                    const c = camFor(hp[0], hp[1]);
                    // potem zapisy
                    camApply(c[0], c[1]);
                    const h = heroEl();
                    if (h) {
                        setXY(h, hp[0], hp[1], hero.c);
                    }
                    othersFrame(t);
                    petsFrame(t);
                }
            }
        } catch (e) { /* cicho – bez konsoli */ }
        window.requestAnimationFrame(frame);
    }

    function isSI() {
        return !!document.querySelector('body #centerbox') &&
               !document.querySelector('.game-layer canvas#GAME_CANVAS');
    }
    function ready() {
        return typeof window.hero === 'object' && window.hero !== null &&
               typeof window.hero.x === 'number' && typeof window.hero.y === 'number' &&
               !!document.querySelector('#centerbox #base');
    }
    function wait(n) {
        if (isSI() && ready()) {
            const st = document.createElement('style');
            st.id = 'fluid-si-ng';
            st.textContent = FSI_CSS;
            document.head.appendChild(st);
            window.requestAnimationFrame(frame);
            return;
        }
        if (n > 600) return;
        setTimeout(() => wait(n + 1), 500);
    }

    if (window.top !== window.self) return;
    wait(0);
})();