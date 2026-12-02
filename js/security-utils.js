// ============================================================
//  Kangaroo HR - Shared Client-Side Security Utilities
//  HTML escaping, DOM-based rich-text sanitizer, URL & file checks
// ============================================================

(function (global) {
    'use strict';

    const EXPECTED_SUPABASE_ORIGIN = 'https://wgkpkoxnzgbdplrqtlbh.supabase.co';
    const EXPECTED_STORAGE_PREFIX = `${EXPECTED_SUPABASE_ORIGIN}/storage/v1/object/public/job-images/`;

    /**
     * Escapes plain text for safe insertion into HTML text nodes or quoted attributes.
     */
    function escapeHtml(value) {
        if (value === null || value === undefined) return '';
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;')
            .replace(/`/g, '&#96;');
    }

    /**
     * Validates standard UUID strings (e.g. Supabase job IDs).
     */
    function isValidUuid(value) {
        return typeof value === 'string' &&
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim());
    }

    /**
     * Validates a link href against a strict protocol allowlist (http/https only).
     * Rejects javascript:, data:, vbscript:, file:, and protocol-relative URLs.
     */
    function sanitizeHttpUrl(rawUrl) {
        if (typeof rawUrl !== 'string') return '';
        const trimmed = rawUrl.trim();
        if (!trimmed || trimmed.startsWith('//')) return '';
        // Strip ASCII control characters and whitespace before protocol inspection
        const normalized = trimmed.replace(/[\u0000-\u0020\u007F]/g, '');
        try {
            const parsed = new URL(normalized);
            if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
                return parsed.href;
            }
        } catch {
            return '';
        }
        return '';
    }

    /**
     * Validates job image URLs from the database.
     * Allows only HTTPS URLs pointing to the expected Supabase public job-images bucket,
     * with no path traversal segments.
     */
    function sanitizeJobImageUrl(rawUrl) {
        if (typeof rawUrl !== 'string') return '';
        const trimmed = rawUrl.trim();
        if (!trimmed) return '';
        try {
            const parsed = new URL(trimmed);
            if (parsed.protocol !== 'https:') return '';
            if (parsed.origin !== EXPECTED_SUPABASE_ORIGIN) return '';
            if (!parsed.pathname.startsWith('/storage/v1/object/public/job-images/')) return '';
            if (parsed.pathname.includes('..') || parsed.pathname.includes('\\')) return '';
            const full = parsed.href;
            if (!full.startsWith(EXPECTED_STORAGE_PREFIX)) return '';
            return full;
        } catch {
            return '';
        }
    }

    /**
     * Strict DOM-based allowlist sanitizer for Quill rich-text HTML.
     * Uses DOMParser instead of regex so malformed tags and event handlers cannot slip through.
     */
    function sanitizeRichTextHtml(rawHtml) {
        if (typeof rawHtml !== 'string' || !rawHtml.trim()) return '';

        const ALLOWED_TAGS = new Set([
            'P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U',
            'UL', 'OL', 'LI', 'H2', 'H3', 'BLOCKQUOTE', 'A'
        ]);
        const DROP_WITH_CONTENT = new Set([
            'SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'FORM',
            'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'META', 'LINK',
            'SVG', 'MATH', 'TEMPLATE', 'NOSCRIPT', 'BASE', 'TITLE'
        ]);

        const parser = new DOMParser();
        const doc = parser.parseFromString(rawHtml, 'text/html');

        function cleanNode(node) {
            if (node.nodeType === Node.TEXT_NODE) {
                return document.createTextNode(node.nodeValue || '');
            }
            if (node.nodeType !== Node.ELEMENT_NODE) {
                return null;
            }

            const tagName = node.tagName.toUpperCase();
            if (DROP_WITH_CONTENT.has(tagName)) {
                return null;
            }

            const fragment = document.createDocumentFragment();
            const childNodes = Array.from(node.childNodes);

            if (!ALLOWED_TAGS.has(tagName)) {
                // Unwrap disallowed benign elements (e.g. span, div) while keeping sanitized text/children
                for (const child of childNodes) {
                    const cleanedChild = cleanNode(child);
                    if (cleanedChild) fragment.appendChild(cleanedChild);
                }
                return fragment;
            }

            const cleanEl = document.createElement(tagName.toLowerCase());

            if (tagName === 'A') {
                const safeHref = sanitizeHttpUrl(node.getAttribute('href') || '');
                if (safeHref) {
                    cleanEl.setAttribute('href', safeHref);
                    cleanEl.setAttribute('rel', 'noopener noreferrer');
                    cleanEl.setAttribute('target', '_blank');
                }
            }

            for (const child of childNodes) {
                const cleanedChild = cleanNode(child);
                if (cleanedChild) cleanEl.appendChild(cleanedChild);
            }

            return cleanEl;
        }

        const container = document.createElement('div');
        for (const child of Array.from(doc.body.childNodes)) {
            const cleaned = cleanNode(child);
            if (cleaned) container.appendChild(cleaned);
        }
        return container.innerHTML;
    }

    /**
     * Extracts safe plain text from HTML using DOM parsing (never regex).
     */
    function htmlToPlainText(rawHtml) {
        if (typeof rawHtml !== 'string' || !rawHtml) return '';
        const sanitized = sanitizeRichTextHtml(rawHtml);
        const container = document.createElement('div');
        container.innerHTML = sanitized;
        return (container.textContent || '').replace(/\s+/g, ' ').trim();
    }

    /**
     * Validates magic bytes of an uploaded ArrayBuffer against expected file type.
     */
    function matchesFileSignature(buffer, kind) {
        const bytes = new Uint8Array(buffer);
        if (kind === 'image/jpeg') {
            return bytes.length >= 3 && bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF;
        }
        if (kind === 'image/png') {
            const sig = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
            return bytes.length >= sig.length && sig.every((b, i) => bytes[i] === b);
        }
        if (kind === 'image/gif') {
            return bytes.length >= 4 &&
                bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38;
        }
        if (kind === 'image/webp') {
            return bytes.length >= 12 &&
                bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
                bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
        }
        if (kind === 'pdf') {
            return bytes.length >= 5 &&
                bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2D;
        }
        if (kind === 'docx') {
            return bytes.length >= 4 &&
                bytes[0] === 0x50 && bytes[1] === 0x4B &&
                ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06));
        }
        if (kind === 'doc') {
            const sig = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
            return bytes.length >= sig.length && sig.every((b, i) => bytes[i] === b);
        }
        return false;
    }

    global.KHRSecurity = {
        escapeHtml,
        isValidUuid,
        sanitizeHttpUrl,
        sanitizeJobImageUrl,
        sanitizeRichTextHtml,
        htmlToPlainText,
        matchesFileSignature
    };
})(window);
