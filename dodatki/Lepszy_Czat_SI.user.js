// ==UserScript==
// @name         Lepszy czat (SI)
// @author       Haju
// @version      1.0.1
// @description  Własne kolory kanałów czatu, mniejsze karty, ukrywanie kart i wybór, co widać na czacie ogólnym. Ustawienia: ⚙ przy kartach czatu.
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

    const KEY = 'lepszy_czat_v1';
    const W = window;

    const DEFAULTS = {
        colors: {
            global: '#e2a7a7', local: '#ffffdd', trade: '#49cfe4', clan: '#ffa500', group: '#b554ff',
            privIncoming: '#ccff00', privOutgoing: '#ffcc00',
            global_nick: '#ffdbdb', local_nick: '#e7d798', trade_nick: '#9ef2ff', clan_nick: '#ffa500', group_nick: '#b554ff'
        },
        look: { smallTabs: true, hideSystemTab: true, hideLocalTab: false, hideGlobalTab: false },
        general: { local: true, global: false, trade: false, group: true, clan: true, system: true, private: true }
    };

    const COLOR_LABELS = [
        ['global', 'Globalny'], ['local', 'Lokalny'], ['trade', 'Handlowy'], ['group', 'Grupowy'], ['clan', 'Klanowy'],
        ['privIncoming', 'Prywatny – odebrane'], ['privOutgoing', 'Prywatny – wysłane'],
        ['global_nick', 'Globalny – nick'], ['local_nick', 'Lokalny – nick'], ['trade_nick', 'Handlowy – nick'],
        ['group_nick', 'Grupowy – nick'], ['clan_nick', 'Klanowy – nick']
    ];
    const LOOK_LABELS = [
        ['smallTabs', 'Mniejsze karty czatu (same napisy)'], ['hideSystemTab', 'Ukryj kartę Systemowy'],
        ['hideGlobalTab', 'Ukryj kartę Globalny'], ['hideLocalTab', 'Ukryj kartę Lokalny']
    ];
    const GENERAL_LABELS = [
        ['local', 'Wiadomości z lokalnego'], ['global', 'Wiadomości z globalnego'], ['trade', 'Wiadomości z handlowego'],
        ['group', 'Wiadomości z grupowego'], ['clan', 'Wiadomości z klanowego'], ['system', 'Wiadomości systemowe'],
        ['private', 'Wiadomości prywatne']
    ];

    // ---------- ustawienia ----------
    const clone = o => JSON.parse(JSON.stringify(o));
    function merge(base, add) {
        Object.keys(base).forEach(g => { if (add && add[g]) Object.assign(base[g], add[g]); });
        return base;
    }
    function load() {
        const s = clone(DEFAULTS);
        try {
            const saved = localStorage.getItem(KEY);
            if (saved) return merge(s, JSON.parse(saved));
        } catch (e) { /* nic */ }
        return s;
    }
    const cfg = load();
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { /* nic */ } };

    // ---------- style czatu ----------
    const TAB_NAMES = { GENERAL: 'Ogólny', GLOBAL: 'Global', LOCAL: 'Local', TRADE: 'Handel', GROUP: 'Grupa', CLAN: 'Klan', PRIVATE: 'Priv', SYSTEM: 'System' };
    let styleEl = null;
    function applyStyle() {
        const out = [];
        // kolory kanałów i nicków (muszą wygrać ze stylem wpisanym przez grę)
        COLOR_LABELS.forEach(([key]) => {
            const [chan, part] = key.split('_');
            let sel = '.chat-' + chan.toUpperCase() + '-message';
            if (key === 'privIncoming') sel = '.chat-PRIVATE-message[style*="color: rgb(204, 255, 0)"]';
            if (key === 'privOutgoing') sel = '.chat-PRIVATE-message[style*="color: rgb(255, 204, 0)"]';
            if (part === 'nick') sel += ' .author-section';
            out.push(sel + '{color:' + cfg.colors[key] + '!important}');
        });
        out.push('#chattabs .chat-channel-card.active{background:rgba(0,0,0,.5)!important}');

        let tabsH = 64;
        [['hideSystemTab', 'SYSTEM'], ['hideGlobalTab', 'GLOBAL'], ['hideLocalTab', 'LOCAL']].forEach(([opt, ch]) => {
            if (cfg.look[opt]) { tabsH = 40; out.push('.chat-channel-card.' + ch + '-channel{display:none!important}'); }
        });
        // „body > #chat” – zmiany tylko dla dużego czatu (mały czat jest w #centerbox)
        if (cfg.look.smallTabs) {
            tabsH = 16;
            out.push('body > #chat .chat-channel-card-icon{display:none!important}');
            out.push('body > #chat #chattabs{display:flex!important;background-color:rgba(0,0,0,.2)!important;background-image:none!important;padding-left:0!important;margin:5px 0 0 5px!important}');
            out.push('body > #chat #chattabs .chat-channel-card{width:auto!important;flex-grow:1;cursor:pointer;padding:0!important;margin:0!important}');
            out.push('body > #chat .chat-channel-card.active::before{color:gold}');
            Object.keys(TAB_NAMES).forEach(ch => out.push('body > #chat .chat-channel-card.' + ch + '-channel::before{font-size:12px;content:"' + TAB_NAMES[ch] + '"}'));
        }
        out.push('body > #chat #chattabs{height:' + tabsH + 'px!important}');
        if (tabsH !== 64) {
            if (!cfg.look.smallTabs) out.push('body > #chat #chattabs{border-bottom:1px solid rgba(0,0,0,.5)}');
            out.push('body > #chat #chattxt{height:' + (460 + 64 - tabsH - 2) + 'px!important}');
        }
        // czat ogólny: ukrywanie wybranych rodzajów wiadomości
        GENERAL_LABELS.forEach(([t]) => {
            if (!cfg.general[t]) out.push('.GENERAL-message-wrapper .chat-' + t.toUpperCase() + '-message{display:none}');
        });
        out.push('#chatTxtContainer:not(:last-child){display:none}'); // poprawka podwójnego okna czatu
        styleEl.textContent = out.join('\n');
    }

    // ---------- okno ustawień ----------
    let win = null, tab = 'colors';
    function uiCss() {
        const st = document.createElement('style');
        st.textContent = `
#lc-win{position:fixed;z-index:9000;width:440px;max-width:calc(100vw - 20px);display:none;flex-direction:column;
 background:linear-gradient(160deg,#0f1a12 0%,#0b120d 60%,#0a0f0b 100%);border:1px solid #2f7a3e;border-radius:10px;color:#d9f2dc;
 font:13px/1.35 "Segoe UI",Tahoma,Arial,sans-serif;box-shadow:0 0 0 1px rgba(0,0,0,.6),0 10px 40px rgba(0,0,0,.7),0 0 24px rgba(40,200,90,.18)}
#lc-win *{box-sizing:border-box}
#lc-win .lc-head{display:flex;align-items:center;padding:8px 10px;border-bottom:1px solid #24452c;cursor:move;user-select:none;
 background:linear-gradient(90deg,rgba(40,170,80,.18),rgba(40,170,80,0))}
#lc-win .lc-head b{flex:1;color:#9dff9f}
#lc-win .lc-x{cursor:pointer;color:#7fbf8a;font-size:16px;padding:0 4px}
#lc-win .lc-x:hover{color:#fff}
#lc-win .lc-main{display:flex;min-height:300px}
#lc-win .lc-nav{width:120px;padding:8px;border-right:1px solid #24452c;display:flex;flex-direction:column;gap:4px}
#lc-win .lc-nav button{all:unset;cursor:pointer;padding:6px 9px;border-radius:6px;color:#a9cfae}
#lc-win .lc-nav button:hover{background:rgba(60,200,100,.08);color:#e3ffe5}
#lc-win .lc-nav button.on{background:rgba(60,200,100,.16);color:#b9ffb5;box-shadow:inset 2px 0 0 #43d465}
#lc-win .lc-body{flex:1;padding:8px;max-height:60vh;overflow:auto;display:flex;flex-direction:column;gap:5px}
#lc-win .lc-row{display:flex;align-items:center;gap:10px;padding:6px 9px;border:1px solid #23402a;border-radius:7px;background:rgba(20,40,25,.55)}
#lc-win .lc-row > span:last-child{flex:1}
#lc-win .lc-row.lc-sw{cursor:pointer;user-select:none}
#lc-win .lc-row.lc-sw.on{border-color:#43d465;background:rgba(30,80,42,.45)}
#lc-win input[type=color]{width:42px;height:24px;padding:0;border:1px solid #2a5a35;border-radius:5px;background:#07100a;cursor:pointer}
#lc-win .lc-tgl{flex:none!important;width:30px;height:16px;border-radius:8px;background:#2a3a2d;position:relative;transition:background .15s}
#lc-win .lc-tgl::after{content:"";position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:#8aa18e;transition:left .15s,background .15s}
#lc-win .lc-sw.on .lc-tgl{background:#1f8f3c}
#lc-win .lc-sw.on .lc-tgl::after{left:16px;background:#d8ffd0}
#lc-win .lc-foot{display:flex;justify-content:flex-end;gap:6px;padding:8px 10px;border-top:1px solid #24452c}
#lc-win button.lc-btn{cursor:pointer;padding:5px 12px;border-radius:6px;border:1px solid #2f7a3e;background:#143a1e;color:#d9f2dc;font:12px "Segoe UI",Tahoma,Arial,sans-serif}
#lc-win button.lc-btn:hover{background:#1c5129}
#lc-gear{position:absolute;top:-10px;left:-10px;font-size:22px;line-height:1;cursor:pointer;color:#7dff8f;text-shadow:0 0 5px rgba(60,255,110,.7);z-index:5}
#lc-gear:hover{color:#d8ffd0}
`;
        document.head.appendChild(st);
    }
    function render() {
        win.querySelectorAll('.lc-nav button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
        const body = win.querySelector('.lc-body');
        body.innerHTML = '';
        if (tab === 'colors') {
            COLOR_LABELS.forEach(([k, l]) => {
                const r = document.createElement('label');
                r.className = 'lc-row';
                r.innerHTML = '<span>' + l + '</span><input type="color">';
                const inp = r.querySelector('input');
                inp.value = cfg.colors[k];
                inp.addEventListener('input', () => { cfg.colors[k] = inp.value; save(); applyStyle(); });
                body.appendChild(r);
            });
            return;
        }
        const [group, list] = tab === 'look' ? ['look', LOOK_LABELS] : ['general', GENERAL_LABELS];
        list.forEach(([k, l]) => {
            const r = document.createElement('div');
            r.className = 'lc-row lc-sw' + (cfg[group][k] ? ' on' : '');
            r.innerHTML = '<span class="lc-tgl"></span><span>' + l + '</span>';
            r.addEventListener('click', () => {
                cfg[group][k] = !cfg[group][k];
                r.classList.toggle('on', cfg[group][k]);
                save(); applyStyle();
            });
            body.appendChild(r);
        });
    }
    function lock(on) {
        try { if (W.g && W.g.lock) W.g.lock[on ? 'add' : 'remove']('lepszy_czat'); } catch (e) { /* nic */ }
    }
    function show(open) {
        if (!win) build();
        win.style.display = open ? 'flex' : 'none';
        lock(open);
        if (open) {
            render();
            const w = win.offsetWidth || 440, h = win.offsetHeight || 380;
            if (!win.dataset.moved) { win.style.left = Math.max(0, (innerWidth - w) / 2) + 'px'; win.style.top = Math.max(0, (innerHeight - h) / 2) + 'px'; }
        }
    }
    const toggle = () => show(!win || win.style.display !== 'flex');
    function build() {
        win = document.createElement('div');
        win.id = 'lc-win';
        win.innerHTML =
            '<div class="lc-head"><b>Czat – ustawienia</b><span class="lc-x" title="Zamknij">✕</span></div>' +
            '<div class="lc-main"><div class="lc-nav"><button data-t="colors">Kolory</button><button data-t="look">Wygląd</button><button data-t="general">Czat ogólny</button></div>' +
            '<div class="lc-body"></div></div>' +
            '<div class="lc-foot"><button class="lc-btn lc-reset">Przywróć domyślne</button><button class="lc-btn lc-close">Zamknij</button></div>';
        document.body.appendChild(win);
        win.addEventListener('mousedown', e => e.stopPropagation());
        win.querySelectorAll('.lc-nav button').forEach(b => b.addEventListener('click', () => { tab = b.dataset.t; render(); }));
        win.querySelector('.lc-x').addEventListener('click', () => show(false));
        win.querySelector('.lc-close').addEventListener('click', () => show(false));
        win.querySelector('.lc-reset').addEventListener('click', () => {
            const d = clone(DEFAULTS);
            Object.keys(d).forEach(g => { cfg[g] = d[g]; });
            save(); applyStyle(); render();
        });
        document.addEventListener('keydown', e => { if (e.key === 'Escape' && win.style.display === 'flex') show(false); }, true);
        const head = win.querySelector('.lc-head');
        let drag = false, sx = 0, sy = 0, ox = 0, oy = 0;
        head.addEventListener('mousedown', e => {
            if (e.target.classList.contains('lc-x')) return;
            drag = true; sx = e.clientX; sy = e.clientY; ox = win.offsetLeft; oy = win.offsetTop; e.preventDefault();
        });
        document.addEventListener('mousemove', e => {
            if (!drag) return;
            win.style.left = (ox + e.clientX - sx) + 'px'; win.style.top = (oy + e.clientY - sy) + 'px';
            win.dataset.moved = '1';
        });
        document.addEventListener('mouseup', () => { drag = false; });
    }

    function start() {
        styleEl = document.createElement('style');
        styleEl.id = 'lepszy-czat';
        document.head.appendChild(styleEl);
        applyStyle();
        uiCss();
        const tabs = document.getElementById('chattabs');
        if (tabs && !document.getElementById('lc-gear')) {
            const gear = document.createElement('div');
            gear.id = 'lc-gear';
            gear.textContent = '⚙';
            gear.setAttribute('tip', 'Ustawienia czatu');
            gear.addEventListener('click', toggle);
            tabs.appendChild(gear);
        }
    }

    const timer = setInterval(() => {
        if (!document.head || !document.getElementById('chattabs')) return;
        clearInterval(timer);
        start();
    }, 500);

    W.LepszyCzat = { open: () => show(true), getCfg: () => cfg };
})();
