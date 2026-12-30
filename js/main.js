/* Berthline shared behaviour for all five variants. */
(function () {
  'use strict';
  var root = document.documentElement;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Variant: ?v= override for A/B style links, page default otherwise. */
  var variants = ['clean', 'enterprise', 'playful', 'dark', 'editorial'];
  var params = new URLSearchParams(window.location.search);
  var requested = params.get('v');
  if (requested && variants.indexOf(requested) !== -1) {
    root.setAttribute('data-variant', requested);
  }
  var current = root.getAttribute('data-variant') || 'clean';
  document.querySelectorAll('[data-variant-link]').forEach(function (link) {
    if (link.getAttribute('data-variant-link') === current) {
      link.setAttribute('aria-current', 'page');
    }
  });

  /* Mobile nav */
  var toggle = document.querySelector('.nav-toggle');
  var nav = document.getElementById('site-nav');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', String(open));
      toggle.querySelector('.nav-toggle-text').textContent = open ? 'Close' : 'Menu';
    });
    nav.addEventListener('click', function (event) {
      if (event.target.closest('a')) {
        nav.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.querySelector('.nav-toggle-text').textContent = 'Menu';
      }
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && nav.classList.contains('is-open')) {
        nav.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.focus();
      }
    });
  }

  /* Reveal on scroll, once. Content is visible without JS or with reduced motion. */
  var revealEls = document.querySelectorAll('.reveal');
  if (!reduced && 'IntersectionObserver' in window) {
    var revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    revealEls.forEach(function (el) { revealObserver.observe(el); });
    /* Failsafe: never leave content hidden if the observer stalls. */
    window.setTimeout(function () {
      revealEls.forEach(function (el) { el.classList.add('is-in'); });
    }, 3500);
  } else {
    revealEls.forEach(function (el) { el.classList.add('is-in'); });
  }

  /* Sticky how it works: step in view swaps the stage panel. */
  var steps = document.querySelectorAll('.how-step');
  var panels = document.querySelectorAll('.how-panel');
  var progress = document.querySelectorAll('.how-progress span');
  function activateStep(index) {
    steps.forEach(function (step, i) { step.classList.toggle('is-active', i === index); });
    panels.forEach(function (panel, i) { panel.classList.toggle('is-active', i === index); });
    progress.forEach(function (bar, i) { bar.classList.toggle('is-done', i <= index); });
  }
  if (steps.length && 'IntersectionObserver' in window) {
    activateStep(0);
    var stepObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          activateStep(Number(entry.target.getAttribute('data-step')));
        }
      });
    }, { rootMargin: '-42% 0px -42% 0px', threshold: 0 });
    steps.forEach(function (step) { stepObserver.observe(step); });
  }

  /* Pricing toggle */
  var billingBtns = document.querySelectorAll('.billing-btn');
  function setBilling(period) {
    billingBtns.forEach(function (btn) {
      var active = btn.getAttribute('data-billing') === period;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    document.querySelectorAll('.price').forEach(function (price) {
      price.textContent = price.getAttribute('data-' + period);
    });
    document.querySelectorAll('.price-note').forEach(function (note) {
      note.textContent = note.getAttribute('data-' + period + '-note');
    });
  }
  billingBtns.forEach(function (btn) {
    btn.addEventListener('click', function () { setBilling(btn.getAttribute('data-billing')); });
  });

  /* FAQ: one open at a time, native details keeps keyboard support. */
  var faqs = document.querySelectorAll('.faq');
  faqs.forEach(function (faq) {
    faq.addEventListener('toggle', function () {
      if (faq.open) {
        faqs.forEach(function (other) { if (other !== faq) { other.open = false; } });
      }
    });
  });

  /* Lead form: two steps, inline errors, honest demo success state. */
  var form = document.getElementById('lead-form');
  if (form) {
    var step1 = form.querySelector('[data-form-step="1"]');
    var step2 = form.querySelector('[data-form-step="2"]');
    var size = document.getElementById('berth-count');
    var email = document.getElementById('work-email');
    var sizeError = document.getElementById('size-error');
    var emailError = document.getElementById('email-error');
    var success = document.getElementById('form-success');

    document.getElementById('form-next').addEventListener('click', function () {
      if (!size.value) {
        sizeError.hidden = false;
        size.focus();
        return;
      }
      sizeError.hidden = true;
      step1.hidden = true;
      step2.hidden = false;
      email.focus();
    });
    document.getElementById('form-back').addEventListener('click', function () {
      step2.hidden = true;
      step1.hidden = false;
      size.focus();
    });
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim());
      if (!valid) {
        emailError.hidden = false;
        email.focus();
        return;
      }
      emailError.hidden = true;
      step2.hidden = true;
      success.hidden = false;
    });
  }

  var year = document.getElementById('year');
  if (year) { year.textContent = String(new Date().getFullYear()); }
})();
