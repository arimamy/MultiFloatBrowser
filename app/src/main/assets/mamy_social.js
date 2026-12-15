// ==UserScript==
// @name         Mamy_social_8Sessions
// @namespace    http://tampermonkey.net/
// @version      1.3
// @description  Script autonome pour 8 sessions : clic Suivre IG, retour pr.social sans pause, reprise Tâche en cours / Continuer, Vérifier mon abonnement, fermeture (X) et tâche suivante.
// @match        https://pr.social/*
// @match        https://www.instagram.com/*
// @match        https://instagram.com/*
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';

    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
    const textOf = (el) => (el && el.innerText ? el.innerText : (el && el.textContent ? el.textContent : '')).trim();
    const norm = (s) => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();

    function getSessionId() {
        try {
            if (!window.name || !window.name.startsWith('MS8_')) {
                window.name = 'MS8_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
            }
            return window.name;
        } catch (e) {
            return 'MS8_DEFAULT';
        }
    }

    const SID = getSessionId();
    const STATE_KEY = 'MS8_FLOW_' + SID;
    const FALLBACK_FLOW_KEY = 'MS8_LAST_FLOW';
    const DONE_KEY = 'MS8_DONE_' + SID;
    const SKIP_KEY = 'MS8_SKIP_' + SID;
    const HUD_POS_KEY = 'MS8_HUD_POS_' + SID;
    const TASKS_FALLBACK_URL = 'https://pr.social/tasks';

    function loadJSON(key, fallback) {
        try {
            const raw = sessionStorage.getItem(key) || localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch (e) {
            return fallback;
        }
    }

    function saveJSON(key, val) {
        try {
            const s = JSON.stringify(val);
            sessionStorage.setItem(key, s);
            localStorage.setItem(key, s);
        } catch (e) {}
    }

    function removeKey(key) {
        try {
            sessionStorage.removeItem(key);
            localStorage.removeItem(key);
        } catch (e) {}
    }

    function getFlow() {
        let st = loadJSON(STATE_KEY, null);
        if (!st || !st.ts || Date.now() - st.ts > 600000) {
            st = loadJSON(FALLBACK_FLOW_KEY, null);
        }
        if (!st || !st.ts || Date.now() - st.ts > 600000) {
            removeKey(STATE_KEY);
            removeKey(FALLBACK_FLOW_KEY);
            return null;
        }
        return st;
    }

    function setFlow(patch) {
        const prev = getFlow() || {};
        const next = { ...prev, ...patch, paused: false, ts: Date.now() };
        saveJSON(STATE_KEY, next);
        saveJSON(FALLBACK_FLOW_KEY, next);
    }

    function clearFlow() {
        removeKey(STATE_KEY);
        removeKey(FALLBACK_FLOW_KEY);
    }

    function getDoneCount() {
        const v = parseInt(loadJSON(DONE_KEY, 0), 10);
        return Number.isFinite(v) && v >= 0 ? v : 0;
    }

    function setDoneCount(n) {
        saveJSON(DONE_KEY, Math.max(0, n));
    }

    function getSkippedSet() {
        const arr = loadJSON(SKIP_KEY, []);
        return new Set(Array.isArray(arr) ? arr : []);
    }

    function addSkippedTask(taskKey) {
        if (!taskKey) return;
        const set = getSkippedSet();
        set.add(taskKey);
        saveJSON(SKIP_KEY, [...set].slice(-80));
    }

    function resetSessionCounters() {
        setDoneCount(0);
        removeKey(SKIP_KEY);
        clearFlow();
    }

    function isVisible(el) {
        if (!el || !el.isConnected) return false;
        const r = el.getBoundingClientRect();
        if (r.width < 4 || r.height < 4) return false;
        const cs = getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity || '1') > 0.05;
    }

    function realTap(el) {
        if (!el || !isVisible(el)) return false;
        try { el.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e) {}
        try { el.focus({ preventScroll: true }); } catch (e) {}

        const r = el.getBoundingClientRect();
        const x = Math.round(r.left + r.width / 2);
        const y = Math.round(r.top + r.height / 2);

        try {
            if (typeof Touch !== 'undefined' && typeof TouchEvent !== 'undefined') {
                const t = new Touch({
                    identifier: 1,
                    target: el,
                    clientX: x,
                    clientY: y,
                    pageX: x + window.scrollX,
                    pageY: y + window.scrollY,
                    radiusX: 8,
                    radiusY: 8,
                    force: 1
                });
                el.dispatchEvent(new TouchEvent('touchstart', {
                    bubbles: true, cancelable: true, view: window,
                    touches: [t], targetTouches: [t], changedTouches: [t]
                }));
                el.dispatchEvent(new TouchEvent('touchend', {
                    bubbles: true, cancelable: true, view: window,
                    touches: [], targetTouches: [], changedTouches: [t]
                }));
            }
        } catch (e) {}

        for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
            try {
                if (type.startsWith('pointer') && typeof PointerEvent !== 'undefined') {
                    el.dispatchEvent(new PointerEvent(type, {
                        bubbles: true, cancelable: true, view: window,
                        clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true
                    }));
                } else {
                    el.dispatchEvent(new MouseEvent(type, {
                        bubbles: true, cancelable: true, view: window,
                        clientX: x, clientY: y, button: 0, buttons: type.endsWith('down') ? 1 : 0
                    }));
                }
            } catch (e) {}
        }

        try { el.click(); } catch (e) {}
        return true;
    }

    // ═══════════════════════════════════════════════════════════════
    // MODULE INSTAGRAM : CLIC SUR "SUIVRE / S'ABONNER" PUIS RETOUR PR.SOCIAL
    // ═══════════════════════════════════════════════════════════════
    const host = window.location.hostname.toLowerCase();

    if (host.includes('instagram.com')) {
        let returnedOnce = false;

        function goBackToPrSocial(resultStatus) {
            if (returnedOnce) return;
            returnedOnce = true;

            const flow = getFlow();
            const backUrl = (flow && flow.returnUrl) ? flow.returnUrl : TASKS_FALLBACK_URL;

            setFlow({
                phase: 'RETURN_TO_PR',
                autoResume: true,
                paused: false,
                igResult: resultStatus,
                fromIgAt: Date.now()
            });

            try {
                if (window.opener && !window.opener.closed) {
                    try { window.opener.focus(); } catch (e) {}
                    window.close();
                    return;
                }
            } catch (e) {}

            setTimeout(() => {
                try {
                    if (window.history.length > 1 && document.referrer && document.referrer.includes('pr.social')) {
                        window.history.back();
                        setTimeout(() => {
                            if (window.location.hostname.includes('instagram.com')) {
                                window.location.replace(backUrl);
                            }
                        }, 1100);
                    } else {
                        window.location.replace(backUrl);
                    }
                } catch (e) {
                    window.location.replace(backUrl);
                }
            }, 350);
        }

        const isFollowBtnLabel = (s) => /^(suivre|follow|s'abonner|follow back)$/i.test(norm(s));
        const isAlreadyFollowingLabel = (s) => /^(abonné\(e\)|abonnée|abonné|suivi\(e\)|suivie|suivi|following|requested|demandé)$/i.test(norm(s));

        function scoreFollowCandidate(el) {
            if (!isVisible(el) || el.closest('[role="dialog"]')) return -1;
            const raw = textOf(el);
            const n = norm(raw);
            const aria = norm(el.getAttribute('aria-label') || '');
            if (!isFollowBtnLabel(n) && !isFollowBtnLabel(aria)) return -1;
            if (el.disabled || el.getAttribute('aria-disabled') === 'true') return -1;

            const r = el.getBoundingClientRect();
            if (r.width < 30 || r.height < 16 || r.height > 120) return -1;

            let score = 10;
            if (r.top < window.innerHeight * 0.78) score += 20;
            if (el.tagName === 'BUTTON') score += 15;
            if (n === 'suivre' || n === 'follow') score += 10;
            return score;
        }

        function findIgFollowButton() {
            const nodes = [...document.querySelectorAll('button, div[role="button"], a[role="button"], span')];
            let best = null;
            let bestScore = -1;

            for (const el of nodes) {
                const target = (el.tagName === 'SPAN')
                    ? (el.closest('button, div[role="button"], a[role="button"]') || el.parentElement)
                    : el;
                const sc = scoreFollowCandidate(target);
                if (sc > bestScore) {
                    bestScore = sc;
                    best = target;
                }
            }
            return best;
        }

        function hasIgAlreadyFollowed() {
            const nodes = [...document.querySelectorAll('button, div[role="button"], a[role="button"]')];
            return nodes.some((el) => isVisible(el) && !el.closest('[role="dialog"]') && isAlreadyFollowingLabel(textOf(el)));
        }

        async function runIgFollowFlow() {
            const flow = getFlow();
            if (!flow || (flow.phase !== 'IN_IG' && flow.phase !== 'OPENING_IG')) return;

            setFlow({ phase: 'IN_IG', autoResume: true, paused: false });
            await sleep(rand(1200, 1700));

            const deadline = Date.now() + 8500;
            let btn = null;
            while (Date.now() < deadline) {
                btn = findIgFollowButton();
                if (btn) break;
                if (hasIgAlreadyFollowed()) {
                    await sleep(600);
                    goBackToPrSocial('ALREADY_FOLLOWED');
                    return;
                }
                const bodyN = norm(document.body ? document.body.innerText : '');
                if (bodyN.includes("page n'est malheureusement pas disponible") || bodyN.includes("page isn't available")) {
                    await sleep(600);
                    goBackToPrSocial('UNAVAILABLE');
                    return;
                }
                await sleep(300);
            }

            if (btn) {
                await sleep(rand(450, 800));
                realTap(btn);
                try {
                    const innerSpan = btn.querySelector('span');
                    if (innerSpan && isVisible(innerSpan)) {
                        innerSpan.click();
                    }
                } catch (e) {}

                const confirmDeadline = Date.now() + 3000;
                let confirmed = false;
                while (Date.now() < confirmDeadline) {
                    await sleep(300);
                    if (hasIgAlreadyFollowed() || isAlreadyFollowingLabel(textOf(btn))) {
                        confirmed = true;
                        break;
                    }
                }
                await sleep(confirmed ? rand(900, 1300) : rand(1200, 1600));
                goBackToPrSocial(confirmed ? 'FOLLOWED' : 'CLICKED');
                return;
            }

            await sleep(500);
            goBackToPrSocial('NO_BTN');
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', runIgFollowFlow, { once: true });
        } else {
            runIgFollowFlow();
        }
        return;
    }

    // ═══════════════════════════════════════════════════════════════
    // MODULE PR.SOCIAL : SÉLECTION 1 TÂCHE -> COMMENCER -> LIEN IG -> RETOUR (X)
    // ═══════════════════════════════════════════════════════════════
    if (!host.includes('pr.social')) return;

    let running = false;
    let paused = false;
    let cycleToken = 0;
    let statusText = 'Prêt';
    let lastAttemptedTaskKey = null;
    let sameTaskFailCount = 0;
    let loopBusy = false;

    function isTasksPage() {
        if (/\/tasks(\/|$|\?)/i.test(window.location.pathname)) return true;
        const n = norm(document.body ? document.body.innerText : '');
        const hasCards = n.includes('abonnement sur instagram') || n.includes("s'abonner sur instagram");
        const isHomeOnly = n.includes('retire possible à partir de') || n.includes('7 derniers jours');
        return hasCards && !isHomeOnly;
    }

    function readPrBalance() {
        const txt = document.body ? document.body.innerText : '';
        const m = txt.match(/Aujourd['’']hui\s*\$?([\d.]+)/i) || txt.match(/\$([\d.]+)/);
        return m ? parseFloat(m[1]) || 0 : 0;
    }

    function setStatus(msg) {
        statusText = msg;
        if (typeof window.__ms8Render === 'function') window.__ms8Render();
    }

    function canContinue(tok) {
        return running && !paused && tok === cycleToken && isTasksPage();
    }

    async function waitStep(ms, label, tok) {
        const end = Date.now() + ms;
        while (Date.now() < end && running && tok === cycleToken && isTasksPage()) {
            if (paused) {
                paused = false;
            }
            const rem = Math.max(1, Math.ceil((end - Date.now()) / 1000));
            setStatus(`${label} (${rem}s)`);
            await sleep(250);
        }
    }

    function getTaskModal() {
        const candidates = [...document.querySelectorAll('.tk-m, [role="dialog"], [aria-modal="true"], div[class*="modal"], div[class*="sheet"], div[class*="drawer"]')];
        for (let i = candidates.length - 1; i >= 0; i--) {
            const el = candidates[i];
            if (!isVisible(el) || el.id === 'ms8-hud' || el.closest('#ms8-hud')) continue;
            const n = norm(textOf(el));
            if (!n || n.length > 2600) continue;
            if (
                el.querySelector('button[data-go="start"], button[data-go="apicheck"], a[data-go="do-open"], button[data-action="close"]') ||
                n.includes('commencer') ||
                n.includes('vérifier mon abonnement') ||
                n.includes('en vérification') ||
                n.includes('toutes les places sont prises')
            ) {
                return el;
            }
        }
        const startBtn = document.querySelector('button[data-go="start"], button[data-go="apicheck"], a[data-go="do-open"]');
        if (startBtn && isVisible(startBtn) && !startBtn.closest('#ms8-hud')) {
            return startBtn.closest('div[class*="modal"], div[class*="sheet"], div[class*="drawer"], .tk-m') || startBtn.parentElement;
        }
        return null;
    }

    async function waitForModal(maxMs, tok) {
        const start = Date.now();
        while (Date.now() - start < maxMs && canContinue(tok)) {
            const m = getTaskModal();
            if (m) return m;
            await sleep(200);
        }
        return null;
    }

    function clickModalCloseX() {
        const modal = getTaskModal() || document;
        const closeBtn =
            modal.querySelector('button[data-action="close"]') ||
            [...modal.querySelectorAll('button, div[role="button"], span, a')].find((el) => {
                if (!isVisible(el) || el.closest('#ms8-hud')) return false;
                const t = textOf(el);
                const aria = norm(el.getAttribute('aria-label') || '');
                const cls = norm(el.className || '');
                return t === '×' || t === '✕' || t === 'X' || aria.includes('close') || aria.includes('fermer') || cls.includes('close');
            });
        if (closeBtn) {
            return realTap(closeBtn);
        }
        return false;
    }

    function clickNextTaskOrClose() {
        if (getTaskModal() && clickModalCloseX()) {
            return true;
        }
        const btns = [...document.querySelectorAll('button, a, div[role="button"]')].filter((el) => isVisible(el) && !el.closest('#ms8-hud'));
        const nextBtn = btns.find((el) => {
            const n = norm(textOf(el));
            return n === 'prochaine tâche' || n === 'tâche suivante' || n === 'next task';
        });
        if (nextBtn) {
            return realTap(nextBtn);
        }
        return false;
    }

    function findStartButton() {
        const scope = getTaskModal() || document;
        const explicit = scope.querySelector('button[data-go="start"]');
        if (explicit && isVisible(explicit)) return explicit;

        const btns = [...scope.querySelectorAll('button, div[role="button"], a[role="button"]')];
        return btns.find((el) => {
            if (!isVisible(el) || el.closest('#ms8-hud')) return false;
            const n = norm(textOf(el));
            return n.startsWith('commencer') || n === 'start';
        }) || null;
    }

    function findVerifyButton() {
        const scope = getTaskModal() || document;
        const explicit = scope.querySelector('button[data-go="apicheck"]');
        if (explicit && isVisible(explicit)) return explicit;

        const btns = [...scope.querySelectorAll('button, div[role="button"]')];
        return btns.find((el) => {
            if (!isVisible(el) || el.closest('#ms8-hud')) return false;
            const n = norm(textOf(el));
            return n.includes('vérifier') || n.includes('verify');
        }) || null;
    }

    function findContinueActiveTaskButton() {
        const nodes = [...document.querySelectorAll('button, a, div[role="button"], span')];
        for (const el of nodes) {
            if (!isVisible(el) || el.closest('#ms8-hud')) continue;
            const n = norm(textOf(el));
            if (n === 'continuer' || n === 'continue') {
                const wrap = el.closest('button, a, div[role="button"]') || el;
                const wrapText = norm(textOf(wrap.parentElement || wrap));
                if (wrapText.includes('tâche en cours') || wrapText.includes('abonnement sur instagram') || n === 'continuer' || n === 'continue') {
                    return wrap;
                }
            }
        }
        return null;
    }

    function findInstagramTaskLink() {
        const scope = getTaskModal() || document;
        const explicit = scope.querySelector('a[data-go="do-open"]');
        if (explicit && isVisible(explicit) && explicit.href) return explicit;

        const links = [...scope.querySelectorAll('a[href]')];
        return links.find((a) => {
            if (!isVisible(a) || a.closest('#ms8-hud')) return false;
            const h = (a.href || '').toLowerCase();
            return h.includes('instagram.com');
        }) || null;
    }

    async function waitForInstagramLink(maxMs, tok) {
        const start = Date.now();
        while (Date.now() - start < maxMs && canContinue(tok)) {
            const a = findInstagramTaskLink();
            if (a && a.href) return a;
            await sleep(250);
        }
        return null;
    }

    function pickSingleInstagramTask() {
        const skipped = getSkippedSet();
        const scope = document.querySelector('#app, main') || document.body;
        const nodes = [...scope.querySelectorAll('button, div[role="button"], a, li, div')];

        const candidates = [];
        const seen = new Set();

        for (const el of nodes) {
            if (!isVisible(el) || el.closest('#ms8-hud') || getTaskModal()?.contains(el)) continue;
            const raw = textOf(el);
            const n = norm(raw);
            if (n.length < 12 || n.length > 360) continue;

            const igMatches = n.match(/(?:abonnement|s'abonner)\s+sur\s+instagram/g) || [];
            if (igMatches.length !== 1) continue;
            if (n.includes('tiktok') || n.includes('youtube') || n.includes('telegram') || n.includes('commentaire')) continue;

            const handleMatch = raw.match(/@[a-zA-Z0-9._]+/);
            const taskKey = handleMatch ? handleMatch[0].toLowerCase() : n.slice(0, 60);
            if (seen.has(taskKey)) continue;
            seen.add(taskKey);

            if (skipped.has(taskKey)) continue;

            const childIgCount = [...el.querySelectorAll('div, a, button, li')].filter((ch) => {
                const cn = norm(textOf(ch));
                return cn.length >= 12 && cn.length <= 360 && ((cn.match(/(?:abonnement|s'abonner)\s+sur\s+instagram/g) || []).length === 1);
            }).length;
            if (childIgCount > 0) continue;

            const placesMatch = n.match(/places?\s*[:·]?\s*([\d\s,]+)/i);
            const places = placesMatch ? parseInt(placesMatch[1].replace(/[\s,]/g, ''), 10) || 0 : 0;

            candidates.push({ el, taskKey, places });
        }

        if (candidates.length === 0) return null;
        candidates.sort((a, b) => b.places - a.places);
        return candidates[0];
    }

    async function openTaskCard(taskObj, tok) {
        const card = taskObj.el;
        const innerInteractive = card.querySelector('button, a, [role="button"]');
        const targets = [];

        if (innerInteractive && isVisible(innerInteractive)) targets.push(innerInteractive);
        const titleEl = [...card.querySelectorAll('span, div, p, b, strong')].find((x) => isVisible(x) && norm(textOf(x)).includes('abonnement sur instagram'));
        if (titleEl) targets.push(titleEl);
        targets.push(card);

        for (const t of targets) {
            if (!canContinue(tok)) return null;
            realTap(t);
            const modal = await waitForModal(1100, tok);
            if (modal) return modal;
        }
        return null;
    }

    function installWindowOpenHook() {
        if (window.__ms8WinOpenHooked) return;
        window.__ms8WinOpenHooked = true;
        const origOpen = window.open;
        window.open = function (url) {
            const flow = getFlow();
            if (flow && (flow.phase === 'OPENING_IG' || flow.autoResume) && url) {
                try {
                    const absUrl = new URL(String(url), window.location.href).href;
                    setFlow({ phase: 'IN_IG', autoResume: true, paused: false, igUrl: absUrl, returnUrl: window.location.href });
                    window.location.assign(absUrl);
                    return window;
                } catch (e) {}
            }
            return origOpen ? origOpen.apply(window, arguments) : null;
        };
    }

    installWindowOpenHook();

    async function handleReturnFromInstagram(tok) {
        const flow = getFlow();
        const hasActiveBanner = Boolean(findContinueActiveTaskButton());
        if (!flow && !hasActiveBanner) return;
        if (flow && !['RETURN_TO_PR', 'OPENING_IG', 'IN_IG'].includes(flow.phase) && !hasActiveBanner) return;

        paused = false;
        running = true;

        const finishedTaskKey = flow && flow.taskKey ? flow.taskKey : null;
        const balBefore = flow && typeof flow.balBefore === 'number' ? flow.balBefore : readPrBalance();
        clearFlow();

        setStatus('Retour pr.social...');
        await sleep(1100);
        if (!canContinue(tok)) return;

        if (!getTaskModal()) {
            const contBtn = findContinueActiveTaskButton();
            if (contBtn) {
                setStatus('Clic Continuer tâche...');
                realTap(contBtn);
                await waitForModal(2400, tok);
                if (!canContinue(tok)) return;
            }
        }

        const verifyBtn = findVerifyButton();
        if (verifyBtn) {
            setStatus('Clic Vérifier abonnement...');
            await sleep(rand(900, 1400));
            if (!canContinue(tok)) return;
            realTap(verifyBtn);
            await sleep(rand(1700, 2300));
        }

        const balAfter = readPrBalance();
        const modalAfter = getTaskModal();
        const modalNorm = norm(modalAfter ? textOf(modalAfter) : '');
        const pageNorm = norm(document.body ? document.body.innerText : '');
        const accepted =
            balAfter > balBefore ||
            modalNorm.includes('en vérification') ||
            modalNorm.includes('envoyée pour vérification') ||
            pageNorm.includes('envoyée pour vérification') ||
            (flow && (flow.igResult === 'FOLLOWED' || flow.igResult === 'ALREADY_FOLLOWED' || flow.igResult === 'CLICKED'));

        if (accepted) {
            setDoneCount(getDoneCount() + 1);
            sameTaskFailCount = 0;
        } else if (finishedTaskKey) {
            addSkippedTask(finishedTaskKey);
        }

        if (typeof window.__ms8Render === 'function') window.__ms8Render();

        setStatus('Fermeture (X) -> liste...');
        await sleep(rand(900, 1300));
        if (!canContinue(tok)) return;
        clickNextTaskOrClose();
        await sleep(rand(800, 1200));
    }

    async function mainLoop(tok) {
        if (loopBusy) return;
        loopBusy = true;

        try {
            if (!isTasksPage()) {
                setStatus("Ouvre l'onglet Tâches");
                return;
            }

            await handleReturnFromInstagram(tok);
            if (!canContinue(tok)) return;

            let emptyTries = 0;

            while (canContinue(tok)) {
                try {
                    if (getTaskModal()) {
                        const vBtn = findVerifyButton();
                        if (vBtn && norm(textOf(vBtn)).includes('vérifier')) {
                            realTap(vBtn);
                            await sleep(1400);
                        }
                        clickModalCloseX();
                        await sleep(900);
                    }

                    await waitStep(rand(1200, 1700), 'Recherche tâche IG', tok);
                    if (!canContinue(tok)) return;

                    const task = pickSingleInstagramTask();
                    if (!task) {
                        emptyTries++;
                        if (emptyTries >= 4) {
                            setStatus('Aucune tâche IG disponible');
                            await sleep(2500);
                            emptyTries = 0;
                        } else {
                            await sleep(1200);
                        }
                        continue;
                    }

                    emptyTries = 0;

                    if (task.taskKey === lastAttemptedTaskKey) {
                        sameTaskFailCount++;
                        if (sameTaskFailCount >= 2) {
                            addSkippedTask(task.taskKey);
                            sameTaskFailCount = 0;
                            continue;
                        }
                    } else {
                        lastAttemptedTaskKey = task.taskKey;
                        sameTaskFailCount = 0;
                    }

                    setStatus(`Ouverture ${task.taskKey}`);
                    const modal = await openTaskCard(task, tok);
                    if (!canContinue(tok)) return;

                    if (!modal) {
                        addSkippedTask(task.taskKey);
                        continue;
                    }

                    const modalN = norm(textOf(modal));
                    if (modalN.includes('toutes les places sont prises')) {
                        addSkippedTask(task.taskKey);
                        clickModalCloseX();
                        await sleep(800);
                        continue;
                    }

                    const startBtn = findStartButton();
                    if (startBtn) {
                        setStatus('Clic Commencer');
                        await sleep(rand(1000, 1500));
                        if (!canContinue(tok)) return;
                        realTap(startBtn);
                        await sleep(rand(1200, 1700));
                    }

                    setStatus('Récupération lien IG');
                    const igLink = await waitForInstagramLink(4500, tok);
                    if (!canContinue(tok)) return;

                    if (!igLink || !igLink.href) {
                        addSkippedTask(task.taskKey);
                        clickModalCloseX();
                        await sleep(800);
                        continue;
                    }

                    const targetIgUrl = igLink.href;
                    const balBefore = readPrBalance();

                    setFlow({
                        phase: 'OPENING_IG',
                        autoResume: true,
                        paused: false,
                        taskKey: task.taskKey,
                        igUrl: targetIgUrl,
                        balBefore: balBefore,
                        returnUrl: window.location.href
                    });

                    setStatus('Ouverture Instagram...');
                    await sleep(rand(700, 1100));
                    if (!canContinue(tok)) return;

                    setFlow({ phase: 'IN_IG', autoResume: true, paused: false });
                    realTap(igLink);

                    await sleep(500);
                    if (window.location.href.includes('pr.social')) {
                        window.location.assign(targetIgUrl);
                    }
                    return;
                } catch (e) {
                    setStatus('Erreur temporaire');
                    await sleep(1200);
                }
            }
        } finally {
            loopBusy = false;
        }
    }

    function startEngine(tokValue) {
        running = true;
        paused = false;
        cycleToken = typeof tokValue === 'number' ? tokValue : (cycleToken + 1);
        setFlow({ autoResume: true, paused: false });
        if (typeof window.__ms8Render === 'function') window.__ms8Render();
        mainLoop(cycleToken);
    }
    
    // ═══════════════════════════════════════════════════════════════
    // INTERFACE FLOTTANTE AUTONOME (BLEU GAMING - PAR SESSION)
    // ═══════════════════════════════════════════════════════════════
    function mountHUD() {
        if (!document.body || !isTasksPage()) {
            const old = document.getElementById('ms8-hud');
            if (old) old.remove();
            return;
        }

        const pending = getFlow();
        const hasActiveBanner = Boolean(findContinueActiveTaskButton());
        const shouldAutoResume = Boolean((pending && pending.autoResume) || hasActiveBanner);

        if (shouldAutoResume) {
            paused = false;
        }

        if (!document.getElementById('ms8-hud')) {
            if (!document.getElementById('ms8-hud-css')) {
                const style = document.createElement('style');
                style.id = 'ms8-hud-css';
                style.textContent = `
                    #ms8-hud {
                        position: fixed;
                        bottom: 68px;
                        left: 50%;
                        transform: translateX(-50%);
                        width: 90vw;
                        max-width: 340px;
                        background: linear-gradient(160deg, #050c1d 0%, #0a1b42 60%, #040812 100%);
                        border: 1.5px solid #00d4ff;
                        border-radius: 11px;
                        padding: 8px 10px;
                        font-family: system-ui, -apple-system, sans-serif;
                        color: #f0f9ff;
                        z-index: 2147483647;
                        box-shadow: 0 0 16px rgba(0, 212, 255, 0.35);
                        font-size: 11px;
                        user-select: none;
                    }
                    #ms8-hud.free-pos { transform: none; }
                    #ms8-hud.mini .ms8-body { display: none; }
                    .ms8-top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; cursor: grab; touch-action: none; }
                    #ms8-hud.mini .ms8-top { margin-bottom: 0; }
                    .ms8-title { font-weight: 800; font-size: 12px; color: #fff; }
                    .ms8-badge { font-size: 9px; font-weight: 800; padding: 2px 7px; border-radius: 999px; background: #0c2248; border: 1px solid #38bdf8; color: #bae6fd; }
                    .ms8-badge.on { background: #0284c7; border-color: #00f0ff; color: #fff; }
                    #ms8-mini { background: #0d2752; border: 1px solid #38bdf8; color: #fff; border-radius: 5px; width: 20px; height: 18px; cursor: pointer; font-size: 11px; line-height: 1; padding: 0; }
                    .ms8-row { display: flex; gap: 6px; margin-bottom: 6px; }
                    .ms8-box { flex: 1; background: rgba(4, 12, 30, 0.85); border: 1px solid #1d4ed8; border-radius: 6px; padding: 4px 7px; }
                    .ms8-lbl { display: block; font-size: 9px; color: #7dd3fc; font-weight: 700; text-transform: uppercase; }
                    .ms8-val { font-size: 12px; font-weight: 800; color: #fff; }
                    .ms8-st { background: rgba(4, 12, 30, 0.85); border: 1px solid #0369a1; border-radius: 6px; padding: 4px 7px; font-size: 10px; color: #e0f2fe; margin-bottom: 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                    .ms8-btns { display: flex; gap: 6px; }
                    .ms8-btn { flex: 1; height: 27px; border-radius: 6px; border: 1px solid #38bdf8; font-weight: 800; font-size: 10px; cursor: pointer; text-transform: uppercase; }
                    #ms8-start { background: linear-gradient(90deg, #0284c7, #2563eb); color: #fff; }
                    #ms8-start.stop { background: #1e3a8a; color: #bae6fd; }
                    #ms8-pause { background: #1d4ed8; color: #fff; display: none; }
                    #ms8-reset { flex: 0 0 auto; padding: 0 9px; background: #0b162c; color: #7dd3fc; }
                `;
                (document.head || document.documentElement).appendChild(style);
            }

            const hud = document.createElement('div');
            hud.id = 'ms8-hud';
            hud.innerHTML = `
                <div class="ms8-top" id="ms8-drag">
                    <div style="display:flex;align-items:center;gap:6px;">
                        <span class="ms8-title">Mamy_social</span>
                        <span class="ms8-badge" id="ms8-badge">OFF</span>
                    </div>
                    <button id="ms8-mini" type="button">□</button>
                </div>
                <div class="ms8-body">
                    <div class="ms8-row">
                        <div class="ms8-box"><span class="ms8-lbl">Faites</span><span class="ms8-val" id="ms8-done">0</span></div>
                        <div class="ms8-box"><span class="ms8-lbl">Solde</span><span class="ms8-val" id="ms8-bal">$0.00</span></div>
                    </div>
                    <div class="ms8-st" id="ms8-st">Prêt</div>
                    <div class="ms8-btns">
                        <button class="ms8-btn" id="ms8-start" type="button">START</button>
                        <button class="ms8-btn" id="ms8-pause" type="button">PAUSE</button>
                        <button class="ms8-btn" id="ms8-reset" type="button">RESET</button>
                    </div>
                </div>
            `;
            document.body.appendChild(hud);

            const savedPos = loadJSON(HUD_POS_KEY, null);
            if (savedPos && typeof savedPos.left === 'number' && typeof savedPos.top === 'number') {
                hud.classList.add('free-pos');
                hud.style.left = Math.max(0, Math.min(savedPos.left, window.innerWidth - 120)) + 'px';
                hud.style.top = Math.max(0, Math.min(savedPos.top, window.innerHeight - 60)) + 'px';
                hud.style.bottom = 'auto';
            }

            const dragEl = document.getElementById('ms8-drag');
            let dragging = false, ox = 0, oy = 0;

            function onDown(cx, cy) {
                dragging = true;
                hud.classList.add('free-pos');
                const r = hud.getBoundingClientRect();
                hud.style.left = r.left + 'px';
                hud.style.top = r.top + 'px';
                hud.style.bottom = 'auto';
                ox = cx - r.left;
                oy = cy - r.top;
            }
            function onMove(cx, cy) {
                if (!dragging) return;
                hud.style.left = Math.max(0, Math.min(cx - ox, window.innerWidth - hud.offsetWidth)) + 'px';
                hud.style.top = Math.max(0, Math.min(cy - oy, window.innerHeight - hud.offsetHeight)) + 'px';
            }
            function onUp() {
                if (!dragging) return;
                dragging = false;
                const r = hud.getBoundingClientRect();
                saveJSON(HUD_POS_KEY, { left: Math.round(r.left), top: Math.round(r.top) });
            }

            dragEl.addEventListener('mousedown', (e) => { if (e.target.id !== 'ms8-mini') onDown(e.clientX, e.clientY); });
            document.addEventListener('mousemove', (e) => onMove(e.clientX, e.clientY));
            document.addEventListener('mouseup', onUp);
            dragEl.addEventListener('touchstart', (e) => { if (e.target.id !== 'ms8-mini') onDown(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
            document.addEventListener('touchmove', (e) => { if (dragging) { onMove(e.touches[0].clientX, e.touches[0].clientY); e.preventDefault(); } }, { passive: false });
            document.addEventListener('touchend', onUp);

            document.getElementById('ms8-mini').addEventListener('click', (e) => {
                e.stopPropagation();
                hud.classList.toggle('mini');
                e.target.textContent = hud.classList.contains('mini') ? '_' : '□';
            });

            window.__ms8Render = function () {
                if (!isTasksPage()) {
                    hud.remove();
                    return;
                }
                const doneEl = document.getElementById('ms8-done');
                const balEl = document.getElementById('ms8-bal');
                const stEl = document.getElementById('ms8-st');
                const badgeEl = document.getElementById('ms8-badge');
                const startBtn = document.getElementById('ms8-start');
                const pauseBtn = document.getElementById('ms8-pause');

                if (doneEl) doneEl.textContent = String(getDoneCount());
                if (balEl) balEl.textContent = '$' + readPrBalance().toFixed(2);
                if (stEl) stEl.textContent = statusText;
                if (badgeEl) {
                    badgeEl.textContent = paused ? 'PAUSE' : (running ? 'ACTIF' : 'OFF');
                    badgeEl.className = 'ms8-badge' + (running && !paused ? ' on' : '');
                }
                if (startBtn && pauseBtn) {
                    if (running) {
                        startBtn.textContent = 'STOP';
                        startBtn.classList.add('stop');
                        pauseBtn.style.display = 'block';
                        pauseBtn.textContent = paused ? 'GO' : 'PAUSE';
                    } else {
                        startBtn.textContent = 'START';
                        startBtn.classList.remove('stop');
                        pauseBtn.style.display = 'none';
                    }
                }
            };

            document.getElementById('ms8-start').addEventListener('click', () => {
                if (!running) {
                    startEngine(cycleToken + 1);
                } else {
                    running = false;
                    paused = false;
                    cycleToken++;
                    clearFlow();
                    setStatus('Arrêté');
                    window.__ms8Render();
                }
            });

            document.getElementById('ms8-pause').addEventListener('click', () => {
                if (!running) return;
                paused = !paused;
                window.__ms8Render();
            });

            document.getElementById('ms8-reset').addEventListener('click', () => {
                resetSessionCounters();
                setStatus('Réinitialisé');
                window.__ms8Render();
            });
        }

        window.__ms8Render();

        if (shouldAutoResume && (!running || paused) && !loopBusy) {
            startEngine(cycleToken + 1);
        }
    }

    function boot() {
        mountHUD();
        setInterval(mountHUD, 1500);
    }

    if (document.body) {
        boot();
    } else {
        document.addEventListener('DOMContentLoaded', boot, { once: true });
    }
})();
