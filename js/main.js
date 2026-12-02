document.addEventListener('DOMContentLoaded', () => {
    const MAX_CV_BYTES = 5 * 1024 * 1024; // 5 MB
    const ALLOWED_CV_EXTS = new Set(['pdf', 'doc', 'docx']);
    const ALLOWED_CV_MIMES = new Set([
        'application/pdf',
        'application/x-pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ]);
    const ALLOWED_FORM_ACTION = 'https://formsubmit.co/info@kangaroohrs.com';

    async function validateCvFile(file) {
        if (!file || typeof file.name !== 'string') {
            return 'Please select a valid CV file (PDF, DOC, or DOCX).';
        }
        if (file.size <= 0) {
            return 'The selected CV file appears to be empty.';
        }
        if (file.size > MAX_CV_BYTES) {
            return 'Your CV file must be 5MB or smaller.';
        }

        const rawName = file.name.trim();
        if (!rawName || rawName.includes('\0') || rawName.includes('/') || rawName.includes('\\') || rawName.includes('..')) {
            return 'Invalid CV filename.';
        }

        const dotIndex = rawName.lastIndexOf('.');
        const ext = dotIndex > 0 ? rawName.slice(dotIndex + 1).toLowerCase() : '';
        if (!ALLOWED_CV_EXTS.has(ext)) {
            return 'Only PDF, DOC, or DOCX files are accepted for your CV.';
        }

        const mime = (file.type || '').toLowerCase().trim();
        if (mime && !ALLOWED_CV_MIMES.has(mime)) {
            return 'The selected file type is not supported. Please upload a PDF, DOC, or DOCX file.';
        }

        if (window.KHRSecurity && typeof window.KHRSecurity.matchesFileSignature === 'function' && typeof file.slice === 'function') {
            try {
                const headerBuffer = await file.slice(0, 16).arrayBuffer();
                if (!window.KHRSecurity.matchesFileSignature(headerBuffer, ext)) {
                    return 'The file content does not match a valid PDF, DOC, or DOCX document.';
                }
            } catch {
                // Fall back to extension/MIME checks if FileReader/slice is unavailable
            }
        }

        return null;
    }

    function isValidEmail(value) {
        return value.length <= 150 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
    }

    function isValidPhone(value) {
        if (value.length > 30) return false;
        if (!/^[+\d\s().-]+$/.test(value)) return false;
        const digits = value.replace(/\D/g, '');
        return digits.length >= 7 && digits.length <= 20;
    }

    // Immediate CV validation on file selection
    const cvInput = document.getElementById('cv');
    if (cvInput) {
        cvInput.addEventListener('change', async () => {
            const file = cvInput.files && cvInput.files[0];
            if (!file) return;
            const errMsg = await validateCvFile(file);
            if (errMsg) {
                cvInput.style.borderColor = 'red';
                cvInput.value = '';
                alert(errMsg);
            } else {
                cvInput.style.borderColor = '#E2E8F0';
            }
        });
    }

    // Mobile Menu Toggle
    const mobileMenuBtn = document.querySelector('.mobile-menu-btn');
    const nav = document.querySelector('nav');

    if (mobileMenuBtn && nav) {
        mobileMenuBtn.addEventListener('click', () => {
            nav.classList.toggle('active');
            const icon = mobileMenuBtn.querySelector('i');
            if (nav.classList.contains('active')) {
                icon.classList.remove('fa-bars');
                icon.classList.add('fa-times');
            } else {
                icon.classList.remove('fa-times');
                icon.classList.add('fa-bars');
            }
        });
    }

    // Scroll Animation (Fade Up)
    const fadeElements = document.querySelectorAll('.fade-up');

    const checkVisibility = () => {
        const triggerBottom = window.innerHeight * 0.85;

        fadeElements.forEach(element => {
            const elementTop = element.getBoundingClientRect().top;

            if (elementTop < triggerBottom) {
                element.classList.add('visible');
            }
        });
    };

    // Initial check
    checkVisibility();

    // Listen for scroll events
    window.addEventListener('scroll', checkVisibility);

    // Form Submissions
    const forms = document.querySelectorAll('form');
    forms.forEach(form => {
        form.addEventListener('submit', async (e) => {
            e.preventDefault();

            // Guard against duplicate concurrent submissions
            if (form.dataset.submitting === 'true') {
                return;
            }

            // Honeypot check (automated bot spam protection)
            const honeyInput = form.querySelector('input[name="_honey"]');
            if (honeyInput && honeyInput.value.trim() !== '') {
                form.reset();
                return;
            }

            // Ensure form submits only to the expected endpoint
            if (form.action !== ALLOWED_FORM_ACTION) {
                alert('Form configuration error. Please refresh the page and try again.');
                return;
            }

            // Field validation
            let isValid = true;
            let firstErrorMessage = '';

            const allInputs = form.querySelectorAll('input:not([type="hidden"]):not([name="_honey"]), textarea, select');
            allInputs.forEach(input => {
                if (input.type === 'file') return;

                const val = input.value.trim();
                const isReq = input.hasAttribute('required');
                const maxLen = parseInt(input.getAttribute('maxlength'), 10);
                let fieldValid = true;

                if (isReq && !val) {
                    fieldValid = false;
                } else if (val && Number.isInteger(maxLen) && maxLen > 0 && val.length > maxLen) {
                    fieldValid = false;
                    if (!firstErrorMessage) firstErrorMessage = 'One or more fields exceed the maximum allowed length.';
                } else if (val && input.type === 'email' && !isValidEmail(val)) {
                    fieldValid = false;
                    if (!firstErrorMessage) firstErrorMessage = 'Please enter a valid email address.';
                } else if (val && input.type === 'tel' && !isValidPhone(val)) {
                    fieldValid = false;
                    if (!firstErrorMessage) firstErrorMessage = 'Please enter a valid phone number (7 to 20 digits).';
                }

                if (!fieldValid) {
                    isValid = false;
                    input.style.borderColor = 'red';
                } else {
                    input.style.borderColor = '#E2E8F0';
                }
            });

            // CV file validation if present in this form
            const formCvInput = form.querySelector('input[type="file"][name="cv"]');
            if (formCvInput) {
                const cvFile = formCvInput.files && formCvInput.files[0];
                if (formCvInput.hasAttribute('required') && !cvFile) {
                    isValid = false;
                    formCvInput.style.borderColor = 'red';
                    if (!firstErrorMessage) firstErrorMessage = 'Please attach your CV (PDF, DOC, or DOCX, max 5MB).';
                } else if (cvFile) {
                    const cvErr = await validateCvFile(cvFile);
                    if (cvErr) {
                        isValid = false;
                        formCvInput.style.borderColor = 'red';
                        formCvInput.value = '';
                        if (!firstErrorMessage) firstErrorMessage = cvErr;
                    } else {
                        formCvInput.style.borderColor = '#E2E8F0';
                    }
                }
            }

            if (!isValid) {
                if (firstErrorMessage) {
                    alert(firstErrorMessage);
                }
                return;
            }

            const btn = form.querySelector('button[type="submit"]');
            if (btn) {
                form.dataset.submitting = 'true';
                const originalText = btn.innerText;
                btn.innerText = 'Processing...';
                btn.disabled = true;

                const formData = new FormData(form);

                fetch(form.action, {
                    method: form.method || 'POST',
                    body: formData,
                    headers: {
                        'Accept': 'application/json'
                    }
                })
                .then(response => {
                    if (response.ok) {
                        alert('Your request has been submitted successfully! We will contact you soon.');
                        form.reset();
                    } else {
                        alert('Oops! There was a problem submitting your form. Please try again.');
                    }
                })
                .catch(error => {
                    console.error('Submission error:', error);
                    alert('Oops! There was a problem submitting your form. Please try again.');
                })
                .finally(() => {
                    btn.innerText = originalText;
                    btn.disabled = false;
                    delete form.dataset.submitting;
                });
            }
        });
    });

    // FAQ Toggle
    const faqItems = document.querySelectorAll('.faq-item');
    faqItems.forEach(item => {
        const question = item.querySelector('.faq-question');
        question.addEventListener('click', () => {
            const isActive = item.classList.contains('active');

            // Close others
            faqItems.forEach(i => i.classList.remove('active'));

            // Toggle current
            if (!isActive) {
                item.classList.add('active');
            }
        });
    });

    // Back to Top Button
    const backToTopBtn = document.getElementById('back-to-top');
    if (backToTopBtn) {
        const toggleBackToTop = () => {
            if (window.scrollY > 300) {
                backToTopBtn.classList.add('show');
            } else {
                backToTopBtn.classList.remove('show');
            }
        };

        window.addEventListener('scroll', toggleBackToTop, { passive: true });
        toggleBackToTop();

        backToTopBtn.addEventListener('click', () => {
            const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            window.scrollTo({
                top: 0,
                behavior: prefersReduced ? 'auto' : 'smooth'
            });
        });
    }

    // Language Dropdown Mobile/Click Interaction
    const langSelectors = document.querySelectorAll('.custom-lang-selector');
    langSelectors.forEach(selector => {
        const btn = selector.querySelector('.lang-selector-btn');
        if (btn) {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const wasActive = selector.classList.contains('active');
                // Close all selectors
                langSelectors.forEach(s => {
                    s.classList.remove('active');
                    const b = s.querySelector('.lang-selector-btn');
                    if (b) b.setAttribute('aria-expanded', 'false');
                });
                if (!wasActive) {
                    selector.classList.add('active');
                    btn.setAttribute('aria-expanded', 'true');
                }
            });
        }

        // Language items click
        const items = selector.querySelectorAll('.lang-item');
        items.forEach(item => {
            item.addEventListener('click', (e) => {
                e.stopPropagation();
                const lang = item.getAttribute('data-lang');
                if (typeof changeLanguage === 'function') {
                    changeLanguage(lang);
                }
                selector.classList.remove('active');
                if (btn) btn.setAttribute('aria-expanded', 'false');
            });
        });
    });

    // Close language dropdowns on click outside or escape
    document.addEventListener('click', () => {
        langSelectors.forEach(s => {
            s.classList.remove('active');
            const b = s.querySelector('.lang-selector-btn');
            if (b) b.setAttribute('aria-expanded', 'false');
        });
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            langSelectors.forEach(s => {
                s.classList.remove('active');
                const b = s.querySelector('.lang-selector-btn');
                if (b) b.setAttribute('aria-expanded', 'false');
            });
        }
    });

    // Highlight Active Link
    const currentPath = window.location.pathname.split('/').pop();
    const navLinks = document.querySelectorAll('nav a');
    navLinks.forEach(link => {
        const linkPath = link.getAttribute('href');
        if (linkPath === currentPath || (currentPath === '' && linkPath === 'index.html')) {
            link.classList.add('active');
        }
    });

    // Lightbox Logic for Certificates
    function isSafeLightboxSrc(src) {
        if (typeof src !== 'string') return false;
        const trimmed = src.trim();
        if (!trimmed || trimmed.includes('..') || trimmed.includes('\\')) return false;
        return /^assets\/images\/[a-zA-Z0-9/_-]+\.(png|jpe?g|webp)$/i.test(trimmed);
    }

    window.openLightbox = function(src) {
        if (!isSafeLightboxSrc(src)) return;

        let lightbox = document.getElementById('lightboxModal');
        if (!lightbox) {
            lightbox = document.createElement('div');
            lightbox.id = 'lightboxModal';
            lightbox.className = 'lightbox-modal';
            lightbox.innerHTML = `
                <span class="lightbox-close">&times;</span>
                <img class="lightbox-content" id="lightboxImg">
            `;
            document.body.appendChild(lightbox);

            const closeBtn = lightbox.querySelector('.lightbox-close');
            closeBtn.onclick = function() {
                lightbox.style.display = "none";
            };

            lightbox.onclick = function(event) {
                if (event.target === lightbox) {
                    lightbox.style.display = "none";
                }
            };

            // ESC key support
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && lightbox.style.display === 'block') {
                    lightbox.style.display = 'none';
                }
            });
        }

        document.getElementById('lightboxImg').src = src;
        lightbox.style.display = "block";
    };

});
