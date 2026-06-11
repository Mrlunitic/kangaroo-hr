// ============================================================
//  Kangaroo HR - Admin Panel Core JavaScript
//  Supabase client, auth guard, CRUD helpers, toasts
// ============================================================

const SUPABASE_URL = 'https://wgkpkoxnzgbdplrqtlbh.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_0_n7G3Hfm3HdgQfopZAxIg_7SyhmFZL';

// Initialize Supabase client
const { createClient } = supabase;
const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false
    }
});

// Helper: get a fresh, valid session or redirect to login
async function getAuthSession() {
    // First try to get current session
    let { data: { session } } = await sb.auth.getSession();

    // If no session, try refreshing
    if (!session) {
        const { data: refreshData } = await sb.auth.refreshSession();
        session = refreshData?.session;
    }

    if (!session) {
        console.error('[Admin] No active session found.');
        return null;
    }

    console.log('[Admin] Session OK — user:', session.user.email);
    return session;
}

// ===================== AUTH GUARD =====================
async function requireAuth() {
    const session = await getAuthSession();
    if (!session) {
        window.location.href = 'login.html';
        return null;
    }
    return session;
}

async function redirectIfLoggedIn() {
    const { data: { session } } = await sb.auth.getSession();
    if (session) {
        window.location.href = 'dashboard.html';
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
    toast.className = `toast ${type}`;

    const icons = { success: 'fa-circle-check', error: 'fa-circle-xmark', warning: 'fa-triangle-exclamation' };
    toast.innerHTML = `<i class="fa-solid ${icons[type] || icons.success}"></i> ${message}`;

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
        overlay.innerHTML = `<div class="spinner"></div><span>${message}</span>`;
        document.body.appendChild(overlay);
    } else {
        overlay.querySelector('span').textContent = message;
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
    await sb.auth.signOut();
    window.location.href = 'login.html';
}

// ===================== ADMIN USER DISPLAY =====================
async function loadUserDisplay() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return;

    const emailEl = document.getElementById('admin-email');
    const avatarEl = document.getElementById('admin-avatar');

    if (emailEl) emailEl.textContent = session.user.email;
    if (avatarEl) {
        const initial = session.user.email.charAt(0).toUpperCase();
        avatarEl.textContent = initial;
    }
}

// ===================== SUPABASE CRUD (Raw Fetch for Reliable Auth) =====================

// Helper: make an authenticated REST API call to Supabase
async function authFetch(path, options = {}) {
    const session = await getAuthSession();
    if (!session) throw new Error('Not authenticated. Please log in again.');

    const token = session.access_token;
    console.log('[Admin] Auth fetch to:', path, '| token starts with:', token.substring(0, 15));

    const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
        ...options,
        headers: {
            'Content-Type': 'application/json',
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${token}`,
            'Prefer': 'return=representation',
            ...(options.headers || {})
        }
    });

    const text = await response.text();
    let result;
    try { result = JSON.parse(text); } catch { result = text; }

    if (!response.ok) {
        const msg = (result && (result.message || result.details || result.hint)) || `HTTP ${response.status}`;
        console.error('[Admin] Request failed:', result);
        throw new Error(msg);
    }

    return result;
}

// Fetch all jobs (admin - including inactive)
async function fetchAllJobs({ search = '', status = '', limit = 100 } = {}) {
    let query = sb.from('jobs').select('*').order('created_at', { ascending: false }).limit(limit);
    if (status) query = query.eq('status', status);
    if (search) query = query.ilike('title', `%${search}%`);
    const { data, error } = await query;
    if (error) throw error;
    return data;
}

// Fetch single job
async function fetchJob(id) {
    const { data, error } = await sb.from('jobs').select('*').eq('id', id).single();
    if (error) throw error;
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
    const result = await authFetch(`jobs?id=eq.${id}`, {
        method: 'PATCH',
        body: JSON.stringify(jobData)
    });
    return Array.isArray(result) ? result[0] : result;
}

// Delete job
async function deleteJob(id) {
    await authFetch(`jobs?id=eq.${id}`, {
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
async function uploadImage(file) {
    const session = await getAuthSession();
    if (!session) throw new Error('Not authenticated. Please log in again.');

    const ext = file.name.split('.').pop();
    const filename = `job-${Date.now()}.${ext}`;

    console.log('[Admin] Uploading image:', filename);

    const response = await fetch(`${SUPABASE_URL}/storage/v1/object/job-images/${filename}`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${session.access_token}`,
            'apikey': SUPABASE_ANON_KEY,
            'Content-Type': file.type
        },
        body: file
    });

    if (!response.ok) {
        const errorText = await response.text();
        console.error('[Admin] Image upload failed:', response.status, errorText);
        throw new Error(`Image upload error: ${response.status} - ${errorText}`);
    }

    const { data: urlData } = sb.storage.from('job-images').getPublicUrl(filename);
    return urlData.publicUrl;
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
        
        // Close if already open, else open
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
