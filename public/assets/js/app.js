/* ÉCHO — Wear Your Own Story
   Front-end interactions: opening invitation, navigation, poster lightbox,
   waitlist signup, sharing, subtle scroll reveals. No dependencies. */
(function () {
  'use strict';

  var docEl = document.documentElement;
  docEl.classList.remove('no-js');
  docEl.classList.add('js');

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function $(id) { return document.getElementById(id); }
  function qs(sel, ctx) { return (ctx || document).querySelector(sel); }
  function qsa(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }

  /* ------------------------------------------------------------------------
     Elements
     ------------------------------------------------------------------------ */
  var page = $('page');
  var opening = $('opening');
  var enterSite = $('enterSite');
  var header = $('siteHeader');
  var progress = $('scrollProgress');
  var navToggle = $('navToggle');
  var mobileMenu = $('mobileMenu');
  var main = $('main');
  var footer = qs('.site-footer');
  var brand = qs('.brand');
  var navCta = qs('.nav__cta');
  var lightbox = $('lightbox');
  var lightboxClose = $('lightboxClose');
  var lightboxBackdrop = $('lightboxBackdrop');
  var toast = $('toast');
  var yearEl = $('year');

  var openingOpen = true;
  var menuOpen = false;
  var lightboxOpen = false;
  var lastFocusedBeforeLightbox = null;
  var revealObserver = null;
  var revealsReady = false;

  /* ------------------------------------------------------------------------
     Body scroll lock
     ------------------------------------------------------------------------ */
  function syncBodyLock() {
    document.body.classList.toggle('is-locked', openingOpen || menuOpen || lightboxOpen);
  }

  function focusWithoutScroll(el) {
    if (!el) return;
    try { el.focus({ preventScroll: true }); } catch (err) { el.focus(); }
  }

  /* ------------------------------------------------------------------------
     Opening invitation
     ------------------------------------------------------------------------ */
  function initOpening() {
    if (!opening) return;
    openingOpen = true;
    page.inert = true;
    syncBodyLock();
    focusWithoutScroll(enterSite);
  }

  function initReveals() {
    if (revealsReady) return;
    revealsReady = true;
    var items = qsa('.reveal');
    if (reduceMotion || !('IntersectionObserver' in window)) {
      items.forEach(function (el) { el.classList.add('is-visible'); });
      return;
    }
    revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -6% 0px' });
    items.forEach(function (el) { revealObserver.observe(el); });
    // Anything already in view (the hero) reveals right away.
    requestAnimationFrame(function () {
      items.forEach(function (el) {
        var rect = el.getBoundingClientRect();
        if (rect.top < window.innerHeight && rect.bottom > 0) {
          el.classList.add('is-visible');
          revealObserver.unobserve(el);
        }
      });
    });
  }

  function closeOpening() {
    if (!openingOpen) return;
    openingOpen = false;
    syncBodyLock();
    page.inert = false;

    var delay = reduceMotion ? 20 : 700;
    opening.classList.add('is-leaving');

    // Let the hero begin its reveal underneath while the curtain fades.
    initReveals();

    window.setTimeout(function () {
      opening.hidden = true;
      opening.classList.remove('is-leaving');
    }, delay);

    var heroTitle = $('heroTitle');
    if (heroTitle) {
      heroTitle.setAttribute('tabindex', '-1');
      focusWithoutScroll(heroTitle);
      heroTitle.addEventListener('blur', function () { heroTitle.removeAttribute('tabindex'); }, { once: true });
    }
    updateScrollState();
  }

  if (opening) {
    initOpening();
    enterSite.addEventListener('click', closeOpening);
  }

  /* ------------------------------------------------------------------------
     Header, scroll progress, active section
     ------------------------------------------------------------------------ */
  var navLinks = qsa('.nav__link');
  var sections = navLinks.map(function (link) {
    return { id: link.getAttribute('data-nav'), el: $(link.getAttribute('data-nav')), link: link };
  });
  var scrollTicking = false;

  function updateScrollState() {
    var y = window.scrollY || docEl.scrollTop || 0;

    if (header) header.classList.toggle('is-scrolled', y > 24);

    if (progress) {
      var max = Math.max(0, docEl.scrollHeight - window.innerHeight);
      var ratio = max > 0 ? Math.min(1, y / max) : 0;
      progress.style.transform = 'scaleX(' + ratio.toFixed(4) + ')';
    }

    if (!sections.length) return;
    var probe = y + window.innerHeight * 0.38;
    var atBottom = y + window.innerHeight >= docEl.scrollHeight - 4;
    var current = null;
    sections.forEach(function (item) {
      if (!item.el) return;
      var top = item.el.getBoundingClientRect().top + y;
      if (probe >= top) current = item;
    });
    if (atBottom && sections.length) current = sections[sections.length - 1];

    sections.forEach(function (item) {
      var active = current && item.id === current.id;
      item.link.classList.toggle('is-active', !!active);
      if (active) item.link.setAttribute('aria-current', 'location');
      else item.link.removeAttribute('aria-current');
    });
  }

  function onScroll() {
    if (scrollTicking) return;
    scrollTicking = true;
    window.requestAnimationFrame(function () {
      updateScrollState();
      scrollTicking = false;
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });

  /* ------------------------------------------------------------------------
     Mobile navigation
     ------------------------------------------------------------------------ */
  function setMenu(open, restoreFocus) {
    if (!mobileMenu || !navToggle) return;
    menuOpen = open;
    mobileMenu.classList.toggle('is-open', open);
    mobileMenu.setAttribute('aria-hidden', open ? 'false' : 'true');
    navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    navToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    if (header) header.classList.toggle('is-menu-open', open);
    document.body.classList.toggle('menu-open', open);
    if (main) main.inert = open;
    if (footer) footer.inert = open;
    syncBodyLock();

    if (open) {
      var firstLink = qs('.mobile-menu__link', mobileMenu);
      focusWithoutScroll(firstLink || navToggle);
      // Safety net if the browser has not yet made the panel focusable.
      window.setTimeout(function () {
        if (menuOpen && !mobileMenu.contains(document.activeElement)) {
          focusWithoutScroll(firstLink || navToggle);
        }
      }, 80);
    } else if (restoreFocus !== false) {
      focusWithoutScroll(navToggle);
    }
  }

  if (navToggle && mobileMenu) {
    navToggle.addEventListener('click', function () { setMenu(!menuOpen); });

    qsa('a', mobileMenu).forEach(function (link) {
      link.addEventListener('click', function () { setMenu(false, false); });
    });

    // Close the menu if the viewport becomes desktop-sized.
    if (window.matchMedia) {
      var desktopQuery = window.matchMedia('(min-width: 901px)');
      var onDesktopChange = function (e) { if (e.matches && menuOpen) setMenu(false, false); };
      if (desktopQuery.addEventListener) desktopQuery.addEventListener('change', onDesktopChange);
      else if (desktopQuery.addListener) desktopQuery.addListener(onDesktopChange);
    }
  }

  /* ------------------------------------------------------------------------
     Poster lightbox
     ------------------------------------------------------------------------ */
  function openLightbox(trigger) {
    if (!lightbox) return;
    var active = document.activeElement;
    var restoreTarget = trigger || active;
    if (active && active !== document.body && active !== trigger && typeof active.focus === 'function') {
      restoreTarget = active;
    }
    lastFocusedBeforeLightbox = restoreTarget;
    lightboxOpen = true;
    lightbox.classList.add('is-open');
    lightbox.setAttribute('aria-hidden', 'false');
    page.inert = true;
    syncBodyLock();
    focusWithoutScroll(lightboxClose);
    window.setTimeout(function () {
      if (lightboxOpen && !lightbox.contains(document.activeElement)) {
        focusWithoutScroll(lightboxClose);
      }
    }, 80);
  }

  function closeLightbox() {
    if (!lightbox || !lightboxOpen) return;
    var restoreTarget = lastFocusedBeforeLightbox;
    lightboxOpen = false;
    lightbox.classList.remove('is-open');
    lightbox.setAttribute('aria-hidden', 'true');
    page.inert = false;
    syncBodyLock();
    lastFocusedBeforeLightbox = null;
    if (restoreTarget && typeof restoreTarget.focus === 'function') {
      focusWithoutScroll(restoreTarget);
      window.setTimeout(function () {
        if (!lightboxOpen && document.activeElement === document.body) {
          focusWithoutScroll(restoreTarget);
        }
      }, 50);
    }
  }

  qsa('[data-lightbox]').forEach(function (trigger) {
    trigger.addEventListener('click', function () { openLightbox(trigger); });
  });
  if (lightboxClose) lightboxClose.addEventListener('click', closeLightbox);
  if (lightboxBackdrop) lightboxBackdrop.addEventListener('click', closeLightbox);

  /* ------------------------------------------------------------------------
     Keyboard handling for dialogs and menu
     ------------------------------------------------------------------------ */
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (lightboxOpen) { closeLightbox(); return; }
      if (menuOpen) { setMenu(false); return; }
      if (openingOpen) { closeOpening(); return; }
    }

    if (e.key === 'Tab') {
      if (openingOpen) {
        // The "Step inside" button is the only focusable element in the opening.
        e.preventDefault();
        focusWithoutScroll(enterSite);
        return;
      }
      if (lightboxOpen) {
        e.preventDefault();
        focusWithoutScroll(lightboxClose);
        return;
      }
      if (menuOpen) {
        var focusables = [];
        if (brand) focusables.push(brand);
        if (navCta) focusables.push(navCta);
        if (navToggle) focusables.push(navToggle);
        qsa('a, button', mobileMenu).forEach(function (el) { focusables.push(el); });
        if (!focusables.length) return;
        var first = focusables[0];
        var last = focusables[focusables.length - 1];
        if (e.shiftKey && (document.activeElement === first || !mobileMenu.contains(document.activeElement) && document.activeElement !== navToggle && document.activeElement !== brand && document.activeElement !== navCta)) {
          e.preventDefault();
          focusWithoutScroll(last);
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          focusWithoutScroll(first);
        }
      }
    }
  });

  /* ------------------------------------------------------------------------
     Toast
     ------------------------------------------------------------------------ */
  var toastTimer = null;
  function showToast(message) {
    if (!toast) return;
    window.clearTimeout(toastTimer);
    toast.textContent = message;
    toast.classList.add('is-visible');
    toastTimer = window.setTimeout(function () { toast.classList.remove('is-visible'); }, 3400);
  }

  /* ------------------------------------------------------------------------
     Sharing
     ------------------------------------------------------------------------ */
  function getShareUrl() {
    var path = window.location.pathname.replace(/index\.html$/, '');
    return window.location.origin + path + (window.location.search || '');
  }

  var SHARE_TITLE = 'ÉCHO — Wear Your Own Story';
  var SHARE_TEXT = 'ÉCHO — Wear Your Own Story. A new Indian fashion house is coming soon. Join the first chapter.';

  function updateShareLinks() {
    var url = getShareUrl();
    var wa = $('shareWhatsApp');
    if (wa) wa.href = 'https://wa.me/?text=' + encodeURIComponent(SHARE_TEXT + ' ' + url);
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '0';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (err) {
      return false;
    }
  }

  function handleShare(mode) {
    var url = getShareUrl();
    if (mode === 'native') {
      if (navigator.share) {
        navigator.share({ title: SHARE_TITLE, text: SHARE_TEXT, url: url }).catch(function (err) {
          if (err && err.name === 'AbortError') return;
          copyText(url).then(function (ok) {
            showToast(ok ? 'Link copied — share ÉCHO anywhere.' : 'Could not copy the link. Please copy it from the address bar.');
          });
        });
      } else {
        copyText(url).then(function (ok) {
          showToast(ok ? 'Link copied — share ÉCHO anywhere.' : 'Could not copy the link. Please copy it from the address bar.');
        });
      }
      return;
    }
    if (mode === 'copy') {
      copyText(url).then(function (ok) {
        showToast(ok ? 'Link copied. Share ÉCHO anywhere.' : 'Could not copy the link. Please copy it from the address bar.');
      });
    }
  }

  document.addEventListener('click', function (e) {
    var trigger = e.target.closest ? e.target.closest('[data-share]') : null;
    if (!trigger) return;
    handleShare(trigger.getAttribute('data-share'));
  });

  /* ------------------------------------------------------------------------
     Waitlist form
     ------------------------------------------------------------------------ */
  var form = $('waitlistForm');
  var emailInput = $('waitlistEmail');
  var emailError = $('emailError');
  var submitBtn = $('waitlistSubmit');
  var submitLabel = submitBtn ? qs('.btn__label', submitBtn) : null;
  var honeypot = $('website');
  var finePrint = $('emailHint');
  var successPanel = $('waitlistSuccess');
  var successTitle = $('successTitle');
  var successText = $('successText');
  var resetWaitlist = $('resetWaitlist');
  var isSubmitting = false;

  var SUCCESS_TEXT_NEW = 'You’ll be among the first to know when Chapter 01 arrives. Until then, share the story with someone who wears theirs.';
  var SUCCESS_TEXT_DUPLICATE = 'Your name is already safe in our first pages. Share the story with someone who’d wear it.';

  function setEmailError(message) {
    if (!emailInput || !emailError) return;
    emailError.textContent = message || '';
    if (message) emailInput.setAttribute('aria-invalid', 'true');
    else emailInput.removeAttribute('aria-invalid');
  }

  function setSubmitting(state) {
    isSubmitting = state;
    if (!submitBtn) return;
    submitBtn.classList.toggle('is-loading', state);
    submitBtn.disabled = state;
    if (submitLabel) submitLabel.textContent = state ? 'Joining…' : 'Join the list';
  }

  function showWaitlistSuccess(duplicate) {
    if (!successPanel || !form) return;
    form.hidden = true;
    if (finePrint) finePrint.hidden = true;
    successPanel.hidden = false;
    if (successTitle) successTitle.textContent = duplicate ? 'You’re already on the list.' : 'You’re on the list.';
    if (successText) successText.textContent = duplicate ? SUCCESS_TEXT_DUPLICATE : SUCCESS_TEXT_NEW;
    if (successTitle) {
      successTitle.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
      focusWithoutScroll(successTitle);
    }
  }

  function validateEmail(value) {
    if (!value) return 'Please enter your email address.';
    if (value.length > 254) return 'That email address is a little too long.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return 'That email doesn’t look quite right. Please check and try again.';
    return '';
  }

  if (form) {
    emailInput.addEventListener('input', function () {
      if (emailError && emailError.textContent) setEmailError('');
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (isSubmitting) return;

      var email = emailInput.value.trim();
      var problem = validateEmail(email);
      if (problem) {
        setEmailError(problem);
        focusWithoutScroll(emailInput);
        return;
      }
      setEmailError('');
      setSubmitting(true);

      fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ email: email, website: honeypot ? honeypot.value : '' })
      })
        .then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (data) {
            return { ok: res.ok, status: res.status, data: data };
          });
        })
        .then(function (result) {
          if (!result.ok || !result.data || !result.data.success) {
            throw new Error((result.data && result.data.error) || 'Something went wrong on our side. Please try again in a moment.');
          }
          setSubmitting(false);
          showWaitlistSuccess(!!result.data.duplicate);
        })
        .catch(function (err) {
          setSubmitting(false);
          var message = err && err.message ? err.message : 'Something went wrong. Please check your connection and try again.';
          if (/Failed to fetch|NetworkError|Load failed/i.test(message)) {
            message = 'We couldn’t reach the list just now. Please check your connection and try again.';
          }
          setEmailError(message);
          focusWithoutScroll(emailInput);
        });
    });
  }

  if (resetWaitlist) {
    resetWaitlist.addEventListener('click', function () {
      if (!successPanel || !form) return;
      successPanel.hidden = true;
      form.hidden = false;
      if (finePrint) finePrint.hidden = false;
      form.reset();
      setEmailError('');
      setSubmitting(false);
      focusWithoutScroll(emailInput);
    });
  }

  /* ------------------------------------------------------------------------
     Misc
     ------------------------------------------------------------------------ */
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());
  updateShareLinks();
  updateScrollState();
})();
