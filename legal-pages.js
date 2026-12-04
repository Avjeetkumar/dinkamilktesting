'use strict';

(function () {
  var currentYear = document.getElementById('current-year');
  if (currentYear) currentYear.textContent = String(new Date().getFullYear());

  var toc = document.querySelector('.toc');
  if (!toc) return;

  var isPrivacyPolicy = document.getElementById('policy-title') !== null;
  var mobileQuery = window.matchMedia('(max-width: 860px)');
  var tocLinks = Array.from(toc.querySelectorAll('a[href^="#"]'));
  var sections = tocLinks
    .map(function (link) {
      return document.querySelector(link.getAttribute('href'));
    })
    .filter(Boolean);

  if (isPrivacyPolicy) {
    tocLinks.forEach(function (link) {
      link.addEventListener('click', function () {
        if (mobileQuery.matches && toc.open) toc.open = false;
      });
    });

    if (mobileQuery.matches) toc.open = false;
  } else {
    function setTocState() {
      toc.open = !mobileQuery.matches;
    }

    setTocState();
    mobileQuery.addEventListener('change', setTocState);
  }

  if ('IntersectionObserver' in window) {
    var observer = new IntersectionObserver(function (entries) {
      if (isPrivacyPolicy) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          tocLinks.forEach(function (link) {
            var isActive = link.getAttribute('href') === '#' + entry.target.id;
            link.classList.toggle('active', isActive);
            if (isActive) link.setAttribute('aria-current', 'location');
            else link.removeAttribute('aria-current');
          });
        });
        return;
      }

      var visible = entries
        .filter(function (entry) { return entry.isIntersecting; })
        .sort(function (a, b) { return a.boundingClientRect.top - b.boundingClientRect.top; })[0];
      if (!visible) return;

      tocLinks.forEach(function (link) {
        link.classList.toggle('active', link.getAttribute('href') === '#' + visible.target.id);
      });
    }, {
      rootMargin: isPrivacyPolicy ? '-110px 0px -65% 0px' : '-20% 0px -65% 0px',
      threshold: 0
    });

    sections.forEach(function (section) {
      observer.observe(section);
    });
  }
})();
