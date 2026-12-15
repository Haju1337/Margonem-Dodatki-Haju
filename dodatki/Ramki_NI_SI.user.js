// ==UserScript==
// @name         Ramki NI na SI
// @author       Haju
// @version      1.3.0
// @description  Ramki przedmiotów, nakładki ulepszeń i dymki przedmiotów w stylu NI na starym interfejsie (SI). Styl ramek i nakładek do wyboru w menedżerze dodatków.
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

    // ---------- ustawienia (jak w ustawieniach ramek na NI) ----------
    // frame: styl ramki 0..6 (wiersz obrazka ramek), frameUrl: własny obrazek ramek (pusty = obrazek gry)
    // overlay: nakładka 0 = brak, 1..6 = nakładki gry, overlayUrl: własny obrazek nakładek
    // bags: ramki i nakładki także na przedmiotach w torbach/ekwipunku (false = tylko w dymku)
    const CFG_KEY = 'sxni_cfg';
    // oldFrame: wybrana „stara ramka” SI (adres obrazka 192×32 z listy niżej; pusty = ramki NI)
    const DEF = { frame: 0, frameUrl: '', oldFrame: '', overlay: 0, overlayUrl: '', bags: true };
    const cfg = (() => { try { return Object.assign({}, DEF, JSON.parse(localStorage.getItem(CFG_KEY) || '{}')); } catch (e) { return Object.assign({}, DEF); } })();
    function saveCfg() { try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) { /* nic */ } }

    const BASE = location.protocol + '//' + location.host + '/img/gui/item_frames/';
    const FRAMES_URL = BASE + 'frames/item_frames.png';
    const FRAMES_KEY = 'sxni_frames_png';
    const OVERLAY_KEY = n => 'sxni_overlay_' + n + '_png';
    const OVERLAY_COUNT = 6;
    let framesSrc = (() => { try { return localStorage.getItem(FRAMES_KEY) || FRAMES_URL; } catch (e) { return FRAMES_URL; } })();
    const overlaySrcs = {};
    for (let n = 1; n <= OVERLAY_COUNT; n++) {
        try { overlaySrcs[n] = localStorage.getItem(OVERLAY_KEY(n)) || BASE + 'overlays/' + n + '.png'; } catch (e) { overlaySrcs[n] = BASE + 'overlays/' + n + '.png'; }
    }
    const safeUrl = u => /^(https?:|data:image\/)/i.test(String(u || '').trim()) ? String(u).trim().replace(/["\\\n\r]/g, '') : '';
    // ---------- stare ramki SI (społeczność Margonem) ----------
    // Obrazki 192×32 (6 rzadkości obok siebie) – wczytywane z oryginalnych adresów, z podpisem autora.
    // 'GAME' = oryginalne ramki gry SI.
    const OLD_FRAMES = [
        ["Margonem","GAME"],["Smutna Aśka","4R6ZuKB.png"],["Smutna Aśka","6tcPYY0.png"],["Smutna Aśka","0e8m8aI.png"],
        ["Von Marcus","otVDR9W.gif"],["Von Marcus","CPEz2Ir.gif"],["Nomirek","Y4ntAM2.png"],["Beer","CoxXApB.png"],
        ["Beer","oYD4PUw.png"],["Pogromca Choinek","7qh5fj2.png"],["Fooksharay","7YuAH1J.png"],["Vanir Midvinter","kucdFvR.gif"],
        ["Imrandil","IbMkPog.png"],["Imrandil","Sm1iYLA.png"],["Jakubusiowy","mD2zjnI.png"],["Jakubusiowy","67cnQaB.png"],
        ["Jakubusiowy","aWtfmUx.png"],["Jakubusiowy","GKomnmz.png"],["Jakubusiowy","P6kvWkI.png"],
        ["Shinnoss Vexani","tjBVjJu.png"],["Shinnoss Vexani","Sv3ITne.png"],["Rariry","fMywuGG.png"],["Beer","hgzZ27f.png"],
        ["Fuuroki","xoR1tNA.gif"],["Temes","r078QaB.png"],["Parys","bPxitWd.png"],["Parys","gYILjup.png"],
        ["Ridens Moriar","ZM9e1wy.png"],["Ridens Moriar","p9hJ6WE.png"],["Ridens Moriar","JNuRYbK.png"],
        ["Fuuroki","HeMShRd.png"],["Fuuroki","oYrQral.png"],["Fuuroki","TrlUkaX.png"],["Fuuroki","l2tSePO.png"],
        ["Fuuroki","XeMqZrD.png"],["Fuuroki","J8b8pfw.png"],["Fuuroki","ffQVhop.png"],["Fuuroki","FSxbcP8.png"],
        ["Fuuroki","7aKnkYo.png"],["Fuuroki","76oumQ4.png"],["Fuuroki","iOeUqiR.png"],["Fuuroki","z8kzlVg.png"],
        ["Volves","1xlKvUX.png"],["Parys","uAfjag0.png"],["Parys","fZH1tho.png"],["Parys","uIjut4d.png"],
        ["Fuuroki","XL88YfM.png"],["Fuuroki","heM00Eh.png"],["Fuuroki","NNIIjXv.png"],["Fuuroki","RrMBg0V.png"],
        ["Fuuroki","WJd43IK.png"],["Fuuroki","mSxviHM.png"],["Fuuroki","fAOB5fs.png"],["Finezis","YMvBlzQ.gif"],
        ["Fuuroki","u2MSiHq.png"],["Fuuroki","LUM40uA.png"],["Fuuroki","23NFp6k.png"],["Fuuroki","nOowxMT.png"],
        ["Irrabi","tWy2opx.png"],["Huczu","RAiQhZr.png"],["Huczu","J2ej4jY.png"],["Fuuroki","wQAq2Nt.png"],
        ["Fuuroki","VJa7hjB.png"],["Fuuroki","yFlWyQQ.png"],["Jakubusiowy","x81hocQ.png"],["Fuuroki","eOL7ZZT.png"],
        ["Aldill","Q9oDw89.png"],["Fuuroki","O3ZbzC3.png"],["Fuuroki","tAEP0OD.png"],["Fuuroki","T1aqUAK.png"],
        ["Fuuroki","fymjNEa.png"],["Fuuroki","wCF8wCw.png"],["Fuuroki","BNh6pHu.png"],["Fuuroki","1csNJja.png"],
        ["Fuuroki","GL2DUyo.png"],["Fuuroki","g4rHXji.png"],["Fuuroki","1dea4Ez.png"],["Fuuroki","aV5suDt.gif"],
        ["Fuuroki","fuaEwov.png"],["Fuuroki","0ZTMlDy.gif"],["Fuuroki","M9ggjhv.png"],["Fuuroki","DoLPehC.png"],
        ["Fuuroki","7vk11ar.png"],["Fuuroki","nlSsKRo.png"],["Ksiądzz","bv6mJCU.png"],["Ksiądzz","842N4l9.png"],
        ["Fuuroki","Q35r2qa.png"],["Fuuroki","MuZ4XKd.png"],["Fuuroki","J54REN7.png"],["Fuuroki","v7Y7e5c.png"],
        ["Fuuroki","E60B6bK.png"],["Fuuroki","bsadH4I.png"],["Fuuroki","icaEFlv.png"],["Fuuroki","JYMNwoG.png"],
        ["Jakubusiowy","EznhREM.png"],["Jakubusiowy","j0NnvXb.png"],["Jakubusiowy","5lobNkL.png"],["South Blunt","7ljIUAR.png"],
        ["South Blunt","aMJhTjS.png"],["South Blunt","hMDIeUe.png"],["Masusder","5rm9ZPi.png"],["Masusder","PvKcRyu.png"],
        ["Masusder","t26rdw0.png"],["Votar","0Gy8yRo.png"],["Votar","AzpAv4h.png"],["maco","qXQYCFU.png"],["maco","mBMJTam.png"],
        ["maco","NoJugCL.png"],["maco","WKdzBZN.png"],["maco","pJDcdBi.png"],["Don Duufer","9f9TjSH.png"],
        ["Don Duufer","OJrzZDR.png"],["jadę podziągię","wcopVcx.png"],["Gellur","K48mHu4.png"],["jadę podziągię","tTZ7Cvb.png"],
        ["jadę podziągię","4yJtEB1.png"],["z Plastiku","sXZPgkG.png"],["Fuuroki","83w5pr3.png"],["Fuuroki","ecYsklK.png"],
        ["Fuuroki","kwpIhj0.png"],["Fuuroki","P1vw7Bi.png"],["Fuuroki","sSRQX6Q.png"],["Fuuroki","6WYfMFj.png"],
        ["Fuuroki","AiNBlzE.png"],["Fuuroki","iSxj29b.png"],["Fuuroki","EMXm0QB.png"],["Fuuroki","psfRa7b.png"],
        ["Fuuroki","LDTT4ir.png"],["Fuuroki","6GktqjA.png"],["Fuuroki","6QpNUd5.gif"],["Fuuroki","vlxLXow.gif"],
        ["Volves","uZEOu9q.png"],["Blue Phoenix","gHsONOq.png"],["Blue Phoenix","sP6feZT.png"],["Masusder","th1gd8W.png"],
        ["Fuur","uBBydCa.png"],["Czitanka","nhscI9g.png"],["Anunnak","GnAp9mQ.png"],["Masusder","e0jIqQG.png"],
        ["Altan","hr84WJG.png"],["Ominus V","lmOWQAZ.png"],["Altan","wOCX8QV.png"],["Fuuroki","kvrdnVq.png"],
        ["Fuuroki","k2GfT6O.png"],["Fuuroki","tebJZ6J.png"],["Fuuroki","elSkRlX.png"],["Fuuroki","BZv6bs0.png"],
        ["Fuuroki","MHU0PjB.png"],["Morsii","d10b8e5.png"],["Korabi","7rk7GrG.png"],["Masusder","RKwWFo8.png"],
        ["Ridens Moriar","bqQtkdp.gif"],["Ridens Moriar","whKgfXc.png"],["Ridens Moriar","gx45X4H.png"],
        ["Ridens Moriar","JCYhbMl.png"],["Alexxi","Wp3ipGR.png"],["Cache","QPITM3U.png"],["Cache","9me44Tv.png"],
        ["Altan","amy7KOb.png"],["Hushovt","L3Di7W7.png"],["Rariry","zAo3bgu.gif"],["szalony czosnek","ZOpI1TD.jpg"],
        ["Jakubusiowy","Vti8GAE.png"],["Zaiwer","rP6N8we.png"],["Zaiwer","jodAyo1.png"],["Alteon","bwAcxJw.jpg"],
        ["Aesalion","k0DnbmJ.png"],["Aesalion","rGqAWt3.png"],["Aesalion","5KcZsCI.png"],["zabijakq","UmjW6jx.png"],
        ["zabijakq","LpGKI7L.png"],["zabijakq","gUTsrIc.png"],["zabijakq","Z5kTn1j.png"],["Ridens Moriar","nsrHO4l.png"],
        ["Ridens Moriar","AsLxWzk.png"],["zabijakq","6mRayez.png"],["zabijakq","f4dlpwD.png"],["zabijakq","15zrY8v.png"],
        ["zabijakq","vDCD0nY.png"],["Ridens Moriar","Y526NWm.png"],["Ridens Moriar","OTnJOXo.png"],
        ["Ridens Moriar","DSUppoE.png"],["Van Gotes","skYMAf5.png"],["Masusder","WdArOtb.png"],["Makarov","naJRmHA.png"],
        ["Fuur","bEqTc1C.png"],["Fuur","QuTnYsq.png"],["Ridens Moriar","FNzE3ud.png"],["Danio","qGws8tF.png"],
        ["Zróżnicowany","kcTAciy.png"],["Mr Giguś","wyZZnNU.png"],["Mr Giguś","A5TaTK8.png"],["Mr Giguś","u1nBe7P.png"],
        ["Mr Giguś","vILSHqz.png"],["Blusiek","kJ8GjT2.png"],["Blusiek","GWv1uMX.png"],["Blusiek","NLiTiyy.png"],
        ["Fuur","u8RfY8O.png"],["Esechion","Y6nSG6t.png"],["Mortus Zdr","WmJI7bN.png"],["Ridens Furious","qEeoON2.png"],
        ["Blusiek","W1m2M9t.png"],["Adverkade","sgS7FOZ.png"],["Lil Jon","6JZwJwS.png"],["Esechion","obTjiVb.png"],
        ["Olden","oUbOSzl.png"],["Precellek","yk3ixxX.png"],["Precellek","SbTDqAm.png"],["The Łysy","mKldU20.png"],
        ["South Blunt","HjnYfge.png"],["South Blunt","VFm4uVh.png"],["Creative puma","FDKktUW.png"],
        ["Naćpany Borsuk","HCl7Vao.gif"],["South Blunt","TgQCYwz.gif"],["Ridens Moriar","ljx5KBW.png"]
    ];
    const oldFrameUrl = id => id === 'GAME' ? location.protocol + '//' + location.host + '/img/it_borders.png' : 'https://i.imgur.com/' + id;
    const isOld = () => !safeUrl(cfg.frameUrl) && !!safeUrl(cfg.oldFrame);
    const frameImg = () => safeUrl(cfg.frameUrl) || safeUrl(cfg.oldFrame) || framesSrc;
    const overlayImg = () => safeUrl(cfg.overlayUrl) || (cfg.overlay > 0 ? overlaySrcs[cfg.overlay] : '');
    const rowY = () => isOld() ? 0 : -32 * Math.max(0, Math.min(6, cfg.frame | 0));
    const COL = { 't-norm': 0, 't-uniupg': 1, 't-her': 2, 't-upgraded': 3, 't-leg': 4, 't-art': 5 };
    // klasa rzadkości w treści tooltipa (.item-rarity) -> typ jak w NI
    const RARITY = {
        common: 't-norm', unique: 't-uniupg', heroic: 't-her', upgraded: 't-upgraded',
        legendary: 't-leg', artefact: 't-art', artifact: 't-art'
    };
    // klasy ramek w torbach SI (.itemHighlighter) -> kolumna obrazka
    const SI_COL = { t_norm: 0, t_uni: 1, t_her: 2, t_upg: 3, t_leg: 4, t_art: 5 };

    // Prefiks z wyższym priorytetem niż reguły #tip[data-type=t_item] (blokady wyglądu NI w SI)
    const P = '#tip.tip-wrapper.tip-wrapper[data-item-type][data-type]';

    function buildCss() {
        let css = '';
        // Tooltip przedmiotu: zdejmij styl SI (game.css + blokady z tipsParser.min.css)
        css += '#tip.tip-wrapper[data-item-type]{background:none;border:0;padding:0;color:#fff;' +
               'font-family:Arimo,Arial,sans-serif;font-size:16px;max-width:200px;min-width:0;line-height:14px;}\n';
        css += '#tip.tip-wrapper[data-item-type] #tip-o1,#tip.tip-wrapper[data-item-type] #tip-o2{display:none;}\n';
        css += '#tip.tip-wrapper[data-item-type] .content .item-head{margin-top:0;margin-bottom:0;min-height:0;}\n';
        css += '#tip.tip-wrapper[data-item-type] .content .item-head .item-name,' +
               '#tip.tip-wrapper[data-item-type] .content .item-head .item-type{text-align:left;}\n';
        css += '#tip.tip-wrapper[data-item-type] .content .s-9{min-width:0;}\n';
        // Ikona w nagłówku tooltipa
        // własna klasa sxni-hl: SI ma globalne .highlight (pomarańczowe tło, opacity 0.7)
        css += '#tip .sxni-icon .sxni-hl,#tip .sxni-icon img{position:absolute;left:0;top:0;width:32px;height:32px;pointer-events:none;}\n';
        const ROW_Y = rowY();
        const ov = overlayImg();
        css += '#tip .sxni-icon .sxni-hl{background-image:url("' + frameImg() + '");background-color:transparent;opacity:1;}\n';
        for (const t in COL) {
            css += '#tip .sxni-icon .sxni-hl.' + t + '{background-position:' + (-32 * COL[t]) + 'px ' + ROW_Y + 'px;}\n';
        }
        // Nakładka (poziom ulepszenia przedmiotu): kolumna = rzadkość, wiersz = poziom + 1
        if (ov) {
            const after = '{content:"";position:absolute;left:0;top:0;width:32px;height:32px;pointer-events:none;z-index:1;background-image:url("' + ov + '");background-repeat:no-repeat;}\n';
            css += '#tip .sxni-icon[data-sxup]::after' + after;
            if (cfg.bags) css += 'body .item[data-sxup]::after' + after;
            for (let c = 0; c < 6; c++) {
                css += '#tip .sxni-icon[data-sxr="' + c + '"]::after,body .item[data-sxr="' + c + '"]::after{background-position-x:' + (-32 * c) + 'px;}\n';
            }
            for (let l = 0; l <= 5; l++) {
                css += '#tip .sxni-icon[data-sxup="' + l + '"]::after,body .item[data-sxup="' + l + '"]::after{background-position-y:' + (-32 * (l + 1)) + 'px;}\n';
            }
        }
        // Ramki w torbach (zachowuje podświetlenie nowych/śledzonych przedmiotów: .new, .track)
        if (cfg.bags) {
            css += 'body .itemHighlighter[class]{background-image:url("' + frameImg() + '");opacity:1;}\n';
            for (const c in SI_COL) {
                css += 'body .itemHighlighter.' + c + '[class]{background-position:' + (-32 * SI_COL[c]) + 'px ' + ROW_Y + 'px;}\n';
            }
        }
        return css;
    }

    // Reguły NI z arkusza gry: każdy selektor zaczynający się od .tip-wrapper dostaje prefiks P
    function splitSel(sel) {
        const out = [];
        let depth = 0, cur = '';
        for (const ch of sel) {
            if (ch === '(' || ch === '[') depth++;
            else if (ch === ')' || ch === ']') depth--;
            if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
        }
        if (cur.trim()) out.push(cur.trim());
        return out;
    }

    function rewriteRules(rules) {
        let css = '';
        for (const r of rules) {
            if (r.selectorText !== undefined && r.style) {
                const sels = splitSel(r.selectorText)
                    .filter(x => x.indexOf('.tip-wrapper') === 0)
                    .map(x => P + x.slice('.tip-wrapper'.length));
                if (sels.length) css += sels.join(',') + '{' + r.style.cssText + '}\n';
            } else if (r.media && r.cssRules) {
                const inner = rewriteRules(r.cssRules);
                if (inner) css += '@media ' + r.media.mediaText + '{' + inner + '}\n';
            }
        }
        return css;
    }

    // Gotowe (przepisane) reguły NI trzymane w localStorage, żeby po przeładowaniu były od razu
    const CACHE_KEY = 'sxni_ni_tip_css';

    function readCache() {
        try { return localStorage.getItem(CACHE_KEY) || ''; } catch (e) { return ''; }
    }

    let niPart = readCache();

    function applyCss(styleEl) {
        // statyczne poprawki na początku (niższy priorytet), reguły NI po nich
        if (styleEl.isConnected) styleEl.textContent = buildCss() + niPart;
    }

    // Obrazek ramek NI: zapytanie bez ciasteczek -> serwer oddaje plik NI; zapis jako data URL
    function loadOverlay(n, styleEl) {
        const url = BASE + 'overlays/' + n + '.png';
        fetch(url, { credentials: 'omit', cache: 'no-cache' }).then(r => {
            if (!r.ok) throw new Error('http');
            return r.blob();
        }).then(b => {
            if (!/^image\//.test(b.type)) return;
            const fr = new FileReader();
            fr.onload = () => {
                const du = String(fr.result || '');
                if (!du || du === overlaySrcs[n]) return;
                overlaySrcs[n] = du;
                if (cfg.overlay === n) applyCss(styleEl);
                try { localStorage.setItem(OVERLAY_KEY(n), du); } catch (e) {}
            };
            fr.readAsDataURL(b);
        }).catch(() => {});
    }

    function loadFrames(styleEl) {
        fetch(FRAMES_URL, { credentials: 'omit', cache: 'no-cache' }).then(r => {
            if (!r.ok) throw new Error('http');
            return r.blob();
        }).then(b => {
            if (!/^image\//.test(b.type)) return;
            const fr = new FileReader();
            fr.onload = () => {
                const du = String(fr.result || '');
                if (!du || du === framesSrc) return;
                framesSrc = du;
                applyCss(styleEl);
                try { localStorage.setItem(FRAMES_KEY, du); } catch (e) {}
            };
            fr.readAsDataURL(b);
        }).catch(() => {});
    }

    function loadNiRules(styleEl) {
        const link = [...document.querySelectorAll('link[rel="stylesheet"]')]
            .find(l => /tipsParser[^/]*\.css/.test(l.href));
        const url = link ? link.href : 'https://commons.margonem.pl/css/tipsParser.min.css';
        fetch(url).then(r => r.text()).then(text => {
            const sheet = new CSSStyleSheet();
            sheet.replaceSync(text);
            const niCss = rewriteRules(sheet.cssRules);
            if (!niCss) return;
            niPart = niCss;
            applyCss(styleEl);
            try { localStorage.setItem(CACHE_KEY, niCss); } catch (e) {}
        }).catch(() => {});
    }

    let lastImg = null; // ikona przedmiotu, nad którym jest myszka
    let lastItem = null; // przedmiot gry (g.item), nad którym jest myszka

    function onOver(e) {
        const t = e.target;
        const el = t && t.closest ? t.closest('[tip]') : null;
        if (!el) return;
        const img = el.querySelector('img');
        lastImg = img && img.src ? img.src : null;
        const id = /^item(\d+)$/.exec(el.id || '');
        lastItem = id && window.g && window.g.item ? window.g.item[id[1]] || null : null;
    }

    // ---------- poziom ulepszenia i rzadkość na przedmiotach SI (dla nakładek) ----------
    const RARITY_COL = { common: 0, unique: 1, heroic: 2, upgraded: 3, legendary: 4, artefact: 5, artifact: 5 };
    function upgradeOf(it) {
        const st = String((it && it.stat) || '');
        const m = /(?:^|;)enhancement_upgrade_lvl=(\d+)/.exec(st);
        if (!m) return null;
        const r = /(?:^|;)rarity=(\w+)/.exec(st);
        return { lvl: Math.min(5, +m[1]), col: RARITY_COL[r ? r[1] : 'common'] || 0 };
    }
    function markItem(el, it) {
        const u = upgradeOf(it);
        const lvl = u ? String(u.lvl) : null;
        if (el.getAttribute('data-sxup') !== lvl) {
            if (lvl === null) { el.removeAttribute('data-sxup'); el.removeAttribute('data-sxr'); }
            else { el.setAttribute('data-sxup', lvl); el.setAttribute('data-sxr', String(u.col)); }
        }
    }
    function markAll() {
        const items = window.g && window.g.item;
        if (!items) return;
        document.querySelectorAll('div.item[id^="item"]').forEach(el => {
            const it = items[el.id.slice(4)];
            if (it) markItem(el, it);
        });
    }

    function decorate() {
        const tip = document.getElementById('tip');
        if (!tip) return;
        const box = tip.querySelector('.tipInnerContainer') || tip;
        const r = box.querySelector('.item-rarity');
        if (tip.getAttribute('data-type') !== 't_item' || !r) {
            if (tip.hasAttribute('data-item-type')) tip.removeAttribute('data-item-type');
            return;
        }
        let type = 't-norm';
        for (const k in RARITY) {
            if (r.classList.contains(k)) { type = RARITY[k]; break; }
        }
        if (tip.getAttribute('data-item-type') !== type) tip.setAttribute('data-item-type', type);

        const head = box.querySelector('.item-head');
        if (head && lastImg && !head.querySelector('.sxni-icon')) {
            const d = document.createElement('div');
            d.className = 'item sxni-icon';
            d.setAttribute('data-item-type', type);
            const u = upgradeOf(lastItem);
            if (u) { d.setAttribute('data-sxup', String(u.lvl)); d.setAttribute('data-sxr', String(u.col)); }
            const h = document.createElement('div');
            h.className = 'sxni-hl ' + type;
            const im = document.createElement('img');
            im.src = lastImg;
            d.appendChild(h);
            d.appendChild(im);
            head.insertBefore(d, head.firstChild);
        }
    }

    // Podpięcie obserwatora tooltipa, gdy gra utworzy #tip
    function hookTip(tip) {
        new MutationObserver(decorate).observe(tip, {
            childList: true, subtree: true, attributes: true, attributeFilter: ['data-type']
        });
        decorate();
    }

    function start() {
        if (document.getElementById('sxni-tip-style')) return;

        // Style od razu na starcie ładowania strony (zanim gra narysuje torby) - bez mignięcia starych ramek.
        // Selektory dotyczą tylko elementów SI (#tip, .itemHighlighter), w NI nic nie zmieniają.
        const style = document.createElement('style');
        style.id = 'sxni-tip-style';
        style.textContent = buildCss() + niPart;
        (document.head || document.documentElement).appendChild(style);

        document.addEventListener('mouseover', onOver, true);

        let done = false;
        const finish = () => {
            if (done) return;
            done = true;
            if (watcher) watcher.disconnect();
            // NI: wygląd jest wbudowany, sprzątamy
            if (typeof window.Engine !== 'undefined') {
                style.remove();
                document.removeEventListener('mouseover', onOver, true);
                return;
            }
            loadFrames(style);  // obrazek ramek NI (i zapis do pamięci)
            if (cfg.overlay > 0) loadOverlay(cfg.overlay, style);
            styleRef = style;
            // nakładki: oznaczanie przedmiotów poziomem ulepszenia (nowe przedmioty, zmiany ulepszeń)
            markAll();
            // każdy nowy kafelek przedmiotu oznaczamy od razu przy jego tworzeniu przez grę (bez ciągłego przeglądania)
            hjEvents().on('el', (el, it) => markItem(el, it));
            loadNiRules(style); // odświeżenie reguł NI z serwera gry (i zapis do pamięci)
            const tip = document.getElementById('tip');
            if (tip) hookTip(tip);
        };

        let watcher = null;
        if (document.getElementById('tip')) { finish(); return; }
        watcher = new MutationObserver(() => {
            if (document.getElementById('tip') || typeof window.Engine !== 'undefined') finish();
        });
        watcher.observe(document.documentElement, { childList: true, subtree: true });
        // zabezpieczenie: po pełnym załadowaniu strony sprawdź jeszcze raz i przestań obserwować
        window.addEventListener('load', () => setTimeout(finish, 3000));
    }

    // ---------- dostęp dla menedżera dodatków ----------
    let styleRef = null;
    window.RamkiNI = {
        getCfg: () => Object.assign({}, cfg),
        setCfg(k, v) {
            cfg[k] = v;
            saveCfg();
            if (k === 'overlay' && v > 0 && styleRef) loadOverlay(v, styleRef);
            if (styleRef) applyCss(styleRef);
            markAll();
        },
        framesSrc: () => framesSrc,
        oldFrames: () => OLD_FRAMES.map(([author, id]) => ({ author, url: oldFrameUrl(id) })),
        overlaySrc: n => overlaySrcs[n] || '',
        overlayCount: OVERLAY_COUNT
    };

    start();
})();