// ==UserScript==
// @name         Mamy_social
// @namespace    http://tampermonkey.net/
// @version      4.5
// @description  Mamy_social : ouverture tactile/WebView fiable des cartes pr.social + actif uniquement sur l'onglet Tâches.
// @author       Vous & Gemini
// @match        https://pr.social/*
// @match        https://www.instagram.com/*
// @match        https://www.tiktok.com/*
// @run-at       document-start
// ==/UserScript==

(function() {
    'use strict';

    const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const fastText = (el) => (el && el.textContent ? el.textContent : '');
    const safeGetLS = (k, fallback = null) => { try { const v = localStorage.getItem(k); return v !== null ? v : fallback; } catch (e) { return fallback; } };
    const safeSetLS = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
    const safeRemoveLS = (k) => { try { localStorage.removeItem(k); } catch (e) {} };

    const RELAY_KEY = 'mamy_webview_relay_v4';
    const TASKS_URL = 'https://pr.social/tasks';

    function getRelayState() {
        try {
            const raw = safeGetLS(RELAY_KEY);
            if (!raw) return null;
            const data = JSON.parse(raw);
            if (!data || !data.ts || Date.now() - data.ts > 180000) {
                safeRemoveLS(RELAY_KEY);
                return null;
            }
            return data;
        } catch (e) {
            return null;
        }
    }

    function setRelayState(obj) {
        safeSetLS(RELAY_KEY, JSON.stringify({ ...obj, ts: Date.now() }));
    }

    function clearRelayState() {
        safeRemoveLS(RELAY_KEY);
    }

    // ═══════════════════════════════════════════════════════════════
    // PARTIE 1A : INSTAGRAM (MÊME FENÊTRE WEBVIEW -> RETOUR PR.SOCIAL)
    // ═══════════════════════════════════════════════════════════════
    if (window.location.hostname.includes('instagram.com')) {
        const BLOCKED_TAGS = new Set(['IMG', 'VIDEO', 'SOURCE', 'PICTURE']);
        const HEAVY_MEDIA_ATTR = /^(src|srcset|poster|data-src|data-srcset)$/i;

        const isHeavyMediaUrl = (u) => {
            if (!u) return false;
            const s = String(u);
            if (/\/api\/|\/graphql|\/ajax\/|\/logging\/|\.js(\?|$)|\.css(\?|$)/i.test(s)) return false;
            return /^blob:/i.test(s)
                || /\.(jpe?g|png|gif|webp|avif|mp4|webm|m4v|mov|avi|mkv|mp3|wav|ogg|m3u8|mpd)(\?|$)/i.test(s);
        };

        try {
            const origSetAttribute = Element.prototype.setAttribute;
            Element.prototype.setAttribute = function(name, value) {
                if (BLOCKED_TAGS.has(this.tagName) && HEAVY_MEDIA_ATTR.test(name)) return;
                return origSetAttribute.call(this, name, value);
            };
            Object.defineProperty(HTMLImageElement.prototype, 'src', {
                set() {}, get() { return ''; }, configurable: true
            });
            Object.defineProperty(HTMLMediaElement.prototype, 'src', {
                set() {}, get() { return ''; }, configurable: true
            });
            HTMLMediaElement.prototype.play = () => Promise.resolve();
            HTMLMediaElement.prototype.load = () => {};

            if (typeof window.fetch === 'function') {
                const origFetch = window.fetch;
                window.fetch = function(input) {
                    const url = typeof input === 'string' ? input : (input && input.url);
                    if (isHeavyMediaUrl(url)) {
                        return Promise.resolve(new Response('', { status: 204, statusText: 'No Content' }));
                    }
                    return origFetch.apply(this, arguments);
                };
            }
        } catch (e) {}

        function injectIgCss() {
            if (document.getElementById('bot-ig-block-css')) return;
            const root = document.head || document.documentElement;
            if (!root) return;
            const css = document.createElement('style');
            css.id = 'bot-ig-block-css';
            css.textContent = `
                img, video, picture, source, canvas, [style*="background-image"] {
                    display: none !important;
                    visibility: hidden !important;
                    width: 0 !important;
                    height: 0 !important;
                    background-image: none !important;
                }
            `;
            root.appendChild(css);
        }

        injectIgCss();
        document.addEventListener('DOMContentLoaded', injectIgCss, { once: true });

        let igReturning = false;

        function returnFromInstagram(status) {
            if (igReturning) return;
            igReturning = true;

            const relay = getRelayState();
            const returnUrl = (relay && relay.returnUrl) ? relay.returnUrl : TASKS_URL;
            if (relay) {
                setRelayState({ ...relay, step: 'VERIFY_PENDING', socialStatus: status });
            }

            try { window.close(); } catch (e) {}
            setTimeout(() => {
                window.location.replace(returnUrl);
            }, 250);
        }

        function triggerFollowClick(el) {
            if (!el) return;
            try { el.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e) {}
            try { el.focus(); } catch (e) {}
            ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(type => {
                try {
                    el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
                } catch (e) {}
            });
            try { el.click(); } catch (e) {}
        }

        const isFollowedText = (str) => /^(abonné\(e\)|abonnée|abonné|suivi\(e\)|suivie|suivi|following|requested|demandé)$/i.test((str || '').trim());
        const isFollowText = (str) => /^(suivre|follow|s'abonner)$/i.test((str || '').trim());

        function isAlreadyFollowedOrUnavailable() {
            const btns = document.querySelectorAll('main button, main div[role="button"], header button, header div[role="button"], section button, section div[role="button"]');
            for (const b of btns) {
                if (!b.closest('[role="dialog"]') && isFollowedText(fastText(b))) return 'ALREADY_FOLLOWED';
            }
            const txt = fastText(document.body).toLowerCase();
            if (/cette page n’est malheureusement pas disponible|cette page n'est malheureusement pas disponible|sorry, this page isn't available|se connecter à instagram|log in to instagram/i.test(txt)) {
                return 'UNAVAILABLE';
            }
            return null;
        }

        function findFollowTarget() {
            const candidates = document.querySelectorAll('main button, main div[role="button"], header button, header div[role="button"], section button, section div[role="button"]');
            for (const el of candidates) {
                if (el.closest('[role="dialog"]')) continue;
                const rawText = fastText(el).trim();
                if (rawText.length > 25 || !isFollowText(rawText)) continue;
                const clickable = el.closest('button, [role="button"], a[role="button"]') || el;
                if (!clickable.disabled && clickable.getAttribute('aria-disabled') !== 'true') return clickable;
            }
            return null;
        }

        async function waitForFollowButton(maxMs = 8000) {
            const start = Date.now();
            while (Date.now() - start < maxMs) {
                const btn = findFollowTarget();
                if (btn) return btn;
                if (isAlreadyFollowedOrUnavailable()) return 'SKIP';
                await sleep(350);
            }
            return null;
        }

        async function waitUntilFollowedConfirmed(btn, maxMs = 5500) {
            const start = Date.now();
            let stableHits = 0;
            while (Date.now() - start < maxMs) {
                const btnTxt = fastText(btn).trim();
                const btnConfirmed = isFollowedText(btnTxt);
                const anyFollowed = [...document.querySelectorAll('main button, main div[role="button"], header button, header div[role="button"], section button, section div[role="button"]')]
                    .some(el => !el.closest('[role="dialog"]') && isFollowedText(fastText(el)));
                const stillFollowBtn = findFollowTarget();

                if ((btnConfirmed || anyFollowed) && !stillFollowBtn) {
                    stableHits++;
                    if (stableHits >= 2) return true;
                } else {
                    stableHits = 0;
                }
                await sleep(350);
            }
            return false;
        }

        async function processInstagram() {
            const relay = getRelayState();
            if (!relay || relay.step !== 'SOCIAL_OPENED') return;

            injectIgCss();
            await sleep(randInt(1000, 1500));

            const followBtn = await waitForFollowButton(8000);
            if (followBtn === 'SKIP') {
                await sleep(randInt(400, 600));
                returnFromInstagram('SKIPPED');
                return;
            }
            if (followBtn) {
                await sleep(randInt(450, 750));
                triggerFollowClick(followBtn);
                const confirmed = await waitUntilFollowedConfirmed(followBtn, 5500);
                await sleep(confirmed ? randInt(1200, 1800) : randInt(2000, 2600));
                returnFromInstagram(confirmed ? 'CONFIRMED' : 'CLICKED');
                return;
            }

            await sleep(randInt(500, 800));
            returnFromInstagram('NOT_FOUND');
        }

        if (document.readyState === 'complete' || document.readyState === 'interactive') {
            processInstagram();
        } else {
            window.addEventListener('DOMContentLoaded', processInstagram, { once: true });
        }
        return;
    }

    // ═══════════════════════════════════════════════════════════════
    // PARTIE 1B : TIKTOK (MÊME FENÊTRE WEBVIEW -> RETOUR PR.SOCIAL)
    // ═══════════════════════════════════════════════════════════════
    if (window.location.hostname.includes('tiktok.com')) {
        function injectTikTokCss() {
            if (document.getElementById('bot-tt-block-css')) return;
            const root = document.head || document.documentElement;
            if (!root) return;
            const css = document.createElement('style');
            css.id = 'bot-tt-block-css';
            css.textContent = `
                video, source, canvas {
                    display: none !important;
                    visibility: hidden !important;
                    width: 0 !important;
                    height: 0 !important;
                }
            `;
            root.appendChild(css);
        }

        injectTikTokCss();
        document.addEventListener('DOMContentLoaded', injectTikTokCss, { once: true });

        let ttReturning = false;

        function returnFromTikTok(status) {
            if (ttReturning) return;
            ttReturning = true;

            const relay = getRelayState();
            const returnUrl = (relay && relay.returnUrl) ? relay.returnUrl : TASKS_URL;
            if (relay) {
                setRelayState({ ...relay, step: 'VERIFY_PENDING', socialStatus: status });
            }

            try { window.close(); } catch (e) {}
            setTimeout(() => {
                window.location.replace(returnUrl);
            }, 250);
        }

        function triggerTikTokClick(el) {
            if (!el) return;
            try { el.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e) {}
            try { el.focus(); } catch (e) {}
            try { el.click(); } catch (e) {}
            ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(type => {
                try {
                    el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
                } catch (e) {}
            });
        }

        function getRequestedTikTokAction(relay) {
            if (relay && (relay.action === 'LIKE' || relay.action === 'FOLLOW')) return relay.action;
            return /\/video\/|\/photo\//i.test(window.location.pathname) ? 'LIKE' : 'FOLLOW';
        }

        const isTtFollowedText = (str) => /^(abonné\(e\)|abonnée|abonné|abonnements|following|friends|amis|requested|demandé)$/i.test((str || '').trim());
        const isTtFollowText = (str) => /^(s'abonner|suivre|follow|follow back|s'abonner en retour)$/i.test((str || '').trim());

        function isTikTokUnavailable() {
            const txt = fastText(document.body).toLowerCase();
            return /compte introuvable|couldn't find this account|vidéo actuellement indisponible|video currently unavailable|page non disponible|page not available/i.test(txt);
        }

        function findTikTokFollowButton() {
            const directSelectors = [
                'button[data-e2e="follow-button"]',
                '[data-e2e="user-detail-follow-btn"]',
                '[data-e2e="browse-follow"]'
            ];
            for (const sel of directSelectors) {
                const el = document.querySelector(sel);
                if (el) {
                    const txt = fastText(el).trim();
                    if (isTtFollowedText(txt)) return 'ALREADY_DONE';
                    if (!el.disabled && el.getAttribute('aria-disabled') !== 'true') return el;
                }
            }

            const candidates = document.querySelectorAll('main button, main div[role="button"], header button, [data-e2e*="follow"]');
            for (const el of candidates) {
                if (el.closest('[role="dialog"]')) continue;
                const rawText = fastText(el).trim();
                if (rawText.length > 28) continue;
                if (isTtFollowedText(rawText)) return 'ALREADY_DONE';
                if (isTtFollowText(rawText)) {
                    const clickable = el.closest('button, [role="button"]') || el;
                    if (!clickable.disabled && clickable.getAttribute('aria-disabled') !== 'true') return clickable;
                }
            }
            return null;
        }

        function isTikTokLikeActive(el) {
            if (!el) return false;
            const btn = el.closest('button, [role="button"]') || el;
            if (btn.getAttribute('aria-pressed') === 'true') return true;
            const aria = (btn.getAttribute('aria-label') || '').toLowerCase();
            if (/unlike|retirer le j['’']aime|supprimer le j['’']aime|liked|aimé/i.test(aria)) return true;
            const svg = btn.querySelector('svg');
            if (svg) {
                const fill = (svg.getAttribute('fill') || '').toLowerCase();
                if (fill.includes('fe2c55') || fill.includes('ff2c55') || fill.includes('red')) return true;
            }
            return false;
        }

        function findTikTokLikeButton() {
            const selectors = [
                'button[data-e2e="like-button"]',
                'button[data-e2e="browse-like-button"]',
                '[data-e2e="like-icon"]',
                '[data-e2e="browse-like-icon"]'
            ];
            for (const sel of selectors) {
                const node = document.querySelector(sel);
                if (node) {
                    const btn = node.closest('button, [role="button"]') || node;
                    if (isTikTokLikeActive(btn)) return 'ALREADY_DONE';
                    if (!btn.disabled && btn.getAttribute('aria-disabled') !== 'true') return btn;
                }
            }

            const buttons = document.querySelectorAll('button[aria-label], div[role="button"][aria-label]');
            for (const btn of buttons) {
                if (btn.closest('[role="dialog"]')) continue;
                const aria = (btn.getAttribute('aria-label') || '').toLowerCase();
                if (/(^|\s)(like|j['’']aime|aimer)(\s|$|video|la vidéo)/i.test(aria) && !/comment|share|partag|favori|bookmark/i.test(aria)) {
                    if (isTikTokLikeActive(btn)) return 'ALREADY_DONE';
                    if (!btn.disabled && btn.getAttribute('aria-disabled') !== 'true') return btn;
                }
            }
            return null;
        }

        async function waitForTikTokTarget(actionType, maxMs = 6500) {
            const start = Date.now();
            while (Date.now() - start < maxMs) {
                if (isTikTokUnavailable()) return 'SKIP';
                const res = actionType === 'LIKE' ? findTikTokLikeButton() : findTikTokFollowButton();
                if (res === 'ALREADY_DONE') return 'SKIP';
                if (res) return res;
                await sleep(300);
            }
            return null;
        }

        async function waitUntilTikTokConfirmed(actionType, btn, maxMs = 4000) {
            const start = Date.now();
            let stableHits = 0;
            while (Date.now() - start < maxMs) {
                let confirmed = false;
                if (actionType === 'LIKE') {
                    confirmed = isTikTokLikeActive(btn) || findTikTokLikeButton() === 'ALREADY_DONE';
                } else {
                    confirmed = isTtFollowedText(fastText(btn)) || findTikTokFollowButton() === 'ALREADY_DONE';
                }
                if (confirmed) {
                    stableHits++;
                    if (stableHits >= 2) return true;
                } else {
                    stableHits = 0;
                }
                await sleep(300);
            }
            return false;
        }

        async function processTikTok() {
            const relay = getRelayState();
            if (!relay || relay.step !== 'SOCIAL_OPENED') return;

            injectTikTokCss();
            const actionType = getRequestedTikTokAction(relay);
            await sleep(randInt(900, 1300));

            const targetBtn = await waitForTikTokTarget(actionType, 6500);
            if (targetBtn === 'SKIP') {
                await sleep(randInt(300, 500));
                returnFromTikTok('SKIPPED');
                return;
            }
            if (targetBtn) {
                await sleep(randInt(400, 700));
                triggerTikTokClick(targetBtn);
                const confirmed = await waitUntilTikTokConfirmed(actionType, targetBtn, 4000);
                await sleep(randInt(1000, 1500));
                returnFromTikTok(confirmed ? 'CONFIRMED' : 'CLICKED');
                return;
            }

            await sleep(randInt(400, 650));
            returnFromTikTok('NOT_FOUND');
        }

        if (document.readyState === 'complete' || document.readyState === 'interactive') {
            processTikTok();
        } else {
            window.addEventListener('DOMContentLoaded', processTikTok, { once: true });
        }
        return;
    }

    // ═══════════════════════════════════════════════════════════════
    // PARTIE 2 : Mamy_social (PR.SOCIAL - ONGLET TÂCHES)
    // ═══════════════════════════════════════════════════════════════
    if (window.location.hostname.includes('pr.social')) {

        function isElementVisible(el) {
            if (!el) return false;
            const rect = el.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0;
        }

        function isOnTasksTab() {
            if (/\/tasks(\/|$|\?)/i.test(window.location.pathname)) return true;
            const bodyTxt = fastText(document.body).toLowerCase();
            const hasTaskCards = /(?:abonnement|s'abonner)\s+sur\s+(?:instagram|tiktok)|j['’']aime\s+sur\s+tiktok/i.test(bodyTxt);
            const hasHomeOnlyWidgets = /retire possible à partir de|7 derniers jours|comment ça marche/i.test(bodyTxt) && !hasTaskCards;
            if (hasHomeOnlyWidgets) return false;

            const activeTab = [...document.querySelectorAll('a, button, [role="tab"], div')].some(el => {
                const rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
                if (!rect || rect.width === 0 || rect.height === 0) return false;
                const t = fastText(el).trim().toLowerCase();
                if (t !== 'tâches' && t !== 'tasks') return false;
                const cls = (el.className || '').toString().toLowerCase();
                const aria = (el.getAttribute && el.getAttribute('aria-selected')) || '';
                return aria === 'true' || cls.includes('active') || cls.includes('selected') || cls.includes('current');
            });
            return hasTaskCards && (activeTab || window.location.pathname === '/' || window.location.pathname === '');
        }

        const START_DELAY_MS        = 2000;
        const OPEN_SUB_DELAY_MS     = 1800;
        const CLICK_START_DELAY_MS  = 2000;
        const FETCH_LINK_DELAY_MS   = 2000;
        const CLICK_VERIFY_DELAY_MS = 2200;

        const BATCH_TASKS_LIMIT     = 10;
        const BATCH_PAUSE_MS        = 300000;

        const VERIFY_WAIT_MIN       = 2500;
        const VERIFY_WAIT_MAX       = 3000;
        const FULL_PLACES_WAIT_MIN  = 2000;
        const FULL_PLACES_WAIT_MAX  = 2500;
        const STEP_MIN              = 2000;
        const STEP_MAX              = 2500;
        const FAILED_TTL_MS         = 86400000;
        const MAX_EMPTY_CHECKS      = 3;

        let isRunning = false;
        let isPaused = false;
        let runSessionId = 0;
        let currentStepDetail = "En attente de l'onglet Tâches";

        let tasksDone = parseInt(safeGetLS('botTasksDoneTotal', '0'), 10) || 0;
        let currentBalance = 0;
        let failedTasks = {};

        try {
            const rawFailed = safeGetLS('failedTasks');
            if (rawFailed) failedTasks = JSON.parse(rawFailed) || {};
        } catch (e) {
            failedTasks = {};
        }

        const isActiveSession = (sid) => isRunning && sid === runSessionId && isOnTasksTab();

        function detectSupportedTaskType(rawTxt) {
            const txt = (rawTxt || '').toLowerCase();
            if (/commentaire|capture|telegram|youtube|facebook|twitter|vk/i.test(txt)) return null;

            if (/(?:abonnement|s'abonner)\s+sur\s+instagram/i.test(txt) && !/j['’']aime/i.test(txt)) {
                return { platform: 'IG', action: 'FOLLOW', label: 'Abo IG' };
            }
            if (/(?:abonnement|s'abonner)\s+sur\s+tiktok/i.test(txt) && !/j['’']aime/i.test(txt)) {
                return { platform: 'TT', action: 'FOLLOW', label: 'Abo TikTok' };
            }
            if (/j['’']aime\s+sur\s+tiktok/i.test(txt) && !/(?:abonnement|s'abonner)/i.test(txt)) {
                return { platform: 'TT', action: 'LIKE', label: "J'aime TikTok" };
            }
            return null;
        }

        function readBalance() {
            const bodyTxt = fastText(document.body);
            const match = bodyTxt.match(/Aujourd['’']hui\s*\$?([\d.]+)/i) || bodyTxt.match(/\$([\d.]+)/);
            if (!match) return currentBalance;
            const parsed = parseFloat(match[1]);
            return Number.isFinite(parsed) && parsed >= 0 ? parsed : currentBalance;
        }

        function saveStats() {
            safeSetLS('botTasksDoneTotal', String(tasksDone));
        }

        function clearBlacklistAndStats() {
            tasksDone = 0;
            failedTasks = {};
            clearRelayState();
            safeRemoveLS('failedTasks');
            safeRemoveLS('botAutoResumeRunning');
            saveStats();
            currentBalance = readBalance();
            currentStepDetail = isRunning ? "Compteur & liste noire réinitialisés" : "En attente de démarrage";
            if (window.updateHUD) window.updateHUD();
        }

        const verifyWait = () => randInt(VERIFY_WAIT_MIN, VERIFY_WAIT_MAX);
        const fullPlacesWait = () => randInt(FULL_PLACES_WAIT_MIN, FULL_PLACES_WAIT_MAX);
        const stepWait = () => randInt(STEP_MIN, STEP_MAX);

        function setStep(_badgeText, detailText) {
            currentStepDetail = detailText;
            if (window.updateHUD) window.updateHUD();
        }

        function syncVerifiedTaskAndBalance(balanceBeforeTask, inVerification = false) {
            const latestBal = readBalance();
            const gained = latestBal > Math.max(currentBalance, balanceBeforeTask);
            if (latestBal > currentBalance) {
                currentBalance = latestBal;
            } else if (balanceBeforeTask > 0 && latestBal > balanceBeforeTask) {
                currentBalance = Math.max(currentBalance, latestBal);
            }
            if (gained || inVerification) {
                tasksDone++;
                saveStats();
            }
            if (window.updateHUD) window.updateHUD();
            return gained;
        }

        function pruneFailedTasks(obj) {
            const now = Date.now();
            const cleaned = {};
            if (!obj || typeof obj !== 'object') return cleaned;
            for (const key of Object.keys(obj)) {
                if (key.endsWith('_time')) continue;
                const ts = obj[key + '_time'] || 0;
                if (now - ts < FAILED_TTL_MS && obj[key] > 0) {
                    cleaned[key] = obj[key];
                    cleaned[key + '_time'] = ts;
                }
            }
            return cleaned;
        }

        function markTaskAsFailed(taskName) {
            failedTasks = pruneFailedTasks(failedTasks);
            const cleanName = (taskName || 'task').replace(/[^a-zA-Z0-9]/g, '_').slice(0, 60);
            failedTasks[cleanName] = (failedTasks[cleanName] || 0) + 1;
            failedTasks[cleanName + '_time'] = Date.now();
            safeSetLS('failedTasks', JSON.stringify(failedTasks));
        }

        function isTaskBlacklisted(taskName) {
            const cleanName = (taskName || 'task').replace(/[^a-zA-Z0-9]/g, '_').slice(0, 60);
            return (failedTasks[cleanName] || 0) >= 2 && (Date.now() - (failedTasks[cleanName + '_time'] || 0)) < 3600000;
        }

        function detectHourlyLimitBan() {
            const bodyText = fastText(document.body).replace(/\s+/g, ' ');
            if (!/limite horaire atteinte|une pause pour protéger vos comptes|hourly limit/i.test(bodyText)) return null;

            const minMatch = bodyText.match(/(?:limite horaire atteinte[^0-9]{0,40}|protéger vos comptes[^0-9]{0,60})(\d+)\s*min/i) || bodyText.match(/(\d+)\s*min\b/i);
            const secMatch = bodyText.match(/(?:limite horaire atteinte[^0-9]{0,40}|protéger vos comptes[^0-9]{0,60})(\d+)\s*s(?:ec)?\b/i) || bodyText.match(/(\d+)\s*s(?:ec)?\b/i);

            if (minMatch) return Math.max(15000, parseInt(minMatch[1], 10) * 60000);
            if (secMatch) return Math.max(10000, parseInt(secMatch[1], 10) * 1000);
            return 60000;
        }

        async function waitOutHourlyLimit(initialMs, sid) {
            const endAt = Date.now() + initialMs;
            while (Date.now() < endAt && isActiveSession(sid)) {
                if (isPaused) {
                    setStep("PAUSE", "En pause");
                    await sleep(1000);
                    continue;
                }
                const liveMs = detectHourlyLimitBan();
                const effectiveEnd = liveMs ? Date.now() + liveMs : endAt;
                const remSec = Math.max(1, Math.ceil((effectiveEnd - Date.now()) / 1000));
                const mins = Math.floor(remSec / 60);
                const secs = remSec % 60;
                const label = mins > 0 ? `${mins}m${secs}s` : `${secs}s`;
                setStep(`Quota ${label}`, `Limite horaire ${label}`);
                await sleep(1000);
            }
        }

        // Détection élargie de la modale / feuille ouverte sur pr.social
        function getActiveModalScope() {
            const panels = [...document.querySelectorAll('.tk-m, [role="dialog"], [aria-modal="true"], div[class*="modal"], div[class*="sheet"], div[class*="drawer"], div[class*="popup"], div[class*="overlay"]')];
            for (let i = panels.length - 1; i >= 0; i--) {
                const el = panels[i];
                if (el.id === 'hud-panel' || el.closest('#hud-panel') || !isElementVisible(el)) continue;
                const txt = fastText(el).trim().toLowerCase();
                if (!txt || txt.length > 2500) continue;
                const hasModalAction = el.querySelector('button[data-go="start"], button[data-go="apicheck"], a[data-go="do-open"], button[data-action="close"], a[href*="instagram.com"], a[href*="tiktok.com"]');
                const hasModalPhrase = /toutes les places sont prises|en vérification|commencer|vérifier mon abonnement|vérifier mon j['’']aime|capture d['’']écran|annuler la tâche|ouvrir le lien|aller sur/i.test(txt);
                if (hasModalAction || hasModalPhrase) {
                    return el;
                }
            }

            // Fallback : bouton Commencer / Vérifier / Lien social apparu directement dans le DOM
            const directAction = document.querySelector('button[data-go="start"], button[data-go="apicheck"], a[data-go="do-open"]');
            if (directAction && isElementVisible(directAction) && !directAction.closest('#hud-panel')) {
                return directAction.closest('div') || document.body;
            }
            return null;
        }

        async function waitForModalScope(maxMs, sid) {
            const start = Date.now();
            while (Date.now() - start < maxMs && isActiveSession(sid)) {
                const scope = getActiveModalScope();
                if (scope) return scope;
                await sleep(300);
            }
            return null;
        }

        function hasScreenshotRequirement() {
            const scope = getActiveModalScope();
            if (!scope) return false;
            const txt = fastText(scope).replace(/\s+/g, ' ').toLowerCase();
            if (/aucune capture d['’']écran n['’']est nécessaire|pas de capture d['’']écran|sans capture d['’']écran/i.test(txt)) return false;
            return /(?:ajoutez|ajouter|envoyez|envoyer|joignez|joindre|uploadez|uploader)\s+(?:une\s+)?capture d['’']écran|capture d['’']écran\s+(?:requise|obligatoire|demandée)|fausses captures d['’']écran/i.test(txt);
        }

        function clickCancelTaskLink() {
            const scope = getActiveModalScope();
            if (!scope) return false;
            for (const el of scope.querySelectorAll('a, button, div[role="button"], span')) {
                if (el.closest('#hud-panel')) continue;
                const t = fastText(el).replace(/\s+/g, ' ').trim();
                if (/^annuler la tâche$/i.test(t)) {
                    const target = el.closest('a, button, [role="button"]') || el;
                    if (isElementVisible(target)) { simulateMobileTap(target); return true; }
                }
            }
            return false;
        }

        function clickConfirmCancelButton() {
            const allButtons = [...document.querySelectorAll('button, div[role="button"], a')].filter(el => !el.closest('#hud-panel') && isElementVisible(el));
            for (let i = allButtons.length - 1; i >= 0; i--) {
                const el = allButtons[i];
                const t = fastText(el).replace(/\s+/g, ' ').trim();
                if (/^annuler$/i.test(t)) {
                    const target = el.closest('button, [role="button"], a') || el;
                    if (!target.disabled && target.getAttribute('aria-disabled') !== 'true') {
                        simulateMobileTap(target);
                        return true;
                    }
                }
            }
            return false;
        }

        function closeModalWithX() {
            const root = getActiveModalScope();
            if (!root) return false;
            const closeBtn = root.querySelector('button[data-action="close"]')
                || [...root.querySelectorAll('button, div[role="button"], span')].find(b => {
                    if (b.closest('#hud-panel') || !isElementVisible(b)) return false;
                    const t = fastText(b).trim();
                    const aria = (b.getAttribute('aria-label') || '').toLowerCase();
                    return /^(×|✕|x)$/i.test(t) || /close|fermer/.test(aria);
                });
            if (closeBtn) { simulateMobileTap(closeBtn); return true; }
            return false;
        }

        async function cancelTaskAndConfirm(sid) {
            if (!hasScreenshotRequirement()) return false;
            setStep("Annuler", "Capture requise -> Annulation");
            await sleep(stepWait());
            if (!isActiveSession(sid)) return true;
            if (!clickCancelTaskLink()) {
                closeModalWithX();
                await sleep(stepWait());
                return true;
            }
            const confirmDeadline = Date.now() + 3000;
            while (Date.now() < confirmDeadline && isActiveSession(sid)) {
                await sleep(400);
                if (clickConfirmCancelButton()) {
                    await sleep(stepWait());
                    return true;
                }
            }
            closeModalWithX();
            await sleep(stepWait());
            return true;
        }

        function isSupportedModalOpen() {
            const scope = getActiveModalScope();
            if (!scope) return false;
            const fullTxt = fastText(scope).toLowerCase();
            return Boolean(detectSupportedTaskType(fullTxt));
        }

        const isPlacesFull = () => {
            const scope = getActiveModalScope();
            return Boolean(scope && /toutes les places sont prises|dernière place|no places left|places full/i.test(fastText(scope).toLowerCase()));
        };

        const isTaskInVerificationState = () => {
            const scope = getActiveModalScope();
            if (!scope) return false;
            const txt = fastText(scope).toLowerCase();
            return /en vérification|nous vérifions nous-mêmes\. aucune capture d'écran n'est nécessaire/i.test(txt)
                && !/vérifier mon abonnement|vérifier mon j['’']aime|vérifier la tâche/i.test(txt);
        };

        async function handleReturnToListViaX(sid) {
            if (!getActiveModalScope()) return false;
            if (await cancelTaskAndConfirm(sid)) return true;
            if (!isPlacesFull() && !isTaskInVerificationState()) return false;
            setStep("Fermer X", "Places pleines / Vérif -> retour liste");
            await sleep(stepWait());
            if (!isActiveSession(sid)) return true;
            closeModalWithX();
            await sleep(stepWait());
            return true;
        }

        function findSocialActionLink() {
            const scope = getActiveModalScope() || document;
            return scope.querySelector('a[data-go="do-open"]')
                || [...scope.querySelectorAll('a[href*="instagram.com"], a[href*="tiktok.com"]')].find(a => !a.closest('#hud-panel') && isElementVisible(a));
        }

        async function waitForSocialLink(maxMs, sid) {
            const start = Date.now();
            while (Date.now() - start < maxMs && isActiveSession(sid)) {
                if (hasScreenshotRequirement() || isPlacesFull()) return null;
                const link = findSocialActionLink();
                if (link && link.href) return link;
                await sleep(300);
            }
            return null;
        }

        const getTaskScope = () => document.querySelector('#app, main, [class*="tasks"]') || document.body;

        function formatRemainingLabel(remMs) {
            const totalSec = Math.max(1, Math.ceil(remMs / 1000));
            const mins = Math.floor(totalSec / 60);
            const secs = totalSec % 60;
            return mins > 0 ? `${mins}m${String(secs).padStart(2, '0')}s` : `${secs}s`;
        }

        async function countdownWait(totalMs, badgePrefix, sentencePrefix, sid) {
            const endAt = Date.now() + totalMs;
            while (Date.now() < endAt && isActiveSession(sid)) {
                if (isPaused) {
                    setStep("PAUSE", "En pause");
                    await sleep(1000);
                    continue;
                }
                const remMs = Math.max(0, endAt - Date.now());
                const shortLabel = formatRemainingLabel(remMs);
                setStep(`${badgePrefix} ${shortLabel}`, `${sentencePrefix} : ${shortLabel}`);
                await sleep(Math.min(700, Math.max(200, remMs)));
            }
        }

        function getCountdownMs(el) {
            if (!el) return 0;
            const match = fastText(el).replace(/\s+/g, ' ').trim().match(/(?:dans|in)\s*(\d+)\s*s/i);
            const secs = match ? parseInt(match[1], 10) : 0;
            return secs > 0 ? secs * 1000 : 0;
        }

        function isElementDisabled(el) {
            if (!el || !isElementVisible(el)) return true;
            if (el.disabled || el.getAttribute('aria-disabled') === 'true') return true;
            const cls = (el.className || '').toString().toLowerCase();
            if (cls.includes('disabled') || cls.includes('loading')) return true;
            return /(?:dans|in)\s*\d+\s*s/i.test(fastText(el).replace(/\s+/g, ' ').trim());
        }

        function findStartButton() {
            const scope = getActiveModalScope() || document;
            const candidates = [
                scope.querySelector('button[data-go="start"]'),
                ...[...scope.querySelectorAll('button, div[role="button"], a[role="button"]')].filter(b =>
                    !b.closest('#hud-panel') && /^commencer|start/i.test(fastText(b).trim())
                )
            ];
            return candidates.find(el => el && isElementVisible(el)) || null;
        }

        async function syncStartButtonAndClick(maxWaitMs, sid) {
            const startTime = Date.now();
            while (Date.now() - startTime < maxWaitMs && isActiveSession(sid)) {
                if (hasScreenshotRequirement()) return 'SCREENSHOT';
                if (isPlacesFull()) return 'FULL';

                const activeScope = getActiveModalScope();
                if (!activeScope) return 'NO_MODAL';

                const txt = fastText(activeScope).toLowerCase();
                if ((txt.includes('abonnement sur') || txt.includes("s'abonner sur") || txt.includes("j'aime sur")) && !isSupportedModalOpen()) {
                    closeModalWithX();
                    return 'WRONG_TASK';
                }

                const existingLink = findSocialActionLink();
                if (existingLink && existingLink.href) return 'LINK_READY';

                const startBtn = findStartButton();
                if (startBtn) {
                    const txtBtn = fastText(startBtn).trim();
                    const cdMs = getCountdownMs(startBtn);
                    if (cdMs > 0) {
                        await countdownWait(Math.min(cdMs + 300, 3000), "Start", "Commencer dans", sid);
                        continue;
                    }
                    if (!isElementDisabled(startBtn) && /commencer|start/i.test(txtBtn)) {
                        await countdownWait(CLICK_START_DELAY_MS, "Commencer", "Clic Commencer dans", sid);
                        if (!isActiveSession(sid)) return false;
                        simulateMobileTap(startBtn);
                        return 'CLICKED';
                    }
                }
                setStep("Sync", "Attente bouton Commencer...");
                await sleep(350);
            }
            return false;
        }

        function findVerifyButton() {
            const scope = getActiveModalScope() || document;
            return scope.querySelector('button[data-go="apicheck"]')
                || [...scope.querySelectorAll('button, div[role="button"]')].find(b => !b.closest('#hud-panel') && isElementVisible(b) && /vérifier|revérifi|verify/i.test(fastText(b).trim()));
        }

        async function clickVerifyWhenReady(maxWaitMs, sid) {
            const startTime = Date.now();
            while (Date.now() - startTime < maxWaitMs && isActiveSession(sid)) {
                if (hasScreenshotRequirement()) return 'SCREENSHOT';
                if (isPlacesFull()) return 'FULL';
                const btn = findVerifyButton();
                if (btn) {
                    const cdMs = getCountdownMs(btn);
                    if (cdMs > 0) {
                        await countdownWait(Math.min(cdMs + 300, CLICK_VERIFY_DELAY_MS), "Revérif", "Revérifier dans", sid);
                        continue;
                    }
                    if (!isElementDisabled(btn)) {
                        await countdownWait(CLICK_VERIFY_DELAY_MS, "Vérif", "Clic Vérifier dans", sid);
                        if (!isActiveSession(sid)) return false;
                        simulateMobileTap(btn);
                        return true;
                    }
                }
                setStep("Vérif", "Recherche bouton Vérifier...");
                await sleep(350);
            }
            return false;
        }

        // Simulation complète d'un appui mobile Android WebView (Touch + Pointer + Mouse + click)
        function simulateMobileTap(target) {
            if (!target || !isElementVisible(target)) return;
            try { target.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e) {}
            try { target.focus(); } catch (e) {}

            const rect = target.getBoundingClientRect();
            const cx = Math.round(rect.left + rect.width * 0.5);
            const cy = Math.round(rect.top + rect.height * 0.5);

            // 1. TouchEvent (essentiel sur Android WebView / mobile SPA)
            try {
                if (typeof Touch !== 'undefined' && typeof TouchEvent !== 'undefined') {
                    const touchObj = new Touch({
                        identifier: Date.now() % 10000,
                        target: target,
                        clientX: cx,
                        clientY: cy,
                        pageX: cx + window.scrollX,
                        pageY: cy + window.scrollY,
                        radiusX: 10,
                        radiusY: 10,
                        rotationAngle: 0,
                        force: 1
                    });
                    target.dispatchEvent(new TouchEvent('touchstart', {
                        bubbles: true,
                        cancelable: true,
                        view: window,
                        touches: [touchObj],
                        targetTouches: [touchObj],
                        changedTouches: [touchObj]
                    }));
                    target.dispatchEvent(new TouchEvent('touchend', {
                        bubbles: true,
                        cancelable: true,
                        view: window,
                        touches: [],
                        targetTouches: [],
                        changedTouches: [touchObj]
                    }));
                }
            } catch (e) {}

            // 2. PointerEvent + MouseEvent
            ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(type => {
                try {
                    if (type.startsWith('pointer') && typeof PointerEvent !== 'undefined') {
                        target.dispatchEvent(new PointerEvent(type, {
                            bubbles: true,
                            cancelable: true,
                            view: window,
                            clientX: cx,
                            clientY: cy,
                            pointerId: 1,
                            pointerType: 'touch',
                            isPrimary: true
                        }));
                    } else {
                        target.dispatchEvent(new MouseEvent(type, {
                            bubbles: true,
                            cancelable: true,
                            view: window,
                            clientX: cx,
                            clientY: cy,
                            button: 0,
                            buttons: type.endsWith('down') ? 1 : 0
                        }));
                    }
                } catch (e) {}
            });

            try { target.click(); } catch (e) {}
        }

        function findBestCardContainer(el) {
            let cur = el;
            let best = el;
            for (let i = 0; i < 7 && cur && cur !== document.body; i++) {
                const txt = fastText(cur).trim().toLowerCase();
                const matchesCount = (txt.match(/(?:(?:abonnement|s'abonner)\s+sur\s+(?:instagram|tiktok)|j['’']aime\s+sur\s+tiktok)/g) || []).length;
                if (matchesCount === 1 && txt.length <= 450) {
                    best = cur;
                    if (cur.tagName === 'BUTTON' || cur.tagName === 'A' || cur.getAttribute('role') === 'button' || cur.hasAttribute('data-id') || cur.hasAttribute('data-task')) {
                        return cur;
                    }
                } else if (matchesCount > 1) {
                    break;
                }
                cur = cur.parentElement;
            }
            return best;
        }

        async function openTaskCardReliably(el, sid) {
            if (!el) return null;
            const card = findBestCardContainer(el);

            // Liste ordonnée des cibles possibles sur la carte (bouton/lien, titre, @pseudo, prix, carte entière)
            const targets = [];
            const addTarget = (node) => {
                if (node && !node.closest('#hud-panel') && isElementVisible(node) && !targets.includes(node)) {
                    targets.push(node);
                }
            };

            addTarget(card.closest('button, a, [role="button"]'));
            addTarget(card.querySelector('button, a, [role="button"]'));
            const titleNode = [...card.querySelectorAll('div, span, p, b, strong')].find(n => /abonnement sur|j['’']aime sur/i.test(fastText(n)) && fastText(n).length < 50);
            addTarget(titleNode);
            const priceNode = [...card.querySelectorAll('div, span, p, b, strong')].find(n => /^\$0\.\d+/.test(fastText(n).trim()));
            addTarget(priceNode);
            addTarget(card);

            for (const target of targets) {
                if (!isActiveSession(sid)) return null;
                simulateMobileTap(target);
                const modal = await waitForModalScope(950, sid);
                if (modal) return modal;
            }
            return null;
        }

        async function completePendingVerificationAfterReturn(relay, sid) {
            clearRelayState();
            const currentTaskName = relay.taskId || 'task';
            const balanceBeforeTask = typeof relay.balanceBefore === 'number' ? relay.balanceBefore : readBalance();
            const taskLabel = relay.label || 'Tâche';

            setStep("Retour IG", `Retour de ${taskLabel} -> ouverture tâche`);
            await sleep(1500);
            if (!isActiveSession(sid)) return;

            if (!getActiveModalScope()) {
                const rows = [...getTaskScope().querySelectorAll('button, div[role="button"], .row, a, div, li')].filter(el => !el.closest('#hud-panel') && isElementVisible(el));
                const continueRow = rows.find(el => {
                    const t = fastText(el).toLowerCase();
                    if (t.length > 400) return false;
                    return (t.includes('en cours') || t.includes('continuer')) && Boolean(detectSupportedTaskType(t));
                });
                if (continueRow) {
                    await openTaskCardReliably(continueRow, sid);
                }
            }

            let verifyClicked = await clickVerifyWhenReady(4500, sid);
            if (!isActiveSession(sid)) return;

            let validated = false;
            for (let attempt = 0; attempt < 2; attempt++) {
                if (!verifyClicked || !isActiveSession(sid)) break;
                for (let i = 0; i < 5; i++) {
                    await sleep(450);
                    if (isTaskInVerificationState() || readBalance() > balanceBeforeTask) {
                        validated = true;
                        break;
                    }
                }
                if (validated) break;
                const btnAfter = findVerifyButton();
                if (btnAfter) {
                    await countdownWait(verifyWait(), "Revérif", "Nouvelle vérification dans", sid);
                    verifyClicked = await clickVerifyWhenReady(3500, sid);
                }
            }

            const inVerif = isTaskInVerificationState();
            const gainedNow = syncVerifiedTaskAndBalance(balanceBeforeTask, inVerif);
            const taskApproved = gainedNow || inVerif || validated;
            if (!taskApproved) {
                markTaskAsFailed(currentTaskName);
            }

            setStep("Fermer X", "Fermeture modale -> tâche suivante");
            await countdownWait(stepWait(), "Fermer", "Retour liste dans", sid);
            if (!isActiveSession(sid)) return;
            closeModalWithX();

            if (taskApproved && tasksDone > 0 && tasksDone % BATCH_TASKS_LIMIT === 0) {
                await countdownWait(BATCH_PAUSE_MS, "Pause 5m", `${tasksDone} tâches · Pause 5m`, sid);
            }
        }

        async function runBotLoop(sid) {
            if (currentBalance === 0) currentBalance = readBalance();

            const pendingRelay = getRelayState();
            if (pendingRelay && pendingRelay.step === 'VERIFY_PENDING') {
                await completePendingVerificationAfterReturn(pendingRelay, sid);
            } else {
                await countdownWait(START_DELAY_MS, "Démarrage", "Démarrage dans", sid);
            }
            if (!isActiveSession(sid)) return;

            let waitingCount = 0;

            while (isActiveSession(sid)) {
                try {
                    if (!isOnTasksTab()) {
                        setStep("Hors Tâches", "Ouvre l'onglet Tâches pour continuer");
                        await sleep(1200);
                        continue;
                    }

                    ensureHUD();
                    const balanceBeforeTask = readBalance();
                    if (balanceBeforeTask > currentBalance) currentBalance = balanceBeforeTask;
                    if (window.updateHUD) window.updateHUD();

                    if (isPaused) {
                        setStep("PAUSE", "En pause");
                        await sleep(1000);
                        continue;
                    }

                    if (fastText(document.body).includes('Se connecter')) {
                        isRunning = false;
                        isPaused = false;
                        safeRemoveLS('botAutoResumeRunning');
                        setStep("EXPIRÉ", "Session expirée");
                        window.updateHUD();
                        return;
                    }

                    const limitMs = detectHourlyLimitBan();
                    if (limitMs) {
                        await waitOutHourlyLimit(limitMs, sid);
                        continue;
                    }

                    if (await handleReturnToListViaX(sid)) {
                        await countdownWait(fullPlacesWait(), "Retour", "Retour liste dans", sid);
                        continue;
                    }

                    await countdownWait(stepWait(), "Recherche", "Recherche tâches IG/TikTok dans", sid);
                    if (!isActiveSession(sid)) return;

                    const allRows = [...getTaskScope().querySelectorAll('button, div[role="button"], .row, a, div, li')].filter(el => !el.closest('#hud-panel') && isElementVisible(el));
                    const validTasksList = [];
                    const seenIds = new Set();
                    let resumeTaskObj = null;

                    for (const item of allRows) {
                        const rawTxt = fastText(item).trim();
                        const txt = rawTxt.toLowerCase();
                        if (txt.length < 10 || txt.length > 450) continue;

                        const matchesCount = (txt.match(/(?:(?:abonnement|s'abonner)\s+sur\s+(?:instagram|tiktok)|j['’']aime\s+sur\s+tiktok)/g) || []).length;
                        if (matchesCount !== 1) continue;

                        const taskMeta = detectSupportedTaskType(txt);
                        if (!taskMeta) continue;

                        const lines = rawTxt.split('\n').map(l => l.trim()).filter(Boolean);
                        const taskId = lines.slice(0, 2).join('_');
                        if (!taskId || seenIds.has(taskId)) continue;
                        seenIds.add(taskId);

                        if (isTaskBlacklisted(taskId)) continue;

                        if (txt.includes('en cours') || txt.includes('continuer')) {
                            resumeTaskObj = { element: item, taskId, meta: taskMeta };
                            break;
                        }
                        const placesMatch = txt.match(/(?:places?\s*:\s*|·\s*)([\d\s]+)(?:\s*restantes)?/i);
                        const places = placesMatch ? parseInt(placesMatch[1].replace(/\s/g, ''), 10) || 0 : 0;
                        validTasksList.push({ element: item, places, taskId, meta: taskMeta });
                    }

                    if (!resumeTaskObj && validTasksList.length === 0) {
                        waitingCount++;
                        await countdownWait(stepWait(), `Att ${waitingCount}/${MAX_EMPTY_CHECKS}`, `Aucune tâche (${waitingCount}/${MAX_EMPTY_CHECKS})`, sid);
                        continue;
                    }

                    waitingCount = 0;
                    let selectedTask = resumeTaskObj || validTasksList.sort((a, b) => b.places - a.places)[0];

                    await countdownWait(OPEN_SUB_DELAY_MS, "Ouvrir", `Ouverture ${selectedTask.meta.label} dans`, sid);
                    if (!isActiveSession(sid)) return;

                    const openedModal = await openTaskCardReliably(selectedTask.element, sid);
                    if (!isActiveSession(sid)) return;

                    if (!openedModal) {
                        markTaskAsFailed(selectedTask.taskId);
                        await countdownWait(fullPlacesWait(), "Pas ouvert", "Carte non ouverte -> essai suivant dans", sid);
                        continue;
                    }

                    if (await handleReturnToListViaX(sid)) {
                        await countdownWait(fullPlacesWait(), "Retour", "Retour liste dans", sid);
                        continue;
                    }

                    const startState = await syncStartButtonAndClick(3500, sid);
                    if (!isActiveSession(sid)) return;

                    if (startState === 'SCREENSHOT') {
                        await cancelTaskAndConfirm(sid);
                        await countdownWait(fullPlacesWait(), "Retour", "Retour liste dans", sid);
                        continue;
                    }
                    if (startState === 'FULL' || startState === 'WRONG_TASK') {
                        closeModalWithX();
                        await countdownWait(fullPlacesWait(), "Retour", "Retour liste dans", sid);
                        continue;
                    }
                    if (startState === 'NO_MODAL') {
                        await countdownWait(fullPlacesWait(), "Retour", "Retour liste dans", sid);
                        continue;
                    }
                    if (startState === 'CLICKED') {
                        await countdownWait(FETCH_LINK_DELAY_MS, "Lien", `Récupération lien ${selectedTask.meta.platform} dans`, sid);
                    }

                    const actionLink = await waitForSocialLink(3500, sid);
                    if (!isActiveSession(sid)) return;

                    if (actionLink && actionLink.href) {
                        setStep(`Vers ${selectedTask.meta.platform}`, `Ouverture ${selectedTask.meta.label} dans cette session...`);
                        setRelayState({
                            step: 'SOCIAL_OPENED',
                            platform: selectedTask.meta.platform,
                            action: selectedTask.meta.action,
                            label: selectedTask.meta.label,
                            taskId: selectedTask.taskId,
                            balanceBefore: balanceBeforeTask,
                            returnUrl: window.location.href
                        });
                        safeSetLS('botAutoResumeRunning', '1');
                        await sleep(400);
                        window.location.href = actionLink.href;
                        return;
                    }

                    markTaskAsFailed(selectedTask.taskId);
                    closeModalWithX();
                    await countdownWait(fullPlacesWait(), "Retour", "Retour liste dans", sid);
                } catch (err) {
                    setStep("Err JS", (err && err.message) ? `Erreur: ${err.message}` : "Erreur script");
                    await sleep(1500);
                }
            }
        }

        // ═══════════════════════════════════════════════
        // INTERFACE (HUD) - Mamy_social (THÈME BLEU GAMING)
        // ═══════════════════════════════════════════════
        function buildUI() {
            if (!document.body) return;
            if (!isOnTasksTab()) {
                const existing = document.getElementById('hud-panel');
                if (existing) existing.remove();
                return;
            }
            if (document.getElementById('hud-panel')) return;

            if (!document.getElementById('mamy-social-hud-style')) {
                const style = document.createElement('style');
                style.id = 'mamy-social-hud-style';
                style.textContent = `
                    #hud-panel {
                        position: fixed;
                        top: 56px;
                        left: 50%;
                        transform: translateX(-50%);
                        width: 92vw;
                        max-width: 360px;
                        background: linear-gradient(165deg, #060d1f 0%, #0c1f4a 55%, #040914 100%);
                        border: 1.5px solid #00d4ff;
                        border-radius: 12px;
                        padding: 8px 10px;
                        font-family: system-ui, -apple-system, 'Segoe UI', Roboto, monospace;
                        color: #eff6ff;
                        z-index: 2147483647;
                        box-shadow: 0 0 18px rgba(0, 212, 255, 0.35), 0 6px 20px rgba(3, 10, 28, 0.85);
                        font-size: 11px;
                        touch-action: none;
                        user-select: none;
                    }
                    #hud-panel.dragging { transform: none; }
                    #hud-panel.minimized { width: auto; max-width: none; padding: 5px 9px; }
                    #hud-panel.minimized .hud-body { display: none; }
                    .hud-header { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 7px; cursor: grab; touch-action: none; }
                    #hud-panel.minimized .hud-header { margin-bottom: 0; }
                    .hud-drag-grip { color: #7dd3fc; font-size: 11px; letter-spacing: -2px; line-height: 1; }
                    .hud-brand { display: flex; align-items: center; gap: 6px; }
                    .hud-title { font-weight: 900; font-size: 12px; letter-spacing: 0.6px; color: #ffffff; text-shadow: 0 0 8px rgba(0, 212, 255, 0.65); }
                    .hud-status { font-size: 9px; font-weight: 800; padding: 2px 7px; border-radius: 999px; text-transform: uppercase; }
                    .hud-status.offline { background: #0f172a; border: 1px solid #38bdf8; color: #bae6fd; }
                    .hud-status.paused { background: #1e3a8a; border: 1px solid #7dd3fc; color: #ffffff; }
                    .hud-status.active { background: #0284c7; border: 1px solid #00f0ff; color: #ffffff; box-shadow: 0 0 8px rgba(0, 240, 255, 0.6); }
                    #hud-minimize-btn { background: #0f2952; border: 1px solid #38bdf8; color: #e0f2fe; border-radius: 5px; width: 20px; height: 18px; display: flex; align-items: center; justify-content: center; cursor: pointer; font-size: 11px; padding: 0; line-height: 1; }
                    .hud-main-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
                    .hud-counter-box { flex: 1; background: rgba(5, 14, 34, 0.8); border: 1px solid #1d4ed8; border-radius: 7px; padding: 5px 8px; display: flex; flex-direction: column; }
                    .hud-counter-label { font-size: 9px; color: #7dd3fc; text-transform: uppercase; font-weight: 700; }
                    .hud-counter-value { font-size: 13px; font-weight: 900; color: #ffffff; margin-top: 1px; }
                    .hud-step-bar { font-size: 10px; color: #e0f2fe; background: rgba(5, 14, 34, 0.75); border: 1px solid #0369a1; border-radius: 6px; padding: 4px 8px; margin-bottom: 7px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                    .hud-controls { display: flex; align-items: center; gap: 6px; }
                    #hud-btn { flex: 1; height: 28px; background: linear-gradient(90deg, #0284c7 0%, #2563eb 100%); color: #ffffff; border: 1px solid #38bdf8; border-radius: 6px; font-family: inherit; font-size: 11px; font-weight: 900; letter-spacing: 0.4px; cursor: pointer; text-transform: uppercase; white-space: nowrap; padding: 0 10px; box-shadow: 0 0 10px rgba(2, 132, 199, 0.45); }
                    #hud-btn.running { background: #1e3a8a; color: #bae6fd; border: 1px solid #38bdf8; box-shadow: none; }
                    #hud-pause-btn { height: 28px; padding: 0 10px; background: #1d4ed8; color: #ffffff; border: 1px solid #7dd3fc; border-radius: 6px; font-family: inherit; font-size: 10px; font-weight: 800; cursor: pointer; text-transform: uppercase; display: none; }
                    #hud-pause-btn.paused { background: #00b4d8; color: #040914; border-color: #ffffff; }
                    #hud-reset-btn { height: 28px; padding: 0 8px; background: #0f172a; color: #7dd3fc; border: 1px solid #38bdf8; border-radius: 6px; font-family: inherit; font-size: 10px; font-weight: 800; cursor: pointer; text-transform: uppercase; }
                `;
                (document.head || document.documentElement).appendChild(style);
            }

            const panel = document.createElement('div');
            panel.id = 'hud-panel';
            panel.innerHTML = `
                <div class="hud-header" id="hud-drag-header">
                    <div class="hud-brand">
                        <span class="hud-drag-grip">⋮⋮</span>
                        <span class="hud-title">Mamy_social</span>
                        <span class="hud-status offline" id="hud-status">OFF</span>
                    </div>
                    <button id="hud-minimize-btn" title="Réduire">□</button>
                </div>
                <div class="hud-body">
                    <div class="hud-main-row">
                        <div class="hud-counter-box">
                            <span class="hud-counter-label">Tâches faites</span>
                            <span class="hud-counter-value" id="hud-tasks">0</span>
                        </div>
                        <div class="hud-counter-box">
                            <span class="hud-counter-label">Solde</span>
                            <span class="hud-counter-value" id="hud-balance">$0.00</span>
                        </div>
                    </div>
                    <div class="hud-step-bar" id="hud-step-detail">En attente de démarrage</div>
                    <div class="hud-controls">
                        <button id="hud-btn">▶ START</button>
                        <button id="hud-pause-btn">PAUSE</button>
                        <button id="hud-reset-btn" title="Réinitialiser compteur et liste noire">RESET</button>
                    </div>
                </div>
            `;
            document.body.appendChild(panel);

            const header = document.getElementById('hud-drag-header');
            let isDragging = false, dragOffsetX = 0, dragOffsetY = 0;

            const startDrag = (x, y) => {
                isDragging = true;
                panel.classList.add('dragging');
                const rect = panel.getBoundingClientRect();
                panel.style.left = rect.left + 'px';
                panel.style.top = rect.top + 'px';
                dragOffsetX = x - rect.left;
                dragOffsetY = y - rect.top;
            };
            const moveDrag = (x, y) => {
                if (!isDragging) return;
                panel.style.left = Math.max(0, Math.min(x - dragOffsetX, window.innerWidth - panel.offsetWidth)) + 'px';
                panel.style.top = Math.max(0, Math.min(y - dragOffsetY, window.innerHeight - panel.offsetHeight)) + 'px';
            };
            const endDrag = () => {
                if (!isDragging) return;
                isDragging = false;
                const rect = panel.getBoundingClientRect();
                safeSetLS('hudPosition', JSON.stringify({ x: Math.round(rect.left), y: Math.round(rect.top) }));
            };

            header.addEventListener('mousedown', (e) => { if (e.target.id !== 'hud-minimize-btn') startDrag(e.clientX, e.clientY); });
            document.addEventListener('mousemove', (e) => moveDrag(e.clientX, e.clientY));
            document.addEventListener('mouseup', endDrag);
            header.addEventListener('touchstart', (e) => { if (e.target.id !== 'hud-minimize-btn') startDrag(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
            document.addEventListener('touchmove', (e) => { if (isDragging) { moveDrag(e.touches[0].clientX, e.touches[0].clientY); e.preventDefault(); } }, { passive: false });
            document.addEventListener('touchend', endDrag);

            document.getElementById('hud-minimize-btn').addEventListener('click', (e) => {
                e.stopPropagation();
                panel.classList.toggle('minimized');
                e.target.textContent = panel.classList.contains('minimized') ? '_' : '□';
            });

            window.updateHUD = function() {
                if (!isOnTasksTab()) {
                    const existing = document.getElementById('hud-panel');
                    if (existing) existing.remove();
                    return;
                }
                if (!document.getElementById('hud-panel')) {
                    buildUI();
                    return;
                }
                const domBal = readBalance();
                if (Number.isFinite(domBal) && domBal >= 0) currentBalance = domBal;

                const tEl = document.getElementById('hud-tasks');
                const bEl = document.getElementById('hud-balance');
                const sEl = document.getElementById('hud-step-detail');
                const stEl = document.getElementById('hud-status');
                const btnEl = document.getElementById('hud-btn');
                const pauseBtnEl = document.getElementById('hud-pause-btn');

                if (tEl) tEl.textContent = String(tasksDone);
                if (bEl) bEl.textContent = '$' + currentBalance.toFixed(2);
                if (sEl) sEl.textContent = currentStepDetail;

                if (stEl) {
                    stEl.textContent = isPaused ? 'PAUSE' : (isRunning ? 'ACTIF' : 'OFF');
                    stEl.className = isPaused ? 'hud-status paused' : (isRunning ? 'hud-status active' : 'hud-status offline');
                }
                if (btnEl && pauseBtnEl) {
                    if (isRunning) {
                        btnEl.textContent = '■ STOP';
                        btnEl.classList.add('running');
                        pauseBtnEl.style.display = 'inline-block';
                        pauseBtnEl.textContent = isPaused ? 'GO' : 'PAUSE';
                        pauseBtnEl.classList.toggle('paused', isPaused);
                    } else {
                        btnEl.textContent = '▶ START';
                        btnEl.classList.remove('running');
                        pauseBtnEl.style.display = 'none';
                    }
                }
            };

            const btn = document.getElementById('hud-btn');
            const pauseBtn = document.getElementById('hud-pause-btn');
            const resetBtn = document.getElementById('hud-reset-btn');

            btn.addEventListener('click', () => {
                if (!isRunning) {
                    runSessionId++;
                    const sid = runSessionId;
                    isRunning = true;
                    isPaused = false;
                    safeSetLS('botAutoResumeRunning', '1');
                    window.updateHUD();
                    runBotLoop(sid);
                } else {
                    runSessionId++;
                    isRunning = false;
                    isPaused = false;
                    clearRelayState();
                    safeRemoveLS('botAutoResumeRunning');
                    currentStepDetail = "Arrêté";
                    window.updateHUD();
                }
            });

            pauseBtn.addEventListener('click', () => {
                if (!isRunning) return;
                isPaused = !isPaused;
                window.updateHUD();
            });

            resetBtn.addEventListener('click', () => {
                clearBlacklistAndStats();
            });

            currentBalance = readBalance();
            window.updateHUD();

            if (safeGetLS('botAutoResumeRunning') === '1' && !isRunning && isOnTasksTab()) {
                runSessionId++;
                const sid = runSessionId;
                isRunning = true;
                isPaused = false;
                window.updateHUD();
                runBotLoop(sid);
            }
        }

        function ensureHUD() {
            if (!document.body) return;
            if (isOnTasksTab()) {
                if (!document.getElementById('hud-panel')) buildUI();
            } else {
                const existing = document.getElementById('hud-panel');
                if (existing) existing.remove();
            }
        }

        if (document.body) {
            setTimeout(ensureHUD, 400);
        } else {
            document.addEventListener('DOMContentLoaded', () => setTimeout(ensureHUD, 400), { once: true });
        }
        setInterval(ensureHUD, 2500);
    }

})();
