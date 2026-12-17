// ==UserScript==
// @name         Mamy_social_8Sessions
// @namespace    http://tampermonkey.net/
// @version      2.4
// @description  Panneau visible sur Instagram (mini-HUD d'état) + clic Suivre sécurisé (popups/Shadow DOM/bouton bleu) + retour forcé vers pr.social/tasks.
// @match        https://pr.social/*
// @match        https://www.instagram.com/*
// @match        https://instagram.com/*
// @match        https://m.instagram.com/*
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';

    if (window.__MS8_BOOTED__) return;
    window.__MS8_BOOTED__ = true;

    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
    const textOf = (el) => (el && (el.innerText || el.textContent) ? (el.innerText || el.textContent) : '').trim();
    const norm = (s) => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();
    const TASKS_URL = 'https://pr.social/tasks';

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

    function findActiveFlowEntry() {
        try {
            const directName = window.name && window.name.startsWith('MS8_') ? window.name : null;
            if (directName) {
                const k = 'MS8_FLOW_' + directName;
                const st = loadJSON(k, null);
                if (st && st.ts && Date.now() - st.ts < 600000) {
                    return { sid: directName, key: k, flow: st };
                }
            }
        } catch (e) {}

        let best = null;
        try {
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (!k || !k.startsWith('MS8_FLOW_')) continue;
                const st = loadJSON(k, null);
                if (!st || !st.ts || Date.now() - st.ts > 600000) continue;
                if (!best || st.ts > best.flow.ts) {
                    best = { sid: k.replace('MS8_FLOW_', ''), key: k, flow: st };
                }
            }
        } catch (e) {}
        return best;
    }

    function getSessionId() {
        const active = findActiveFlowEntry();
        if (active && active.sid) {
            try {
                if (!window.name || !window.name.startsWith('MS8_')) {
                    window.name = active.sid;
                }
            } catch (e) {}
            return active.sid;
        }
        try {
            if (!window.name || !window.name.startsWith('MS8_')) {
                window.name = 'MS8_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
            }
            return window.name;
        } catch (e) {
            return 'MS8_SESSION';
        }
    }

    const SID = getSessionId();
    const FLOW_KEY = 'MS8_FLOW_' + SID;
    const DONE_KEY = 'MS8_DONE_' + SID;
    const SKIP_KEY = 'MS8_SKIP_' + SID;
    const HUD_POS_KEY = 'MS8_POS_' + SID;

    function getFlow() {
        const st = loadJSON(FLOW_KEY, null);
        if (st && st.ts && Date.now() - st.ts <= 600000) return st;
        const active = findActiveFlowEntry();
        return active ? active.flow : null;
    }

    function setFlow(patch) {
        const prev = getFlow() || {};
        const next = { ...prev, ...patch, ts: Date.now() };
        saveJSON(FLOW_KEY, next);
        if (next.sid && next.sid !== SID) {
            saveJSON('MS8_FLOW_' + next.sid, next);
        }
    }

    function clearFlow() {
        removeKey(FLOW_KEY);
        const active = findActiveFlowEntry();
        if (active && active.key) {
            removeKey(active.key);
        }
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

    function resetAllSessionData() {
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

    function queryAllDeep(root = document) {
        const out = [];
        const walk = (node) => {
            if (!node) return;
            const els = node.querySelectorAll ? node.querySelectorAll('*') : [];
            for (const el of els) {
                out.push(el);
                if (el.shadowRoot) walk(el.shadowRoot);
            }
        };
        walk(root);
        return out;
    }

    function realTap(el) {
        if (!el || !isVisible(el)) return false;
        try { el.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e) {}
        try { el.focus({ preventScroll: true }); } catch (e) {}

        const r = el.getBoundingClientRect();
        const x = Math.round(r.left + r.width / 2);
        const y = Math.round(r.top + r.height / 2);

        const topEl = document.elementFromPoint(x, y);
        const targets = [el];
        if (topEl && topEl !== el && (el.contains(topEl) || topEl.contains(el))) {
            targets.unshift(topEl);
        }

        for (const target of targets) {
            try {
                if (typeof Touch !== 'undefined' && typeof TouchEvent !== 'undefined') {
                    const t = new Touch({
                        identifier: Date.now() % 10000,
                        target,
                        clientX: x,
                        clientY: y,
                        pageX: x + window.scrollX,
                        pageY: y + window.scrollY,
                        radiusX: 10,
                        radiusY: 10,
                        force: 1
                    });
                    target.dispatchEvent(new TouchEvent('touchstart', {
                        bubbles: true, cancelable: true, view: window,
                        touches: [t], targetTouches: [t], changedTouches: [t]
                    }));
                    target.dispatchEvent(new TouchEvent('touchend', {
                        bubbles: true, cancelable: true, view: window,
                        touches: [], targetTouches: [], changedTouches: [t]
                    }));
                }
            } catch (e) {}

            for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
                try {
                    if (type.startsWith('pointer') && typeof PointerEvent !== 'undefined') {
                        target.dispatchEvent(new PointerEvent(type, {
                            bubbles: true, cancelable: true, view: window,
                            clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true
                        }));
                    } else {
                        target.dispatchEvent(new MouseEvent(type, {
                            bubbles: true, cancelable: true, view: window,
                            clientX: x, clientY: y, button: 0, buttons: type.endsWith('down') ? 1 : 0
                        }));
                    }
                } catch (e) {}
            }

            try { target.click(); } catch (e) {}
        }
        return true;
    }

    const host = window.location.hostname.toLowerCase();

    // ═══════════════════════════════════════════════════════════════
    // 1. MODULE INSTAGRAM : MINI-HUD VISIBLE + SUIVRE + RETOUR FORCÉ
    // ═══════════════════════════════════════════════════════════════
    if (host.includes('instagram.com')) {
        let igReturned = false;
        let igStatusText = 'Initialisation...';

        function ensureIgHUD() {
            if (!document.body) return;
            if (!document.getElementById('ms8-ig-css')) {
                const style = document.createElement('style');
                style.id = 'ms8-ig-css';
                style.textContent = `
                    #ms8-ig-hud {
                        position: fixed;
                        bottom: 18px;
                        left: 50%;
                        transform: translateX(-50%);
                        width: 90vw;
                        max-width: 320px;
                        background: linear-gradient(160deg, #050c1d 0%, #0a1b42 60%, #040812 100%);
                        border: 1.5px solid #00d4ff;
                        border-radius: 10px;
                        padding: 7px 10px;
                        font-family: system-ui, -apple-system, sans-serif;
                        color: #f0f9ff;
                        z-index: 2147483647;
                        box-shadow: 0 0 16px rgba(0, 212, 255, 0.4);
                        font-size: 11px;
                        user-select: none;
                    }
                    .ms8-ig-top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; }
                    .ms8-ig-title { font-weight: 800; font-size: 11px; color: #fff; }
                    .ms8-ig-badge { font-size: 9px; font-weight: 800; padding: 2px 7px; border-radius: 999px; background: #0284c7; border: 1px solid #00f0ff; color: #fff; }
                    .ms8-ig-st { background: rgba(4, 12, 30, 0.85); border: 1px solid #0369a1; border-radius: 6px; padding: 4px 7px; font-size: 10px; color: #e0f2fe; margin-bottom: 5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                    .ms8-ig-btn { width: 100%; height: 26px; border-radius: 6px; border: 1px solid #38bdf8; background: linear-gradient(90deg, #0284c7, #2563eb); color: #fff; font-weight: 800; font-size: 10px; cursor: pointer; text-transform: uppercase; }
                `;
                (document.head || document.documentElement).appendChild(style);
            }

            let hud = document.getElementById('ms8-ig-hud');
            if (!hud) {
                hud = document.createElement('div');
                hud.id = 'ms8-ig-hud';
                hud.innerHTML = `
                    <div class="ms8-ig-top">
                        <span class="ms8-ig-title">Mamy_social • Instagram</span>
                        <span class="ms8-ig-badge">ACTIF</span>
                    </div>
                    <div class="ms8-ig-st" id="ms8-ig-st">Initialisation...</div>
                    <button class="ms8-ig-btn" id="ms8-ig-back" type="button">RETOUR PR.SOCIAL</button>
                `;
                document.body.appendChild(hud);
                document.getElementById('ms8-ig-back').addEventListener('click', () => {
                    goBackToPr('MANUAL_BACK');
                });
            }
            const stEl = document.getElementById('ms8-ig-st');
            if (stEl) stEl.textContent = igStatusText;
        }

        function setIgStatus(msg) {
            igStatusText = msg;
            ensureIgHUD();
        }

        function isIgProfilePath() {
            const p = window.location.pathname.replace(/\/+$/, '');
            if (!p || p === '') return false;
            const excluded = /^\/(accounts|explore|reels|direct|stories|p|tv|reel|legal|about|developer|privacy|terms)(\/|$)/i;
            return !excluded.test(p);
        }

        function goBackToPr(status) {
            if (igReturned) return;
            igReturned = true;

            const flow = getFlow();
            const backUrl = (flow && flow.returnUrl && flow.returnUrl.includes('pr.social'))
                ? flow.returnUrl
                : TASKS_URL;

            setIgStatus('Retour vers pr.social...');
            setFlow({
                sid: (flow && flow.sid) || SID,
                phase: 'RETURN_TO_PR',
                autoRun: true,
                igResult: status
            });

            try {
                if (window.opener && !window.opener.closed) {
                    try { window.opener.focus(); } catch (e) {}
                    window.close();
                }
            } catch (e) {}

            try {
                window.location.replace(backUrl);
            } catch (e) {
                window.location.href = backUrl;
            }

            setTimeout(() => {
                if (window.location.hostname.includes('instagram.com')) {
                    window.location.href = backUrl;
                }
            }, 900);
        }

        function dismissIgPopups() {
            const nodes = queryAllDeep(document);
            const dismissTexts = [
                'pas maintenant', 'not now',
                'continuer sur le web', 'continue on web', 'continue to website',
                'utiliser le web', 'use the web',
                'autoriser tous les cookies', 'allow all cookies',
                'refuser les cookies optionnels', 'decline optional cookies',
                'fermer', 'close'
            ];

            for (const el of nodes) {
                if (!isVisible(el) || el.closest('#ms8-ig-hud')) continue;
                const t = norm(textOf(el));
                const aria = norm(el.getAttribute('aria-label') || '');
                if (dismissTexts.includes(t) || dismissTexts.includes(aria)) {
                    const clickable = el.closest('button, a, [role="button"]') || el;
                    if (isVisible(clickable)) {
                        realTap(clickable);
                        return true;
                    }
                }
            }
            return false;
        }

        const isFollowLabel = (s) => /^(suivre|follow|s'abonner|follow back|suivre en retour)$/i.test(norm(s));
        const isFollowingLabel = (s) => /^(abonné\(e\)|abonnée|abonné|suivi\(e\)|suivie|suivi|following|requested|demandé|demande envoyée)$/i.test(norm(s));

        function isBlueFollowButton(btn) {
            try {
                let cur = btn;
                for (let i = 0; i < 4 && cur; i++) {
                    const bg = getComputedStyle(cur).backgroundColor || '';
                    const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
                    if (m) {
                        const r = parseInt(m[1], 10);
                        const g = parseInt(m[2], 10);
                        const b = parseInt(m[3], 10);
                        if (b > 170 && b > r + 60) return true;
                    }
                    cur = cur.parentElement;
                }
            } catch (e) {}
            return false;
        }

        function findIgFollowButton() {
            const nodes = queryAllDeep(document);
            let best = null;
            let bestScore = -1;

            for (const el of nodes) {
                if (!isVisible(el) || el.closest('#ms8-ig-hud')) continue;
                const n = norm(textOf(el));
                const aria = norm(el.getAttribute('aria-label') || '');
                const matchesText = isFollowLabel(n);
                const matchesAria = /^(suivre|follow)\b/.test(aria) && !/abonn|following|follower/.test(aria);

                if (!matchesText && !matchesAria) continue;

                const btn = el.closest('button, div[role="button"], a[role="button"]') || el;
                if (!isVisible(btn) || btn.closest('#ms8-ig-hud')) continue;
                if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') continue;

                const r = btn.getBoundingClientRect();
                if (r.width < 30 || r.height < 18 || r.height > 100) continue;

                let score = 10;
                if (isBlueFollowButton(btn)) score += 60;
                if (r.top > 50 && r.top < window.innerHeight * 0.85) score += 30;
                if (btn.tagName === 'BUTTON' || btn.getAttribute('role') === 'button') score += 25;
                if (r.width >= 60 && r.width <= 360) score += 20;

                if (score > bestScore) {
                    bestScore = score;
                    best = btn;
                }
            }
            return best;
        }

        function hasAlreadyFollowed() {
            const nodes = queryAllDeep(document);
            return nodes.some((el) => {
                if (!isVisible(el) || el.closest('#ms8-ig-hud')) return false;
                const r = el.getBoundingClientRect();
                if (r.top < 50 || r.top > window.innerHeight * 0.85) return false;
                const t = textOf(el);
                const aria = el.getAttribute('aria-label') || '';
                return isFollowingLabel(t) || isFollowingLabel(aria);
            });
        }

        async function runInstagramFlow() {
            ensureIgHUD();
            const igHudTimer = setInterval(ensureIgHUD, 1000);

            const flow = getFlow();
            const cameFromPr = (document.referrer || '').toLowerCase().includes('pr.social');
            if (!flow && !cameFromPr && !isIgProfilePath()) {
                setIgStatus('En attente d’un profil...');
                return;
            }

            setFlow({ sid: (flow && flow.sid) || SID, phase: 'IN_IG', autoRun: true });
            setIgStatus('Détection du profil...');
            await sleep(rand(1500, 2200));

            const deadline = Date.now() + 14000;
            let btn = null;

            while (Date.now() < deadline) {
                dismissIgPopups();

                btn = findIgFollowButton();
                if (btn) break;

                if (hasAlreadyFollowed()) {
                    setIgStatus('Déjà suivi ! Retour...');
                    await sleep(800);
                    clearInterval(igHudTimer);
                    goBackToPr('ALREADY_FOLLOWED');
                    return;
                }

                const bodyText = norm(document.body ? document.body.innerText : '');
                if (
                    bodyText.includes("page n'est malheureusement pas disponible") ||
                    bodyText.includes("page isn't available") ||
                    bodyText.includes("cette page n'est pas disponible")
                ) {
                    setIgStatus('Profil indisponible. Retour...');
                    await sleep(800);
                    clearInterval(igHudTimer);
                    goBackToPr('UNAVAILABLE');
                    return;
                }
                setIgStatus('Recherche bouton Suivre...');
                await sleep(350);
            }

            if (btn) {
                for (let attempt = 1; attempt <= 3; attempt++) {
                    dismissIgPopups();
                    const targetBtn = findIgFollowButton() || btn;
                    setIgStatus(`Clic Suivre (${attempt}/3)...`);
                    await sleep(rand(350, 650));

                    realTap(targetBtn);
                    try {
                        const inner = targetBtn.querySelector('span, div');
                        if (inner && isVisible(inner)) {
                            realTap(inner);
                        }
                    } catch (e) {}

                    const checkEnd = Date.now() + 2600;
                    while (Date.now() < checkEnd) {
                        await sleep(250);
                        if (hasAlreadyFollowed() || isFollowingLabel(textOf(targetBtn))) {
                            setIgStatus('Suivi confirmé ! Retour...');
                            await sleep(rand(700, 1100));
                            clearInterval(igHudTimer);
                            goBackToPr('FOLLOWED');
                            return;
                        }
                    }
                }

                setIgStatus('Clic envoyé, retour pr.social...');
                await sleep(rand(700, 1100));
                clearInterval(igHudTimer);
                goBackToPr('CLICKED');
                return;
            }

            if (flow || cameFromPr) {
                setIgStatus('Bouton introuvable. Retour...');
                await sleep(700);
                clearInterval(igHudTimer);
                goBackToPr('NO_BTN');
            } else {
                setIgStatus('Bouton Suivre introuvable.');
            }
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', runInstagramFlow, { once: true });
        } else {
            runInstagramFlow();
        }
        return;
    }

    // ═══════════════════════════════════════════════════════════════
    // 2. MODULE PR.SOCIAL : BOUCLE COMPLÈTE DES TÂCHES
    // ═══════════════════════════════════════════════════════════════
    if (!host.includes('pr.social')) return;

    let running = false;
    let paused = false;
    let runId = 0;
    let workerActive = false;
    let statusText = 'Prêt';
    let lastTaskKey = null;
    let sameTaskCount = 0;

    function isTasksPage() {
        if (/\/tasks(\/|$|\?)/i.test(window.location.pathname)) return true;
        const n = norm(document.body ? document.body.innerText : '');
        return n.includes('abonnement sur instagram') || n.includes("s'abonner sur instagram") || n.includes('tâche en cours');
    }

    function readBalance() {
        const txt = document.body ? document.body.innerText : '';
        const m = txt.match(/Aujourd['’']hui\s*\$?([\d.]+)/i) || txt.match(/\$([\d.]+)/);
        return m ? parseFloat(m[1]) || 0 : 0;
    }

    function renderHUD() {
        const doneEl = document.getElementById('ms8-done');
        const balEl = document.getElementById('ms8-bal');
        const stEl = document.getElementById('ms8-st');
        const badgeEl = document.getElementById('ms8-badge');
        const startBtn = document.getElementById('ms8-start');
        const pauseBtn = document.getElementById('ms8-pause');

        if (doneEl) doneEl.textContent = String(getDoneCount());
        if (balEl) balEl.textContent = '$' + readBalance().toFixed(2);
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
    }

    function setStatus(msg) {
        statusText = msg;
        renderHUD();
    }

    function alive(id) {
        return running && id === runId;
    }

    async function waitStep(ms, label, id) {
        const end = Date.now() + ms;
        while (Date.now() < end && alive(id)) {
            if (paused) {
                setStatus('En pause');
                await sleep(400);
                continue;
            }
            const rem = Math.max(1, Math.ceil((end - Date.now()) / 1000));
            setStatus(`${label} (${rem}s)`);
            await sleep(250);
        }
    }

    function getTaskModal() {
        const nodes = [...document.querySelectorAll('.tk-m, [role="dialog"], [aria-modal="true"], div[class*="modal"], div[class*="sheet"], div[class*="drawer"]')];
        for (let i = nodes.length - 1; i >= 0; i--) {
            const el = nodes[i];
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
        const btn = document.querySelector('button[data-go="start"], button[data-go="apicheck"], a[data-go="do-open"]');
        if (btn && isVisible(btn) && !btn.closest('#ms8-hud')) {
            return btn.closest('div[class*="modal"], div[class*="sheet"], div[class*="drawer"], .tk-m') || btn.parentElement;
        }
        return null;
    }

    async function waitModal(maxMs, id) {
        const end = Date.now() + maxMs;
        while (Date.now() < end && alive(id)) {
            const m = getTaskModal();
            if (m) return m;
            await sleep(200);
        }
        return null;
    }

    function closeModalX() {
        const scope = getTaskModal() || document;
        const btn =
            scope.querySelector('button[data-action="close"]') ||
            [...scope.querySelectorAll('button, div[role="button"], span, a')].find((el) => {
                if (!isVisible(el) || el.closest('#ms8-hud')) return false;
                const t = textOf(el);
                const aria = norm(el.getAttribute('aria-label') || '');
                const cls = norm(el.className || '');
                return t === '×' || t === '✕' || t === 'X' || aria.includes('close') || aria.includes('fermer') || cls.includes('close');
            });
        return btn ? realTap(btn) : false;
    }

    function findContinueBannerBtn() {
        const all = [...document.querySelectorAll('button, a, div[role="button"], span')];
        for (const el of all) {
            if (!isVisible(el) || el.closest('#ms8-hud')) continue;
            const n = norm(textOf(el));
            if (n === 'continuer' || n === 'continue') {
                return el.closest('button, a, div[role="button"]') || el;
            }
        }
        return null;
    }

    function findStartBtn() {
        const scope = getTaskModal() || document;
        const explicit = scope.querySelector('button[data-go="start"]');
        if (explicit && isVisible(explicit)) return explicit;

        return [...scope.querySelectorAll('button, div[role="button"], a[role="button"]')].find((el) => {
            if (!isVisible(el) || el.closest('#ms8-hud')) return false;
            const n = norm(textOf(el));
            return n.startsWith('commencer') || n === 'start';
        }) || null;
    }

    function findVerifyBtn() {
        const scope = getTaskModal() || document;
        const explicit = scope.querySelector('button[data-go="apicheck"]');
        if (explicit && isVisible(explicit)) return explicit;

        return [...scope.querySelectorAll('button, div[role="button"]')].find((el) => {
            if (!isVisible(el) || el.closest('#ms8-hud')) return false;
            const n = norm(textOf(el));
            return n.includes('vérifier') || n.includes('verify');
        }) || null;
    }

    function findIgLink() {
        const scope = getTaskModal() || document;
        const explicit = scope.querySelector('a[data-go="do-open"]');
        if (explicit && isVisible(explicit) && explicit.href) return explicit;

        return [...scope.querySelectorAll('a[href]')].find((a) => {
            if (!isVisible(a) || a.closest('#ms8-hud')) return false;
            return (a.href || '').toLowerCase().includes('instagram.com');
        }) || null;
    }

    async function waitIgLink(maxMs, id) {
        const end = Date.now() + maxMs;
        while (Date.now() < end && alive(id)) {
            const a = findIgLink();
            if (a && a.href) return a;
            await sleep(250);
        }
        return null;
    }

    function pickOneInstagramTask() {
        const skipped = getSkippedSet();
        const scope = document.querySelector('#app, main') || document.body;
        const nodes = [...scope.querySelectorAll('button, div[role="button"], a, li, div')];

        const list = [];
        const seen = new Set();

        for (const el of nodes) {
            if (!isVisible(el) || el.closest('#ms8-hud') || getTaskModal()?.contains(el)) continue;
            const raw = textOf(el);
            const n = norm(raw);
            if (n.length < 12 || n.length > 360) continue;
            if (n.includes('tâche en cours')) continue;

            const matches = n.match(/(?:abonnement|s'abonner)\s+sur\s+instagram/g) || [];
            if (matches.length !== 1) continue;
            if (n.includes('tiktok') || n.includes('youtube') || n.includes('telegram') || n.includes('commentaire')) continue;

            const handle = raw.match(/@[a-zA-Z0-9._]+/);
            const taskKey = handle ? handle[0].toLowerCase() : n.slice(0, 60);
            if (seen.has(taskKey) || skipped.has(taskKey)) continue;
            seen.add(taskKey);

            const hasChildCard = [...el.querySelectorAll('div, a, button, li')].some((ch) => {
                const cn = norm(textOf(ch));
                return cn.length >= 12 && cn.length <= 360 && ((cn.match(/(?:abonnement|s'abonner)\s+sur\s+instagram/g) || []).length === 1);
            });
            if (hasChildCard) continue;

            const pm = n.match(/places?\s*[:·]?\s*([\d\s,]+)/i);
            const places = pm ? parseInt(pm[1].replace(/[\s,]/g, ''), 10) || 0 : 0;

            list.push({ el, taskKey, places });
        }

        if (!list.length) return null;
        list.sort((a, b) => b.places - a.places);
        return list[0];
    }

    async function openCard(taskObj, id) {
        const card = taskObj.el;
        const targets = [];
        const inner = card.querySelector('button, a, [role="button"]');
        if (inner && isVisible(inner)) targets.push(inner);
        const title = [...card.querySelectorAll('span, div, p, b, strong')].find((x) => isVisible(x) && norm(textOf(x)).includes('abonnement sur instagram'));
        if (title) targets.push(title);
        targets.push(card);

        for (const t of targets) {
            if (!alive(id)) return null;
            realTap(t);
            const modal = await waitModal(1100, id);
            if (modal) return modal;
        }
        return null;
    }

    if (!window.__ms8OpenHooked) {
        window.__ms8OpenHooked = true;
        const origOpen = window.open;
        window.open = function (url) {
            const flow = getFlow();
            if (flow && flow.autoRun && url) {
                try {
                    const abs = new URL(String(url), window.location.href).href;
                    setFlow({ sid: SID, phase: 'IN_IG', autoRun: true, igUrl: abs, returnUrl: window.location.href });
                    window.location.assign(abs);
                    return window;
                } catch (e) {}
            }
            return origOpen ? origOpen.apply(window, arguments) : null;
        };
    }

    async function handleActiveOrReturnedTask(id) {
        const flow = getFlow();
        const contBtn = findContinueBannerBtn();
        if (!flow && !contBtn) return;

        paused = false;
        running = true;

        const finishedKey = flow && flow.taskKey ? flow.taskKey : null;
        const balBefore = flow && typeof flow.balBefore === 'number' ? flow.balBefore : readBalance();
        clearFlow();

        setStatus('Reprise tâche en cours...');
        await sleep(900);
        if (!alive(id)) return;

        if (!getTaskModal() && contBtn) {
            setStatus('Clic Continuer');
            realTap(contBtn);
            await waitModal(2400, id);
            if (!alive(id)) return;
        }

        const verifyBtn = findVerifyBtn();
        if (verifyBtn) {
            setStatus('Clic Vérifier abonnement');
            await sleep(rand(800, 1200));
            if (!alive(id)) return;
            realTap(verifyBtn);
            await sleep(rand(1700, 2300));
        }

        const balAfter = readBalance();
        const modal = getTaskModal();
        const mText = norm(modal ? textOf(modal) : '');
        const pText = norm(document.body ? document.body.innerText : '');

        const ok =
            balAfter > balBefore ||
            mText.includes('en vérification') ||
            mText.includes('envoyée pour vérification') ||
            pText.includes('envoyée pour vérification') ||
            (flow && (flow.igResult === 'FOLLOWED' || flow.igResult === 'ALREADY_FOLLOWED' || flow.igResult === 'CLICKED'));

        if (ok) {
            setDoneCount(getDoneCount() + 1);
            sameTaskCount = 0;
        } else if (finishedKey) {
            addSkippedTask(finishedKey);
        }

        renderHUD();
        setStatus('Fermeture (X) -> liste');
        await sleep(rand(800, 1200));
        if (!alive(id)) return;
        closeModalX();
        await sleep(rand(800, 1100));
    }

    async function runLoop(id) {
        if (workerActive) return;
        workerActive = true;

        try {
            if (!isTasksPage()) {
                setStatus("Ouvre l'onglet Tâches");
                running = false;
                renderHUD();
                return;
            }

            await handleActiveOrReturnedTask(id);

            let emptyCount = 0;

            while (alive(id)) {
                try {
                    if (paused) {
                        setStatus('En pause');
                        await sleep(400);
                        continue;
                    }

                    if (getTaskModal()) {
                        const v = findVerifyBtn();
                        if (v) {
                            realTap(v);
                            await sleep(1400);
                        }
                        closeModalX();
                        await sleep(800);
                    }

                    await waitStep(rand(1100, 1600), 'Recherche tâche IG', id);
                    if (!alive(id)) break;

                    const task = pickOneInstagramTask();
                    if (!task) {
                        emptyCount++;
                        setStatus(emptyCount >= 4 ? 'Aucune tâche IG dispo' : 'Actualisation liste...');
                        await sleep(emptyCount >= 4 ? 2500 : 1200);
                        if (emptyCount >= 4) emptyCount = 0;
                        continue;
                    }

                    emptyCount = 0;

                    if (task.taskKey === lastTaskKey) {
                        sameTaskCount++;
                        if (sameTaskCount >= 2) {
                            addSkippedTask(task.taskKey);
                            sameTaskCount = 0;
                            continue;
                        }
                    } else {
                        lastTaskKey = task.taskKey;
                        sameTaskCount = 0;
                    }

                    setStatus(`Ouverture ${task.taskKey}`);
                    const modal = await openCard(task, id);
                    if (!alive(id)) break;

                    if (!modal) {
                        addSkippedTask(task.taskKey);
                        continue;
                    }

                    if (norm(textOf(modal)).includes('toutes les places sont prises')) {
                        addSkippedTask(task.taskKey);
                        closeModalX();
                        await sleep(700);
                        continue;
                    }

                    const startBtn = findStartBtn();
                    if (startBtn) {
                        setStatus('Clic Commencer');
                        await sleep(rand(900, 1400));
                        if (!alive(id)) break;
                        realTap(startBtn);
                        await sleep(rand(1100, 1600));
                    }

                    setStatus('Récupération lien IG');
                    const igLink = await waitIgLink(4500, id);
                    if (!alive(id)) break;

                    if (!igLink || !igLink.href) {
                        addSkippedTask(task.taskKey);
                        closeModalX();
                        await sleep(700);
                        continue;
                    }

                    const targetUrl = igLink.href;
                    setFlow({
                        sid: SID,
                        phase: 'IN_IG',
                        autoRun: true,
                        taskKey: task.taskKey,
                        igUrl: targetUrl,
                        balBefore: readBalance(),
                        returnUrl: window.location.href
                    });

                    setStatus('Ouverture Instagram...');
                    await sleep(rand(600, 1000));
                    if (!alive(id)) break;

                    realTap(igLink);
                    await sleep(500);
                    if (window.location.href.includes('pr.social')) {
                        window.location.assign(targetUrl);
                    }
                    break;
                } catch (e) {
                    setStatus('Nouvel essai...');
                    await sleep(1200);
                }
            }
        } finally {
            workerActive = false;
        }
    }

    function startBot() {
        running = true;
        paused = false;
        runId++;
        setFlow({ sid: SID, autoRun: true });
        renderHUD();
        runLoop(runId);
    }

    function stopBot() {
        running = false;
        paused = false;
        runId++;
        clearFlow();
        setStatus('Arrêté');
    }

    // ═══════════════════════════════════════════════════════════════
    // 3. PANNEAU FLOTTANT BLEU GAMING (ISOLÉ PAR SESSION)
    // ═══════════════════════════════════════════════════════════════
    function ensureHUD() {
        if (!document.body) return;

        if (!isTasksPage()) {
            const old = document.getElementById('ms8-hud');
            if (old) old.remove();
            return;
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

            const pos = loadJSON(HUD_POS_KEY, null);
            if (pos && typeof pos.left === 'number' && typeof pos.top === 'number') {
                hud.classList.add('free-pos');
                hud.style.left = Math.max(0, Math.min(pos.left, window.innerWidth - 120)) + 'px';
                hud.style.top = Math.max(0, Math.min(pos.top, window.innerHeight - 60)) + 'px';
                hud.style.bottom = 'auto';
            }

            const drag = document.getElementById('ms8-drag');
            let dragging = false, ox = 0, oy = 0;

            function down(cx, cy) {
                dragging = true;
                hud.classList.add('free-pos');
                const r = hud.getBoundingClientRect();
                hud.style.left = r.left + 'px';
                hud.style.top = r.top + 'px';
                hud.style.bottom = 'auto';
                ox = cx - r.left;
                oy = cy - r.top;
            }
            function move(cx, cy) {
                if (!dragging) return;
                hud.style.left = Math.max(0, Math.min(cx - ox, window.innerWidth - hud.offsetWidth)) + 'px';
                hud.style.top = Math.max(0, Math.min(cy - oy, window.innerHeight - hud.offsetHeight)) + 'px';
            }
            function up() {
                if (!dragging) return;
                dragging = false;
                const r = hud.getBoundingClientRect();
                saveJSON(HUD_POS_KEY, { left: Math.round(r.left), top: Math.round(r.top) });
            }

            drag.addEventListener('mousedown', (e) => { if (e.target.id !== 'ms8-mini') down(e.clientX, e.clientY); });
            document.addEventListener('mousemove', (e) => move(e.clientX, e.clientY));
            document.addEventListener('mouseup', up);
            drag.addEventListener('touchstart', (e) => { if (e.target.id !== 'ms8-mini') down(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
            document.addEventListener('touchmove', (e) => { if (dragging) { move(e.touches[0].clientX, e.touches[0].clientY); e.preventDefault(); } }, { passive: false });
            document.addEventListener('touchend', up);

            document.getElementById('ms8-mini').addEventListener('click', (e) => {
                e.stopPropagation();
                hud.classList.toggle('mini');
                e.target.textContent = hud.classList.contains('mini') ? '_' : '□';
            });

            document.getElementById('ms8-start').addEventListener('click', () => {
                if (!running) {
                    startBot();
                } else {
                    stopBot();
                }
            });

            document.getElementById('ms8-pause').addEventListener('click', () => {
                if (!running) return;
                paused = !paused;
                renderHUD();
            });

            document.getElementById('ms8-reset').addEventListener('click', () => {
                resetAllSessionData();
                setStatus('Réinitialisé');
            });
        }

        renderHUD();

        const flow = getFlow();
        const hasContinue = Boolean(findContinueBannerBtn());
        if (((flow && flow.autoRun) || hasContinue) && !running && !workerActive) {
            startBot();
        }
    }

    function init() {
        ensureHUD();
        setInterval(ensureHUD, 1500);
    }

    if (document.body) {
        init();
    } else {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    }
})();
