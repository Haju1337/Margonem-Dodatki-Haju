// ==UserScript==
// @name         New Depo (SI)
// @author       Haju
// @version      1.5.0
// @description  Depozyt prywatny i klanowy: wyszukiwanie we wszystkich zakładkach, zamiana miejscami, łączenie stosów, sortowanie, zaznaczanie i przenoszenie grup.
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

    // ===================== stałe =====================
    const KEY = 'new_depo_v1';
    const CELL = 33;            // rozmiar pola w pikselach
    const TAB_W = 14;           // kolumn w zakładce
    const TAB_H = 8;            // wierszy w zakładce
    const TABS = 16;            // zakładek w depozycie
    const ROW_TABS = 8;         // zakładek w jednym „pasie" (1–8, 9–16)
    const BAND_W = TAB_W * ROW_TABS; // 112
    const BAG_ROWS = 18;
    const EST_LATENCY_MS = 180; // szacowany czas odpowiedzi gry na ruch
    const RARITY = { common: 1, unique: 2, heroic: 3, upgraded: 4, legendary: 5, artefact: 6 };
    const SORT_KEYS = {
        cl: 'Typ',
        rarity: 'Rzadkość',
        lvl: 'Poziom',
        name: 'Nazwa',
        ess: 'Esencje',
        enh: 'Ulepsz.'
    };

    // ===================== ustawienia =====================
    function loadCfg() {
        const def = {
            enabled: true,
            delay: 100,
            key1: 'cl', dir1: 'asc',
            key2: 'rarity', dir2: 'asc',
            btn: { x: 10, y: 280 },
            barOff: null, // przesunięcie paska względem okna depozytu (null = domyślnie nad oknem)
            rules: {},    // przydziały zakładek: { numerZakładki(0-15): { cat, rar } }
            evict: false, // „wyrzuć resztę"
            rareFirst: true,
            profOrder: ['w', 'p', 'b', 'h', 't', 'm'],
            rulesWin: { x: 300, y: 120 }
        };
        try { return Object.assign(def, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return def; }
    }
    const cfg = loadCfg();
    const saveCfg = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { /* nic */ } };

    // ===================== pomocnicze =====================
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    function msg(t) { try { if (typeof window.message === 'function') window.message(t); } catch (e) { /* nic */ } }

    function stats(it) {
        const out = {};
        String((it && it.stat) || '').split(';').forEach(p => {
            if (!p) return;
            const i = p.indexOf('=');
            if (i === -1) out[p] = ''; else out[p.slice(0, i)] = p.slice(i + 1);
        });
        return out;
    }

    const depoOpen = () => !!(window.g && window.g.depo && window.g.depo.vis);
    // depozyt klanowy: przedmioty mają loc „c” i gra używa poleceń clan&a=depo&op=item_…
    const isClan = () => !!(window.g && window.g.depo && window.g.depo.clan);
    const DLOC = () => (isClan() ? 'c' : 'd');
    function depoCmd(op, id, x, y) {
        const xy = (x === undefined ? '' : '&x=' + x + '&y=' + y);
        return isClan() ? 'clan&a=depo&op=item_' + op + '&id=' + id + xy : 'depo&' + op + '=' + id + xy;
    }
    const isActive = () => cfg.enabled && depoOpen();

    // Współrzędne: „serwerowe" (x, y) jak w g.item oraz „ekranowe" (dx, row):
    // zakładki 1–8 leżą obok siebie (dx 0–111), zakładki 9–16 to drugi pas (dx 112–223 ↔ y 8–15).
    function toDisp(x, y) {
        x = +x; y = +y;
        return y >= TAB_H ? { dx: x + BAND_W, row: y - TAB_H } : { dx: x, row: y };
    }
    function toSrv(dx, row) {
        return dx >= BAND_W ? { x: dx - BAND_W, y: row + TAB_H } : { x: dx, y: row };
    }
    const cellKey = (dx, row) => dx + ':' + row;
    const tabOf = dx => Math.floor(dx / TAB_W);

    function depoItems() {
        const g = window.g;
        if (!g || !g.item) return [];
        return Object.values(g.item).filter(it => it && it.loc === DLOC());
    }
    function itemDisp(it) { return toDisp(it.x, it.y); }

    function sectionEls() { return Array.from(document.querySelectorAll('#depo-sections .d-section')); }
    function unlockedTabs() {
        const els = sectionEls();
        let n = els.length
            ? els.filter(e => !e.classList.contains('notExists') && !e.classList.contains('depoUpgrade')).length
            : Math.max(1, +(window.g.depo.size || 1));
        // w klanowym tylko zakładki, które ranga pozwala oglądać
        if (isClan() && +window.g.depo.visibleTabs > 0) n = Math.min(n, +window.g.depo.visibleTabs);
        return n;
    }
    function tabUsable(tab) {
        if (tab < 0 || tab >= TABS || tab >= unlockedTabs()) return false;
        const el = sectionEls()[tab];
        return !(el && el.classList.contains('not-loaded-items'));
    }
    const curTab = () => Math.max(0, (+window.g.depo.section || 1) - 1);

    // Mapa zajętości: klucz pola -> id przedmiotu
    function occupancy() {
        const m = new Map();
        depoItems().forEach(it => { const d = itemDisp(it); m.set(cellKey(d.dx, d.row), String(it.id)); });
        return m;
    }

    function freeCells(preferTab) {
        const occ = occupancy();
        const out = [];
        const tabs = [];
        if (preferTab !== undefined) tabs.push(preferTab);
        for (let t = 0; t < TABS; t++) if (t !== preferTab) tabs.push(t);
        tabs.forEach(t => {
            if (!tabUsable(t)) return;
            for (let row = 0; row < TAB_H; row++) {
                for (let c = 0; c < TAB_W; c++) {
                    const dx = t * TAB_W + c;
                    if (!occ.has(cellKey(dx, row))) out.push({ dx, row });
                }
            }
        });
        return out;
    }

    // ===================== komunikacja z grą =====================
    let origG = null;
    let internal = false;

    function request(task) {
        return new Promise(resolve => {
            let done = false;
            const fin = () => { if (!done) { done = true; resolve(); } };
            internal = true;
            try { origG(task, fin); } catch (e) { fin(); } finally { internal = false; }
            setTimeout(fin, 4000);
        });
    }

    let abortFlag = false;
    class StopError extends Error {}

    function nameOf(id) {
        const it = window.g.item[id];
        return it ? it.name : 'przedmiot';
    }

    // Wysyła ruch, sprawdza czy gra go przyjęła; po dwóch odrzuceniach przerywa.
    async function verified(task, check, id) {
        for (let attempt = 0; attempt < 2; attempt++) {
            if (abortFlag) throw new StopError('Przerwano');
            await request(task);
            if (cfg.delay > 0) await sleep(cfg.delay);
            if (check()) return;
            await sleep(150);
            if (check()) return;
        }
        throw new StopError('Gra odrzuciła ruch przedmiotu: ' + nameOf(id));
    }

    function moveInDepo(id, dx, row) {
        const s = toSrv(dx, row);
        return verified(depoCmd('move', id, s.x, s.y), () => {
            const it = window.g.item[id];
            return !!it && it.loc === DLOC() && +it.x === s.x && +it.y === s.y;
        }, id);
    }
    function depoToBag(id, bx, by) {
        return verified(depoCmd('get', id, bx, by), () => {
            const it = window.g.item[id];
            return !!it && it.loc === 'g';
        }, id);
    }
    function bagToDepo(id, dx, row) {
        const s = toSrv(dx, row);
        return verified(depoCmd('put', id, s.x, s.y), () => {
            const it = window.g.item[id];
            return !!it && it.loc === DLOC() && +it.x === s.x && +it.y === s.y;
        }, id);
    }

    function freeBagSlots(n) {
        const b = (window.g && window.g.bags) || [];
        const used = new Set(Object.values(window.g.item)
            .filter(it => it && it.loc === 'g' && +it.st === 0 && +it.y < BAG_ROWS)
            .map(it => it.x + ':' + it.y));
        const out = [];
        for (let bag = 0; bag < 3 && out.length < n; bag++) {
            const capRaw = Array.isArray(b[bag]) ? +b[bag][0] : +b[bag];
            const cap = isFinite(capRaw) ? Math.min(capRaw, 42) : 0;
            for (let i = 0; i < cap && out.length < n; i++) {
                const x = i % 7, y = Math.floor(i / 7) + bag * 6;
                if (!used.has(x + ':' + y)) out.push({ x, y });
            }
        }
        return out;
    }

    // ===================== planowanie przestawień =====================
    // plan: Map id -> {dx,row}. Zwraca listę ruchów [{id, dx, row}] albo rzuca błąd, gdy brak wolnego pola.
    function planMoves(plan, bufferTab) {
        const pos = new Map();     // id -> key
        const at = new Map();      // key -> id
        depoItems().forEach(it => {
            const d = itemDisp(it); const k = cellKey(d.dx, d.row);
            pos.set(String(it.id), k); at.set(k, String(it.id));
        });
        const dest = new Map();
        plan.forEach((d, id) => dest.set(String(id), cellKey(d.dx, d.row)));
        const destKeys = new Set(dest.values());
        const free = freeCells(bufferTab).map(c => cellKey(c.dx, c.row));
        const moves = [];
        const parse = k => { const [dx, row] = k.split(':').map(Number); return { dx, row }; };
        const doMove = (id, k) => {
            const from = pos.get(id);
            at.delete(from); at.set(k, id); pos.set(id, k);
            const p = parse(k);
            moves.push({ id, dx: p.dx, row: p.row });
        };
        let guard = 0;
        for (;;) {
            if (++guard > 5000) throw new Error('Zbyt skomplikowane przestawienie');
            const pending = [...dest.entries()].filter(([id, k]) => pos.get(id) !== k);
            if (!pending.length) break;
            const ready = pending.find(([, k]) => !at.has(k));
            if (ready) { doMove(ready[0], ready[1]); continue; }
            // cykl – jeden przedmiot odkładamy na wolne pole spoza celów
            const buf = free.find(k => !at.has(k) && !destKeys.has(k));
            if (!buf) throw new Error('Potrzebne jest co najmniej jedno wolne pole w depozycie');
            doMove(pending[0][0], buf);
        }
        return moves;
    }

    async function runMoves(moves, onStep) {
        for (let i = 0; i < moves.length; i++) {
            const m = moves[i];
            await moveInDepo(m.id, m.dx, m.row);
            if (onStep) onStep(i + 1, moves.length);
        }
    }

    let busy = false;
    async function job(fn) {
        if (busy) { msg('New Depo: poczekaj, trwa poprzednia operacja'); return; }
        busy = true;
        abortFlag = false;
        try {
            await fn();
        } catch (e) {
            msg('New Depo: ' + (e && e.message ? e.message : 'błąd'));
        } finally {
            busy = false;
            abortFlag = false;
            refreshSortButton();
            refreshRulesButton();
        }
    }

    // ===================== zamiana i łączenie =====================
    function canStack(a, b) {
        if (!a || !b || a.id === b.id || String(a.tpl) !== String(b.tpl)) return false;
        const sa = stats(a), sb = stats(b);
        if (sa.cansplit !== '1' || sb.cansplit !== '1') return false;
        if (!sb.amount || !sb.capacity) return false;
        return +sb.amount < +sb.capacity;
    }

    function swapItems(idA, idB) {
        return job(async () => {
            const a = window.g.item[idA], b = window.g.item[idB];
            if (!a || !b) return;
            const da = itemDisp(a), db = itemDisp(b);
            const plan = new Map([[String(idA), db], [String(idB), da]]);
            const moves = planMoves(plan, tabOf(da.dx));
            await runMoves(moves);
        });
    }

    function mergeItems(srcId, dstId) {
        return job(async () => {
            const src = window.g.item[srcId], dst = window.g.item[dstId];
            if (!src || !dst) return;
            const slots = freeBagSlots(2);
            if (slots.length < 2) throw new Error('Do łączenia stosów potrzebne są 2 wolne miejsca w torbie');
            const ds = itemDisp(src), dd = itemDisp(dst);
            msg('New Depo: łączę stosy');
            await depoToBag(dstId, slots[0].x, slots[0].y);
            await depoToBag(srcId, slots[1].x, slots[1].y);
            const before = +stats(window.g.item[dstId]).amount;
            const t = window.g.item[dstId];
            await request('moveitem&st=0&id=' + srcId + '&x=' + t.x + '&y=' + t.y);
            if (cfg.delay > 0) await sleep(cfg.delay);
            await sleep(150);
            const after = window.g.item[dstId] ? +stats(window.g.item[dstId]).amount : before;
            // stos docelowy wraca na swoje pole
            await bagToDepo(dstId, dd.dx, dd.row);
            // reszta (jeśli się nie zmieściła) wraca na pole źródłowe
            const rest = window.g.item[srcId];
            if (rest && rest.loc === 'g') await bagToDepo(srcId, ds.dx, ds.row);
            if (after <= before) throw new Error('Gra nie połączyła stosów – przedmioty wróciły na swoje miejsca');
            msg('New Depo: połączono');
        });
    }

    // ===================== sortowanie =====================
    function sortValue(it, key) {
        const s = stats(it);
        switch (key) {
            case 'cl': return +it.cl || 0;
            case 'rarity': return RARITY[s.rarity] || 1;
            case 'lvl': return s.lvl !== undefined ? +s.lvl : null;
            case 'name': return String(it.name || '');
            case 'ess':
                if (typeof it.salvageItems === 'number') return it.salvageItems;
                if (/esencj/i.test(it.name || '') && s.amount) return +s.amount;
                return null;
            case 'enh':
                return typeof it.enhancementPoints === 'number' ? it.enhancementPoints : null;
            default: return null;
        }
    }
    function compareBy(key, dir) {
        const d = dir === 'desc' ? -1 : 1;
        return (a, b) => {
            const va = sortValue(a, key), vb = sortValue(b, key);
            // brak wartości (np. dla esencji) – zawsze na końcu, niezależnie od kierunku
            const na = va === null || va === undefined, nb = vb === null || vb === undefined;
            if (na || nb) return na === nb ? 0 : (na ? 1 : -1);
            if (typeof va === 'string') return va.localeCompare(vb, 'pl') * d;
            return (va - vb) * d;
        };
    }
    function sorter() {
        const c1 = compareBy(cfg.key1, cfg.dir1);
        const c2 = cfg.key2 ? compareBy(cfg.key2, cfg.dir2) : () => 0;
        const byName = compareBy('name', 'asc');
        return (a, b) => c1(a, b) || c2(a, b) || byName(a, b) || ((+a.id) - (+b.id));
    }

    function planSort() {
        const tab = curTab();
        if (!tabUsable(tab)) throw new Error('Ta zakładka nie jest dostępna');
        const items = depoItems().filter(it => tabOf(itemDisp(it).dx) === tab).sort(sorter());
        if (items.length >= TAB_W * TAB_H) throw new Error('Sortowanie wymaga co najmniej jednego wolnego pola w zakładce');
        const plan = new Map();
        items.forEach((it, i) => {
            plan.set(String(it.id), { dx: tab * TAB_W + (i % TAB_W), row: Math.floor(i / TAB_W) });
        });
        const moves = planMoves(plan, tab);
        return { count: items.length, moves };
    }

    function startSort() {
        if (busy) { abortFlag = true; msg('New Depo: przerywam…'); return; }
        let p;
        try { p = planSort(); } catch (e) { msg('New Depo: ' + e.message); return; }
        if (!p.moves.length) { msg('New Depo: zakładka jest już posortowana'); return; }
        const secs = Math.ceil(p.moves.length * (cfg.delay + EST_LATENCY_MS) / 1000);
        confirmBox(
            'Sortowanie zakładki ' + (curTab() + 1) + '<br>' +
            '<small>Przedmiotów: <b>' + p.count + '</b> · ruchów: <b>' + p.moves.length + '</b> · około <b>' + fmtTime(secs) + '</b></small>',
            'Sortuj',
            () => job(async () => {
                // plan liczymy jeszcze raz – depozyt mógł się zmienić w międzyczasie
                const fresh = planSort();
                await runMoves(fresh.moves, (i, n) => setSortProgress(i, n));
                msg('New Depo: sortowanie zakończone');
            })
        );
    }
    function fmtTime(s) { return s < 60 ? s + ' s' : Math.floor(s / 60) + ' min ' + (s % 60) + ' s'; }

    // ===================== przydziały zakładek =====================
    // Typy wg numeru klasy przedmiotu (cl) – sprawdzone w grze.
    const EQ_TYPES = [
        [1, 'Jednoręczne'], [2, 'Dwuręczne'], [3, 'Półtoraręczne'], [5, 'Pomocnicze'], [6, 'Różdżki'],
        [7, 'Orby magiczne'], [4, 'Dystansowe'], [14, 'Tarcze'], [29, 'Strzały'], [8, 'Zbroje'],
        [9, 'Hełmy'], [10, 'Buty'], [11, 'Rękawice'], [12, 'Pierścienie'], [13, 'Naszyjniki']
    ];
    const OTHER_TYPES = [
        [25, 'Błogosławieństwa'], [16, 'Konsumpcyjne'], [21, 'Leczące'], [32, 'Teleporty'], [26, 'Ulepszenia'],
        [22, 'Talizmany'], [15, 'Neutralne'], [18, 'Klucze'], [24, 'Torby']
    ];
    const EQ_CL = EQ_TYPES.map(t => t[0]);
    const TYPE_ORDER = new Map([...EQ_TYPES, ...OTHER_TYPES].map((t, i) => [t[0], i]));
    const RARITY_NAMES = [['', 'dowolna'], ['common', 'pospolite'], ['unique', 'unikatowe'], ['heroic', 'heroiczne'],
        ['upgraded', 'ulepszone'], ['legendary', 'legendarne'], ['artefact', 'artefakty']];
    const PROFS = { w: 'Wojownik', p: 'Paladyn', b: 'Tancerz ostrzy', h: 'Łowca', t: 'Tropiciel', m: 'Mag' };

    function catOptions() {
        return '<option value="">— brak —</option>' +
            '<option value="eq">Ekwipunek (wszystko)</option>' +
            '<optgroup label="Ekwipunek">' + EQ_TYPES.map(([c, n]) => '<option value="cl:' + c + '">' + n + '</option>').join('') + '</optgroup>' +
            '<optgroup label="Inne">' + OTHER_TYPES.map(([c, n]) => '<option value="cl:' + c + '">' + n + '</option>').join('') + '</optgroup>';
    }
    function ruleMatches(rule, it) {
        if (!rule || !rule.cat) return false;
        const cl = +it.cl;
        if (rule.cat === 'eq') { if (!EQ_CL.includes(cl)) return false; }
        else if (rule.cat.startsWith('cl:')) { if (cl !== +rule.cat.slice(3)) return false; }
        else return false;
        if (rule.rar && (stats(it).rarity || 'common') !== rule.rar) return false;
        return true;
    }
    const ruleScore = r => (r.cat === 'eq' ? 1 : 2) + (r.rar ? 1 : 0);
    function activeRules() {
        const out = [];
        Object.entries(cfg.rules || {}).forEach(([t, r]) => {
            const tab = +t;
            if (r && r.cat && tab < unlockedTabs()) out.push({ tab, rule: r });
        });
        return out;
    }
    // Najbardziej szczegółowy przydział wygrywa (np. „Hełmy legendarne" przed „Ekwipunek").
    function ruleTabFor(it, rules) {
        let best = null;
        rules.forEach(r => {
            if (!ruleMatches(r.rule, it)) return;
            if (!best || ruleScore(r.rule) > ruleScore(best.rule) || (ruleScore(r.rule) === ruleScore(best.rule) && r.tab < best.tab)) best = r;
        });
        return best ? best.tab : -1;
    }
    function profIndex(it) {
        const req = stats(it).reqp;
        if (!req) return cfg.profOrder.length; // dla wszystkich klas – na końcu
        let best = cfg.profOrder.length;
        for (const ch of req) { const i = cfg.profOrder.indexOf(ch); if (i >= 0 && i < best) best = i; }
        return best;
    }
    // Kolejność w zakładce z przydziałem: typ → rzadkość → klasa → poziom → nazwa
    function ruleSorter() {
        return (a, b) => {
            const ta = TYPE_ORDER.has(+a.cl) ? TYPE_ORDER.get(+a.cl) : 100 + (+a.cl);
            const tb = TYPE_ORDER.has(+b.cl) ? TYPE_ORDER.get(+b.cl) : 100 + (+b.cl);
            if (ta !== tb) return ta - tb;
            const ra = RARITY[stats(a).rarity] || 1, rb = RARITY[stats(b).rarity] || 1;
            if (ra !== rb) return cfg.rareFirst ? rb - ra : ra - rb;
            const pa = profIndex(a), pb = profIndex(b);
            if (pa !== pb) return pa - pb;
            const la = +stats(a).lvl || 0, lb = +stats(b).lvl || 0;
            if (la !== lb) return lb - la;
            return String(a.name).localeCompare(String(b.name), 'pl') || ((+a.id) - (+b.id));
        };
    }
    function tabCells(tab) {
        const out = [];
        for (let row = 0; row < TAB_H; row++) for (let c = 0; c < TAB_W; c++) out.push({ dx: tab * TAB_W + c, row });
        return out;
    }

    function planRules() {
        const rules = activeRules();
        if (!rules.length) throw new Error('Nie ustawiono żadnego przydziału zakładek');
        const skipped = rules.filter(r => !tabUsable(r.tab)).map(r => r.tab + 1);
        const usable = rules.filter(r => tabUsable(r.tab));
        if (!usable.length) throw new Error('Zakładki z przydziałem nie są wczytane – otwórz je raz');
        const ruleTabs = new Set(usable.map(r => r.tab));
        const items = depoItems().filter(it => tabUsable(tabOf(itemDisp(it).dx)));
        const assigned = new Map(); // tab -> items
        const home = new Map();     // id -> tab z przydziałem
        usable.forEach(r => assigned.set(r.tab, []));
        items.forEach(it => {
            const t = ruleTabFor(it, usable);
            if (t >= 0) { assigned.get(t).push(it); home.set(String(it.id), t); }
        });
        assigned.forEach(list => list.sort(ruleSorter()));
        const evict = !!cfg.evict;
        const posKey = it => { const d = itemDisp(it); return cellKey(d.dx, d.row); };

        // Przedmioty, które zostają na swoim polu w zakładce z przydziałem (bez „wyrzuć resztę").
        let stay = new Set();
        if (!evict) items.forEach(it => {
            const t = tabOf(itemDisp(it).dx);
            if (ruleTabs.has(t) && !home.has(String(it.id))) stay.add(String(it.id));
        });
        let plan, overflow, guard = 0;
        for (;;) {
            plan = new Map(); overflow = [];
            const stayKeys = new Set(items.filter(it => stay.has(String(it.id))).map(posKey));
            assigned.forEach((list, tab) => {
                const cells = tabCells(tab).filter(c => !stayKeys.has(cellKey(c.dx, c.row)));
                list.forEach((it, i) => {
                    if (stay.has(String(it.id))) return;
                    if (i < cells.length) plan.set(String(it.id), cells[i]);
                    else overflow.push(it);
                });
            });
            // nadmiar leżący w cudzej zakładce z przydziałem – bez „wyrzuć resztę" zostaje na miejscu
            const add = evict ? [] : overflow.filter(it => ruleTabs.has(tabOf(itemDisp(it).dx)) && !stay.has(String(it.id)));
            if (!add.length || ++guard > 10) break;
            add.forEach(it => stay.add(String(it.id)));
        }

        // „Wyrzuć resztę": obce przedmioty z zakładek z przydziałem idą na wolne pola pozostałych zakładek, od zakładki 1.
        let evicted = 0;
        if (evict) {
            const overflowIds = new Set(overflow.map(it => String(it.id)));
            const toEvict = items.filter(it => {
                const id = String(it.id);
                if (plan.has(id)) return false;
                return ruleTabs.has(tabOf(itemDisp(it).dx)) && (!home.has(id) || overflowIds.has(id));
            });
            if (toEvict.length) {
                const destKeys = new Set([...plan.values()].map(c => cellKey(c.dx, c.row)));
                const stillThere = new Set(items.filter(it => !plan.has(String(it.id)) && !toEvict.includes(it)).map(posKey));
                const cells = [];
                for (let t = 0; t < TABS && cells.length < toEvict.length; t++) {
                    if (ruleTabs.has(t) || !tabUsable(t)) continue;
                    tabCells(t).forEach(c => {
                        const k = cellKey(c.dx, c.row);
                        if (!stillThere.has(k) && !destKeys.has(k)) cells.push(c);
                    });
                }
                if (cells.length < toEvict.length) {
                    throw new Error('Za mało miejsca w zakładkach bez przydziału, żeby wyrzucić resztę (brakujące pola: ' + (toEvict.length - cells.length) + ')');
                }
                toEvict.forEach((it, i) => plan.set(String(it.id), cells[i]));
                evicted = toEvict.length;
            }
        }
        const overflowLeft = overflow.filter(it => !plan.has(String(it.id))).length;
        const moves = planMoves(plan, usable[0].tab);
        const placed = [...plan.keys()].filter(id => home.has(id)).length;
        return { moves, placed, evicted, overflow: overflowLeft, skipped };
    }

    function startRules() {
        if (busy) { abortFlag = true; msg('New Depo: przerywam…'); return; }
        if (isClan()) { msg('New Depo: przydziały zakładek działają tylko w depozycie prywatnym'); return; }
        let p;
        try { p = planRules(); } catch (e) { msg('New Depo: ' + e.message); return; }
        if (!p.moves.length) {
            msg('New Depo: wszystko jest już na swoim miejscu' + (p.overflow ? ' (nie zmieściło się: ' + p.overflow + ')' : ''));
            return;
        }
        const secs = Math.ceil(p.moves.length * (cfg.delay + EST_LATENCY_MS) / 1000);
        confirmBox(
            'Rozmieszczenie według przydziałów<br><small>' +
            'Do zakładek z przydziałem: <b>' + p.placed + '</b>' +
            (cfg.evict ? ' · wyrzucone: <b>' + p.evicted + '</b>' : '') +
            '<br>Ruchów: <b>' + p.moves.length + '</b> · około <b>' + fmtTime(secs) + '</b>' +
            (p.overflow ? '<br>Nie zmieści się (zostanie na miejscu): <b>' + p.overflow + '</b>' : '') +
            (p.skipped.length ? '<br>Pominięte niewczytane zakładki: ' + p.skipped.join(', ') : '') +
            '</small>',
            'Rozmieść',
            () => job(async () => {
                const fresh = planRules();
                await runMoves(fresh.moves, (i, n) => setRulesProgress(i, n));
                msg('New Depo: rozmieszczanie zakończone');
            })
        );
    }

    let rulesBtn = null, rulesWin = null;
    function setRulesProgress(i, n) {
        if (!rulesBtn) return;
        rulesBtn.classList.add('dp-running');
        rulesBtn.textContent = 'Przerwij (' + i + '/' + n + ')';
    }
    function refreshRulesButton() {
        if (!rulesBtn) return;
        rulesBtn.classList.toggle('dp-running', busy);
        rulesBtn.textContent = busy ? 'Przerwij' : 'Rozmieść';
    }

    function rulesSummary() {
        const r = activeRules();
        if (!r.length) return 'brak przydziałów';
        const name = rule => {
            const all = [['eq', 'Ekwipunek'], ...[...EQ_TYPES, ...OTHER_TYPES].map(([c, n]) => ['cl:' + c, n])];
            const n = (all.find(a => a[0] === rule.cat) || [, '?'])[1];
            const rr = RARITY_NAMES.find(x => x[0] === rule.rar);
            return n + (rule.rar ? ' (' + rr[1] + ')' : '');
        };
        return r.map(x => (x.tab + 1) + ': ' + name(x.rule)).join(' · ');
    }

    function buildRulesWindow() {
        rulesWin = document.createElement('div');
        rulesWin.id = 'dp-rules';
        rulesWin.style.left = cfg.rulesWin.x + 'px';
        rulesWin.style.top = cfg.rulesWin.y + 'px';
        document.body.appendChild(rulesWin);
        rulesWin.addEventListener('mousedown', e => e.stopPropagation());
        rulesWin.addEventListener('keydown', e => e.stopPropagation());
        renderRulesWindow();
    }
    function renderRulesWindow() {
        const n = Math.max(1, unlockedTabs());
        let rows = '';
        for (let t = 0; t < n; t++) {
            rows += '<div class="dp-rrow" data-tab="' + t + '"><span>Zakł. ' + (t + 1) + '</span>' +
                '<select class="dp-rcat">' + catOptions() + '</select>' +
                '<select class="dp-rrar">' + RARITY_NAMES.map(([v, l]) => '<option value="' + v + '">' + l + '</option>').join('') + '</select></div>';
        }
        const profs = cfg.profOrder.map((p, i) =>
            '<div class="dp-prof" data-i="' + i + '"><span>' + (i + 1) + '. ' + PROFS[p] + '</span>' +
            '<button class="dp-up" title="Wyżej">▲</button><button class="dp-down" title="Niżej">▼</button></div>').join('');
        rulesWin.innerHTML =
            '<div class="dp-rhead"><b>Przydziały zakładek</b><span class="dp-rx" title="Zamknij">✕</span></div>' +
            '<div class="dp-rbody">' + rows +
            '<label class="dp-chk"><input type="checkbox" class="dp-rare"> Najpierw najrzadsze (np. legendarne)</label>' +
            '<div class="dp-sub">Kolejność klas:</div>' + profs +
            '<small>W zakładce z przydziałem przedmioty układają się według typu (hełm, naszyjnik…), potem rzadkości, potem klasy, a na końcu poziomu. ' +
            'Przy kilku pasujących przydziałach wygrywa dokładniejszy (np. „Hełmy, legendarne" przed „Ekwipunek").</small>' +
            '</div>';
        rulesWin.querySelectorAll('.dp-rrow').forEach(row => {
            const t = +row.dataset.tab;
            const cat = row.querySelector('.dp-rcat'), rar = row.querySelector('.dp-rrar');
            const r = (cfg.rules || {})[t] || {};
            cat.value = r.cat || ''; rar.value = r.rar || '';
            rar.disabled = !cat.value;
            const upd = () => {
                cfg.rules = cfg.rules || {};
                if (cat.value) cfg.rules[t] = { cat: cat.value, rar: rar.value };
                else delete cfg.rules[t];
                rar.disabled = !cat.value;
                saveCfg(); paintRulesLine();
            };
            cat.addEventListener('change', upd); rar.addEventListener('change', upd);
        });
        const rare = rulesWin.querySelector('.dp-rare');
        rare.checked = !!cfg.rareFirst;
        rare.addEventListener('change', () => { cfg.rareFirst = rare.checked; saveCfg(); });
        rulesWin.querySelectorAll('.dp-prof').forEach(row => {
            const i = +row.dataset.i;
            const swap = j => {
                if (j < 0 || j >= cfg.profOrder.length) return;
                const o = cfg.profOrder; [o[i], o[j]] = [o[j], o[i]];
                saveCfg(); renderRulesWindow();
            };
            row.querySelector('.dp-up').addEventListener('click', () => swap(i - 1));
            row.querySelector('.dp-down').addEventListener('click', () => swap(i + 1));
        });
        rulesWin.querySelector('.dp-rx').addEventListener('click', () => { rulesWin.style.display = 'none'; });
        // przesuwanie okna
        const head = rulesWin.querySelector('.dp-rhead');
        let drag = false, sx = 0, sy = 0, ox = 0, oy = 0;
        head.addEventListener('mousedown', e => {
            if (e.target.classList.contains('dp-rx')) return;
            drag = true; sx = e.clientX; sy = e.clientY; ox = rulesWin.offsetLeft; oy = rulesWin.offsetTop; e.preventDefault();
        });
        const mm = e => { if (!drag) return; rulesWin.style.left = (ox + e.clientX - sx) + 'px'; rulesWin.style.top = (oy + e.clientY - sy) + 'px'; };
        const mu = () => { if (!drag) return; drag = false; cfg.rulesWin = { x: rulesWin.offsetLeft, y: rulesWin.offsetTop }; saveCfg(); };
        document.removeEventListener('mousemove', renderRulesWindow._mm || (() => {}));
        document.removeEventListener('mouseup', renderRulesWindow._mu || (() => {}));
        renderRulesWindow._mm = mm; renderRulesWindow._mu = mu;
        document.addEventListener('mousemove', mm);
        document.addEventListener('mouseup', mu);
    }
    function toggleRulesWindow() {
        if (!rulesWin) buildRulesWindow();
        const show = rulesWin.style.display !== 'block';
        if (show) renderRulesWindow();
        rulesWin.style.display = show ? 'block' : 'none';
    }
    let rulesInfo = null;
    function paintRulesLine() { if (rulesInfo) { rulesInfo.textContent = rulesSummary(); rulesInfo.title = rulesInfo.textContent; } }

    // ===================== zaznaczanie =====================
    const selected = new Set();
    function setSelected(ids, add) {
        if (!add) selected.clear();
        ids.forEach(id => selected.add(String(id)));
        paintSelection();
    }
    function toggleSelected(id) {
        id = String(id);
        if (selected.has(id)) selected.delete(id); else selected.add(id);
        paintSelection();
    }
    function clearSelection() { selected.clear(); paintSelection(); }
    function paintSelection() {
        [...selected].forEach(id => { const it = window.g.item[id]; if (!it || it.loc !== DLOC()) selected.delete(id); });
        document.querySelectorAll('#depo-items .item').forEach(el => {
            el.classList.toggle('dp-sel', selected.has(el.id.slice(4)));
        });
    }

    // pole pod kursorem (ekranowe) albo null
    function cellAt(clientX, clientY) {
        const wrap = document.getElementById('depo-items-wrapper');
        if (!wrap) return null;
        const r = wrap.getBoundingClientRect();
        if (clientX < r.left || clientX >= r.right || clientY < r.top || clientY >= r.bottom) return null;
        const col = Math.min(TAB_W - 1, Math.floor((clientX - r.left) / CELL));
        const row = Math.min(TAB_H - 1, Math.floor((clientY - r.top) / CELL));
        return { dx: curTab() * TAB_W + col, row };
    }

    // ===================== ramka zaznaczania =====================
    let marquee = null;
    function startMarquee(e) {
        const start = cellAt(e.clientX, e.clientY);
        if (!start) return false;
        const box = document.createElement('div');
        box.className = 'dp-marquee';
        document.body.appendChild(box);
        marquee = { x0: e.clientX, y0: e.clientY, box, moved: false, add: e.shiftKey };
        updateMarquee(e);
        return true;
    }
    function updateMarquee(e) {
        if (!marquee) return;
        const x1 = Math.min(marquee.x0, e.clientX), y1 = Math.min(marquee.y0, e.clientY);
        const w = Math.abs(e.clientX - marquee.x0), h = Math.abs(e.clientY - marquee.y0);
        if (w + h > 4) marquee.moved = true;
        Object.assign(marquee.box.style, { left: x1 + 'px', top: y1 + 'px', width: w + 'px', height: h + 'px', display: marquee.moved ? 'block' : 'none' });
    }
    function endMarquee(e, cancel) {
        if (!marquee) return;
        const m = marquee;
        marquee = null;
        m.box.remove();
        if (cancel) return;
        if (!m.moved) { if (!m.add) clearSelection(); return; }
        const wrap = document.getElementById('depo-items-wrapper');
        const r = wrap.getBoundingClientRect();
        const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
        const xa = clamp(Math.min(m.x0, e.clientX), r.left, r.right - 1), xb = clamp(Math.max(m.x0, e.clientX), r.left, r.right - 1);
        const ya = clamp(Math.min(m.y0, e.clientY), r.top, r.bottom - 1), yb = clamp(Math.max(m.y0, e.clientY), r.top, r.bottom - 1);
        const c0 = cellAt(xa, ya), c1 = cellAt(xb, yb);
        if (!c0 || !c1) return;
        const ids = depoItems().filter(it => {
            const d = itemDisp(it);
            return d.dx >= c0.dx && d.dx <= c1.dx && d.row >= c0.row && d.row <= c1.row;
        }).map(it => it.id);
        setSelected(ids, m.add);
    }

    // ===================== przeciąganie (grupy, podgląd) =====================
    let drag = null;   // {id, group:[ids], cancelled}
    let lastDrop = null;

    function groupFor(id) {
        id = String(id);
        return selected.has(id) && selected.size > 1 ? [...selected] : [id];
    }

    // Cele dla grupy przy przesunięciu chwytanego przedmiotu na pole `target`
    function groupTargets(group, grabId, target) {
        const g0 = itemDisp(window.g.item[grabId]);
        const offX = target.dx - g0.dx, offY = target.row - g0.row;
        return group.map(id => {
            const d = itemDisp(window.g.item[id]);
            const t = { dx: d.dx + offX, row: d.row + offY };
            const ok = t.row >= 0 && t.row < TAB_H && t.dx >= 0 && t.dx < TABS * TAB_W && tabUsable(tabOf(t.dx));
            return { id: String(id), t, ok };
        });
    }

    function showPreview(targets) {
        clearPreview();
        const host = document.getElementById('depo-items');
        if (!host) return;
        targets.forEach(({ t, ok }) => {
            if (t.row < 0 || t.row >= TAB_H || t.dx < 0) return;
            const d = document.createElement('div');
            d.className = 'dp-target ' + (ok ? 'dp-ok' : 'dp-bad');
            d.style.left = (t.dx * CELL) + 'px';
            d.style.top = (t.row * CELL) + 'px';
            host.appendChild(d);
        });
    }
    function clearPreview() { document.querySelectorAll('.dp-target').forEach(e => e.remove()); }

    let badge = null;
    function showBadge(e, n) {
        if (n < 2) { hideBadge(); return; }
        if (!badge) { badge = document.createElement('div'); badge.className = 'dp-badge'; document.body.appendChild(badge); }
        badge.textContent = '× ' + n;
        badge.style.left = (e.clientX + 14) + 'px';
        badge.style.top = (e.clientY + 14) + 'px';
    }
    function hideBadge() { if (badge) { badge.remove(); badge = null; } }

    function moveGroup(group, grabId, target) {
        return job(async () => {
            const targets = groupTargets(group, grabId, target);
            if (targets.some(t => !t.ok)) throw new Error('Grupa nie zmieści się w tym miejscu');
            const groupSet = new Set(group.map(String));
            const occ = occupancy();
            const targetKeys = new Set(targets.map(({ t }) => cellKey(t.dx, t.row)));
            const plan = new Map();
            targets.forEach(({ id, t }) => plan.set(id, t));
            // przedmioty z pól docelowych idą na pola zwolnione przez grupę
            const vacated = group.map(id => itemDisp(window.g.item[id]))
                .filter(d => !targetKeys.has(cellKey(d.dx, d.row)))
                .sort((a, b) => a.dx - b.dx || a.row - b.row);
            const displaced = targets
                .map(({ t }) => occ.get(cellKey(t.dx, t.row)))
                .filter(id => id && !groupSet.has(id));
            displaced.forEach((id, i) => plan.set(id, vacated[i]));
            const moves = planMoves(plan, tabOf(target.dx));
            await runMoves(moves);
        });
    }

    function repositionEl(id) {
        const it = window.g.item[id];
        const el = document.getElementById('item' + id);
        if (!it || !el) return;
        const d = itemDisp(it);
        el.style.left = (d.dx * CELL) + 'px';
        el.style.top = (d.row * CELL) + 'px';
        el.style.opacity = '';
    }

    // Przechwycenie ruchu wysłanego przez grę po upuszczeniu przedmiotu w depozycie.
    function interceptMove(task) {
        const m = /^(?:depo&move=(\d+)|clan&a=depo&op=item_move&id=(\d+))&x=(\d+)&y=(\d+)$/.exec(task);
        if (!m) return false;
        const id = m[1] || m[2];
        const target = toDisp(+m[3], +m[4]);
        const it = window.g.item[id];
        if (!it) return false;

        if (drag && drag.cancelled) { setTimeout(() => repositionEl(id), 0); return true; }

        const group = groupFor(id);
        if (group.length > 1) {
            setTimeout(() => repositionEl(id), 0);
            moveGroup(group, id, target);
            return true;
        }
        const occId = occupancy().get(cellKey(target.dx, target.row));
        if (!occId || occId === String(id)) return false; // puste pole – jak w grze
        setTimeout(() => repositionEl(id), 0);
        const other = window.g.item[occId];
        if (canStack(it, other)) mergeItems(id, occId);
        else swapItems(id, occId);
        return true;
    }

    function sectionUnderCursor(x, y) {
        const els = sectionEls();
        for (let i = 0; i < els.length; i++) {
            const r = els[i].getBoundingClientRect();
            if (x >= r.left && x < r.right && y >= r.top && y < r.bottom) return i;
        }
        return -1;
    }

    function bindDrag() {
        const $ = window.jQuery || window.$;
        if (!$) return;
        $(document).on('dragstart', '#depo-items .item', function (e) {
            if (!isActive()) return;
            const id = this.id.slice(4);
            drag = { id, group: groupFor(id), cancelled: false };
        });
        $(document).on('drag', '#depo-items .item', function (e) {
            if (!drag || drag.cancelled || !isActive()) return;
            const ev = e.originalEvent || e;
            const cx = ev.clientX, cy = ev.clientY;
            showBadge(ev, drag.group.length);
            const cell = cellAt(cx, cy);
            if (cell) showPreview(groupTargets(drag.group, drag.id, cell));
            else clearPreview();
        });
        $(document).on('dragstop', '#depo-items .item', function (e) {
            clearPreview();
            hideBadge();
            if (!drag || !isActive()) { drag = null; return; }
            const ev = e.originalEvent || e;
            const d = drag;
            // drag zostawiamy do końca bieżącego zdarzenia, bo zaraz gra wyśle ruch (interceptMove)
            setTimeout(() => { if (drag === d) drag = null; }, 0);
            if (d.cancelled) { setTimeout(() => repositionEl(d.id), 0); return; }
            // upuszczenie na kartę zakładki: te same pola w wybranej zakładce
            const sec = sectionUnderCursor(ev.clientX, ev.clientY);
            if (sec >= 0) {
                setTimeout(() => repositionEl(d.id), 0);
                if (!tabUsable(sec)) { msg('New Depo: ta zakładka nie jest dostępna'); return; }
                const g0 = itemDisp(window.g.item[d.id]);
                const target = { dx: sec * TAB_W + (g0.dx % TAB_W), row: g0.row };
                if (sec === tabOf(g0.dx)) return;
                moveGroup(d.group, d.id, target);
            }
        });
    }

    // ===================== zdarzenia myszy i klawiatury =====================
    function depoItemFromEvent(e) {
        const el = e.target && e.target.closest ? e.target.closest('#depo-items .item') : null;
        return el && /^item\d+$/.test(el.id) ? el : null;
    }

    function bindMouse() {
        // Ctrl/Shift + klik: zaznaczanie zamiast wyjmowania do plecaka
        document.addEventListener('click', e => {
            if (!isActive()) return;
            const el = depoItemFromEvent(e);
            if (!el || !(e.ctrlKey || e.shiftKey || e.metaKey)) return;
            e.preventDefault();
            e.stopPropagation();
            const id = el.id.slice(4);
            if (e.ctrlKey || e.metaKey) toggleSelected(id); else setSelected([id], true);
        }, true);

        document.addEventListener('mousedown', e => {
            if (!isActive() || e.button !== 0 || busy) return;
            const wrap = document.getElementById('depo-items-wrapper');
            if (!wrap || !wrap.contains(e.target)) return;
            const el = depoItemFromEvent(e);
            if (el && !e.altKey) return; // zwykłe chwycenie przedmiotu – przeciąganie gry
            if (el && e.altKey) { e.preventDefault(); e.stopPropagation(); }
            if (startMarquee(e) && !el) e.preventDefault();
        }, true);
        document.addEventListener('mousemove', e => { if (marquee) updateMarquee(e); }, true);
        document.addEventListener('mouseup', e => { if (marquee) endMarquee(e, false); }, true);

        document.addEventListener('keydown', e => {
            if (e.key !== 'Escape' || !isActive()) return;
            if (e.target && e.target.closest && e.target.closest('#dp-bar')) return;
            if (marquee) { endMarquee(e, true); e.stopPropagation(); return; }
            if (drag && !drag.cancelled) { drag.cancelled = true; clearPreview(); hideBadge(); e.stopPropagation(); return; }
            if (selected.size) { clearSelection(); e.stopPropagation(); }
        }, true);
    }

    // ===================== wyszukiwanie (wszystkie zakładki) =====================
    let searchText = '';
    let searchHits = [];          // numery zakładek (0-15) z trafieniami, rosnąco
    let searchCursor = -1;

    function matches(it) {
        return !!searchText && String(it.name || '').toLowerCase().includes(searchText);
    }
    function runSearch(text) {
        searchText = String(text || '').trim().toLowerCase();
        searchCursor = -1;
        paintSearch();
        if (searchText && searchHits.length) {
            // od razu pokaż pierwszą zakładkę z trafieniem (bieżąca, jeśli ma trafienia)
            const cur = curTab();
            const first = searchHits.includes(cur) ? cur : searchHits[0];
            searchCursor = searchHits.indexOf(first);
            goTab(first);
        }
    }
    function nextHit() {
        if (!searchHits.length) return;
        searchCursor = (searchCursor + 1) % searchHits.length;
        goTab(searchHits[searchCursor]);
    }
    function goTab(tab) {
        if (tab === curTab()) return;
        try { if (typeof window.depoSwitchSection === 'function') window.depoSwitchSection(tab + 1); } catch (e) { /* nic */ }
    }
    // Przyciemnia niepasujące przedmioty, liczy trafienia i oznacza karty zakładek.
    function paintSearch() {
        const counts = new Array(TABS).fill(0);
        let total = 0;
        const hit = new Set();
        if (searchText) {
            depoItems().forEach(it => {
                if (!matches(it)) return;
                hit.add(String(it.id));
                counts[tabOf(itemDisp(it).dx)]++;
                total++;
            });
        }
        document.querySelectorAll('#depo-items .item').forEach(el => {
            el.style.filter = searchText && !hit.has(el.id.slice(4)) ? 'brightness(0.3) grayscale(0.6)' : '';
        });
        const unlocked = unlockedTabs();
        let unknown = 0;
        sectionEls().forEach((el, i) => {
            let b = el.querySelector('.dp-cnt');
            const notLoaded = i < unlocked && el.classList.contains('not-loaded-items');
            if (notLoaded && searchText) unknown++;
            const txt = !searchText ? '' : (notLoaded ? '?' : (counts[i] ? String(counts[i]) : ''));
            if (!txt) { if (b) b.remove(); return; }
            if (!b) { b = document.createElement('span'); b.className = 'dp-cnt'; el.appendChild(b); }
            b.textContent = txt;
            b.title = notLoaded ? 'Zakładka jeszcze niewczytana – otwórz ją, żeby przeszukać' : 'Trafień: ' + txt;
        });
        searchHits = counts.map((c, i) => c ? i : -1).filter(i => i >= 0);
        if (searchInfo) {
            searchInfo.textContent = !searchText ? '' :
                (total ? total + ' szt. w ' + searchHits.length + ' zakł.' : 'brak') + (unknown ? ' (+' + unknown + ' niewczytane)' : '');
        }
    }

    // ===================== interfejs =====================
    function css() {
        const st = document.createElement('style');
        st.textContent = `
#depo-items .item.dp-sel{outline:2px solid #ffd24a;outline-offset:-2px;box-shadow:0 0 6px #ffd24a inset}
.dp-target{position:absolute;width:${CELL}px;height:${CELL}px;box-sizing:border-box;pointer-events:none;z-index:5}
.dp-ok{background:rgba(70,200,90,.35);border:1px solid #5fd36f}
.dp-bad{background:rgba(220,60,60,.4);border:1px solid #e05555}
.dp-marquee{position:fixed;z-index:9999;border:1px dashed #ffd24a;background:rgba(255,210,74,.12);pointer-events:none}
.dp-badge{position:fixed;z-index:9999;background:#2c2820;border:1px solid #c9a96a;color:#ffd24a;font:bold 12px Arial;padding:1px 6px;
 border-radius:10px;pointer-events:none}
#dp-bar{position:fixed;z-index:600;display:none;flex-direction:column;align-items:stretch;gap:3px;background:#1d1b18;border:1px solid #6b5a3a;border-radius:4px;
 padding:3px 6px;color:#e6dcc8;font:12px Arial;box-shadow:0 2px 8px rgba(0,0,0,.6);white-space:nowrap}
#dp-bar select,#dp-bar button{background:#0f0e0c;color:#e6dcc8;border:1px solid #6b5a3a;border-radius:3px;font:12px Arial;padding:1px 3px;cursor:pointer}
#dp-bar button:hover{filter:brightness(1.3)}
#dp-bar .dp-go{background:#2f4a26}
#dp-bar .dp-go.dp-running{background:#5a2424}
#dp-btn{position:fixed;z-index:600;width:26px;height:26px;border-radius:50%;background:#2c2820;border:1px solid #6b5a3a;color:#e6dcc8;
 font:bold 10px Arial;display:flex;align-items:center;justify-content:center;cursor:pointer;user-select:none;box-shadow:0 2px 6px rgba(0,0,0,.5)}
#dp-btn.off{opacity:.5}
#dp-set{position:fixed;z-index:601;width:200px;background:#1d1b18;border:1px solid #6b5a3a;border-radius:4px;color:#e6dcc8;font:12px Arial;
 padding:8px;box-shadow:0 3px 10px rgba(0,0,0,.6);display:none}
#dp-set b{display:block;text-align:center;margin-bottom:6px}
#dp-set label{display:flex;gap:6px;align-items:center;margin-bottom:6px}
#dp-set input[type=number]{width:70px;background:#0f0e0c;color:#e6dcc8;border:1px solid #6b5a3a;border-radius:3px;padding:2px}
#dp-set small{color:#a89c84;display:block;line-height:1.3}
.dp-confirm{position:fixed;z-index:10000;left:50%;top:30%;transform:translateX(-50%);width:260px;background:#1d1b18;border:1px solid #6b5a3a;
 border-radius:4px;color:#e6dcc8;font:12px Arial;padding:10px;text-align:center;box-shadow:0 4px 14px rgba(0,0,0,.7)}
.dp-confirm small{color:#c9bfa8}
.dp-confirm .dp-row{display:flex;gap:6px;margin-top:8px}
.dp-confirm button{flex:1;padding:4px;color:#e6dcc8;border:1px solid #6b5a3a;border-radius:3px;background:#3a3326;cursor:pointer;font:12px Arial}
.dp-confirm button.dp-yes{background:#2f4a26}
.dp-line{display:flex;align-items:center;gap:4px}
.dp-line2 .dp-rinfo{color:#a89c84;font-size:11px;max-width:330px;overflow:hidden;text-overflow:ellipsis}
#dp-bar label.dp-ev{display:flex;align-items:center;gap:3px;cursor:pointer}
#dp-rules{position:fixed;z-index:9000;width:290px;background:#1d1b18;border:1px solid #6b5a3a;border-radius:4px;color:#e6dcc8;font:12px Arial;
 box-shadow:0 3px 12px rgba(0,0,0,.7);display:none}
#dp-rules .dp-rhead{display:flex;justify-content:space-between;align-items:center;padding:3px 6px;background:#2c2820;border-bottom:1px solid #6b5a3a;
 cursor:move;border-radius:4px 4px 0 0;user-select:none}
#dp-rules .dp-rx{cursor:pointer;color:#c9a96a;font-weight:bold}
#dp-rules .dp-rbody{padding:6px;max-height:70vh;overflow:auto}
#dp-rules .dp-rrow{display:flex;gap:4px;align-items:center;margin-bottom:3px}
#dp-rules .dp-rrow span{width:48px;flex:none}
#dp-rules select{flex:1;min-width:0;background:#0f0e0c;color:#e6dcc8;border:1px solid #6b5a3a;border-radius:3px;font:11px Arial}
#dp-rules .dp-chk{display:flex;gap:5px;align-items:center;margin:6px 0}
#dp-rules .dp-sub{margin:4px 0 2px;color:#c9a96a}
#dp-rules .dp-prof{display:flex;align-items:center;gap:3px;margin-bottom:2px}
#dp-rules .dp-prof span{flex:1}
#dp-rules .dp-prof button{background:#0f0e0c;color:#e6dcc8;border:1px solid #6b5a3a;border-radius:3px;font:9px Arial;padding:0 4px;cursor:pointer}
#dp-rules small{display:block;color:#a89c84;margin-top:6px;line-height:1.3}
#dp-bar input.dp-q{width:110px;background:#0f0e0c;color:#e6dcc8;border:1px solid #6b5a3a;border-radius:3px;font:12px Arial;padding:1px 4px}
#dp-bar .dp-info{color:#a89c84;font-size:11px;min-width:10px}
#dp-bar .dp-sep{width:1px;height:16px;background:#6b5a3a;margin:0 4px}
#depo-sections .d-section{position:relative}
.dp-grip{cursor:move;color:#c9a96a;padding:0 4px 0 0;font-size:13px;user-select:none;line-height:1}
.dp-grip:hover{color:#fff}
.dp-cnt{position:absolute;top:-6px;right:-4px;min-width:14px;height:14px;padding:0 3px;box-sizing:border-box;border-radius:7px;background:#ffd24a;
 color:#1d1b18;font:bold 10px/14px Arial;text-align:center;pointer-events:auto;z-index:3}
`;
        document.head.appendChild(st);
    }

    function confirmBox(html, yesLabel, onYes) {
        const old = document.querySelector('.dp-confirm');
        if (old) old.remove();
        const box = document.createElement('div');
        box.className = 'dp-confirm';
        box.innerHTML = '<div>' + html + '</div><div class="dp-row"><button class="dp-yes">' + esc(yesLabel) + '</button><button>Anuluj</button></div>';
        document.body.appendChild(box);
        const [yes, no] = box.querySelectorAll('button');
        yes.addEventListener('click', () => { box.remove(); onYes(); });
        no.addEventListener('click', () => box.remove());
    }

    let bar = null, goBtn = null, searchInfo = null;
    function keyOptions(withNone) {
        return (withNone ? '<option value="">—</option>' : '') +
            Object.entries(SORT_KEYS).map(([k, v]) => '<option value="' + k + '">' + v + '</option>').join('');
    }
    function buildBar() {
        bar = document.createElement('div');
        bar.id = 'dp-bar';
        bar.innerHTML = '<div class="dp-line">' +
            '<span class="dp-grip" title="Przeciągnij, aby przesunąć pasek. Dwuklik – wróć na domyślne miejsce">⠿</span>' +
            'Sortuj: <select class="dp-k1">' + keyOptions(false) + '</select><button class="dp-d1" title="Kierunek"></button>' +
            ' potem <select class="dp-k2">' + keyOptions(true) + '</select><button class="dp-d2" title="Kierunek"></button>' +
            ' <button class="dp-go">Sortuj</button>' +
            '<span class="dp-sep"></span>' +
            '<input type="text" class="dp-q" placeholder="Szukaj w depozycie…" title="Enter – następna zakładka z trafieniem, Esc – wyczyść">' +
            '<span class="dp-info"></span></div>' +
            '<div class="dp-line dp-line2">Zakładki: <button class="dp-rset" title="Ustaw, co ma leżeć w której zakładce">Przydziały…</button>' +
            '<button class="dp-go dp-rgo" title="Przenieś przedmioty do zakładek według przydziałów">Rozmieść</button>' +
            '<label class="dp-ev" title="Przedmioty, które nie pasują do zakładki z przydziałem, trafią na wolne pola pozostałych zakładek (od zakładki 1)">' +
            '<input type="checkbox" class="dp-evict"> wyrzuć resztę</label>' +
            '<span class="dp-rinfo"></span></div>';
        document.body.appendChild(bar);
        rulesBtn = bar.querySelector('.dp-rgo');
        rulesInfo = bar.querySelector('.dp-rinfo');
        const evictChk = bar.querySelector('.dp-evict');
        evictChk.checked = !!cfg.evict;
        evictChk.addEventListener('change', () => { cfg.evict = evictChk.checked; saveCfg(); });
        bar.querySelector('.dp-rset').addEventListener('click', toggleRulesWindow);
        rulesBtn.addEventListener('click', startRules);
        paintRulesLine();
        const k1 = bar.querySelector('.dp-k1'), k2 = bar.querySelector('.dp-k2');
        const d1 = bar.querySelector('.dp-d1'), d2 = bar.querySelector('.dp-d2');
        goBtn = bar.querySelector('.dp-go');
        const arrow = d => d === 'desc' ? '↓' : '↑';
        const paint = () => {
            k1.value = cfg.key1; k2.value = cfg.key2 || '';
            d1.textContent = arrow(cfg.dir1); d2.textContent = arrow(cfg.dir2);
            d1.title = cfg.dir1 === 'desc' ? 'malejąco' : 'rosnąco';
            d2.title = cfg.dir2 === 'desc' ? 'malejąco' : 'rosnąco';
            d2.disabled = !cfg.key2;
        };
        paint();
        k1.addEventListener('change', () => { cfg.key1 = k1.value; saveCfg(); paint(); });
        k2.addEventListener('change', () => { cfg.key2 = k2.value; saveCfg(); paint(); });
        d1.addEventListener('click', () => { cfg.dir1 = cfg.dir1 === 'desc' ? 'asc' : 'desc'; saveCfg(); paint(); });
        d2.addEventListener('click', () => { cfg.dir2 = cfg.dir2 === 'desc' ? 'asc' : 'desc'; saveCfg(); paint(); });
        goBtn.addEventListener('click', startSort);
        const q = bar.querySelector('.dp-q');
        searchInfo = bar.querySelector('.dp-info');
        let qt;
        q.addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => runSearch(q.value), 250); });
        q.addEventListener('keydown', e => {
            e.stopPropagation();
            if (e.key === 'Enter') { clearTimeout(qt); if (searchText !== q.value.trim().toLowerCase()) runSearch(q.value); else nextHit(); }
            if (e.key === 'Escape') { q.value = ''; runSearch(''); q.blur(); }
        });
        q.addEventListener('keyup', e => e.stopPropagation());
        q.addEventListener('keypress', e => e.stopPropagation());
        bar.addEventListener('mousedown', e => e.stopPropagation());

        // przesuwanie paska za uchwyt ⠿ (pozycja zapamiętywana względem okna depozytu)
        const grip = bar.querySelector('.dp-grip');
        let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
        grip.addEventListener('mousedown', e => {
            if (e.button !== 0) return;
            dragging = true;
            sx = e.clientX; sy = e.clientY; ox = bar.offsetLeft; oy = bar.offsetTop;
            e.preventDefault();
            e.stopPropagation();
        });
        document.addEventListener('mousemove', e => {
            if (!dragging) return;
            const depo = document.getElementById('depo');
            if (!depo) return;
            const r = depo.getBoundingClientRect();
            const left = ox + e.clientX - sx, top = oy + e.clientY - sy;
            bar.style.left = left + 'px';
            bar.style.top = top + 'px';
            cfg.barOff = { x: Math.round(left - r.left), y: Math.round(top - r.top) };
        });
        document.addEventListener('mouseup', () => {
            if (!dragging) return;
            dragging = false;
            saveCfg();
        });
        grip.addEventListener('dblclick', () => { cfg.barOff = null; saveCfg(); placeBar(); });
        barDragging = () => dragging;
    }
    let barDragging = () => false;
    function setSortProgress(i, n) {
        if (!goBtn) return;
        goBtn.classList.add('dp-running');
        goBtn.textContent = 'Przerwij (' + i + '/' + n + ')';
    }
    function refreshSortButton() {
        if (!goBtn) return;
        goBtn.classList.toggle('dp-running', busy);
        goBtn.textContent = busy ? 'Przerwij' : 'Sortuj';
    }
    function placeBar() {
        if (!bar) return;
        const depo = document.getElementById('depo');
        const show = isActive() && depo && depo.offsetParent !== null;
        bar.style.display = show ? 'flex' : 'none';
        if (!show) return;
        const l2 = bar.querySelector('.dp-line2');
        if (l2) l2.style.display = isClan() ? 'none' : '';
        if (barDragging()) return;
        const r = depo.getBoundingClientRect();
        let left, top;
        if (cfg.barOff) {
            left = r.left + cfg.barOff.x;
            top = r.top + cfg.barOff.y;
        } else {
            left = r.left;
            top = r.top - bar.offsetHeight - 4;
        }
        // pilnujemy, żeby pasek nie uciekł poza ekran
        left = Math.max(0, Math.min(left, window.innerWidth - Math.min(bar.offsetWidth || 200, window.innerWidth)));
        top = Math.max(0, Math.min(top, window.innerHeight - (bar.offsetHeight || 24)));
        bar.style.left = left + 'px';
        bar.style.top = top + 'px';
    }

    function buildSettings() {
        const btn = document.createElement('div');
        btn.id = 'dp-btn';
        btn.textContent = 'ND';
        btn.title = 'New Depo (przeciągnij, aby przesunąć)';
        btn.style.left = cfg.btn.x + 'px';
        btn.style.top = cfg.btn.y + 'px';
        const set = document.createElement('div');
        set.id = 'dp-set';
        set.innerHTML =
            '<b>New Depo</b>' +
            '<label><input type="checkbox" class="dp-en"> Włączony</label>' +
            '<label>Przerwa między ruchami (ms) <input type="number" class="dp-delay" min="0" max="500" step="10"></label>' +
            '<small>Jeśli gra pokazuje komunikat o zbyt częstych połączeniach, zwiększ przerwę. 0 = bez przerwy.</small>';
        document.body.appendChild(btn);
        document.body.appendChild(set);
        const en = set.querySelector('.dp-en'), dl = set.querySelector('.dp-delay');
        const paint = () => { en.checked = cfg.enabled; dl.value = cfg.delay; btn.classList.toggle('off', !cfg.enabled); };
        paint();
        ndPaint = paint;
        en.addEventListener('change', () => { cfg.enabled = en.checked; saveCfg(); paint(); if (!cfg.enabled) clearSelection(); });
        dl.addEventListener('change', () => {
            let v = parseInt(dl.value, 10);
            if (!isFinite(v)) v = 100;
            cfg.delay = Math.max(0, Math.min(500, v));
            saveCfg(); paint();
        });
        dl.addEventListener('keydown', e => e.stopPropagation());

        let dragging = false, moved = false, sx = 0, sy = 0, ox = 0, oy = 0;
        btn.addEventListener('mousedown', e => { dragging = true; moved = false; sx = e.clientX; sy = e.clientY; ox = btn.offsetLeft; oy = btn.offsetTop; e.preventDefault(); });
        document.addEventListener('mousemove', e => {
            if (!dragging) return;
            const dx = e.clientX - sx, dy = e.clientY - sy;
            if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
            btn.style.left = (ox + dx) + 'px'; btn.style.top = (oy + dy) + 'px';
        });
        document.addEventListener('mouseup', () => {
            if (!dragging) return;
            dragging = false;
            if (moved) { cfg.btn = { x: btn.offsetLeft, y: btn.offsetTop }; saveCfg(); return; }
            const show = set.style.display !== 'block';
            set.style.display = show ? 'block' : 'none';
            set.style.left = (btn.offsetLeft + 32) + 'px';
            set.style.top = btn.offsetTop + 'px';
        });
    }

    // ===================== start =====================
    function hookG() {
        if (typeof window._g !== 'function' || window._g.__dp) return false;
        origG = window._g;
        const wrapped = function (task) {
            try {
                if (!internal && isActive() && typeof task === 'string' && interceptMove(task)) return;
            } catch (e) { /* w razie błędu gra działa jak zwykle */ }
            return origG.apply(this, arguments);
        };
        wrapped.__dp = true;
        window._g = wrapped;
        return true;
    }

    const timer = setInterval(() => {
        const g = window.g;
        if (!(g && g.init > 4 && g.item && typeof window._g === 'function')) return;
        clearInterval(timer);
        hookG();
        css();
        buildBar();
        buildSettings();
        bindDrag();
        bindMouse();
        // Pętla odświeżania działa tylko wtedy, gdy depozyt jest otwarty. Uruchamia ją otwarcie depozytu
        // (dane „depo” / „clan_depo” z serwera), a po zamknięciu okna sama się zatrzymuje.
        let loop = null;
        const tick = () => {
            placeBar();
            if (depoOpen()) { paintSelection(); if (searchText) paintSearch(); paintRulesLine(); return; }
            if (selected.size) selected.clear();
            if (searchText) {
                searchText = '';
                const q = bar && bar.querySelector('.dp-q');
                if (q) q.value = '';
                if (searchInfo) searchInfo.textContent = '';
                paintSearch(); // zdejmuje przyciemnienie i liczniki z kart
            }
            const depo = document.getElementById('depo');
            if (!depo || depo.offsetParent === null) { clearInterval(loop); loop = null; }
        };
        const startLoop = () => { if (!loop) loop = setInterval(tick, 300); tick(); };
        hjEvents().on('data', d => { if (d.depo || d.clan_depo) setTimeout(startLoop, 0); });
        if (depoOpen()) startLoop();
    }, 500);

    // dostęp do testów
    let ndPaint = null;
    window.NewDepo = {
        setEnabled(v) { cfg.enabled = !!v; saveCfg(); if (ndPaint) ndPaint(); if (!cfg.enabled) clearSelection(); },
        setDelay(n) {
            n = parseInt(n, 10);
            cfg.delay = Math.max(0, Math.min(500, isFinite(n) ? n : 100));
            saveCfg(); if (ndPaint) ndPaint();
        },
        setRareFirst(v) { cfg.rareFirst = !!v; saveCfg(); },
        openRules: () => toggleRulesWindow(),
        planRules, startRules, cfg, runSearch, nextHit, planMoves, toDisp, toSrv, planSort, swapItems, mergeItems, moveGroup, interceptMove, selected, isBusy: () => busy };
})();
