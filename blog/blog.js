(function () {
  var cfg = window.apbConfig || {};
  var grid = document.getElementById('apb-posts-grid');
  var loadBtn = document.getElementById('apb-load-more');
  var statusBar = document.getElementById('apb-status-bar');
  var filterLinks = document.querySelectorAll('.apb-filter-pill[data-cat-id]');

  function decodeHtml(html) {
    var tmp = document.createElement('div');
    tmp.innerHTML = html || '';
    return tmp.textContent || tmp.innerText || '';
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function estimateReadTime(html) {
    var plain = decodeHtml(html).trim();
    var words = plain ? plain.split(/\s+/).length : 0;
    return Math.max(1, Math.ceil(words / 200)) + ' min read';
  }

  function formatDate(iso) {
    try {
      return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(iso));
    } catch (e) {
      return '';
    }
  }

  function getPostCardData(post) {
    var embedded = post._embedded || {};
    var media = embedded['wp:featuredmedia'] && embedded['wp:featuredmedia'][0];
    var thumb = '';
    if (media) {
      thumb = (media.media_details && media.media_details.sizes && media.media_details.sizes.large && media.media_details.sizes.large.source_url) || media.source_url || '';
    }
    var terms = embedded['wp:term'] && embedded['wp:term'][0] ? embedded['wp:term'][0] : [];
    var cat = null;
    for (var i = 0; i < terms.length; i++) {
      if (terms[i].slug !== 'uncategorized') {
        cat = terms[i];
        break;
      }
    }
    if (!cat && terms.length) cat = terms[0];

    var rawExcerpt = decodeHtml(post.excerpt && post.excerpt.rendered).trim();
    var words = rawExcerpt ? rawExcerpt.split(/\s+/) : [];
    var shortExcerpt = words.length > 24 ? words.slice(0, 24).join(' ') + '...' : rawExcerpt;

    return {
      title: decodeHtml(post.title && post.title.rendered),
      link: post.link,
      dateIso: post.date,
      dateText: formatDate(post.date),
      readTime: estimateReadTime(post.content && post.content.rendered),
      excerpt: shortExcerpt,
      thumb: thumb,
      catName: cat ? cat.name : 'Article',
      catLink: cat ? cat.link : (cfg.blogUrl || '/blog/')
    };
  }

  function buildCardElement(post, isWide) {
    var d = getPostCardData(post);
    var article = document.createElement('article');
    article.className = 'apb-card' + (isWide ? ' apb-card--wide' : '');

    var mediaHtml = d.thumb
      ? '<img src="' + escapeHtml(d.thumb) + '" alt="' + escapeHtml(d.title) + '" loading="lazy" />'
      : '<div class="apb-card-placeholder"><span class="apb-mono">THE CODE STATION // NOTE</span><strong>' + escapeHtml(d.catName) + '</strong></div>';

    article.innerHTML =
      '<a href="' + escapeHtml(d.link) + '" class="apb-card-media" aria-label="' + escapeHtml(d.title) + '">' + mediaHtml + '</a>' +
      '<div class="apb-card-body">' +
        '<div class="apb-card-meta">' +
          '<a href="' + escapeHtml(d.catLink) + '" class="apb-cat-pill">' + escapeHtml(d.catName) + '</a>' +
          '<span class="apb-meta-sep">·</span>' +
          '<time datetime="' + escapeHtml(d.dateIso) + '">' + escapeHtml(d.dateText) + '</time>' +
          '<span class="apb-meta-sep">·</span>' +
          '<span>' + escapeHtml(d.readTime) + '</span>' +
        '</div>' +
        '<h3 class="apb-card-title"><a href="' + escapeHtml(d.link) + '">' + escapeHtml(d.title) + '</a></h3>' +
        (d.excerpt ? '<p class="apb-card-excerpt">' + escapeHtml(d.excerpt) + '</p>' : '') +
        '<a href="' + escapeHtml(d.link) + '" class="apb-read-link">Read article <span aria-hidden="true">→</span></a>' +
      '</div>';

    return article;
  }

  async function fetchPosts(catId, page, append) {
    if (!grid || !cfg.restBase) return;
    var perPage = parseInt(grid.dataset.perPage || '9', 10);
    var exclude = parseInt(grid.dataset.exclude || '0', 10);

    var url = cfg.restBase + 'posts?_embed=1&per_page=' + perPage + '&page=' + page;
    if (catId && parseInt(catId, 10) > 0) {
      url += '&categories=' + encodeURIComponent(catId);
    } else if (exclude > 0) {
      url += '&exclude=' + exclude;
    }

    if (statusBar) statusBar.textContent = 'Loading articles...';
    if (loadBtn) loadBtn.disabled = true;

    try {
      var res = await fetch(url);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      var totalPages = parseInt(res.headers.get('X-WP-TotalPages') || '1', 10);
      var posts = await res.json();

      if (!append) grid.innerHTML = '';

      if (!posts.length && !append) {
        grid.innerHTML =
          '<div class="apb-empty"><span class="apb-mono">// NO POSTS FOUND</span><h3>Nothing published in this category yet.</h3><p>Publish a post under this category in WordPress and it will appear automatically.</p></div>';
      } else {
        posts.forEach(function (post, idx) {
          var isWide = !append && idx === 0 && posts.length >= 2;
          grid.appendChild(buildCardElement(post, isWide));
        });
      }

      grid.dataset.currentPage = String(page);
      grid.dataset.maxPages = String(totalPages);
      grid.dataset.activeCat = String(catId || 0);

      if (loadBtn && loadBtn.parentElement) {
        loadBtn.parentElement.style.display = page < totalPages ? 'flex' : 'none';
        loadBtn.disabled = false;
      }
      if (statusBar) statusBar.textContent = '';
    } catch (err) {
      if (statusBar) statusBar.textContent = 'Could not refresh posts right now.';
      if (loadBtn) loadBtn.disabled = false;
    }
  }

  if (filterLinks.length && grid && cfg.restBase) {
    filterLinks.forEach(function (link) {
      link.addEventListener('click', function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        var catId = link.getAttribute('data-cat-id') || '0';
        filterLinks.forEach(function (item) {
          item.classList.toggle('is-active', item === link);
        });
        fetchPosts(catId, 1, false);
      });
    });
  }

  if (loadBtn && grid && cfg.restBase) {
    loadBtn.addEventListener('click', function () {
      var nextPage = parseInt(grid.dataset.currentPage || '1', 10) + 1;
      var catId = grid.dataset.activeCat || '0';
      fetchPosts(catId, nextPage, true);
    });
  }

  /* Single Post TOC Scroll-Spy & Mobile Collapse */
  var tocToggle = document.getElementById('apb-toc-toggle');
  var tocList = document.getElementById('apb-toc-list');
  if (tocToggle && tocList) {
    tocToggle.addEventListener('click', function () {
      var expanded = tocToggle.getAttribute('aria-expanded') === 'true';
      tocToggle.setAttribute('aria-expanded', expanded ? 'false' : 'true');
      tocList.classList.toggle('is-collapsed', expanded);
    });

    var tocLinks = Array.prototype.slice.call(document.querySelectorAll('.apb-toc-link'));
    var targets = tocLinks
      .map(function (a) {
        var id = a.getAttribute('href').slice(1);
        return document.getElementById(id);
      })
      .filter(Boolean);

    if (targets.length && 'IntersectionObserver' in window) {
      var observer = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              var activeId = '#' + entry.target.id;
              tocLinks.forEach(function (a) {
                a.classList.toggle('is-active', a.getAttribute('href') === activeId);
              });
            }
          });
        },
        { rootMargin: '-90px 0px -65% 0px', threshold: 0 }
      );
      targets.forEach(function (t) { observer.observe(t); });
    }
  }

  /* Add Copy Button to Pre/Code Blocks in Articles */
  document.querySelectorAll('.apb-prose pre').forEach(function (pre) {
    if (pre.querySelector('.apb-copy-btn')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'apb-copy-btn';
    btn.textContent = 'COPY';
    btn.addEventListener('click', function () {
      var code = pre.querySelector('code');
      var text = code
        ? code.innerText
        : Array.prototype.filter
            .call(pre.childNodes, function (n) { return n !== btn; })
            .map(function (n) { return n.textContent; })
            .join('');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          btn.textContent = 'COPIED ✓';
          setTimeout(function () { btn.textContent = 'COPY'; }, 1400);
        });
      }
    });
    pre.appendChild(btn);
  });
})();
