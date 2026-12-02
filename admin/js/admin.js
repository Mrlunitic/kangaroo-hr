// ============================================================
//  Kangaroo HR - Admin Panel Core JavaScript
//  Supabase client, auth guard, CRUD helpers, upload validation, toasts
// ============================================================

const SUPABASE_URL = 'https://wgkpkoxnzgbdplrqtlbh.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_0_n7G3Hfm3HdgQfopZAxIg_7SyhmFZL';

const REMEMBER_PREF_KEY = 'khr_admin_remember';
const LEGACY_CREDENTIAL_KEYS = ['khr_admin_pwd', 'khr_admin_email'];
const MAX_JOB_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_JOB_IMAGE_TYPES = {
    'image/jpeg': { canonicalExt: 'jpg', allowedExts: ['jpg', 'jpeg'] },
    'image/png': { canonicalExt: 'png', allowedExts: ['png'] },
    'image/webp': { canonicalExt: 'webp', allowedExts: ['webp'] },
    'image/gif': { canonicalExt: 'gif', allowedExts: ['gif'] }
};

// Immediately purge any legacy plaintext credentials previously saved in browser storage
function purgeLegacyStoredCredentials() {
    try {
        LEGACY_CREDENTIAL_KEYS.forEach((key) => {
            localStorage.removeItem(key);
            sessionStorage.removeItem(key);
        });
    } catch {
        // Ignore storage errors in restricted browsing modes
    }
}
purgeLegacyStoredCredentials();

function clearSupabaseTokensFromStorage(storage) {
    try {
        const keysToRemove = [];
        for (let i = 0; i < storage.length; i++) {
            const key = storage.key(i);
            if (key && key.startsWith('sb-')) {
                keysToRemove.push(key);
            }
        }
        keysToRemove.forEach((key) => storage.removeItem(key));
    } catch {
        // Ignore storage errors
    }
}

function isRememberMeEnabled() {
    try {
        return localStorage.getItem(REMEMBER_PREF_KEY) === '1';
    } catch {
        return false;
    }
}

function setRememberMePreference(enabled) {
    try {
        if (enabled) {
            localStorage.setItem(REMEMBER_PREF_KEY, '1');
            clearSupabaseTokensFromStorage(sessionStorage);
        } else {
            localStorage.setItem(REMEMBER_PREF_KEY, '0');
            clearSupabaseTokensFromStorage(localStorage);
        }
    } catch {
        // Ignore storage errors
    }
}

// Dynamic storage adapter: persists session in localStorage only when "Remember me" is checked,
// otherwise keeps the session strictly in sessionStorage (cleared when the browser/tab closes).
const authStorageAdapter = {
    getItem(key) {
        try {
            const target = isRememberMeEnabled() ? localStorage : sessionStorage;
            return target.getItem(key);
        } catch {
            return null;
        }
    },
    setItem(key, value) {
        try {
            const target = isRememberMeEnabled() ? localStorage : sessionStorage;
            target.setItem(key, value);
        } catch {
            // Ignore storage quota/access errors
        }
    },
    removeItem(key) {
        try {
            localStorage.removeItem(key);
            sessionStorage.removeItem(key);
        } catch {
            // Ignore storage errors
        }
    }
};

// Initialize Supabase client
const { createClient } = supabase;
const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
        storage: authStorageAdapter,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false
    }
});

let authListenerAttached = false;

// Helper: get a fresh, server-verified session or return null
async function getAuthSession() {
    try {
        let { data: { session }, error: sessionError } = await sb.auth.getSession();
        if (sessionError || !session) {
            return null;
        }

        // Refresh proactively if token is expired or close to expiring
        const expiresAtMs = (session.expires_at || 0) * 1000;
        if (expiresAtMs && expiresAtMs <= Date.now() + 60000) {
            const { data: refreshData, error: refreshError } = await sb.auth.refreshSession();
            if (refreshError || !refreshData?.session) {
                await sb.auth.signOut({ scope: 'local' });
                return null;
            }
            session = refreshData.session;
        }

        // Verify JWT against Supabase Auth server (catches revoked/deleted users)
        const { data: { user }, error: userError } = await sb.auth.getUser(session.access_token);
        if (userError || !user) {
            await sb.auth.signOut({ scope: 'local' });
            return null;
        }

        return session;
    } catch {
        return null;
    }
}

// ===================== AUTH GUARD =====================
async function requireAuth() {
    const session = await getAuthSession();
    if (!session) {
        window.location.replace('login.html');
        return null;
    }

    document.body.classList.remove('auth-checking');

    if (!authListenerAttached) {
        authListenerAttached = true;
        sb.auth.onAuthStateChange((event, nextSession) => {
            if (event === 'SIGNED_OUT' || (!nextSession && event === 'TOKEN_REFRESHED')) {
                window.location.replace('login.html');
            }
        });
    }

    return session;
}

async function redirectIfLoggedIn() {
    const session = await getAuthSession();
    if (session) {
        window.location.replace('dashboard.html');
    }
}

// ===================== TOAST SYSTEM =====================
function createToastContainer() {
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        container.className = 'toast-container';
        document.body.appendChild(container);
    }
    return container;
}

function showToast(message, type = 'success', duration = 3500) {
    const container = createToastContainer();
    const toast = document.createElement('div');
    const safeType = ['success', 'error', 'warning'].includes(type) ? type : 'success';
    toast.className = `toast ${safeType}`;

    const icons = { success: 'fa-circle-check', error: 'fa-circle-xmark', warning: 'fa-triangle-exclamation' };
    const iconEl = document.createElement('i');
    iconEl.className = `fa-solid ${icons[safeType]}`;
    toast.appendChild(iconEl);
    toast.appendChild(document.createTextNode(' ' + String(message || '')));

    container.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('fadeout');
        setTimeout(() => toast.remove(), 300);
    }, duration);
}

// ===================== LOADING OVERLAY =====================
function showLoading(message = 'Loading...') {
    let overlay = document.getElementById('loading-overlay');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'loading-overlay';
        overlay.className = 'loading-overlay';
        const spinner = document.createElement('div');
        spinner.className = 'spinner';
        const span = document.createElement('span');
        span.textContent = String(message || 'Loading...');
        overlay.appendChild(spinner);
        overlay.appendChild(span);
        document.body.appendChild(overlay);
    } else {
        overlay.querySelector('span').textContent = String(message || 'Loading...');
        overlay.style.display = 'flex';
    }
}

function hideLoading() {
    const overlay = document.getElementById('loading-overlay');
    if (overlay) overlay.style.display = 'none';
}

// ===================== LOGOUT =====================
async function logout() {
    showLoading('Signing out...');
    try {
        await sb.auth.signOut();
    } catch {
        // Proceed with local cleanup even if network signOut fails
    }
    purgeLegacyStoredCredentials();
    clearSupabaseTokensFromStorage(localStorage);
    clearSupabaseTokensFromStorage(sessionStorage);
    window.location.replace('login.html');
}

// ===================== ADMIN USER DISPLAY =====================
async function loadUserDisplay() {
    const session = await getAuthSession();
    if (!session || !session.user || !session.user.email) return;

    const emailEls = document.querySelectorAll('#admin-email');
    const avatarEl = document.getElementById('admin-avatar');

    emailEls.forEach((el) => {
        el.textContent = session.user.email;
    });
    if (avatarEl) {
        const initial = session.user.email.charAt(0).toUpperCase();
        avatarEl.textContent = initial;
    }
}

// ===================== SUPABASE CRUD (Raw Fetch for Reliable Auth) =====================

function formatSafeApiError(status) {
    if (status === 401 || status === 403) {
        return 'Session expired or unauthorized. Please sign in again.';
    }
    if (status === 404) {
        return 'Requested record was not found.';
    }
    if (status === 400 || status === 422) {
        return 'Invalid request data. Please check your inputs and try again.';
    }
    return 'A server error occurred while processing your request. Please try again.';
}

// Helper: make an authenticated REST API call to Supabase
async function authFetch(path, options = {}) {
    const session = await getAuthSession();
    if (!session) throw new Error('Not authenticated. Please log in again.');

    const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
        ...options,
        headers: {
            'Content-Type': 'application/json',
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${session.access_token}`,
            'Prefer': 'return=representation',
            ...(options.headers || {})
        }
    });

    const text = await response.text();
    let result;
    try { result = JSON.parse(text); } catch { result = text; }

    if (!response.ok) {
        if (response.status === 401) {
            await sb.auth.signOut({ scope: 'local' });
        }
        throw new Error(formatSafeApiError(response.status));
    }

    return result;
}

// Fetch all jobs (admin - including inactive)
async function fetchAllJobs({ search = '', status = '', limit = 100 } = {}) {
    let query = sb.from('jobs').select('*').order('created_at', { ascending: false }).limit(limit);
    if (status) query = query.eq('status', status);
    if (search) query = query.ilike('title', `%${search}%`);
    const { data, error } = await query;
    if (error) throw new Error('Unable to load job listings. Please try again.');
    return data;
}

// Fetch single job
async function fetchJob(id) {
    if (!window.KHRSecurity || !window.KHRSecurity.isValidUuid(id)) {
        throw new Error('Invalid job identifier.');
    }
    const { data, error } = await sb.from('jobs').select('*').eq('id', id).single();
    if (error) throw new Error('Unable to load job details.');
    return data;
}

// Create job
async function createJob(jobData) {
    const result = await authFetch('jobs', {
        method: 'POST',
        body: JSON.stringify(jobData)
    });
    return Array.isArray(result) ? result[0] : result;
}

// Update job
async function updateJob(id, jobData) {
    if (!window.KHRSecurity || !window.KHRSecurity.isValidUuid(id)) {
        throw new Error('Invalid job identifier.');
    }
    const result = await authFetch(`jobs?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(jobData)
    });
    return Array.isArray(result) ? result[0] : result;
}

// Delete job
async function deleteJob(id) {
    if (!window.KHRSecurity || !window.KHRSecurity.isValidUuid(id)) {
        throw new Error('Invalid job identifier.');
    }
    await authFetch(`jobs?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'Prefer': 'return=minimal' }
    });
}

// Toggle job status
async function toggleJobStatus(id, currentStatus) {
    const newStatus = currentStatus === 'active' ? 'inactive' : 'active';
    return await updateJob(id, { status: newStatus });
}

// ===================== IMAGE UPLOAD =====================
function generateSafeFilename(canonicalExt) {
    let uniquePart = '';
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        uniquePart = window.crypto.randomUUID();
    } else if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
        const bytes = new Uint8Array(16);
        window.crypto.getRandomValues(bytes);
        uniquePart = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    } else {
        uniquePart = String(Math.floor(Math.random() * 1e12));
    }
    return `job-${Date.now()}-${uniquePart}.${canonicalExt}`;
}

async function validateJobImageFile(file) {
    if (!file || typeof file.name !== 'string') {
        throw new Error('Please select a valid image file.');
    }
    if (file.size <= 0) {
        throw new Error('The selected image file is empty.');
    }
    if (file.size > MAX_JOB_IMAGE_BYTES) {
        throw new Error('Image must be under 5MB.');
    }

    // Normalize basename and reject path separators or null bytes
    const rawName = file.name.trim();
    if (!rawName || rawName.includes('\0') || rawName.includes('/') || rawName.includes('\\') || rawName.includes('..')) {
        throw new Error('Invalid image filename.');
    }

    const dotIndex = rawName.lastIndexOf('.');
    const ext = dotIndex > 0 ? rawName.slice(dotIndex + 1).toLowerCase() : '';
    const mime = (file.type || '').toLowerCase().trim();

    const typeSpec = ALLOWED_JOB_IMAGE_TYPES[mime];
    if (!typeSpec || !typeSpec.allowedExts.includes(ext)) {
        throw new Error('Only JPG, PNG, WEBP, or GIF images are allowed.');
    }

    // Verify file header magic bytes match declared MIME type
    const headerBuffer = await file.slice(0, 16).arrayBuffer();
    if (!window.KHRSecurity || !window.KHRSecurity.matchesFileSignature(headerBuffer, mime)) {
        throw new Error('File content does not match a valid JPG, PNG, WEBP, or GIF image.');
    }

    return {
        mime,
        canonicalExt: typeSpec.canonicalExt
    };
}

async function uploadImage(file) {
    const session = await getAuthSession();
    if (!session) throw new Error('Not authenticated. Please log in again.');

    const { mime, canonicalExt } = await validateJobImageFile(file);
    const filename = generateSafeFilename(canonicalExt);

    const response = await fetch(`${SUPABASE_URL}/storage/v1/object/job-images/${encodeURIComponent(filename)}`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${session.access_token}`,
            'apikey': SUPABASE_ANON_KEY,
            'Content-Type': mime
        },
        body: file
    });

    if (!response.ok) {
        throw new Error(response.status === 401 || response.status === 403
            ? 'Image upload unauthorized. Please sign in again.'
            : 'Image upload failed. Please check the file and try again.');
    }

    const { data: urlData } = sb.storage.from('job-images').getPublicUrl(filename);
    const safeUrl = window.KHRSecurity ? window.KHRSecurity.sanitizeJobImageUrl(urlData?.publicUrl || '') : '';
    if (!safeUrl) {
        throw new Error('Unexpected storage URL returned for uploaded image.');
    }
    return safeUrl;
}

// ===================== CONFIRMATION MODAL =====================
function showConfirmModal({ title, message, confirmText = 'Confirm', confirmClass = 'btn-danger', icon = '⚠️', onConfirm }) {
    let modal = document.getElementById('confirm-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'confirm-modal';
        modal.className = 'modal-backdrop';
        modal.innerHTML = `
            <div class="modal">
                <div class="modal-icon" id="modal-icon"></div>
                <h3 id="modal-title"></h3>
                <p id="modal-message"></p>
                <div class="modal-actions">
                    <button class="btn btn-secondary" id="modal-cancel">Cancel</button>
                    <button class="btn" id="modal-confirm"></button>
                </div>
            </div>`;
        document.body.appendChild(modal);

        document.getElementById('modal-cancel').addEventListener('click', () => {
            modal.classList.remove('show');
        });
        modal.addEventListener('click', (e) => {
            if (e.target === modal) modal.classList.remove('show');
        });
    }

    document.getElementById('modal-icon').textContent = icon;
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-message').textContent = message;

    const confirmBtn = document.getElementById('modal-confirm');
    confirmBtn.textContent = confirmText;
    confirmBtn.className = `btn ${confirmClass}`;

    // Remove old listener
    const newConfirmBtn = confirmBtn.cloneNode(true);
    confirmBtn.parentNode.replaceChild(newConfirmBtn, confirmBtn);

    newConfirmBtn.addEventListener('click', () => {
        modal.classList.remove('show');
        if (onConfirm) onConfirm();
    });

    modal.classList.add('show');
}

// ===================== UTILITY =====================
function formatDate(dateString) {
    if (!dateString) return '—';
    return new Date(dateString).toLocaleDateString('en-US', {
        year: 'numeric', month: 'short', day: 'numeric'
    });
}

function getURLParam(name) {
    return new URLSearchParams(window.location.search).get(name);
}

// Active nav highlighting
function setActiveNav(page) {
    document.querySelectorAll('.nav-item').forEach(link => {
        link.classList.remove('active');
        if (link.dataset.page === page) link.classList.add('active');
    });
}

// ===================== TOPBAR DROPDOWN =====================
function toggleDropdown(event) {
    event.stopPropagation();
    const dropdown = document.getElementById('user-dropdown');
    const topbarUser = document.getElementById('topbar-user');

    if (dropdown && topbarUser) {
        const isShowing = dropdown.classList.contains('show');

        if (isShowing) {
            dropdown.classList.remove('show');
            topbarUser.classList.remove('dropdown-open');
        } else {
            dropdown.classList.add('show');
            topbarUser.classList.add('dropdown-open');
        }
    }
}

// Close dropdown when clicking outside
document.addEventListener('click', (event) => {
    const dropdown = document.getElementById('user-dropdown');
    const topbarUser = document.getElementById('topbar-user');

    if (dropdown && topbarUser) {
        if (!topbarUser.contains(event.target)) {
            dropdown.classList.remove('show');
            topbarUser.classList.remove('dropdown-open');
        }
    }
});
