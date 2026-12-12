/* ==========================================================================
   皮卡堂家具图鉴 · 交互逻辑（官方全量版）
   - 1.5 万条数据：虚拟滚动只渲染视口内卡片
   - 搜索：中文二元组倒排索引 + 全拼 / 首字母
   - 分类：官方代码前缀归并为 19 类
   - 图片：本地 assets/furni/ 缩略图，file:// 离线可用
   ========================================================================== */
(function () {
  'use strict';

  /* ------------------------------ 数据与常量 ------------------------------ */

  var META = window.PIKA_META || {};
  var DATA = Array.isArray(window.PIKA_FURNITURE) ? window.PIKA_FURNITURE : [];
  var CATEGORIES = Array.isArray(META.categories) ? META.categories.slice() : [];
  var TAGS = Array.isArray(META.tags) ? META.tags : ['交易', '互动', '动画'];

  var APP_CONFIG = window.APP_CONFIG || {};
  var APP_VERSION = String(APP_CONFIG.version || '1.0.0').trim() || '1.0.0';
  var APP_REPO = String(APP_CONFIG.repo || '').trim();
  var REPO_CONFIGURED = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(APP_REPO);
  var UPDATE_LAST_KEY = 'pikatown.update.lastCheck.v1';
  var UPDATE_LATEST_KEY = 'pikatown.update.latest.v1';
  var UPDATE_TTL = 6 * 60 * 60 * 1000;

  var TAG_META = [
    { name: '交易', bit: 1, cls: 'tag--trade' },
    { name: '互动', bit: 2, cls: 'tag--interact' },
    { name: '动画', bit: 4, cls: 'tag--anim' }
  ];
  var TAG_BITS = {};
  TAG_META.forEach(function (t) { TAG_BITS[t.name] = t.bit; });

  var SORT_LABEL = { default: '默认', random: '随机', name: '名称' };

  var FAV_KEY = 'pikatown.favorites.v1';
  var VIEW_KEY = 'pikatown.view.v1';

  var ICONS = {
    grid:
      '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"></rect>' +
      '<rect x="13.5" y="3.5" width="7" height="7" rx="1.5"></rect>' +
      '<rect x="3.5" y="13.5" width="7" height="7" rx="1.5"></rect>' +
      '<rect x="13.5" y="13.5" width="7" height="7" rx="1.5"></rect>',
    detail:
      '<rect x="3.5" y="4" width="17" height="6.5" rx="1.5"></rect>' +
      '<rect x="3.5" y="13.5" width="17" height="6.5" rx="1.5"></rect>'
  };

  var ROW = {
    grid: { h: 152, gap: 8 },
    detail: { h: 312, gap: 12 }
  };

  var DESKTOP_MQ = window.matchMedia('(min-width: 1000px)');

  var COLLATOR = new Intl.Collator('zh-Hans-CN', { numeric: true, sensitivity: 'base' });
  var CJK = /[\u4e00-\u9fff]/;
  var CJK2 = /^[\u4e00-\u9fff]{2}$/;

  /* ------------------------------ 工具函数 ------------------------------ */

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function escapeHTML(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function readStore(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch (err) {
      return fallback;
    }
  }

  function writeStore(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      /* 隐私模式静默降级 */
    }
  }

  function fmt(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function priceLabel(item) {
    var p = item.p || [];
    var parts = [];
    if (p[0]) parts.push(p[0] + ' 金币');
    if (p[1]) parts.push(p[1] + ' 金卡');
    return parts.join(' / ');
  }

  /* ------------------------------ DOM 引用 ------------------------------ */

  var els = {
    boot: $('#boot'),
    content: $('#content'),
    searchInput: $('#searchInput'),
    searchClear: $('#searchClear'),
    searchBtn: $('#searchBtn'),
    cats: $('#cats'),
    sortBtn: $('#sortBtn'),
    sortLabel: $('#sortLabel'),
    sortMenu: $('#sortMenu'),
    viewBtn: $('#viewBtn'),
    viewIcon: $('#viewIcon'),
    modeBadge: $('#modeBadge'),
    filterBtn: $('#filterBtn'),
    filterDot: $('#filterDot'),
    grid: $('#grid'),
    empty: $('#empty'),
    emptyReset: $('#emptyReset'),
    resultCount: $('#resultCount'),
    favMeta: $('#favMeta'),
    detailOverlay: $('#detailOverlay'),
    detailBody: $('#detailBody'),
    filterOverlay: $('#filterOverlay'),
    catFilters: $('#catFilters'),
    tagFilters: $('#tagFilters'),
    favOnlyToggle: $('#favOnlyToggle'),
    filterCount: $('#filterCount'),
    filterReset: $('#filterReset'),
    filterApply: $('#filterApply'),
    infoOverlay: $('#infoOverlay'),
    infoBtn: $('#infoBtn'),
    homeBtn: $('#homeBtn'),
    statTotal: $('#statTotal'),
    statCats: $('#statCats'),
    statFav: $('#statFav'),
    catBars: $('#catBars'),
    resetFromInfo: $('#resetFromInfo'),
    toast: $('#toast'),
    toolbar: $('#toolbar'),
    filtersRow: $('#filtersRow'),
    sortWrap: $('.sort-wrap'),
    sidebar: $('#sidebar'),
    sidebarCats: $('#sidebarCats'),
    sidebarTags: $('#sidebarTags'),
    sidebarFavToggle: $('#sidebarFavToggle'),
    sidebarTotal: $('#sidebarTotal'),
    sidebarFavCount: $('#sidebarFavCount'),
    sidebarReset: $('#sidebarReset'),
    fullscreenBtn: $('#fullscreenBtn'),
    fullscreenIcon: $('#fullscreenIcon'),
    updateDot: $('#updateDot'),
    appVersion: $('#appVersion'),
    updateStatus: $('#updateStatus'),
    checkUpdateBtn: $('#checkUpdateBtn'),
    repoLink: $('#repoLink'),
    liveLink: $('#liveLink'),
    updateOverlay: $('#updateOverlay'),
    updateTitle: $('#updateTitle'),
    updateSub: $('#updateSub'),
    releaseNotes: $('#releaseNotes'),
    downloadBtn: $('#downloadBtn'),
    updateRepoLink: $('#updateRepoLink')
  };

  /* ------------------------------ 状态 ------------------------------ */

  var BY_CODE = Object.create(null);
  var categoryCount = {};

  DATA.forEach(function (item, index) {
    item._i = index;
    item._name = String(item.n || '').toLowerCase();
    item._alias = String(item.a || '').toLowerCase();
    item._py = String(item.y || '').replace(/\s+/g, '').toLowerCase();
    item._ini = String(item.z || '').replace(/\s+/g, '').toLowerCase();
    item._score = 0;
    BY_CODE[item.c] = item;
    categoryCount[item.g] = (categoryCount[item.g] || 0) + 1;
  });

  CATEGORIES = CATEGORIES.filter(function (c) {
    return c && c.name && categoryCount[c.name];
  });

  var storedFavs = readStore(FAV_KEY, []);
  var storedView = readStore(VIEW_KEY, 'grid');
  var favorites = {};

  if (Array.isArray(storedFavs)) {
    storedFavs.forEach(function (code) {
      if (typeof code === 'string' && BY_CODE[code]) favorites[code] = true;
    });
  }

  var state = {
    query: '',
    category: '全部',
    tags: [],
    tagMask: 0,
    favOnly: false,
    sort: 'default',
    view: storedView === 'detail' ? 'detail' : 'grid',
    randomRank: null,
    favorites: favorites,
    items: [],
    version: 0
  };

  var INDEX = null;
  var lastWindowKey = '';
  var toastTimer = null;
  var searchTimer = null;
  var scrollTicking = false;
  var lastFocus = null;
  var updateLatest = null;
  var updateChecking = false;
  var updateStatusText = '尚未检查更新';

  /* ------------------------------ 初始化检查 ------------------------------ */

  if (!DATA.length) {
    if (els.boot) {
      var bootSub = els.boot.querySelector('.boot-sub');
      if (bootSub) bootSub.textContent = '数据加载失败，请检查 data.js 是否存在';
    }
    return;
  }

  /* ------------------------------ 搜索索引 ------------------------------ */

  function addIndex(map, key, idx) {
    var arr = map.get(key);
    if (!arr) {
      map.set(key, [idx]);
    } else if (arr[arr.length - 1] !== idx) {
      arr.push(idx);
    }
  }

  function buildIndex() {
    if (INDEX) return INDEX;
    var bigrams = new Map();
    var chars = new Map();

    for (var i = 0; i < DATA.length; i++) {
      var item = DATA[i];
      var text = (item.n + ' ' + (item.a || '') + ' ' + item.g).replace(/\s+/g, '');
      var prev = '';
      for (var x = 0; x < text.length; x++) {
        var ch = text.charAt(x);
        if (CJK.test(ch)) {
          addIndex(chars, ch, i);
          if (prev && CJK.test(prev)) addIndex(bigrams, prev + ch, i);
        }
        prev = ch;
      }
    }

    INDEX = { bigrams: bigrams, chars: chars };
    return INDEX;
  }

  function intersect(a, b) {
    var out = [];
    var i = 0;
    var j = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) {
        out.push(a[i]);
        i++;
        j++;
      } else if (a[i] < b[j]) {
        i++;
      } else {
        j++;
      }
    }
    return out;
  }

  function candidateSet(query) {
    var idx = INDEX || buildIndex();
    if (!CJK.test(query)) return null;

    if (query.length === 1) {
      return new Set(idx.chars.get(query) || []);
    }

    var lists = [];
    for (var i = 0; i < query.length - 1; i++) {
      var pair = query.substr(i, 2);
      if (!CJK2.test(pair)) continue;
      var arr = idx.bigrams.get(pair);
      if (!arr) return new Set();
      lists.push(arr);
    }

    if (!lists.length) return null;
    lists.sort(function (a, b) { return a.length - b.length; });

    var current = lists[0];
    for (var k = 1; k < lists.length && current.length; k++) {
      current = intersect(current, lists[k]);
    }
    return new Set(current);
  }

  function scoreItem(item, q) {
    var n = item._name;
    var a = item._alias;
    var py = item._py;
    var ini = item._ini;

    if (n === q || (a && a === q)) return 0;
    if (py === q || ini === q) return 0.5;
    if (n.indexOf(q) === 0 || (a && a.indexOf(q) === 0)) return 1;
    if (n.indexOf(q) >= 0) return 2;
    if (a && a.indexOf(q) >= 0) return 3;
    if (py.indexOf(q) === 0 || ini.indexOf(q) === 0) return 2;
    if (py.indexOf(q) >= 0 || ini.indexOf(q) >= 0) return 4;
    if (item.g.indexOf(q) >= 0) return 5;
    if (String(item.c).toLowerCase().indexOf(q) >= 0) return 6;
    return -1;
  }

  /* ------------------------------ 排序与筛选 ------------------------------ */

  function shuffleRank() {
    var ranks = Object.create(null);
    for (var i = 0; i < DATA.length; i++) {
      ranks[DATA[i].c] = Math.random();
    }
    state.randomRank = ranks;
  }

  function tieBreak(a, b) {
    if (state.sort === 'name') return COLLATOR.compare(a.n, b.n);
    if (state.sort === 'random' && state.randomRank) {
      return state.randomRank[a.c] - state.randomRank[b.c];
    }
    return a._i - b._i;
  }

  function sortList(list) {
    if (state.sort === 'name') {
      list.sort(function (a, b) { return COLLATOR.compare(a.n, b.n); });
    } else if (state.sort === 'random' && state.randomRank) {
      list.sort(function (a, b) { return state.randomRank[a.c] - state.randomRank[b.c]; });
    } else {
      list.sort(function (a, b) { return a._i - b._i; });
    }
  }

  function computeItems() {
    var tagMask = state.tagMask;
    var base = [];

    for (var i = 0; i < DATA.length; i++) {
      var item = DATA[i];
      if (state.category !== '全部' && item.g !== state.category) continue;
      if (state.favOnly && !state.favorites[item.c]) continue;
      if (tagMask && (item.t & tagMask) !== tagMask) continue;
      base.push(item);
    }

    var raw = state.query.trim();
    if (!raw) {
      sortList(base);
      return base;
    }

    var q = raw.toLowerCase().replace(/\s+/g, '');
    var candidates = candidateSet(q);
    var list = base;

    if (candidates) {
      list = base.filter(function (item) { return candidates.has(item._i); });
    }

    var scored = [];
    for (var j = 0; j < list.length; j++) {
      var score = scoreItem(list[j], q);
      if (score >= 0) {
        list[j]._score = score;
        scored.push(list[j]);
      }
    }

    scored.sort(function (a, b) {
      return a._score - b._score || tieBreak(a, b);
    });
    return scored;
  }

  /* ------------------------------ 渲染：分类 / 标签 ------------------------------ */

  function categoryList() {
    return [{ name: '全部', count: DATA.length }].concat(CATEGORIES);
  }

  function renderCategories() {
    els.cats.innerHTML = categoryList().map(function (cat) {
      var active = cat.name === state.category;
      return '<button class="cat' + (active ? ' active' : '') +
        '" type="button" data-category="' + escapeHTML(cat.name) + '"' +
        ' title="' + escapeHTML(cat.name + ' · ' + fmt(cat.count) + ' 件') + '"' +
        ' aria-pressed="' + active + '">' +
        escapeHTML(cat.name) + '</button>';
    }).join('');
  }

  function renderCatFilters() {
    els.catFilters.innerHTML = categoryList().map(function (cat) {
      var active = cat.name === state.category;
      return '<button class="chip' + (active ? ' active' : '') +
        '" type="button" data-category="' + escapeHTML(cat.name) + '"' +
        ' aria-pressed="' + active + '">' +
        escapeHTML(cat.name) + '<small>' + fmt(cat.count) + '</small></button>';
    }).join('');
  }

  function tagCounts() {
    var counts = {};
    TAGS.forEach(function (tag) { counts[tag] = 0; });
    DATA.forEach(function (item) {
      TAG_META.forEach(function (t) {
        if (item.t & t.bit) counts[t.name]++;
      });
    });
    return counts;
  }

  function renderTagFilters() {
    var counts = tagCounts();
    els.tagFilters.innerHTML = TAGS.map(function (tag) {
      var active = state.tags.indexOf(tag) !== -1;
      return '<button class="chip' + (active ? ' active' : '') +
        '" type="button" data-tag="' + escapeHTML(tag) + '"' +
        ' aria-pressed="' + active + '">' +
        escapeHTML(tag) + '<small>' + fmt(counts[tag] || 0) + '</small></button>';
    }).join('');
  }

  function renderSidebarCats() {
    els.sidebarCats.innerHTML = categoryList().map(function (cat) {
      var active = cat.name === state.category;
      return '<button class="side-cat' + (active ? ' active' : '') +
        '" type="button" data-category="' + escapeHTML(cat.name) + '"' +
        ' aria-pressed="' + active + '">' +
        '<span>' + escapeHTML(cat.name) + '</span>' +
        '<em>' + fmt(cat.count) + '</em></button>';
    }).join('');
  }

  function renderSidebarTags() {
    var counts = tagCounts();
    els.sidebarTags.innerHTML = TAGS.map(function (tag) {
      var active = state.tags.indexOf(tag) !== -1;
      return '<button class="chip' + (active ? ' active' : '') +
        '" type="button" data-tag="' + escapeHTML(tag) + '"' +
        ' aria-pressed="' + active + '">' +
        escapeHTML(tag) + '<small>' + fmt(counts[tag] || 0) + '</small></button>';
    }).join('');
  }

  function reflectCategoryUI() {
    Array.prototype.forEach.call(els.cats.querySelectorAll('.cat'), function (btn) {
      var active = btn.getAttribute('data-category') === state.category;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    Array.prototype.forEach.call(els.catFilters.querySelectorAll('.chip'), function (btn) {
      var active = btn.getAttribute('data-category') === state.category;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    Array.prototype.forEach.call(els.sidebarCats.querySelectorAll('.side-cat'), function (btn) {
      var active = btn.getAttribute('data-category') === state.category;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function reflectTagUI() {
    Array.prototype.forEach.call(els.tagFilters.querySelectorAll('.chip'), function (btn) {
      var active = state.tags.indexOf(btn.getAttribute('data-tag')) !== -1;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    Array.prototype.forEach.call(els.sidebarTags.querySelectorAll('.chip'), function (btn) {
      var active = state.tags.indexOf(btn.getAttribute('data-tag')) !== -1;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function syncFavSwitches() {
    els.favOnlyToggle.checked = state.favOnly;
    els.sidebarFavToggle.checked = state.favOnly;
  }

  function reflectSort() {
    els.sortLabel.textContent = SORT_LABEL[state.sort] || '默认';
    Array.prototype.forEach.call(els.sortMenu.querySelectorAll('.sort-item'), function (btn) {
      var active = btn.getAttribute('data-sort') === state.sort;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
  }

  function reflectViewMode() {
    var isDetail = state.view === 'detail';
    els.grid.classList.toggle('is-detail', isDetail);
    els.viewBtn.setAttribute('aria-pressed', String(isDetail));
    els.modeBadge.textContent = isDetail ? '2' : '4';
    els.viewIcon.innerHTML = isDetail ? ICONS.detail : ICONS.grid;
  }

  /* ------------------------------ 渲染：卡片与虚拟滚动 ------------------------------ */

  function tagsHTML(item) {
    var html = '';
    for (var i = 0; i < TAG_META.length; i++) {
      var t = TAG_META[i];
      if (item.t & t.bit) {
        html += '<span class="tag ' + t.cls + '">' + t.name + '</span>';
      }
    }
    return html;
  }

  function cardHTML(item) {
    var favBadge = state.favorites[item.c]
      ? '<span class="fav-badge" aria-hidden="true">♥</span>'
      : '';

    return '<article class="card" role="button" tabindex="0" data-id="' +
      escapeHTML(item.c) + '" aria-label="' + escapeHTML(item.n + '，' + item.g) + '">' +
      '<div class="thumb">' +
        '<img src="' + item.i + '" alt="' + escapeHTML(item.n) +
          '" loading="lazy" decoding="async" draggable="false"' +
          ' onerror="this.style.visibility=\'hidden\'">' +
        favBadge +
      '</div>' +
      '<div class="card-body">' +
        '<p class="name" title="' + escapeHTML(item.n) + '">' + escapeHTML(item.n) + '</p>' +
        '<div class="tags">' + tagsHTML(item) + '</div>' +
        '<p class="card-desc">' + escapeHTML(item.d) + '</p>' +
      '</div>' +
    '</article>';
  }

  function updateMeta() {
    els.resultCount.textContent = '共 ' + fmt(state.items.length) + ' 件家具';
    var favCount = Object.keys(state.favorites).length;
    els.favMeta.textContent = '已收藏 ' + fmt(favCount);
    els.filterCount.textContent = fmt(state.items.length);
    els.filterDot.hidden = !(state.tags.length > 0 || state.favOnly);
    els.empty.hidden = state.items.length > 0;
    if (els.sidebarTotal) {
      els.sidebarTotal.textContent = fmt(state.items.length);
      els.sidebarFavCount.textContent = fmt(favCount);
    }
  }

  function renderWindow() {
    var items = state.items;
    var view = state.view;
    var desktop = DESKTOP_MQ.matches;
    var gap = desktop
      ? (view === 'detail' ? 16 : 14)
      : (view === 'detail' ? 12 : 8);
    var gridWidth = els.grid.clientWidth || els.grid.offsetWidth || 0;
    var cols;
    var rowH;

    if (desktop) {
      var minW = view === 'detail' ? 250 : 160;
      var maxCols = view === 'detail' ? 5 : 10;
      cols = Math.floor((gridWidth + gap) / (minW + gap));
      cols = Math.max(2, Math.min(maxCols, cols));
      var cardW = (gridWidth - gap * (cols - 1)) / cols;
      rowH = Math.round(cardW + (view === 'detail' ? 116 : 58));
      els.grid.style.gridTemplateColumns = 'repeat(' + cols + ', minmax(0, 1fr))';
      els.grid.style.gap = gap + 'px';
    } else {
      cols = view === 'grid' ? 4 : 2;
      rowH = view === 'detail' ? 312 : 152;
      els.grid.style.gridTemplateColumns = 'repeat(' + cols + ', minmax(0, 1fr))';
      els.grid.style.gap = '';
    }

    var total = items.length;
    var totalRows = Math.ceil(total / cols);
    var stride = rowH + gap;

    var content = els.content;
    var scrollTop = content.scrollTop;
    var viewport = content.clientHeight;
    var gridTop = els.grid.offsetTop;

    var startRow = Math.max(0, Math.floor((scrollTop - gridTop) / stride) - 2);
    var endRow = Math.min(totalRows, startRow + Math.ceil(viewport / stride) + 5);

    if (total === 0) {
      startRow = 0;
      endRow = 0;
    }

    var start = startRow * cols;
    var end = Math.min(total, endRow * cols);
    var key = view + '|' + cols + '|' + rowH + '|' + start + '|' + end + '|' + state.version;

    if (key !== lastWindowKey) {
      els.grid.innerHTML = items.slice(start, end).map(cardHTML).join('');
      lastWindowKey = key;
    }

    els.grid.style.setProperty('--row-h', rowH + 'px');
    els.modeBadge.textContent = String(cols);
    els.grid.style.paddingTop = (startRow * stride) + 'px';
    els.grid.style.paddingBottom = ((totalRows - endRow) * stride) + 'px';
  }

  function applyFilters(resetScroll) {
    state.items = computeItems();
    state.version++;
    lastWindowKey = '';

    if (resetScroll) els.content.scrollTop = 0;

    updateMeta();
    renderWindow();
  }

  /* ------------------------------ 详情弹窗 ------------------------------ */

  function openDetail(code) {
    var item = BY_CODE[code];
    if (!item) return;

    var isFav = !!state.favorites[item.c];
    var tagHTML = tagsHTML(item);

    var facts = ['代码 ' + item.c, item.w + '×' + item.h];
    var price = priceLabel(item);
    if (price) facts.push('售价 ' + price);
    if (item.v) facts.push('互动 · ' + item.v);
    if (item.x) facts.push('旧版自定义');

    els.detailBody.innerHTML =
      '<div class="detail-media">' +
        '<div class="detail-hero"><img src="' + item.i + '" alt="' + escapeHTML(item.n) + '"></div>' +
      '</div>' +
      '<div class="detail-info">' +
      '<div class="detail-head">' +
        '<h2 class="detail-name" id="detailName">' + escapeHTML(item.n) + '</h2>' +
        '<span class="detail-cat">' + escapeHTML(item.g) + '</span>' +
      '</div>' +
      '<div class="detail-tags">' + tagHTML + '</div>' +
      '<div class="detail-facts">' +
        facts.map(function (f) { return '<span class="fact">' + escapeHTML(f) + '</span>'; }).join('') +
      '</div>' +
      '<div class="detail-block">' +
        '<h3>家具简介</h3>' +
        '<p>' + escapeHTML(item.d) + '</p>' +
      '</div>' +
      '<div class="detail-block detail-obtain">' +
        '<h3>获取途径</h3>' +
        '<p>' + escapeHTML(item.o) + '</p>' +
      '</div>' +
      '<button class="fav-btn' + (isFav ? ' is-on' : '') + '" type="button" data-fav="' +
        escapeHTML(item.c) + '" aria-pressed="' + isFav + '">' +
        '<span class="fav-icon" aria-hidden="true">' + (isFav ? '♥' : '♡') + '</span>' +
        '<span class="fav-text">' + (isFav ? '已收藏' : '收藏') + '</span>' +
      '</button>' +
      '</div>';

    openSheet(els.detailOverlay);
  }

  function paintFavButton(code) {
    var btn = els.detailBody.querySelector('[data-fav]');
    if (!btn || btn.getAttribute('data-fav') !== code) return;
    var on = !!state.favorites[code];
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', String(on));
    var icon = $('.fav-icon', btn);
    var text = $('.fav-text', btn);
    if (icon) icon.textContent = on ? '♥' : '♡';
    if (text) text.textContent = on ? '已收藏' : '收藏';
  }

  function toggleFavorite(code) {
    var item = BY_CODE[code];
    var nowOn = !state.favorites[code];
    if (nowOn) {
      state.favorites[code] = true;
    } else {
      delete state.favorites[code];
    }

    writeStore(FAV_KEY, Object.keys(state.favorites));
    paintFavButton(code);
    applyFilters(false);
    updateStats();
    toast(nowOn ? '已收藏 · ' + (item ? item.n : '') : '已取消收藏');
  }

  /* ------------------------------ 弹层 ------------------------------ */

  function openSheet(overlay) {
    lastFocus = document.activeElement;
    overlay.classList.add('open');
    overlay.setAttribute('aria-hidden', 'false');
    document.body.classList.add('no-scroll');
    var sheet = $('.sheet', overlay);
    if (sheet) sheet.scrollTop = 0;
    var closeBtn = $('.sheet-close', overlay);
    if (closeBtn) {
      window.setTimeout(function () {
        try { closeBtn.focus({ preventScroll: true }); } catch (err) { closeBtn.focus(); }
      }, 60);
    }
  }

  function closeSheet(overlay) {
    overlay.classList.remove('open');
    overlay.setAttribute('aria-hidden', 'true');
    if (!anySheetOpen()) document.body.classList.remove('no-scroll');
    if (lastFocus && typeof lastFocus.focus === 'function') {
      try { lastFocus.focus({ preventScroll: true }); } catch (err) { lastFocus.focus(); }
    }
    lastFocus = null;
  }

  function anySheetOpen() {
    return !!document.querySelector('.overlay.open');
  }

  function closeTopSheet() {
    var open = document.querySelector('.overlay.open');
    if (open) closeSheet(open);
  }

  /* ------------------------------ 轻提示 ------------------------------ */

  function toast(message) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.classList.add('show');
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      els.toast.classList.remove('show');
    }, 1600);
  }

  /* ------------------------------ 图鉴统计 ------------------------------ */

  function updateStats() {
    var favCount = Object.keys(state.favorites).length;
    els.statTotal.textContent = fmt(DATA.length);
    els.statCats.textContent = fmt(CATEGORIES.length);
    els.statFav.textContent = fmt(favCount);
    els.favMeta.textContent = '已收藏 ' + fmt(favCount);

    var max = 1;
    CATEGORIES.forEach(function (c) { if (c.count > max) max = c.count; });

    els.catBars.innerHTML = CATEGORIES.map(function (c) {
      var percent = Math.max(2, Math.round((c.count / max) * 100));
      return '<div class="bar-row">' +
        '<span>' + escapeHTML(c.name) + '</span>' +
        '<span class="bar-track"><span class="bar-fill" style="width:' + percent + '%"></span></span>' +
        '<span class="bar-count">' + fmt(c.count) + '</span>' +
      '</div>';
    }).join('');
  }

  /* ------------------------------ 动作 ------------------------------ */

  function setCategory(name) {
    if (state.category === name) return;
    state.category = name;
    reflectCategoryUI();
    applyFilters(true);

    var active = els.cats.querySelector('.cat.active');
    if (active) {
      var catsRect = els.cats.getBoundingClientRect();
      var activeRect = active.getBoundingClientRect();
      var target = activeRect.left - catsRect.left + els.cats.scrollLeft -
        els.cats.clientWidth / 2 + activeRect.width / 2;
      els.cats.scrollTo({ left: Math.max(0, target), behavior: 'smooth' });
    }
  }

  function setSort(mode) {
    var same = state.sort === mode;
    state.sort = mode;
    if (mode === 'random') shuffleRank();
    reflectSort();
    applyFilters(true);
    toast(mode === 'random' && same ? '已重新打乱顺序' : '排序：' + (SORT_LABEL[mode] || '默认'));
  }

  function toggleTag(tag) {
    var index = state.tags.indexOf(tag);
    if (index === -1) {
      state.tags.push(tag);
    } else {
      state.tags.splice(index, 1);
    }
    state.tagMask = 0;
    state.tags.forEach(function (t) { state.tagMask |= TAG_BITS[t] || 0; });
    reflectTagUI();
    applyFilters(true);
  }

  function toggleView() {
    state.view = state.view === 'grid' ? 'detail' : 'grid';
    writeStore(VIEW_KEY, state.view);
    reflectViewMode();
    applyFilters(true);
    toast(state.view === 'grid' ? '紧凑主图模式' : '详情模式');
  }

  function resetAll(silent) {
    state.query = '';
    state.category = '全部';
    state.tags = [];
    state.tagMask = 0;
    state.favOnly = false;
    state.sort = 'default';

    els.searchInput.value = '';
    els.searchClear.hidden = true;
    els.cats.scrollLeft = 0;
    syncFavSwitches();

    reflectCategoryUI();
    reflectTagUI();
    reflectSort();
    applyFilters(true);

    if (!silent) toast('已重置全部筛选');
  }

  function applySearch() {
    if (searchTimer) {
      window.clearTimeout(searchTimer);
      searchTimer = null;
    }
    state.query = els.searchInput.value;
    els.searchClear.hidden = els.searchInput.value.length === 0;
    applyFilters(true);
    toast(state.query.trim() ? '搜索「' + state.query.trim() + '」' : '已清空搜索');
    els.searchInput.blur();
  }

  function scheduleSearch() {
    state.query = els.searchInput.value;
    els.searchClear.hidden = els.searchInput.value.length === 0;
    if (searchTimer) window.clearTimeout(searchTimer);
    if (!state.query.trim()) {
      searchTimer = null;
      applyFilters(true);
      return;
    }
    searchTimer = window.setTimeout(function () {
      searchTimer = null;
      applyFilters(true);
    }, 120);
  }

  /* ------------------------------ 版本与更新 ------------------------------ */

  function parseVersion(value) {
    var raw = String(value || '').trim().replace(/^v/i, '');
    var m = raw.match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?$/);
    if (!m) return null;
    return {
      major: parseInt(m[1], 10) || 0,
      minor: parseInt(m[2] || '0', 10) || 0,
      patch: parseInt(m[3] || '0', 10) || 0,
      pre: m[4] || ''
    };
  }

  function compareVersions(a, b) {
    var pa = parseVersion(a);
    var pb = parseVersion(b);
    if (!pa && !pb) return 0;
    if (!pa) return -1;
    if (!pb) return 1;
    if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
    if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
    if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;
    if (!pa.pre && pb.pre) return 1;
    if (pa.pre && !pb.pre) return -1;
    if (pa.pre === pb.pre) return 0;
    return pa.pre > pb.pre ? 1 : -1;
  }

  function pagesUrl() {
    if (!REPO_CONFIGURED) return '';
    var parts = APP_REPO.split('/');
    return 'https://' + parts[0].toLowerCase() + '.github.io/' + parts[1] + '/';
  }

  function refreshUpdateUI() {
    if (els.appVersion) els.appVersion.textContent = 'v' + APP_VERSION;

    if (els.updateDot) els.updateDot.hidden = !updateLatest;

    if (els.repoLink) {
      if (REPO_CONFIGURED) {
        els.repoLink.href = 'https://github.com/' + APP_REPO;
        els.repoLink.hidden = false;
      } else {
        els.repoLink.hidden = true;
      }
    }

    if (els.liveLink) {
      if (REPO_CONFIGURED) {
        els.liveLink.href = pagesUrl();
        els.liveLink.hidden = false;
      } else {
        els.liveLink.hidden = true;
      }
    }

    if (els.updateStatus) {
      if (!REPO_CONFIGURED) {
        els.updateStatus.textContent = '未配置仓库（见 version.js）';
      } else if (updateChecking) {
        els.updateStatus.textContent = '正在检查…';
      } else if (updateLatest) {
        els.updateStatus.textContent = '发现新版本 v' + updateLatest.version;
      } else {
        els.updateStatus.textContent = updateStatusText;
      }
    }

    if (els.checkUpdateBtn) {
      els.checkUpdateBtn.disabled = updateChecking;
      els.checkUpdateBtn.textContent = updateChecking
        ? '检查中…'
        : (updateLatest ? '查看更新' : '检查更新');
    }
  }

  function loadCachedUpdate() {
    var cached = readStore(UPDATE_LATEST_KEY, null);
    if (cached && cached.repo === APP_REPO && cached.version &&
        compareVersions(cached.version, APP_VERSION) > 0) {
      updateLatest = cached;
      updateStatusText = '发现新版本 v' + cached.version;
    } else {
      updateLatest = null;
      if (cached) writeStore(UPDATE_LATEST_KEY, null);
    }
    refreshUpdateUI();
  }

  function githubLatest() {
    if (!REPO_CONFIGURED) return Promise.resolve({ status: 'unconfigured' });

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller
      ? window.setTimeout(function () { controller.abort(); }, 10000)
      : null;

    var options = {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store'
    };
    if (controller) options.signal = controller.signal;

    return fetch('https://api.github.com/repos/' + APP_REPO + '/releases/latest', options)
      .then(function (response) {
        if (timer) window.clearTimeout(timer);
        if (response.status === 404) return { status: 'norelease' };
        if (response.status === 403 || response.status === 429) return { status: 'rate' };
        if (!response.ok) return { status: 'error', message: 'HTTP ' + response.status };
        return response.json().then(function (data) {
          return { status: 'ok', data: data };
        });
      })
      .catch(function (error) {
        if (timer) window.clearTimeout(timer);
        return {
          status: 'error',
          message: error && error.name === 'AbortError' ? '请求超时' : '网络不可用'
        };
      });
  }

  function applyUpdateResult(result, silent) {
    writeStore(UPDATE_LAST_KEY, Date.now());

    if (result.status === 'ok') {
      var release = result.data || {};
      var tag = String(release.tag_name || '').trim();
      var remote = tag.replace(/^v/i, '');

      if (!remote || !parseVersion(remote)) {
        updateStatusText = 'Release 版本号无法识别';
        if (!silent) toast(updateStatusText);
      } else if (compareVersions(remote, APP_VERSION) > 0) {
        var assets = Array.isArray(release.assets) ? release.assets : [];
        var asset = assets.length ? assets[0] : null;
        updateLatest = {
          repo: APP_REPO,
          version: remote,
          tag: tag,
          htmlUrl: release.html_url || ('https://github.com/' + APP_REPO + '/releases'),
          downloadUrl: (asset && asset.browser_download_url) ||
            ('https://github.com/' + APP_REPO + '/archive/refs/heads/main.zip'),
          body: String(release.body || '').trim(),
          publishedAt: release.published_at || ''
        };
        writeStore(UPDATE_LATEST_KEY, updateLatest);
        updateStatusText = '发现新版本 v' + remote;
        if (!silent) openUpdateSheet('available');
      } else {
        updateLatest = null;
        writeStore(UPDATE_LATEST_KEY, null);
        updateStatusText = '已是最新版本';
        if (!silent) toast('已是最新版本 v' + APP_VERSION);
      }
    } else if (result.status === 'norelease') {
      updateLatest = null;
      writeStore(UPDATE_LATEST_KEY, null);
      updateStatusText = '仓库暂无 Release';
      if (!silent) openUpdateSheet('norelease');
    } else if (result.status === 'rate') {
      updateStatusText = 'GitHub 接口限流，稍后再试';
      if (!silent) toast(updateStatusText);
    } else if (result.status === 'unconfigured') {
      updateStatusText = '未配置仓库';
    } else {
      updateStatusText = '检查失败：' + (result.message || '网络不可用');
      if (!silent) toast(updateStatusText);
    }

    refreshUpdateUI();
  }

  function openUpdateSheet(kind) {
    if (!els.updateOverlay) return;

    var repoUrl = 'https://github.com/' + APP_REPO;

    if (kind === 'available' && updateLatest) {
      els.updateTitle.textContent = '发现新版本 v' + updateLatest.version;
      els.updateSub.textContent = '当前 v' + APP_VERSION + ' · 最新 ' +
        (updateLatest.tag || ('v' + updateLatest.version));
      els.releaseNotes.textContent = updateLatest.body ||
        '作者没有填写更新说明，可以直接下载最新版。';
      els.downloadBtn.textContent = '下载最新版';
      els.downloadBtn.href = updateLatest.downloadUrl;
      els.updateRepoLink.href = updateLatest.htmlUrl;
      els.updateRepoLink.textContent = '前往 GitHub Release';
    } else {
      els.updateTitle.textContent = '暂无可用 Release';
      els.updateSub.textContent = '仓库还没有发布正式版本';
      els.releaseNotes.textContent =
        '作者尚未通过 GitHub Release 发布版本。可以先前往仓库查看源码，或等待下一次发布。';
      els.downloadBtn.textContent = '前往仓库';
      els.downloadBtn.href = repoUrl;
      els.updateRepoLink.href = repoUrl;
      els.updateRepoLink.textContent = '前往 GitHub 仓库';
    }

    openSheet(els.updateOverlay);
  }

  function runUpdateCheck(silent) {
    if (!REPO_CONFIGURED) {
      updateStatusText = '未配置仓库';
      refreshUpdateUI();
      if (!silent) toast('请先在 version.js 填写 GitHub 仓库');
      return;
    }
    if (updateChecking) return;

    updateChecking = true;
    refreshUpdateUI();

    githubLatest().then(function (result) {
      updateChecking = false;
      applyUpdateResult(result, silent);
    });
  }

  function manualUpdateCheck() {
    if (!REPO_CONFIGURED) {
      updateStatusText = '未配置仓库（见 version.js）';
      refreshUpdateUI();
      toast('请先在 version.js 填写 GitHub 仓库');
      return;
    }
    if (updateChecking) return;

    if (updateLatest) {
      openUpdateSheet('available');
      return;
    }

    runUpdateCheck(false);
  }

  function maybeSilentUpdateCheck() {
    loadCachedUpdate();

    if (!REPO_CONFIGURED) {
      updateStatusText = '未配置仓库';
      refreshUpdateUI();
      return;
    }

    var last = Number(readStore(UPDATE_LAST_KEY, 0)) || 0;
    if (Date.now() - last < UPDATE_TTL) return;

    runUpdateCheck(true);
  }

  function initUpdateUI() {
    refreshUpdateUI();
    if (els.updateRepoLink && REPO_CONFIGURED) {
      els.updateRepoLink.href = 'https://github.com/' + APP_REPO;
    }
    loadCachedUpdate();
  }

  function syncLayout() {
    if (!els.sortWrap || !els.toolbar || !els.filtersRow) return;
    var desktop = DESKTOP_MQ.matches;

    if (desktop) {
      els.toolbar.appendChild(els.sortWrap);
      els.filterBtn.hidden = true;
    } else {
      els.filtersRow.appendChild(els.sortWrap);
      els.filterBtn.hidden = false;
    }

    els.sortMenu.classList.remove('open');
    els.sortBtn.setAttribute('aria-expanded', 'false');
    els.content.scrollTop = 0;
    lastWindowKey = '';
    if (state.version) renderWindow();
  }

  if (typeof DESKTOP_MQ.addEventListener === 'function') {
    DESKTOP_MQ.addEventListener('change', syncLayout);
  } else if (typeof DESKTOP_MQ.addListener === 'function') {
    DESKTOP_MQ.addListener(syncLayout);
  }

  /* ------------------------------ 事件绑定 ------------------------------ */

  // 分类胶囊
  els.cats.addEventListener('click', function (event) {
    var btn = event.target.closest('.cat');
    if (btn) setCategory(btn.getAttribute('data-category'));
  });

  // 搜索
  els.searchInput.addEventListener('input', scheduleSearch);

  els.searchInput.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      applySearch();
    }
  });

  els.searchClear.addEventListener('click', function () {
    els.searchInput.value = '';
    state.query = '';
    els.searchClear.hidden = true;
    if (searchTimer) {
      window.clearTimeout(searchTimer);
      searchTimer = null;
    }
    applyFilters(true);
    els.searchInput.focus();
  });

  els.searchBtn.addEventListener('click', applySearch);

  // 排序
  els.sortBtn.addEventListener('click', function (event) {
    event.stopPropagation();
    var open = els.sortMenu.classList.toggle('open');
    els.sortBtn.setAttribute('aria-expanded', String(open));
  });

  els.sortMenu.addEventListener('click', function (event) {
    var item = event.target.closest('.sort-item');
    if (!item) return;
    els.sortMenu.classList.remove('open');
    els.sortBtn.setAttribute('aria-expanded', 'false');
    setSort(item.getAttribute('data-sort'));
  });

  document.addEventListener('click', function (event) {
    if (!event.target.closest('.sort-wrap')) {
      els.sortMenu.classList.remove('open');
      els.sortBtn.setAttribute('aria-expanded', 'false');
    }
  });

  // 视图
  els.viewBtn.addEventListener('click', toggleView);

  // 筛选面板
  els.filterBtn.addEventListener('click', function () {
    renderCatFilters();
    renderTagFilters();
    openSheet(els.filterOverlay);
  });

  els.catFilters.addEventListener('click', function (event) {
    var btn = event.target.closest('.chip');
    if (btn) setCategory(btn.getAttribute('data-category'));
  });

  els.tagFilters.addEventListener('click', function (event) {
    var chip = event.target.closest('.chip');
    if (chip) toggleTag(chip.getAttribute('data-tag'));
  });

  els.favOnlyToggle.addEventListener('change', function () {
    state.favOnly = els.favOnlyToggle.checked;
    syncFavSwitches();
    els.filterDot.hidden = !(state.tags.length > 0 || state.favOnly);
    applyFilters(true);
  });

  els.sidebarCats.addEventListener('click', function (event) {
    var btn = event.target.closest('.side-cat');
    if (btn) setCategory(btn.getAttribute('data-category'));
  });

  els.sidebarTags.addEventListener('click', function (event) {
    var chip = event.target.closest('.chip');
    if (chip) toggleTag(chip.getAttribute('data-tag'));
  });

  els.sidebarFavToggle.addEventListener('change', function () {
    state.favOnly = els.sidebarFavToggle.checked;
    syncFavSwitches();
    els.filterDot.hidden = !(state.tags.length > 0 || state.favOnly);
    applyFilters(true);
  });

  els.sidebarReset.addEventListener('click', function () {
    resetAll();
  });

  els.filterReset.addEventListener('click', function () {
    state.category = '全部';
    state.tags = [];
    state.tagMask = 0;
    state.favOnly = false;
    els.cats.scrollLeft = 0;
    syncFavSwitches();
    reflectCategoryUI();
    reflectTagUI();
    applyFilters(true);
    toast('已清空筛选');
  });

  els.filterApply.addEventListener('click', function () {
    closeSheet(els.filterOverlay);
    toast('筛选出 ' + fmt(state.items.length) + ' 件家具');
  });

  // 图鉴档案
  els.infoBtn.addEventListener('click', function () {
    updateStats();
    refreshUpdateUI();
    openSheet(els.infoOverlay);
  });

  if (els.checkUpdateBtn) {
    els.checkUpdateBtn.addEventListener('click', manualUpdateCheck);
  }

  els.resetFromInfo.addEventListener('click', function () {
    closeSheet(els.infoOverlay);
    resetAll();
  });

  // 首页
  els.homeBtn.addEventListener('click', function () {
    resetAll();
  });

  els.emptyReset.addEventListener('click', function () {
    resetAll();
  });

  // 卡片
  els.grid.addEventListener('click', function (event) {
    var card = event.target.closest('.card');
    if (card) openDetail(card.getAttribute('data-id'));
  });

  els.grid.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
    var card = event.target.closest('.card');
    if (!card) return;
    event.preventDefault();
    openDetail(card.getAttribute('data-id'));
  });

  // 收藏
  els.detailBody.addEventListener('click', function (event) {
    var btn = event.target.closest('[data-fav]');
    if (btn) toggleFavorite(btn.getAttribute('data-fav'));
  });

  // 关闭弹层
  [els.detailOverlay, els.filterOverlay, els.infoOverlay, els.updateOverlay].forEach(function (overlay) {
    overlay.addEventListener('click', function (event) {
      if (event.target === overlay) closeSheet(overlay);
      var closer = event.target.closest('[data-close]');
      if (closer) closeSheet(overlay);
    });
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && anySheetOpen()) closeTopSheet();
  });

  // 虚拟滚动
  els.content.addEventListener('scroll', function () {
    if (scrollTicking) return;
    scrollTicking = true;
    window.requestAnimationFrame(function () {
      scrollTicking = false;
      renderWindow();
    });
  }, { passive: true });

  var resizeTimer = null;
  window.addEventListener('resize', function () {
    if (resizeTimer) window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(function () {
      lastWindowKey = '';
      renderWindow();
    }, 150);
  });

  /* ------------------------------ 全屏 ------------------------------ */

  var FS_EXPAND =
    '<path d="M8 3H3v5"></path><path d="M16 3h5v5"></path>' +
    '<path d="M8 21H3v-5"></path><path d="M16 21h5v-5"></path>';
  var FS_COMPRESS =
    '<path d="M3 9h6V3"></path><path d="M21 9h-6V3"></path>' +
    '<path d="M3 15h6v6"></path><path d="M21 15h-6v6"></path>';

  function fullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function updateFullscreenUI() {
    var on = !!fullscreenElement();
    if (!els.fullscreenBtn) return;
    els.fullscreenBtn.classList.toggle('is-on', on);
    els.fullscreenBtn.setAttribute('aria-label', on ? '退出全屏' : '进入全屏');
    els.fullscreenBtn.title = on ? '退出全屏' : '进入全屏';
    if (els.fullscreenIcon) els.fullscreenIcon.innerHTML = on ? FS_COMPRESS : FS_EXPAND;
  }

  function toggleFullscreen() {
    var root = document.documentElement;
    try {
      if (!fullscreenElement()) {
        var request = root.requestFullscreen || root.webkitRequestFullscreen;
        if (!request) {
          toast('当前浏览器不支持全屏');
          return;
        }
        var result = request.call(root);
        if (result && typeof result.catch === 'function') {
          result.catch(function () { toast('全屏被浏览器拦截'); });
        }
      } else {
        var exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (exit) exit.call(document);
      }
    } catch (err) {
      toast('当前浏览器不支持全屏');
    }
  }

  if (els.fullscreenBtn) {
    els.fullscreenBtn.addEventListener('click', toggleFullscreen);
    document.addEventListener('fullscreenchange', updateFullscreenUI);
    document.addEventListener('webkitfullscreenchange', updateFullscreenUI);
    updateFullscreenUI();
  }

  /* ------------------------------ 启动 ------------------------------ */

  renderCategories();
  renderCatFilters();
  renderTagFilters();
  renderSidebarCats();
  renderSidebarTags();
  syncFavSwitches();
  reflectSort();
  reflectViewMode();
  syncLayout();
  applyFilters(true);
  updateStats();
  initUpdateUI();
  window.setTimeout(maybeSilentUpdateCheck, 1800);

  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(function () { buildIndex(); }, { timeout: 1200 });
  } else {
    window.setTimeout(buildIndex, 400);
  }

  window.setTimeout(function () {
    if (!els.boot) return;
    els.boot.classList.add('is-hidden');
    window.setTimeout(function () {
      if (els.boot && els.boot.parentNode) els.boot.parentNode.removeChild(els.boot);
    }, 420);
  }, 80);

})();
