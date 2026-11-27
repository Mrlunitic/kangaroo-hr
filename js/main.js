document.addEventListener('DOMContentLoaded', () => {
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
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            // Basic validation
            let isValid = true;
            const requiredInputs = form.querySelectorAll('[required]');
            
            requiredInputs.forEach(input => {
                if (!input.value.trim()) {
                    isValid = false;
                    input.style.borderColor = 'red';
                } else {
                    input.style.borderColor = '#E2E8F0';
                }
            });
            
            if (isValid) {
                const btn = form.querySelector('button[type="submit"]');
                if (btn) {
                    const originalText = btn.innerText;
                    btn.innerText = 'Processing...';
                    btn.disabled = true;
                    
                    // Send actual request to the form's action URL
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
                    });
                }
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
    window.openLightbox = function(src) {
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
            }
            
            lightbox.onclick = function(event) {
                if (event.target === lightbox) {
                    lightbox.style.display = "none";
                }
            }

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
