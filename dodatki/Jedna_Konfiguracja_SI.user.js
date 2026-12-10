// ==UserScript==
// @name         Jedna konfiguracja (SI)
// @author       Haju
// @version      1.2.0
// @description  Zapamiętuje ustawienia gry i przenosi je na każdą postać w tej przeglądarce.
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

    const KEY = 'jedna_konfiguracja_v1';
    // Numery ustawień gry, które przenosimy.
    const IDS = [1, 6, 3, 5, 21, 2, 14, 9, 15, 18, 8, 7, 16, 11, 23, 24, 17, 26, 19, 13, 12, 4, 25, 27];
    const WATCH_MS = 2000;    // co ile sprawdzać zmiany ustawień
    const SEND_GAP_MS = 300;  // odstęp między zapytaniami do serwera
    const GRACE_MS = 6000;    // po "Zastosuj" przez tyle czasu nie nadpisujemy zapisu

    // ---------- zapis ----------
    function load() {
        try {
            const d = JSON.parse(localStorage.getItem(KEY) || '{}');
            return {
                active: d.active !== false,
                options: d.options || {},
                btn: d.btn || { x: 10, y: 200 }
            };
        } catch (e) {
            return { active: true, options: {}, btn: { x: 10, y: 200 } };
        }
    }
    function save() {
        try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* nic */ }
    }
    const state = load();

    // ---------- gra ----------
    function getSetting(id) {
        try { return window.g.settingsStorage.getValue(id); } catch (e) { return undefined; }
    }
    function readAll() {
        return IDS.reduce((o, id) => { o[id] = getSetting(id); return o; }, {});
    }
    function same(a, b) {
        return Number(a) === Number(b);
    }
    function msg(t) {
        try { if (typeof window.message === 'function') { window.message(t); return; } } catch (e) { /* nic */ }
    }

    let lastSeen = {};
    let graceUntil = 0;

    function snapshot(showMsg) {
        state.options = readAll();
        lastSeen = Object.assign({}, state.options);
        save();
        if (showMsg) msg('Zapisano ustawienia');
    }

    function apply(showMsg) {
        const saved = state.options || {};
        const todo = IDS.filter(id => id in saved && saved[id] !== undefined && !same(saved[id], getSetting(id)));
        graceUntil = Date.now() + GRACE_MS + todo.length * SEND_GAP_MS;
        todo.forEach((id, i) => {
            setTimeout(() => {
                try { window._g('settings&action=update&id=' + id + '&v=' + Number(saved[id])); } catch (e) { /* nic */ }
            }, i * SEND_GAP_MS);
        });
        if (showMsg) msg(todo.length ? 'Zastosowano ustawienia (' + todo.length + ')' : 'Ustawienia są już takie same');
    }

    // Gdy gracz sam zmieni coś w ustawieniach gry, zapis aktualizuje się automatycznie.
    function watch() {
        if (!state.active || Date.now() < graceUntil) {
            lastSeen = readAll();
            return;
        }
        const now = readAll();
        const changed = IDS.some(id => now[id] !== undefined && !same(now[id], lastSeen[id]));
        if (changed) snapshot(false);
        lastSeen = now;
    }

    // ---------- okienko ----------
    function css() {
        const st = document.createElement('style');
        st.textContent = `
#jk-btn{position:fixed;z-index:600;width:26px;height:26px;border-radius:50%;background:#2c2820;border:1px solid #6b5a3a;
 color:#e6dcc8;font:bold 11px Arial;display:flex;align-items:center;justify-content:center;cursor:pointer;user-select:none;
 box-shadow:0 2px 6px rgba(0,0,0,.5)}
#jk-btn.off{opacity:.5}
#jk-panel{position:fixed;z-index:601;width:190px;background:#1d1b18;border:1px solid #6b5a3a;border-radius:4px;color:#e6dcc8;
 font:12px Arial;padding:8px;box-shadow:0 3px 10px rgba(0,0,0,.6);display:none}
#jk-panel b{display:block;text-align:center;margin-bottom:6px}
#jk-panel label{display:flex;gap:6px;align-items:center;margin-bottom:6px;cursor:pointer}
#jk-panel button{width:100%;margin-top:4px;padding:3px;background:#3a3326;color:#e6dcc8;border:1px solid #6b5a3a;border-radius:3px;cursor:pointer}
#jk-panel button:hover{background:#4b412f}
#jk-panel small{display:block;margin-top:6px;color:#a89c84;line-height:1.3}
`;
        document.head.appendChild(st);
    }

    function ui() {
        css();
        const btn = document.createElement('div');
        btn.id = 'jk-btn';
        btn.textContent = 'JK';
        btn.title = 'Jedna konfiguracja – kliknij, aby otworzyć ustawienia (przeciągnij, aby przesunąć)';
        btn.style.left = state.btn.x + 'px';
        btn.style.top = state.btn.y + 'px';

        const panel = document.createElement('div');
        panel.id = 'jk-panel';
        panel.innerHTML =
            '<b>Jedna konfiguracja</b>' +
            '<label><input type="checkbox" id="jk-active"> Aktywny</label>' +
            '<button id="jk-save">Zapisz ustawienia</button>' +
            '<button id="jk-apply">Zastosuj ustawienia</button>' +
            '<small>Gdy aktywny: po wejściu na postać ustawienia są nakładane z zapisu, a każda Twoja zmiana w grze trafia do zapisu.</small>';

        document.body.appendChild(btn);
        document.body.appendChild(panel);

        const chk = panel.querySelector('#jk-active');
        const refresh = () => {
            chk.checked = state.active;
            btn.classList.toggle('off', !state.active);
        };
        refresh();

        chk.addEventListener('change', () => {
            state.active = chk.checked;
            save();
            refresh();
            if (state.active) lastSeen = readAll();
        });
        panel.querySelector('#jk-save').addEventListener('click', () => snapshot(true));
        panel.querySelector('#jk-apply').addEventListener('click', () => apply(true));

        // dostęp dla menedżera dodatków
        window.JednaKonfiguracja = {
            isActive: () => state.active,
            setActive(v) {
                state.active = !!v;
                save();
                refresh();
                if (state.active) lastSeen = readAll();
            },
            save: () => snapshot(true),
            apply: () => apply(true),
            savedCount: () => Object.keys(state.options || {}).length
        };

        // przeciąganie przycisku; krótki klik = pokaż/ukryj panel
        let drag = false, moved = false, sx = 0, sy = 0, ox = 0, oy = 0;
        btn.addEventListener('mousedown', e => {
            drag = true; moved = false;
            sx = e.clientX; sy = e.clientY; ox = btn.offsetLeft; oy = btn.offsetTop;
            e.preventDefault();
        });
        document.addEventListener('mousemove', e => {
            if (!drag) return;
            const dx = e.clientX - sx, dy = e.clientY - sy;
            if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
            btn.style.left = (ox + dx) + 'px';
            btn.style.top = (oy + dy) + 'px';
        });
        document.addEventListener('mouseup', () => {
            if (!drag) return;
            drag = false;
            if (moved) {
                state.btn = { x: btn.offsetLeft, y: btn.offsetTop };
                save();
            } else if (window.HMenedzer && typeof window.HMenedzer.openAddon === 'function') {
                // w menedżerze dodatków: przycisk otwiera ustawienia Jednej konfiguracji
                window.HMenedzer.openAddon('jedna_konfiguracja');
            } else {
                // samodzielny dodatek (bez menedżera): małe okienko
                const show = panel.style.display !== 'block';
                panel.style.display = show ? 'block' : 'none';
                panel.style.left = (btn.offsetLeft + 32) + 'px';
                panel.style.top = btn.offsetTop + 'px';
            }
        });
    }

    // ---------- start ----------
    const timer = setInterval(() => {
        const g = window.g;
        if (!(g && g.init > 4 && g.settingsStorage && typeof window._g === 'function')) return;
        if (getSetting(IDS[0]) === undefined) return;
        clearInterval(timer);

        ui();
        if (!Object.keys(state.options).length) {
            snapshot(false);          // pierwszy raz: zapisz obecne ustawienia
        } else if (state.active) {
            apply(false);             // kolejne razy: nałóż zapis na tę postać
        }
        lastSeen = readAll();
        setInterval(watch, WATCH_MS);
    }, 500);
})();
