// ============================================================
//  Kangaroo HR - Public Jobs Loader
//  Fetches active jobs from Supabase and renders them on jobs.html
// ============================================================

async function loadPublicJobs({ country = '', search = '' } = {}) {
    const container = document.getElementById('jobs-list');
    const loadingEl = document.getElementById('jobs-loading');
    const emptyEl = document.getElementById('jobs-empty');

    if (loadingEl) loadingEl.style.display = 'block';
    if (container) container.innerHTML = '';
    if (emptyEl) emptyEl.style.display = 'none';

    try {
        let query = sb.from('jobs')
            .select('*')
            .eq('status', 'active')
            .order('created_at', { ascending: false });

        if (country) query = query.ilike('location', `%${country}%`);
        if (search) query = query.ilike('title', `%${search}%`);

        const { data: jobs, error } = await query;
        if (error) throw error;

        if (loadingEl) loadingEl.style.display = 'none';

        if (!jobs || jobs.length === 0) {
            if (emptyEl) emptyEl.style.display = 'block';
            return;
        }

        if (container) {
            container.innerHTML = jobs.map(job => renderPublicJobCard(job)).join('');
            // Trigger fade-in animations
            container.querySelectorAll('.job-card').forEach((el, i) => {
                el.style.animationDelay = `${i * 0.05}s`;
                el.classList.add('visible');
            });
            if (typeof applyLanguage === 'function') {
                const currentLang = localStorage.getItem('preferred_language') || 'en';
                applyLanguage(currentLang);
            }
        }

        // Update job counter
        const counterEl = document.getElementById('jobs-count');
        if (counterEl) counterEl.textContent = jobs.length;

    } catch (err) {
        if (loadingEl) loadingEl.style.display = 'none';
        console.error('Error loading jobs:', err);
        if (container) {
            container.innerHTML = `
                <div style="text-align:center; padding:60px 20px; color:var(--text-light);">
                    <i class="fa-solid fa-triangle-exclamation" style="font-size:3rem; margin-bottom:16px; color:#f59e0b;"></i>
                    <h3>Could not load job listings</h3>
                    <p style="margin-top:8px;">Please try refreshing the page.</p>
                </div>`;
        }
    }
}

function renderPublicJobCard(job) {
    const colors = ['var(--primary-blue)', 'var(--accent-yellow)', 'var(--dark-blue)', '#6366f1'];
    const colorIndex = job.title.length % colors.length;
    const borderColor = colors[colorIndex];

    const descriptionText = (job.description || '')
        .replace(/<[^>]*>/g, '')
        .substring(0, 180);

    const imageHtml = job.image_url
        ? `<img src="${job.image_url}" alt="${job.title}" style="width:100%;height:160px;object-fit:cover;border-radius:8px 8px 0 0;display:block;" onerror="this.style.display='none'">`
        : '';

    return `
        <div class="job-card fade-up" style="border-left-color: ${borderColor}; padding: 0; overflow:hidden;">
            ${imageHtml}
            <div style="padding: 24px;">
                <h3 class="job-title">${job.title}</h3>
                <div class="job-meta">
                    <span><i class="fa-solid fa-location-dot"></i> ${job.location || 'Location TBD'}</span>
                    <span><i class="fa-solid fa-users"></i> ${job.vacancies || 1} Vacancies</span>
                </div>
                ${descriptionText ? `<div class="job-requirements" style="margin-bottom:16px;">${descriptionText}${(job.description || '').replace(/<[^>]*>/g, '').length > 180 ? '…' : ''}</div>` : ''}
                <div style="display:flex; justify-content:flex-end;">
                    <a href="#apply-form" class="btn btn-secondary" onclick="prefillJobTitle('${job.title.replace(/'/g, "\\'")}')">
                        <i class="fa-solid fa-paper-plane"></i> <span data-i18n="jobs_apply_now">Apply Now</span>
                    </a>
                </div>
            </div>
        </div>`;
}

function prefillJobTitle(title) {
    const jobInterestInput = document.getElementById('job_interest');
    if (jobInterestInput) jobInterestInput.value = title;
}

// Initialize filters
function initJobFilters() {
    const searchBtn = document.getElementById('search-btn');
    const countrySelect = document.getElementById('filter-country');
    const searchInput = document.getElementById('filter-search');

    if (searchBtn) {
        searchBtn.addEventListener('click', () => {
            loadPublicJobs({
                country: countrySelect ? countrySelect.value : '',
                search: searchInput ? searchInput.value.trim() : ''
            });
        });
    }

    // Also search on Enter key
    if (searchInput) {
        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                loadPublicJobs({
                    country: countrySelect ? countrySelect.value : '',
                    search: searchInput.value.trim()
                });
            }
        });
    }
}

// Auto-run when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    loadPublicJobs();
    initJobFilters();
});
