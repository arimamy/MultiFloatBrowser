// ==UserScript==
// @name         Mamy_social
// @namespace    http://tampermonkey.net/
// @version      3.9
// @description  Mamy_social : IG (Abonnement) + TikTok (Abonnement & J'aime) + thème bleu gaming + solde temps réel (compatible WebView Android).
// @author       Vous & Gemini
// @match        https://pr.social/tasks*
// @match        https://www.instagram.com/*
// @match        https://www.tiktok.com/*
// @match        about:blank
// @grant        GM_openInTab
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addValueChangeListener
// @grant        window.close
// @run-at       document-start
// ==/UserScript==

(function() {
    'use strict';

    // ═══════════════════════════════════════════════════════════════
    // SÉCURITÉ ANTI-ONGLET ABOUT:BLANK OUVERT PAR LE BOT
    // ═══════════════════════════════════════════════════════════════
    if (window.location.href === 'about:blank') {
        let openedByBot = false;
        try {
            const lastOpen = typeof GM_getValue === 'function' ? GM_getValue('bot_social_opened_at', 0) : 0;
            if (Date.now() - lastOpen < 20000) openedByBot = true;
        } catch (e) {}

        if (openedByBot || window.opener) {
            try {
                if (typeof GM_setValue === 'function') GM_setValue('bot_social_action_done', Date.now());
            } catch (e) {}
            try { window.close(); } catch (e) {}
            setInterval(() => { try { window.close(); } catch (e) {} }, 300);
        }
        return;
    }

    const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const fastText = (el) => (el && el.textContent ? el.textContent : '');
    const safeGetLS = (k, fallback = null) => { try { const v = localStorage.getItem(k); return v !== null ? v : fallback; } catch (e) { return fallback; } };
    const safeSetLS = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
    const safeRemoveLS = (k) => { try { localStorage.removeItem(k); } catch (e) {} };

    // ═══════════════════════════════════════════════════════════════
    // PARTIE 1A : INSTAGRAM (FILTRE MÉDIA SÛR & ABONNEMENT FIABLE)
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

            if (typeof XMLHttpRequest !== 'undefined') {
                const origXhrOpen = XMLHttpRequest.prototype.open;
                XMLHttpRequest.prototype.open = function(_method, url) {
                    this._blockedHeavyMedia = isHeavyMediaUrl(url);
                    return origXhrOpen.apply(this, arguments);
                };
                const origXhrSend = XMLHttpRequest.prototype.send;
                XMLHttpRequest.prototype.send = function() {
                    if (this._blockedHeavyMedia) return;
                    return origXhrSend.apply(this, arguments);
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

        let igTabClosed = false;

        function closeInstagramTab() {
            if (igTabClosed) return;
            igTabClosed = true;

            try {
                if (typeof GM_setValue === 'function') GM_setValue('bot_social_action_done', Date.now());
            } catch (e) {}

            try { window.close(); } catch (e) {}

            let retries = 0;
            const closeTimer = setInterval(() => {
                retries++;
                try { window.close(); } catch (e) {}
                if (retries >= 12) clearInterval(closeTimer);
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

        const isFollowedText = (str) => /^(abonné\(e\)|abonnée|abonné|following|requested|demandé)$/i.test((str || '').trim());
        const isFollowText = (str) => /^(suivre|follow|s'abonner)$/i.test((str || '').trim());

        function isAlreadyFollowedOrUnavailable() {
            const btns = document.querySelectorAll('main button, main div[role="button"], header button, header div[role="button"]');
            for (const b of btns) {
                if (!b.closest('[role="dialog"]') && isFollowedText(fastText(b))) return 'ALREADY_FOLLOWED';
            }
            const txt = fastText(document.body).toLowerCase();
            if (/cette page n’est malheureusement pas disponible|sorry, this page isn't available|se connecter à instagram|log in to instagram/i.test(txt)) {
                return 'UNAVAILABLE';
            }
            return null;
        }

        function findFollowTarget() {
            const candidates = document.querySelectorAll('main button, main div[role="button"], header button, header div[role="button"]');
            for (const el of candidates) {
                if (el.closest('[role="dialog"]')) continue;
                const rawText = fastText(el).trim();
                if (rawText.length > 25 || !isFollowText(rawText)) continue;
                const clickable = el.closest('button, [role="button"], a[role="button"]') || el;
                if (!clickable.disabled && clickable.getAttribute('aria-disabled') !== 'true') return clickable;
            }
            return null;
        }

        async function waitForFollowButton(maxMs = 6000) {
            const start = Date.now();
            while (Date.now() - start < maxMs) {
                const btn = findFollowTarget();
                if (btn) return btn;
                if (isAlreadyFollowedOrUnavailable()) return 'SKIP';
                await sleep(350);
            }
            return null;
        }

        async function waitUntilFollowedConfirmed(btn, maxMs = 4500) {
            const start = Date.now();
            let stableHits = 0;
            while (Date.now() - start < maxMs) {
                const btnTxt = fastText(btn).trim();
                const btnConfirmed = isFollowedText(btnTxt);
                const anyFollowed = [...document.querySelectorAll('main button, main div[role="button"], header button, header div[role="button"]')]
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
            injectIgCss();
            await sleep(randInt(800, 1300));

            const followBtn = await waitForFollowButton(6000);
            if (followBtn === 'SKIP') {
                await sleep(randInt(300, 500));
                closeInstagramTab();
                return;
            }
            if (followBtn) {
                await sleep(randInt(400, 750));
                triggerFollowClick(followBtn);
                const confirmed = await waitUntilFollowedConfirmed(followBtn, 4500);
                await sleep(confirmed ? randInt(1200, 1800) : randInt(1800, 2500));
                closeInstagramTab();
                return;
            }
            await sleep(randInt(400, 700));
            closeInstagramTab();
        }

        if (document.readyState === 'complete' || document.readyState === 'interactive') {
            processInstagram();
        } else {
            window.addEventListener('DOMContentLoaded', processInstagram, { once: true });
        }
        return;
    }

    // ═══════════════════════════════════════════════════════════════
    // PARTIE 1B : TIKTOK (FILTRE VIDÉO + ABONNEMENT & J'AIME + FERMETURE)
    // ═══════════════════════════════════════════════════════════════
    if (window.location.hostname.includes('tiktok.com')) {
        const BLOCKED_TAGS = new Set(['VIDEO', 'SOURCE']);
        const HEAVY_MEDIA_ATTR = /^(src|srcset|poster|data-src)$/i;

        const isHeavyTikTokMediaUrl = (u) => {
            if (!u) return false;
            const s = String(u);
            if (/\/api\/|\/aweme\/v1\/|\/passport\/|\/node\//i.test(s)) return false;
            return /^blob:/i.test(s)
                || /\.(mp4|webm|m4v|mov|avi|mkv|mp3|wav|ogg|m3u8|mpd)(\?|$)/i.test(s)
                || /(tiktokcdn\.com|tiktokv\.com\/video|ibytedtos\.com\/obj\/.*video)/i.test(s);
        };

        try {
            const origSetAttribute = Element.prototype.setAttribute;
            Element.prototype.setAttribute = function(name, value) {
                if (BLOCKED_TAGS.has(this.tagName) && HEAVY_MEDIA_ATTR.test(name)) return;
                if (this.tagName === 'LINK' && /^(href|rel)$/i.test(name) && isHeavyTikTokMediaUrl(value)) return;
                return origSetAttribute.call(this, name, value);
            };

            Object.defineProperty(HTMLMediaElement.prototype, 'src', {
                set() {}, get() { return ''; }, configurable: true
            });
            HTMLMediaElement.prototype.play = () => Promise.resolve();
            HTMLMediaElement.prototype.load = () => {};

            const origAppendChild = Node.prototype.appendChild;
            Node.prototype.appendChild = function(child) {
                if (child && child.nodeType === 1 && BLOCKED_TAGS.has(child.tagName)) return child;
                return origAppendChild.call(this, child);
            };
            const origInsertBefore = Node.prototype.insertBefore;
            Node.prototype.insertBefore = function(newNode, refNode) {
                if (newNode && newNode.nodeType === 1 && BLOCKED_TAGS.has(newNode.tagName)) return newNode;
                return origInsertBefore.call(this, newNode, refNode);
            };

            if (typeof window.fetch === 'function') {
                const origFetch = window.fetch;
                window.fetch = function(input) {
                    const url = typeof input === 'string' ? input : (input && input.url);
                    if (isHeavyTikTokMediaUrl(url)) {
                        return Promise.resolve(new Response('', { status: 204, statusText: 'No Content' }));
                    }
                    return origFetch.apply(this, arguments);
                };
            }

            const origXhrOpen = XMLHttpRequest.prototype.open;
            XMLHttpRequest.prototype.open = function(_method, url) {
                this._blockedHeavyMedia = isHeavyTikTokMediaUrl(url);
                return origXhrOpen.apply(this, arguments);
            };
            const origXhrSend = XMLHttpRequest.prototype.send;
            XMLHttpRequest.prototype.send = function() {
                if (this._blockedHeavyMedia) return;
                return origXhrSend.apply(this, arguments);
            };
        } catch (e) {}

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

        let ttTabClosed = false;

        function closeTikTokTab() {
            if (ttTabClosed) return;
            ttTabClosed = true;
            try {
                if (typeof GM_setValue === 'function') GM_setValue('bot_social_action_done', Date.now());
            } catch (e) {}

            try { window.close(); } catch (e) {}

            let retries = 0;
            const closeTimer = setInterval(() => {
                retries++;
                try { window.close(); } catch (e) {}
                if (retries >= 12) clearInterval(closeTimer);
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

        function getRequestedTikTokAction() {
            try {
                const taskType = typeof GM_getValue === 'function' ? GM_getValue('bot_tt_task_type', '') : '';
                if (taskType === 'LIKE' || taskType === 'FOLLOW') return taskType;
            } catch (e) {}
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

        async function waitForTikTokTarget(actionType, maxMs = 5500) {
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

        async function waitUntilTikTokConfirmed(actionType, btn, maxMs = 3500) {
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
            injectTikTokCss();
            const actionType = getRequestedTikTokAction();
            await sleep(randInt(700, 1100));

            const targetBtn = await waitForTikTokTarget(actionType, 5500);
            if (targetBtn === 'SKIP') {
                await sleep(randInt(250, 450));
                closeTikTokTab();
                return;
            }
            if (targetBtn) {
                await sleep(randInt(350, 650));
                triggerTikTokClick(targetBtn);
                await waitUntilTikTokConfirmed(actionType, targetBtn, 3500);
                await sleep(randInt(800, 1200));
                closeTikTokTab();
                return;
            }

            await sleep(randInt(350, 600));
            closeTikTokTab();
        }

        if (document.readyState === 'complete' || document.readyState === 'interactive') {
            processTikTok();
        } else {
            window.addEventListener('DOMContentLoaded', processTikTok, { once: true });
        }
        return;
    }

    // ═══════════════════════════════════════════════════════════════
    // PARTIE 2 : Mamy_social (IG + TIKTOK / ACTIONS 3s / PAUSE 5m)
    // ═══════════════════════════════════════════════════════════════
    if (window.location.hostname.includes('pr.social')) {

        const START_DELAY_MS        = 3000;
        const OPEN_SUB_DELAY_MS     = 3000;
        const CLICK_START_DELAY_MS  = 3000;
        const FETCH_LINK_DELAY_MS   = 3000;
        const EXTERNAL_ACTION_MS    = 11000;
        const CLICK_VERIFY_DELAY_MS = 3000;

        const BATCH_TASKS_LIMIT     = 10;
        const BATCH_PAUSE_MS        = 300000;

        const VERIFY_WAIT_MIN       = 3000;
        const VERIFY_WAIT_MAX       = 3000;
        const FULL_PLACES_WAIT_MIN  = 2800;
        const FULL_PLACES_WAIT_MAX  = 3200;
        const STEP_MIN              = 2800;
        const STEP_MAX              = 3200;
        const STEP_WATCHDOG_MS      = 240000;
        const FAILED_TTL_MS         = 86400000;
        const MAX_EMPTY_CHECKS      = 3;

        ['botTurbo', 'botAutoRestart', 'botAutoRestartPaused'].forEach(k => safeRemoveLS(k));

        let isRunning = false;
        let isPaused = false;
        let runSessionId = 0;
        let currentStepDetail = "En attente de démarrage";

        let tasksDone = 0;
        let currentBalance = 0;
        let failedTasks = {};
        let reusableSocialTab = null;
        let lastSocialActionDoneAt = 0;

        const isActiveSession = (sid) => isRunning && sid === runSessionId;

        try {
            if (typeof GM_addValueChangeListener === 'function') {
                GM_addValueChangeListener('bot_social_action_done', (_name, _oldVal, newVal) => {
                    if (!isRunning) return;
                    if (typeof newVal === 'number' && newVal > lastSocialActionDoneAt) {
                        lastSocialActionDoneAt = newVal;
                        parkOrCloseSocialTab(false);
                        setTimeout(() => { if (isRunning) parkOrCloseSocialTab(false); }, 300);
                    }
                });
            }
        } catch (e) {}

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

        function openOrReuseSocialTab(url) {
            if (reusableSocialTab && !reusableSocialTab.closed) {
                try {
                    reusableSocialTab.location.replace(url);
                    try { window.focus(); } catch (e) {}
                    return reusableSocialTab;
                } catch (e) {
                    try { reusableSocialTab.close(); } catch (_err) {}
                    reusableSocialTab = null;
                }
            }
            try {
                if (typeof GM_openInTab === 'function') {
                    reusableSocialTab = GM_openInTab(url, { active: false, insert: true, setParent: true });
                } else {
                    reusableSocialTab = window.open(url, '_blank');
                }
            } catch (e) {
                try {
                    reusableSocialTab = window.open(url, '_blank');
                } catch (_err) {
                    reusableSocialTab = null;
                }
            }
            try { window.focus(); } catch (e) {}
            return reusableSocialTab;
        }

        function parkOrCloseSocialTab(forceClose) {
            try { window.focus(); } catch (e) {}
            if (!reusableSocialTab) return;
            if (reusableSocialTab.closed) {
                reusableSocialTab = null;
                return;
            }
            if (forceClose) {
                const ref = reusableSocialTab;
                reusableSocialTab = null;
                try { ref.close(); } catch (e) {}
                return;
            }
            try {
                reusableSocialTab.location.replace('about:blank');
            } catch (e) {}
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
            safeRemoveLS('failedTasks');
            saveStats();
            currentBalance = readBalance();
            currentStepDetail = isRunning ? "Compteur & liste noire réinitialisés" : "En attente de démarrage";
            if (window.updateHUD) window.updateHUD();
        }

        function resetBotDisplayOnOpen() {
            tasksDone = 0;
            failedTasks = {};
            currentStepDetail = "En attente de démarrage";

            ['botTasksDoneTotal', 'botTasksFailedTotal', 'botVerifiedGainTotal', 'botBalanceHistory', 'failedTasks']
                .forEach(k => safeRemoveLS(k));

            currentBalance = readBalance();
        }

        resetBotDisplayOnOpen();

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
                    setStep("PAUSE", "En pause (actualisation auto désactivée)");
                    await sleep(1000);
                    continue;
                }
                const liveMs = detectHourlyLimitBan();
                const effectiveEnd = liveMs ? Date.now() + liveMs : endAt;
                const remSec = Math.max(1, Math.ceil((effectiveEnd - Date.now()) / 1000));
                const mins = Math.floor(remSec / 60);
                const secs = remSec % 60;
                const label = mins > 0 ? `${mins}m${secs}s` : `${secs}s`;
                setStep(`Quota ${label}`, `Limite horaire ${label} · Sans auto-refresh`);
                await sleep(1000);
            }
        }

        function isElementVisible(el) {
            if (!el) return false;
            const rect = el.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0;
        }

        function getActiveModalScope() {
            const panels = [...document.querySelectorAll('.tk-m, [role="dialog"], div[class*="modal"], div[class*="sheet"], div[class*="drawer"], div[class*="popup"], div[class*="bottom"]')];
            for (let i = panels.length - 1; i >= 0; i--) {
                const el = panels[i];
                if (el.id === 'hud-panel' || el.closest('#hud-panel') || !isElementVisible(el)) continue;
                const txt = fastText(el).toLowerCase();
                if (/abonnement sur|s'abonner sur|j'aime sur|toutes les places sont prises|tâche suivante|en vérification|commencer|vérifier mon abonnement|vérifier|capture d'écran|annuler la tâche/i.test(txt)) {
                    return el;
                }
            }
            return null;
        }

        async function waitForModalScope(maxMs, sid) {
            const start = Date.now();
            while (Date.now() - start < maxMs && isActiveSession(sid)) {
                const scope = getActiveModalScope();
                if (scope) return scope;
                await sleep(400);
            }
            return null;
        }

        function hasScreenshotRequirement() {
            const scope = getActiveModalScope() || document.body;
            const txt = fastText(scope).replace(/\s+/g, ' ').toLowerCase();
            if (/aucune capture d['’']écran n['’']est nécessaire|pas de capture d['’']écran|sans capture d['’']écran/i.test(txt)) return false;
            return /(?:ajoutez|ajouter|envoyez|envoyer|joignez|joindre|uploadez|uploader)\s+(?:une\s+)?capture d['’']écran|capture d['’']écran\s+(?:requise|obligatoire|demandée)|fausses captures d['’']écran/i.test(txt);
        }

        function clickCancelTaskLink() {
            const scope = getActiveModalScope() || document;
            for (const el of scope.querySelectorAll('a, button, div[role="button"], span')) {
                if (el.closest('#hud-panel')) continue;
                const t = fastText(el).replace(/\s+/g, ' ').trim();
                if (/^annuler la tâche$/i.test(t)) {
                    (el.closest('a, button, [role="button"]') || el).click();
                    return true;
                }
            }
            return false;
        }

        function clickConfirmCancelButton() {
            const allButtons = [...document.querySelectorAll('button, div[role="button"], a')].filter(el => !el.closest('#hud-panel'));
            for (let i = allButtons.length - 1; i >= 0; i--) {
                const el = allButtons[i];
                const t = fastText(el).replace(/\s+/g, ' ').trim();
                if (/^annuler$/i.test(t)) {
                    const target = el.closest('button, [role="button"], a') || el;
                    if (!target.disabled && target.getAttribute('aria-disabled') !== 'true') {
                        target.click();
                        return true;
                    }
                }
            }
            return false;
        }

        function closeModalWithX() {
            const root = getActiveModalScope() || document;
            const closeBtn = root.querySelector('button[data-action="close"]')
                || [...root.querySelectorAll('button, div[role="button"]')].find(b => {
                    if (b.closest('#hud-panel')) return false;
                    const t = fastText(b).trim();
                    const aria = (b.getAttribute('aria-label') || '').toLowerCase();
                    return /^(×|✕|x)$/i.test(t) || /close|fermer/.test(aria);
                });
            if (closeBtn) { closeBtn.click(); return true; }
            const overlay = document.querySelector('#app > div.ov, div[class*="overlay"]');
            if (overlay) { overlay.click(); return true; }
            return false;
        }

        async function cancelTaskAndConfirm(sid) {
            if (!hasScreenshotRequirement()) return false;
            setStep("Annuler 3s", "Capture d'écran requise -> Annuler dans 3s");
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
                    setStep("Confirmé 3s", "Clic Annuler effectué -> retour dans 3s");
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
            for (const el of scope.querySelectorAll('h1, h2, h3, h4, div, span')) {
                if (el.closest('#hud-panel')) continue;
                const t = fastText(el).replace(/\s+/g, ' ').trim();
                if (/^(?:(?:abonnement|s'abonner)\s+sur\s+(?:instagram|tiktok)|j['’']aime\s+sur\s+tiktok)$/i.test(t)) return true;
            }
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
            if (await cancelTaskAndConfirm(sid)) return true;
            if (!isPlacesFull() && !isTaskInVerificationState()) return false;
            setStep("Fermer X 3s", "Places pleines / Vérif -> fermeture dans 3s");
            await sleep(stepWait());
            if (!isActiveSession(sid)) return true;
            closeModalWithX();
            await sleep(stepWait());
            return true;
        }

        function findSocialActionLink() {
            const scope = getActiveModalScope() || document;
            return scope.querySelector('a[data-go="do-open"]')
                || document.querySelector('a[data-go="do-open"]')
                || [...scope.querySelectorAll('a[href*="instagram.com"], a[href*="tiktok.com"]')].find(a => !a.closest('#hud-panel') && isElementVisible(a));
        }

        async function waitForSocialLink(maxMs, sid) {
            const start = Date.now();
            while (Date.now() - start < maxMs && isActiveSession(sid)) {
                if (hasScreenshotRequirement() || isPlacesFull()) return null;
                const link = findSocialActionLink();
                if (link && link.href) return link;
                await sleep(400);
            }
            return null;
        }

        function cleanDOM() {
            document.querySelectorAll('div[class*="modal"]').forEach(m => {
                if (!m.closest('#hud-panel') && (m.style.display === 'none' || m.getAttribute('aria-hidden') === 'true')) m.remove();
            });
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
            let tick = 0;
            while (Date.now() < endAt && isActiveSession(sid)) {
                if (isPaused) {
                    setStep("PAUSE", "En pause (actualisation auto désactivée)");
                    await sleep(1000);
                    continue;
                }
                if (tick % 3 === 0) {
                    const limitMs = detectHourlyLimitBan();
                    if (limitMs) {
                        await waitOutHourlyLimit(limitMs, sid);
                        return;
                    }
                }
                tick++;
                const remMs = Math.max(0, endAt - Date.now());
                const shortLabel = formatRemainingLabel(remMs);
                const preciseSec = remMs >= 10000 ? shortLabel : `${Math.ceil(remMs / 1000)}s`;
                setStep(`${badgePrefix} ${shortLabel}`, `${sentencePrefix} : ${preciseSec}`);
                await sleep(Math.min(1000, Math.max(250, remMs)));
            }
        }

        async function waitSocialActionOrTimeout(totalMs, openedAtTs, actionLabel, sid) {
            const endAt = Date.now() + totalMs;
            let tick = 0;
            while (Date.now() < endAt && isActiveSession(sid)) {
                if (lastSocialActionDoneAt >= openedAtTs) {
                    parkOrCloseSocialTab(false);
                    await sleep(400);
                    return;
                }
                if (isPaused) {
                    setStep("PAUSE", "En pause (actualisation auto désactivée)");
                    await sleep(1000);
                    continue;
                }
                if (tick % 3 === 0) {
                    const limitMs = detectHourlyLimitBan();
                    if (limitMs) {
                        parkOrCloseSocialTab(false);
                        await waitOutHourlyLimit(limitMs, sid);
                        return;
                    }
                }
                tick++;
                const remMs = Math.max(0, endAt - Date.now());
                const shortLabel = formatRemainingLabel(remMs);
                const preciseSec = remMs >= 10000 ? shortLabel : `${Math.ceil(remMs / 1000)}s`;
                setStep(`${actionLabel} ${shortLabel}`, `${actionLabel} en cours : ${preciseSec}`);
                await sleep(Math.min(1000, Math.max(250, remMs)));
            }
            parkOrCloseSocialTab(false);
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
                document.querySelector('button[data-go="start"]'),
                ...[...scope.querySelectorAll('button, div[role="button"]')].filter(b =>
                    !b.closest('#hud-panel') && /^commencer|start/i.test(fastText(b).trim())
                )
            ];
            return candidates.find(el => el && isElementVisible(el)) || null;
        }

        async function syncStartButtonAndClick(maxWaitMs, sid) {
            const startTime = Date.now();
            let modalDetected = false;

            while (Date.now() - startTime < maxWaitMs && isActiveSession(sid)) {
                if (isPaused) {
                    setStep("PAUSE", "En pause (actualisation auto désactivée)");
                    await sleep(1000);
                    continue;
                }
                if (hasScreenshotRequirement()) return 'SCREENSHOT';
                if (isPlacesFull()) return 'FULL';

                const activeScope = getActiveModalScope();
                if (activeScope) {
                    modalDetected = true;
                    const txt = fastText(activeScope).toLowerCase();
                    if ((txt.includes('abonnement sur') || txt.includes("s'abonner sur") || txt.includes("j'aime sur")) && !isSupportedModalOpen()) {
                        setStep("Mauvaise tâche", "Tâche non supportée -> Fermeture X");
                        closeModalWithX();
                        return 'WRONG_TASK';
                    }
                }

                const existingLink = findSocialActionLink();
                if (existingLink && existingLink.href) return 'LINK_READY';

                const startBtn = findStartButton();
                if (startBtn) {
                    const txt = fastText(startBtn).trim();
                    const cdMs = getCountdownMs(startBtn);
                    if (cdMs > 0) {
                        await countdownWait(Math.min(cdMs + 300, 3000), "Start", "Commencer dans", sid);
                        continue;
                    }
                    if (!isElementDisabled(startBtn) && /commencer|start/i.test(txt)) {
                        if (CLICK_START_DELAY_MS > 0) await countdownWait(CLICK_START_DELAY_MS, "Commencer", "Clic Commencer dans", sid);
                        if (!isActiveSession(sid)) return false;
                        if (hasScreenshotRequirement()) return 'SCREENSHOT';
                        if (getActiveModalScope() && !isSupportedModalOpen()) {
                            closeModalWithX();
                            return 'WRONG_TASK';
                        }
                        startBtn.click();
                        return 'CLICKED';
                    }
                }

                const elapsedSec = Math.round((Date.now() - startTime) / 1000);
                setStep("Sync Start", modalDetected ? `Attente bouton Commencer (${elapsedSec}s)` : `Ouverture modale tâche (${elapsedSec}s)`);
                await sleep(450);
            }
            return false;
        }

        function findVerifyButton() {
            const scope = getActiveModalScope() || document;
            return scope.querySelector('button[data-go="apicheck"]')
                || document.querySelector('button[data-go="apicheck"]')
                || [...scope.querySelectorAll('button')].find(b => !b.closest('#hud-panel') && isElementVisible(b) && /vérifier|revérifi|verify/i.test(fastText(b).trim()));
        }

        function hasTooFastWarning() {
            const scope = getActiveModalScope() || document.body;
            return /un peu trop vite|patienter quelques secondes|too fast/i.test(fastText(scope).toLowerCase());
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
                        await countdownWait(CLICK_VERIFY_DELAY_MS, "Vérif 3s", "Clic Vérifier dans", sid);
                        if (!isActiveSession(sid)) return false;
                        if (hasScreenshotRequirement()) return 'SCREENSHOT';
                        btn.click();
                        return true;
                    }
                }
                setStep("Vérif 3s...", "Attente bouton Vérifier");
                await sleep(450);
            }
            return false;
        }

        async function runBotLoop(sid) {
            if (currentBalance === 0) currentBalance = readBalance();
            await countdownWait(START_DELAY_MS, "Démarrage", "En attente de démarrage", sid);
            if (!isActiveSession(sid)) return;

            let waitingCount = 0;

            while (isActiveSession(sid)) {
                try {
                    ensureHUD();
                    const cycleStartedAt = Date.now();
                    const balanceBeforeTask = readBalance();
                    if (balanceBeforeTask > currentBalance) currentBalance = balanceBeforeTask;
                    if (window.updateHUD) window.updateHUD();

                    if (isPaused) {
                        setStep("PAUSE", "En pause (actualisation auto désactivée)");
                        await sleep(1000);
                        continue;
                    }

                    if (fastText(document.body).includes('Se connecter')) {
                        isRunning = false;
                        isPaused = false;
                        setStep("EXPIRÉ", "Session expirée");
                        const b = document.getElementById('hud-btn');
                        const p = document.getElementById('hud-pause-btn');
                        if (b) { b.textContent = '▶ START'; b.classList.remove('running'); }
                        if (p) p.style.display = 'none';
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

                    setStep("Tri 3s", "Recherche IG / TikTok dans 3s");
                    await countdownWait(stepWait(), "Tri IG/TT", "Recherche tâches IG & TikTok dans", sid);
                    if (!isActiveSession(sid)) return;

                    const allRows = [...getTaskScope().querySelectorAll('button, div[role="button"], .row, a')].filter(el => !el.closest('#hud-panel'));

                    const validTasksList = [];
                    let resumeTaskObj = null;

                    for (const item of allRows) {
                        const rawTxt = fastText(item).trim();
                        const txt = rawTxt.toLowerCase();
                        if (txt.length < 10) continue;
                        const matchesCount = (txt.match(/(?:(?:abonnement|s'abonner)\s+sur\s+(?:instagram|tiktok)|j['’']aime\s+sur\s+tiktok)/g) || []).length;
                        if (matchesCount !== 1) continue;

                        const taskMeta = detectSupportedTaskType(txt);
                        if (!taskMeta) continue;

                        const lines = rawTxt.split('\n').map(l => l.trim()).filter(Boolean);
                        const taskId = lines.slice(0, 2).join('_');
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
                        await countdownWait(stepWait(), `Att ${waitingCount}/${MAX_EMPTY_CHECKS}`, `Aucune tâche IG/TT (${waitingCount}/${MAX_EMPTY_CHECKS})`, sid);
                        continue;
                    }

                    waitingCount = 0;
                    let selectedTask = null;
                    const isProcessingContinue = Boolean(resumeTaskObj);

                    if (resumeTaskObj) {
                        selectedTask = resumeTaskObj;
                        await countdownWait(OPEN_SUB_DELAY_MS, "Reprise", `Ouverture ${selectedTask.meta.label} dans`, sid);
                        if (!isActiveSession(sid)) return;
                        selectedTask.element.click();
                    } else {
                        validTasksList.sort((a, b) => b.places - a.places);
                        selectedTask = validTasksList[0];
                        await countdownWait(OPEN_SUB_DELAY_MS, "Ouvrir", `Ouverture ${selectedTask.meta.label} dans`, sid);
                        if (!isActiveSession(sid)) return;
                        selectedTask.element.click();
                    }

                    const currentTaskName = selectedTask.taskId;
                    const taskMeta = selectedTask.meta;

                    await waitForModalScope(3000, sid);
                    if (!isActiveSession(sid)) return;

                    if (await handleReturnToListViaX(sid)) {
                        await countdownWait(fullPlacesWait(), "Retour", "Retour liste dans", sid);
                        continue;
                    }

                    const startState = await syncStartButtonAndClick(3000, sid);
                    if (!isActiveSession(sid)) return;

                    if (startState === 'SCREENSHOT') {
                        await cancelTaskAndConfirm(sid);
                        await countdownWait(fullPlacesWait(), "Retour", "Retour liste dans", sid);
                        continue;
                    }
                    if (startState === 'FULL' || startState === 'WRONG_TASK') {
                        await countdownWait(fullPlacesWait(), "Fermer", "Fermeture tâche dans", sid);
                        if (!isActiveSession(sid)) return;
                        closeModalWithX();
                        await countdownWait(fullPlacesWait(), "Retour", "Retour liste dans", sid);
                        continue;
                    }
                    if (startState === 'CLICKED') {
                        await countdownWait(FETCH_LINK_DELAY_MS, "Lien", `Récupération lien ${taskMeta.platform} dans`, sid);
                    }

                    if (!isActiveSession(sid)) return;

                    if (await handleReturnToListViaX(sid)) {
                        await countdownWait(fullPlacesWait(), "Retour", "Retour liste dans", sid);
                        continue;
                    }

                    const actionLink = await waitForSocialLink(3000, sid);
                    if (!isActiveSession(sid)) return;

                    if (await cancelTaskAndConfirm(sid)) {
                        await countdownWait(fullPlacesWait(), "Retour", "Retour liste dans", sid);
                        continue;
                    }
                    if (isPlacesFull()) {
                        await countdownWait(fullPlacesWait(), "Fermer", "Fermeture tâche dans", sid);
                        if (!isActiveSession(sid)) return;
                        closeModalWithX();
                        await countdownWait(fullPlacesWait(), "Retour", "Retour liste dans", sid);
                        continue;
                    }

                    let socialTabOpened = false;
                    if (actionLink && actionLink.href) {
                        setStep(`Onglet ${taskMeta.platform}`, `Traitement ${taskMeta.label}...`);
                        const openedAtTs = Date.now();
                        try {
                            if (typeof GM_setValue === 'function') {
                                GM_setValue('bot_social_opened_at', openedAtTs);
                                GM_setValue('bot_tt_task_type', taskMeta.platform === 'TT' ? taskMeta.action : '');
                            }
                        } catch (e) {}
                        const tabRef = openOrReuseSocialTab(actionLink.href);
                        if (!tabRef) {
                            try { actionLink.click(); } catch (e) {}
                        }
                        socialTabOpened = true;
                        await waitSocialActionOrTimeout(EXTERNAL_ACTION_MS, openedAtTs, taskMeta.label, sid);
                    }

                    if (!isActiveSession(sid)) return;

                    if (await handleReturnToListViaX(sid)) {
                        await countdownWait(fullPlacesWait(), "Retour", "Retour liste dans", sid);
                        continue;
                    }

                    setStep("Vérif 3s", `Préparation vérification ${taskMeta.label} (3s)`);
                    let verifyClicked = await clickVerifyWhenReady(3000, sid);
                    if (!isActiveSession(sid)) return;

                    if (verifyClicked === 'SCREENSHOT') {
                        await cancelTaskAndConfirm(sid);
                        await countdownWait(fullPlacesWait(), "Retour", "Retour liste dans", sid);
                        continue;
                    }
                    if (verifyClicked === 'FULL') {
                        await countdownWait(fullPlacesWait(), "Fermer", "Fermeture tâche dans", sid);
                        if (!isActiveSession(sid)) return;
                        closeModalWithX();
                        await countdownWait(fullPlacesWait(), "Retour", "Retour liste dans", sid);
                        continue;
                    }

                    let validated = false;
                    let hardError = false;

                    for (let attempt = 0; attempt < 2; attempt++) {
                        if (!verifyClicked || !isActiveSession(sid)) break;

                        for (let i = 0; i < 4; i++) {
                            await sleep(450);
                            if (!isActiveSession(sid)) break;
                            if (hasScreenshotRequirement()) { verifyClicked = 'SCREENSHOT'; break; }
                            if (isPlacesFull()) { verifyClicked = 'FULL'; break; }
                            if (isTaskInVerificationState() || readBalance() > currentBalance) { validated = true; break; }
                            const err = document.querySelector('[class*="error"], .toast');
                            if (err && /erreur|échec|fail|annul|invalid|non détect/i.test(fastText(err))) { hardError = true; break; }
                        }

                        if (!isActiveSession(sid) || verifyClicked === 'SCREENSHOT' || verifyClicked === 'FULL' || validated || hardError) break;

                        const btnAfter = findVerifyButton();
                        const cdAfter = getCountdownMs(btnAfter);
                        if (hasTooFastWarning() || cdAfter > 0 || (btnAfter && /revérifi|vérifier/i.test(fastText(btnAfter)))) {
                            await countdownWait(Math.max(cdAfter, verifyWait()), "Revérif 3s", "Attente revérification dans", sid);
                            verifyClicked = await clickVerifyWhenReady(3000, sid);
                            if (verifyClicked === 'SCREENSHOT' || verifyClicked === 'FULL') break;
                        } else {
                            break;
                        }
                    }

                    if (!isActiveSession(sid)) return;

                    if (verifyClicked === 'SCREENSHOT') {
                        await cancelTaskAndConfirm(sid);
                        await countdownWait(fullPlacesWait(), "Retour", "Retour liste dans", sid);
                        continue;
                    }
                    if (verifyClicked === 'FULL') {
                        await countdownWait(fullPlacesWait(), "Fermer", "Fermeture tâche dans", sid);
                        if (!isActiveSession(sid)) return;
                        closeModalWithX();
                        await countdownWait(fullPlacesWait(), "Retour", "Retour liste dans", sid);
                        continue;
                    }

                    const errorMsg = document.querySelector('[class*="error"], .toast');
                    const isError = hardError
                        || (!validated && errorMsg && /erreur|échec|fail|annul|invalid|non détect/i.test(fastText(errorMsg)))
                        || (!verifyClicked && socialTabOpened && !isTaskInVerificationState());

                    let taskApproved = false;
                    if ((!socialTabOpened && !isProcessingContinue) || isError) {
                        markTaskAsFailed(currentTaskName);
                    } else {
                        const inVerif = isTaskInVerificationState();
                        const gainedNow = syncVerifiedTaskAndBalance(balanceBeforeTask, inVerif);
                        taskApproved = gainedNow || inVerif;
                        if (!taskApproved) {
                            markTaskAsFailed(currentTaskName);
                        }
                    }

                    setStep("Fermer X 3s", "Fermeture (X) dans 3s -> retour liste");
                    await countdownWait(stepWait(), "Fermer X", "Fermeture (X) dans", sid);
                    if (!isActiveSession(sid)) return;
                    closeModalWithX();
                    cleanDOM();

                    if (Date.now() - cycleStartedAt > STEP_WATCHDOG_MS) {
                        setStep("Reset", "Sécurité watchdog -> liste");
                        await sleep(500);
                    }

                    if (taskApproved && tasksDone > 0 && tasksDone % BATCH_TASKS_LIMIT === 0) {
                        await countdownWait(BATCH_PAUSE_MS, "Pause 5m", `${tasksDone} tâches approuvées · Pause 5m dans`, sid);
                    }
                } catch (err) {
                    setStep("Err JS", (err && err.message) ? `Erreur: ${err.message}` : "Erreur script");
                    await sleep(1500);
                }
            }
        }

        // ═══════════════════════════════════════════════
        // INTERFACE (HUD) - Mamy_social (THÈME BLEU GAMING)
        // ═══════════════════════════════════════════════
        let hudInitTimer = null;

        function buildUI() {
            if (!document.body || document.getElementById('hud-panel')) return;

            if (!document.getElementById('mamy-social-hud-style')) {
                const style = document.createElement('style');
                style.id = 'mamy-social-hud-style';
                style.textContent = `
                    #hud-panel {
                        position: fixed;
                        top: 110px;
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
            const savedPos = safeGetLS('hudPosition');
            if (savedPos) {
                try {
                    const pos = JSON.parse(savedPos);
                    if (typeof pos.x === 'number' && typeof pos.y === 'number' &&
                        pos.x >= 0 && pos.y >= 0 &&
                        pos.x < window.innerWidth - 40 && pos.y < window.innerHeight - 40) {
                        panel.classList.add('dragging');
                        panel.style.left = pos.x + 'px';
                        panel.style.top = pos.y + 'px';
                    } else {
                        safeRemoveLS('hudPosition');
                    }
                } catch (e) {
                    safeRemoveLS('hudPosition');
                }
            }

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

            const lastHudCache = {};
            function setTextCached(id, nextVal) {
                if (lastHudCache[id] === nextVal) return;
                lastHudCache[id] = nextVal;
                const el = document.getElementById(id);
                if (el) el.textContent = nextVal;
            }

            window.updateHUD = function() {
                if (!document.getElementById('hud-panel')) {
                    buildUI();
                    return;
                }
                const domBal = readBalance();
                if (Number.isFinite(domBal) && domBal >= 0) {
                    currentBalance = domBal;
                }

                setTextCached('hud-tasks', String(tasksDone));
                setTextCached('hud-balance', '$' + currentBalance.toFixed(2));
                setTextCached('hud-step-detail', currentStepDetail);

                const statusText = isPaused ? 'PAUSE' : (isRunning ? 'ACTIF' : 'OFF');
                const statusClass = isPaused ? 'hud-status paused' : (isRunning ? 'hud-status active' : 'hud-status offline');
                if (lastHudCache.statusText !== statusText || lastHudCache.statusClass !== statusClass) {
                    const statusEl = document.getElementById('hud-status');
                    if (statusEl) {
                        statusEl.textContent = statusText;
                        statusEl.className = statusClass;
                    }
                    lastHudCache.statusText = statusText;
                    lastHudCache.statusClass = statusClass;
                }

                const btnEl = document.getElementById('hud-btn');
                const pauseBtnEl = document.getElementById('hud-pause-btn');
                const modeKey = `${isRunning}-${isPaused}`;
                if (lastHudCache.modeKey !== modeKey && btnEl && pauseBtnEl) {
                    lastHudCache.modeKey = modeKey;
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
                    isRunning = true; isPaused = false;
                    window.updateHUD(); runBotLoop(sid);
                } else {
                    runSessionId++;
                    isRunning = false; isPaused = false;
                    currentStepDetail = "Arrêté";
                    parkOrCloseSocialTab(true);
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
        }

        function ensureHUD() {
            if (!document.getElementById('hud-panel') && document.body) buildUI();
        }

        if (document.body) {
            setTimeout(ensureHUD, 400);
        } else {
            document.addEventListener('DOMContentLoaded', () => setTimeout(ensureHUD, 400), { once: true });
        }
        hudInitTimer = setInterval(ensureHUD, 2500);
    }

})();
