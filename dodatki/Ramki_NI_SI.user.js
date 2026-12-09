// ==UserScript==
// @name         Ramki NI na SI
// @author       Haju
// @version      1.0.0
// @description  Ramki przedmiotów i dymki przedmiotów w stylu NI na starym interfejsie (SI).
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

    // Styl ramek jak w ustawieniach NI: 0..6 (wiersz obrazka). 0 = wypełnione tło (domyślne w NI).
    const FRAME_STYLE = 0;
    // true = ramki NI także na przedmiotach w torbach/ekwipunku; false = tylko w tooltipie
    const FRAMES_IN_BAGS = true;

    const FRAMES_URL = location.protocol + '//' + location.host + '/img/gui/item_frames/frames/item_frames.png';
    const FRAMES_KEY = 'sxni_frames_png';
    let framesSrc = (() => { try { return localStorage.getItem(FRAMES_KEY) || FRAMES_URL; } catch (e) { return FRAMES_URL; } })();
    const ROW_Y = -32 * Math.max(0, Math.min(6, FRAME_STYLE | 0));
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
        css += '#tip .sxni-icon .sxni-hl{background-image:url("' + framesSrc + '");background-color:transparent;opacity:1;}\n';
        for (const t in COL) {
            css += '#tip .sxni-icon .sxni-hl.' + t + '{background-position:' + (-32 * COL[t]) + 'px ' + ROW_Y + 'px;}\n';
        }
        // Ramki w torbach (zachowuje podświetlenie nowych/śledzonych przedmiotów: .new, .track)
        if (FRAMES_IN_BAGS) {
            css += 'body .itemHighlighter[class]{background-image:url("' + framesSrc + '");opacity:1;}\n';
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

    function onOver(e) {
        const t = e.target;
        const el = t && t.closest ? t.closest('[tip]') : null;
        if (!el) return;
        const img = el.querySelector('img');
        lastImg = img && img.src ? img.src : null;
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

    start();
})();