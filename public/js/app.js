// JRZEES Football Kits - Premium Client Application
document.addEventListener('DOMContentLoaded', () => {
  // Application State
  const PRICING = {
    fan: 75,
    wasFan: 150,
    player: 85,
    wasPlayer: 170,
    retro: 100,
    wasRetro: 200,
    namePrinting: 15,
    delivery: 20
  };

  // Clear stale cached jersey prices from older versions
  try {
    const cacheVer = '6.0.0';
    if (localStorage.getItem('jrzees_price_ver') !== cacheVer) {
      Object.keys(localStorage).forEach(k => {
        if (k.startsWith('jrzees_cache_')) localStorage.removeItem(k);
      });
      localStorage.setItem('jrzees_price_ver', cacheVer);
    }
  } catch (_) {}

  const rawCart = JSON.parse(localStorage.getItem('cart')) || [];
  const normalizedCart = rawCart.map(item => ({
    ...item,
    price: PRICING[item.version] || PRICING.fan
  }));
  if (rawCart.length) {
    try { localStorage.setItem('cart', JSON.stringify(normalizedCart)); } catch (_) {}
  }

  const state = {
    currentPage: 'home',
    teamId: null,
    jerseyId: null,
    cart: normalizedCart,
    teams: [],
    jerseys: [],
    allJerseys: null,
    historyStack: ['home'],
    token: localStorage.getItem('auth_token') || null,
    user: null,
    userOrders: [],
    country: localStorage.getItem('selected_country') || 'United Arab Emirates',
    sessionId: localStorage.getItem('session_id') || (function() { const id = crypto.randomUUID(); localStorage.setItem('session_id', id); return id; })(),
    activeCategory: 'all',
    activeSubcategory: 'all',
    activeTeamFilter: 'all',
    activeTeamsGroup: 'all',
    activeTeamSubcategory: 'all',
    pendingCheckout: false
  };

  function formatPrice(amountInDhs) {
    const num = Number(amountInDhs || 0);
    const formatted = Math.abs(num % 1) < 0.005 ? String(Math.round(num)) : num.toFixed(2);
    return `${formatted} DHS`;
  }

  function isRetroJersey(j) {
    if (!j) return false;
    if (j.type && j.type.toLowerCase() === 'retro') return true;
    if (j.name && j.name.toLowerCase().includes('retro')) return true;
    if (j.description && j.description.toLowerCase().includes('retro')) return true;
    if (j.season) {
      const match4 = String(j.season).match(/(\d{4})/);
      if (match4 && parseInt(match4[1], 10) < 2023) return true;
      const match2 = String(j.season).match(/^(\d{2})[-/]/);
      if (match2) {
        const y = parseInt(match2[1], 10);
        if (y > 28 || y < 23) return true;
      }
    }
    return false;
  }

  function getJerseyTeamCountry(j) {
    if (j && j.team_country) return j.team_country;
    if (j && state.teams && state.teams.length) {
      const found = state.teams.find(t => String(t.id) === String(j.team_id) || t.slug === j.team_slug);
      if (found) return found.country || '';
    }
    return '';
  }

  function isNationalTeam(entity) {
    if (!entity) return false;
    const name = (entity.team_name || entity.name || '').toLowerCase().trim();
    const country = (entity.team_country !== undefined ? entity.team_country : (entity.country || getJerseyTeamCountry(entity))).toLowerCase().trim();
    return Boolean(name && country && name === country);
  }

  function isClubTeam(entity) {
    if (!entity) return false;
    const name = (entity.team_name || entity.name || '').toLowerCase().trim();
    const country = (entity.team_country !== undefined ? entity.team_country : (entity.country || getJerseyTeamCountry(entity))).toLowerCase().trim();
    if (!country || country === 'international') return false;
    return name !== country;
  }

  function matchesPrimaryCategory(j, category) {
    const cat = (category || 'all').toLowerCase().trim();
    if (!cat || cat === 'all') return true;
    if (cat === 'retro') return isRetroJersey(j);
    if (cat === 'new' || cat === 'new drops' || cat === 'new-drops' || cat === 'new_drops') {
      if (isRetroJersey(j)) return false;
      const typeMatch = (j.type || '').toLowerCase() === 'new';
      const nameMatch = /new/i.test(j.name || '');
      const seasonMatch = /(2024|2025|2026|2027|24\/|25\/|26\/|27\/)/.test(j.season || '');
      return typeMatch || nameMatch || seasonMatch;
    }
    if (cat === 'clubs' || cat === 'club') return isClubTeam(j);
    if (cat === 'national' || cat === 'nations' || cat === 'national-teams') return isNationalTeam(j);
    return matchesSubcategory(j, cat);
  }

  function matchesSubcategory(j, subcat) {
    const sub = (subcat || 'all').toLowerCase().trim();
    if (!sub || sub === 'all') return true;
    if (sub === 'long-sleeve' || sub === 'long_sleeve') {
      return /long[\s-]*sleeve/i.test(j.name || '') || /long[\s-]*sleeve/i.test(j.description || '');
    }
    if (sub === 'training') {
      return (j.type || '').toLowerCase() === 'training' || /training/i.test(j.name || '') || /training/i.test(j.description || '');
    }
    if (sub === 'tracksuit') {
      return (j.type || '').toLowerCase() === 'tracksuit' || /tracksuit/i.test(j.name || '') || /tracksuit/i.test(j.description || '');
    }
    if (sub === 'retro') return isRetroJersey(j);
    return (j.type || '').toLowerCase() === sub;
  }

  // Renders the price block with slashed original price in Dirhams
  function renderPriceBlock(jersey) {
    const retro = isRetroJersey(jersey);
    const salePrice = retro ? PRICING.retro : PRICING.fan;
    const origPrice = retro ? PRICING.wasRetro : PRICING.wasFan;
    return `
      <div class="card-price-group">
        <span class="price">${formatPrice(salePrice)}</span>
        <span class="price-original">${formatPrice(origPrice)}</span>
      </div>
    `;
  }

  // Pricing constants matching backend config (Dirhams only)
  const FEES = {
    delivery: PRICING.delivery,
    namePrinting: PRICING.namePrinting
  };

  // Auth helpers
  function getAuthHeaders() {
    return {
      'x-session-id': state.sessionId,
      ...(state.token ? { 'Authorization': 'Bearer ' + state.token } : {})
    };
  }

  const isLocalHost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  const API_BASE = isLocalHost ? '' : 'https://jerzees-7awn.onrender.com';
  const IMG_PROXY = isLocalHost ? '/api/img-proxy' : 'https://img.jrzees.com';

  async function apiPost(url, data, useAuth = true) {
    const method = typeof useAuth === 'string' ? useAuth : 'POST';
    const auth = typeof useAuth === 'string' ? true : useAuth;
    const headers = { 'Content-Type': 'application/json', ...(auth ? getAuthHeaders() : {}) };
    const opts = { method, headers };
    if (method !== 'GET' && method !== 'DELETE') opts.body = JSON.stringify(data);
    try {
      const fullUrl = url.startsWith('/api/') ? API_BASE + url : url;
      const res = await fetch(fullUrl, opts);
      return res.json();
    } catch (e) {
      return { error: 'Network error - ' + e.message };
    }
  }

  async function apiGet(url, useAuth = true) {
    const headers = useAuth ? getAuthHeaders() : {};
    try {
      const fullUrl = url.startsWith('/api/') ? API_BASE + url : url;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      const res = await fetch(fullUrl, { headers, signal: controller.signal });
      clearTimeout(timer);
      return res.json();
    } catch (e) {
      return { error: 'Network error - ' + e.message };
    }
  }

  const apiFetch = apiGet;

  async function checkAuth() {
    if (!state.token) return;
    try {
      const data = await apiGet('/api/auth/me');
      if (data && data.user) {
        state.user = data.user;
        state.userOrders = data.orders || [];
        updateAuthUI();
        return;
      }
    } catch (_) {}
    state.token = null;
    localStorage.removeItem('auth_token');
    updateAuthUI();
  }

  function updateAuthUI() {
    const accountIcon = document.getElementById('nav-account');
    if (!accountIcon) return;
    if (state.user) {
      accountIcon.classList.add('logged-in');
      accountIcon.title = state.user.name;
    } else {
      accountIcon.classList.remove('logged-in');
      accountIcon.title = 'Account';
    }
    const adminLink = document.getElementById('nav-admin-link');
    if (adminLink) {
      adminLink.style.display = state.user && state.user.is_admin ? '' : 'none';
    }
  }

  // Auth Modal
  function openAuthModal(form = 'login') {
    document.getElementById('auth-login-form').style.display = form === 'login' ? 'block' : 'none';
    document.getElementById('auth-register-form').style.display = form === 'register' ? 'block' : 'none';
    document.getElementById('auth-modal').classList.add('active');
    document.getElementById('login-error').textContent = '';
    document.getElementById('register-error').textContent = '';
  }

  function closeAuthModal() {
    document.getElementById('auth-modal').classList.remove('active');
  }

  async function handleLogin(email, password) {
    if (!email.trim() || !password) {
      document.getElementById('login-error').textContent = 'Email and password are required';
      return false;
    }
    const data = await apiPost('/api/auth/login', { email, password }, false);
    if (data.error) { document.getElementById('login-error').textContent = data.error; return false; }
    state.token = data.token;
    state.user = data.user;
    localStorage.setItem('auth_token', data.token);
    closeAuthModal();
    updateAuthUI();
    syncCartToServer();
    return true;
  }

  async function handleRegister(name, email, password) {
    if (!name.trim() || !email.trim() || !password) {
      document.getElementById('register-error').textContent = 'All fields are required';
      return false;
    }
    const data = await apiPost('/api/auth/register', { name, email, password }, false);
    if (data.error) { document.getElementById('register-error').textContent = data.error; return false; }
    state.token = data.token;
    state.user = data.user;
    localStorage.setItem('auth_token', data.token);
    closeAuthModal();
    updateAuthUI();
    syncCartToServer();
    return true;
  }

  function handleLogout() {
    state.token = null;
    state.user = null;
    state.userOrders = [];
    localStorage.removeItem('auth_token');
    updateAuthUI();
    document.getElementById('user-dropdown').style.display = 'none';
  }

  async function syncCartToServer() {
    if (!state.token || !state.cart.length) return;
    try {
      await fetch(API_BASE + '/api/cart/clear', { method: 'POST', headers: getAuthHeaders() });
      const jerseysRes = await fetch(API_BASE + '/api/jerseys');
      const allJerseys = await jerseysRes.json();
      for (const item of state.cart) {
        const jersey = allJerseys.find(j => j.id == item.jersey_id);
        if (!jersey) continue;
        const variantRes = await fetch(API_BASE + `/api/variants?jersey_id=${item.jersey_id}&version=${item.version}&size=${item.size}`);
        const variants = await variantRes.json();
        if (variants.length) {
          await fetch(API_BASE + '/api/cart', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
            body: JSON.stringify({ variant_id: variants[0].id, name_text: item.name_text || '', quantity: item.quantity })
          });
        }
      }
    } catch (_) { /* silent sync */ }
  }

  // Search
  function openSearch() {
    document.getElementById('search-overlay').classList.add('active');
    document.getElementById('search-input').value = '';
    document.getElementById('search-results').innerHTML = '';
    setTimeout(() => document.getElementById('search-input').focus(), 100);
  }

  function closeSearch() {
    document.getElementById('search-overlay').classList.remove('active');
  }

  // SVGs and Styling for Jersey Placeholders based on team color signatures
  const teamStyles = {
    'manchester-united': { bg: '#da291c', accent: '#ffffff', secondary: '#000000', pattern: 'stripes-vertical-subtle' },
    'liverpool': { bg: '#c8102e', accent: '#f6eb61', secondary: '#ffffff', pattern: 'solid' },
    'arsenal': { bg: '#ef0107', accent: '#ffffff', secondary: '#063672', pattern: 'arsenal-sleeves' },
    'chelsea': { bg: '#034694', accent: '#ffffff', secondary: '#ee242c', pattern: 'solid' },
    'manchester-city': { bg: '#6cabdd', accent: '#ffffff', secondary: '#1c2c5b', pattern: 'solid' },
    'tottenham': { bg: '#ffffff', accent: '#132257', secondary: '#132257', pattern: 'solid' },
    'real-madrid': { bg: '#ffffff', accent: '#e5c158', secondary: '#00529f', pattern: 'solid' },
    'barcelona': { bg: '#004d98', accent: '#a50044', secondary: '#edbb00', pattern: 'stripes-vertical' },
    'atletico-madrid': { bg: '#cb3524', accent: '#ffffff', secondary: '#002d72', pattern: 'stripes-vertical' },
    'juventus': { bg: '#ffffff', accent: '#000000', secondary: '#e5c158', pattern: 'stripes-vertical' },
    'ac-milan': { bg: '#e30613', accent: '#000000', secondary: '#ffffff', pattern: 'stripes-vertical' },
    'inter-milan': { bg: '#001a9c', accent: '#000000', secondary: '#cfab2b', pattern: 'stripes-vertical' },
    'roma': { bg: '#8e1c31', accent: '#f1b827', secondary: '#ffffff', pattern: 'solid' },
    'napoli': { bg: '#12a0d9', accent: '#ffffff', secondary: '#0a3a60', pattern: 'solid' },
    'bayern-munich': { bg: '#dc052d', accent: '#ffffff', secondary: '#0066b2', pattern: 'solid' },
    'borussia-dortmund': { bg: '#fde100', accent: '#000000', secondary: '#000000', pattern: 'solid' },
    'psg': { bg: '#002c5f', accent: '#da291c', secondary: '#ffffff', pattern: 'psg-stripe' },
    'brazil': { bg: '#fedf00', accent: '#009b3a', secondary: '#002776', pattern: 'solid' },
    'argentina': { bg: '#75aadb', accent: '#ffffff', secondary: '#e5c158', pattern: 'stripes-vertical' },
    'germany': { bg: '#ffffff', accent: '#000000', secondary: '#d91c1c', pattern: 'germany-flag' },
    'netherlands': { bg: '#f36c21', accent: '#ffffff', secondary: '#212354', pattern: 'solid' },
    'france': { bg: '#072b83', accent: '#ffffff', secondary: '#e1001a', pattern: 'solid' },
    'italy': { bg: '#0064aa', accent: '#ffffff', secondary: '#008c45', pattern: 'solid' },
    'england': { bg: '#ffffff', accent: '#0f2042', secondary: '#da291c', pattern: 'solid' },
    'portugal': { bg: '#da291c', accent: '#046a38', secondary: '#fede00', pattern: 'solid' },
    'spain': { bg: '#c8102e', accent: '#fed100', secondary: '#002060', pattern: 'solid' },
    'croatia': { bg: '#ffffff', accent: '#ff0000', secondary: '#002060', pattern: 'checkers' },
    'nigeria': { bg: '#008751', accent: '#ffffff', secondary: '#008751', pattern: 'stripes-vertical' }
  };

  const defaultStyle = { bg: '#1e2330', accent: '#e5c158', secondary: '#ffffff', pattern: 'solid' };

  // Helper to generate elegant visual SVG representation of jerseys
  function getJerseySvg(teamSlug, sizeClass = 'jersey-placeholder-svg') {
    const style = teamStyles[teamSlug] || defaultStyle;
    
    let patternSvg = '';
    if (style.pattern === 'stripes-vertical') {
      patternSvg = `
        <rect x="25" y="10" width="8" height="80" fill="${style.accent}" />
        <rect x="41" y="10" width="8" height="80" fill="${style.accent}" />
        <rect x="57" y="10" width="8" height="80" fill="${style.accent}" />
        <rect x="73" y="10" width="8" height="80" fill="${style.accent}" />
      `;
    } else if (style.pattern === 'stripes-vertical-subtle') {
      patternSvg = `
        <rect x="28" y="10" width="5" height="80" fill="${style.secondary}" opacity="0.3"/>
        <rect x="44" y="10" width="5" height="80" fill="${style.secondary}" opacity="0.3"/>
        <rect x="60" y="10" width="5" height="80" fill="${style.secondary}" opacity="0.3"/>
      `;
    } else if (style.pattern === 'checkers') {
      patternSvg = `
        <rect x="20" y="10" width="12" height="12" fill="${style.accent}" />
        <rect x="44" y="10" width="12" height="12" fill="${style.accent}" />
        <rect x="68" y="10" width="12" height="12" fill="${style.accent}" />
        <rect x="32" y="22" width="12" height="12" fill="${style.accent}" />
        <rect x="56" y="22" width="12" height="12" fill="${style.accent}" />
        <rect x="20" y="34" width="12" height="12" fill="${style.accent}" />
        <rect x="44" y="34" width="12" height="12" fill="${style.accent}" />
        <rect x="68" y="34" width="12" height="12" fill="${style.accent}" />
        <rect x="32" y="46" width="12" height="12" fill="${style.accent}" />
        <rect x="56" y="46" width="12" height="12" fill="${style.accent}" />
      `;
    } else if (style.pattern === 'arsenal-sleeves') {
      patternSvg = `
        <!-- Styled in base SVG sleeves -->
      `;
    } else if (style.pattern === 'psg-stripe') {
      patternSvg = `
        <rect x="42" y="10" width="16" height="80" fill="${style.accent}" />
        <rect x="47" y="10" width="6" height="80" fill="${style.secondary}" />
      `;
    } else if (style.pattern === 'germany-flag') {
      patternSvg = `
        <rect x="20" y="30" width="60" height="6" fill="#000000" />
        <rect x="20" y="36" width="60" height="6" fill="#ff0000" />
        <rect x="20" y="42" width="60" height="6" fill="#ffcc00" />
      `;
    }

    const sleeveFill = style.pattern === 'arsenal-sleeves' ? '#ffffff' : style.bg;

    return `
      <svg class="${sizeClass} jersey-placeholder-jersey" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <clipPath id="jersey-clip">
            <path d="M 20 10 L 35 10 L 40 18 L 45 18 L 50 18 L 55 18 L 60 18 L 65 10 L 80 10 L 88 28 L 76 34 L 76 90 L 24 90 L 24 34 L 12 28 Z" />
          </clipPath>
        </defs>
        <!-- Sleeves & Shoulder structure -->
        <path d="M 20 10 L 12 28 L 24 34 Z" fill="${sleeveFill}" stroke="${style.secondary}" stroke-width="1" />
        <path d="M 80 10 L 88 28 L 76 34 Z" fill="${sleeveFill}" stroke="${style.secondary}" stroke-width="1" />
        
        <!-- Main body with clipping for custom patterns -->
        <g clip-path="url(#jersey-clip)">
          <rect x="10" y="0" width="80" height="100" fill="${style.bg}" />
          ${patternSvg}
          <!-- Collar trim -->
          <path d="M 38 10 C 44 22, 56 22, 62 10" fill="none" stroke="${style.accent}" stroke-width="3" />
        </g>
        
        <!-- Outer Outline -->
        <path d="M 20 10 L 35 10 L 40 18 L 45 18 L 50 18 L 55 18 L 60 18 L 65 10 L 80 10 L 88 28 L 76 34 L 76 90 L 24 90 L 24 34 L 12 28 Z" 
              fill="none" stroke="${style.accent}" stroke-width="1.5" />
      </svg>
    `;
  }

  // Route external image URLs through our server proxy to avoid hotlink blocks
  function proxyImg(url) {
    if (!url) return '';
    if (url.startsWith('/') || url.startsWith('data:')) return url;
    return (isLocalHost ? '/api/img-proxy?url=' : IMG_PROXY + '/?url=') + encodeURIComponent(url);
  }

  // Generate Image Wrapper — pre-renders both img + SVG fallback.
  function renderJerseyMedia(jersey, wrapperClass = 'jersey-card-image-wrapper', sizeClass = 'jersey-placeholder-svg') {
    const verifiedBadge = `
      <div class="card-verified-badge">
        <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="3.5"><polyline points="20 6 9 17 4 12"/></svg>
        <span>VERIFIED</span>
      </div>`;

    const svgFallback = `
      <div class="jersey-placeholder-container img-fallback">
        ${getJerseySvg(jersey.team_slug, sizeClass)}
      </div>`;

    if (!jersey.image_url) {
      return `<div class="${wrapperClass}">${verifiedBadge}${svgFallback}</div>`;
    }

    return `
      <div class="${wrapperClass}">
        ${verifiedBadge}
        <img
          src="${proxyImg(jersey.image_url)}"
          alt="${jersey.name}"
          loading="lazy"
          onerror="this.style.display='none';this.nextElementSibling.style.display='flex';"
        >
        <div class="jersey-placeholder-container img-fallback" style="display:none;">
          ${getJerseySvg(jersey.team_slug, sizeClass)}
        </div>
      </div>`;
  }

  function renderJerseyCardHtml(jersey) {
    const categoryTag = jersey.type ? jersey.type.toUpperCase() : 'NEW DROPS';
    return `
      <div class="jersey-card" data-id="${jersey.id}">
        ${renderJerseyMedia(jersey)}
        <div class="info">
          <span class="card-badge-category">${categoryTag}</span>
          <h4 class="card-title">${jersey.name}</h4>
          <div class="card-footer">
            ${renderPriceBlock(jersey)}
            <button class="card-action-btn" aria-label="View Details">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 01-8 0"/></svg>
            </button>
          </div>
        </div>
      </div>
    `;
  }


  // Navigation & Routing System
  const navLinks = document.querySelectorAll('[data-page]');
  navLinks.forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const page = link.getAttribute('data-page') || 'home';
      const filter = link.getAttribute('data-filter') || null;
      navigateTo(page, { filter });
    });
  });

  function navigateTo(page, params = {}) {
    state.currentPage = page;

    // Manage active state in headers
    document.querySelectorAll('nav a').forEach(a => {
      const linkPage = a.getAttribute('data-page');
      const linkFilter = a.getAttribute('data-filter');
      if (linkPage === page && (!params.filter || !linkFilter || linkFilter === params.filter)) {
        a.classList.add('active');
      } else {
        a.classList.remove('active');
      }
    });

    // Hide all pages
    document.querySelectorAll('main > div').forEach(div => {
      div.style.display = 'none';
    });

    // Show correct page
    const pageId = `page-${page}`;
    const pageEl = document.getElementById(pageId);
    if (pageEl) {
      pageEl.style.display = 'block';
      window.scrollTo(0, 0);
    }

    // Custom Page Loading Initializers
    if (page === 'home') {
      loadFeaturedJerseys();
    } else if (page === 'catalog') {
      const nextCat = params.filter !== undefined ? (params.filter || 'all') : (state.activeCategory || 'all');
      const nextSub = params.subcategory !== undefined ? (params.subcategory || 'all') : 'all';
      const nextTeam = params.teamFilter !== undefined ? (params.teamFilter || 'all') : 'all';
      loadCatalogJerseys(nextCat, params.search, nextSub, nextTeam);
    } else if (page === 'teams') {
      loadTeams();
    } else if (page === 'team') {
      state.teamId = params.teamId;
      loadTeamJerseys(params.teamId);
    } else if (page === 'detail') {
      state.jerseyId = params.jerseyId;
      loadJerseyDetail(params.jerseyId);
    } else if (page === 'cart') {
      renderCart();
    } else if (page === 'checkout') {
      renderCheckoutSummary();
    } else if (page === 'profile') {
      renderProfilePage();
    } else if (page === 'admin') {
      renderAdminPage();
    }

    updateCartCount();
  }

  const SUBCATEGORY_DEFS = [
    { key: 'all', label: 'ALL TYPES' },
    { key: 'home', label: 'HOME' },
    { key: 'away', label: 'AWAY' },
    { key: 'third', label: 'THIRD' },
    { key: 'training', label: 'TRAINING' },
    { key: 'long-sleeve', label: 'LONG SLEEVE' },
    { key: 'tracksuit', label: 'TRACKSUITS' },
    { key: 'special', label: 'SPECIAL' }
  ];

  async function ensureCatalogData() {
    if (!state.teams.length) {
      const teamsRes = await apiFetch('/api/teams');
      if (Array.isArray(teamsRes)) state.teams = teamsRes;
    }
    if (!Array.isArray(state.allJerseys) || !state.allJerseys.length) {
      const cachedAll = getCachedJerseys('catalog_full_v6');
      if (Array.isArray(cachedAll) && cachedAll.length) {
        state.allJerseys = cachedAll;
        apiFetch('/api/jerseys?category=all').then(fresh => {
          if (Array.isArray(fresh) && fresh.length) {
            state.allJerseys = fresh;
            cacheJerseys('catalog_full_v6', fresh);
            if (state.currentPage === 'catalog' && !state.searchTerm) {
              renderCatalogState();
            }
          }
        });
      } else {
        const fresh = await apiFetch('/api/jerseys?category=all');
        if (Array.isArray(fresh)) {
          state.allJerseys = fresh;
          if (fresh.length) cacheJerseys('catalog_full_v6', fresh);
        } else if (fresh && fresh.error) {
          return { error: fresh.error };
        }
      }
    }
    return { jerseys: state.allJerseys || [] };
  }

  function updateCatalogTitle(category, searchTerm) {
    const titleEl = document.getElementById('catalog-title');
    if (!titleEl) return;
    if (searchTerm) {
      titleEl.innerHTML = `Search: <span>${searchTerm}</span>`;
      return;
    }
    if (category === 'all') {
      titleEl.innerHTML = 'Archive <span class="fancy-italic">Collection</span>';
    } else if (category === 'retro') {
      titleEl.innerHTML = 'Historic <span class="fancy-italic">Retro Archive</span>';
    } else if (category === 'new' || category === 'new-drops' || category === 'new_drops') {
      titleEl.innerHTML = 'Season 26/27 <span class="fancy-italic">New Drops</span>';
    } else if (category === 'clubs') {
      titleEl.innerHTML = 'Club <span class="fancy-italic">Collections</span>';
    } else if (category === 'national') {
      titleEl.innerHTML = 'National <span class="fancy-italic">Team Kits</span>';
    } else {
      const catCapitalized = category.charAt(0).toUpperCase() + category.slice(1);
      titleEl.innerHTML = `${catCapitalized} <span class="fancy-italic">Editions</span>`;
    }
  }

  function renderCatalogState() {
    const container = document.getElementById('catalog-jerseys');
    const filterBar = document.getElementById('category-filter-bar');
    const subToolbar = document.getElementById('subcategory-toolbar');
    const subBar = document.getElementById('subcategory-filter-bar');
    const teamSelect = document.getElementById('catalog-team-filter');
    const countEl = document.getElementById('catalog-results-count');
    if (!container) return;

    const allJerseys = Array.isArray(state.allJerseys) ? state.allJerseys : [];
    const category = state.activeCategory || 'all';
    const teamFilter = state.activeTeamFilter || 'all';

    if (filterBar) filterBar.style.display = '';
    if (subToolbar) subToolbar.style.display = '';

    // Highlight active primary category button
    document.querySelectorAll('#category-filter-bar .cat-filter-btn').forEach(b => {
      const btnCat = b.getAttribute('data-category');
      b.classList.toggle('active', btnCat === category || (category === 'new-drops' && btnCat === 'new'));
    });

    // Pool matching primary category
    const primaryMatches = allJerseys.filter(j => matchesPrimaryCategory(j, category));

    // Populate team dropdown for active primary category
    if (teamSelect) {
      const teamCounts = new Map();
      primaryMatches.forEach(j => {
        const tid = String(j.team_id);
        if (!teamCounts.has(tid)) {
          teamCounts.set(tid, { id: tid, name: j.team_name || 'Team', count: 0 });
        }
        teamCounts.get(tid).count += 1;
      });
      const teamOptions = [...teamCounts.values()].sort((a, b) => a.name.localeCompare(b.name));
      if (teamFilter !== 'all' && !teamCounts.has(String(teamFilter))) {
        state.activeTeamFilter = 'all';
      }
      teamSelect.innerHTML = '<option value="all">All Clubs &amp; Nations (' + primaryMatches.length + ')</option>' +
        teamOptions.map(t => `<option value="${t.id}">${t.name} (${t.count})</option>`).join('');
      teamSelect.value = state.activeTeamFilter;
    }

    // Pool matching primary category + selected team
    const activeTeam = state.activeTeamFilter || 'all';
    const teamScoped = activeTeam === 'all'
      ? primaryMatches
      : primaryMatches.filter(j => String(j.team_id) === String(activeTeam));

    // Compute counts for each subcategory inside the active primary + team pool
    const subCounts = { all: teamScoped.length };
    SUBCATEGORY_DEFS.forEach(def => {
      if (def.key !== 'all') {
        subCounts[def.key] = teamScoped.filter(j => matchesSubcategory(j, def.key)).length;
      }
    });

    // Auto-reset subcategory if current one has 0 matches in the new scope
    if (state.activeSubcategory !== 'all' && !(subCounts[state.activeSubcategory] > 0)) {
      state.activeSubcategory = 'all';
    }

    // Render subcategory buttons (show only subcategories that have items in this scope)
    if (subBar) {
      const visibleSubs = SUBCATEGORY_DEFS.filter(def => def.key === 'all' || subCounts[def.key] > 0);
      subBar.innerHTML = visibleSubs.map(def => {
        const isActive = state.activeSubcategory === def.key;
        const cnt = subCounts[def.key] || 0;
        return `<button class="subcat-filter-btn ${isActive ? 'active' : ''}" data-subcategory="${def.key}">${def.label} <span class="subcat-count">(${cnt})</span></button>`;
      }).join('');

      subBar.querySelectorAll('.subcat-filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          state.activeSubcategory = btn.getAttribute('data-subcategory') || 'all';
          renderCatalogState();
        });
      });
    }

    const filtered = teamScoped.filter(j => matchesSubcategory(j, state.activeSubcategory));

    if (countEl) {
      countEl.textContent = `${filtered.length} ${filtered.length === 1 ? 'KIT' : 'KITS'}`;
    }

    updateCatalogTitle(category, null);

    if (filtered.length) {
      renderJerseyGrid(container, filtered);
    } else {
      container.innerHTML = `
        <div class="cart-empty">
          <p>No kits match these filters.</p>
          <button class="btn btn-outline-gold" id="reset-catalog-filters" style="margin-top:14px;">Reset Filters</button>
        </div>`;
      document.getElementById('reset-catalog-filters')?.addEventListener('click', () => {
        state.activeCategory = 'all';
        state.activeSubcategory = 'all';
        state.activeTeamFilter = 'all';
        renderCatalogState();
      });
    }
  }

  // Load Catalog Jerseys with Category & Sub-Category Filters
  async function loadCatalogJerseys(filter, searchTerm, subcategory, teamFilter) {
    const container = document.getElementById('catalog-jerseys');
    const filterBar = document.getElementById('category-filter-bar');
    const subToolbar = document.getElementById('subcategory-toolbar');
    if (!container) return;

    if (searchTerm) {
      state.searchTerm = searchTerm;
      if (filterBar) filterBar.style.display = 'none';
      if (subToolbar) subToolbar.style.display = 'none';
      updateCatalogTitle('all', searchTerm);

      const cacheKey = 'search_' + searchTerm;
      const cached = getCachedJerseys(cacheKey);
      if (cached && cached.length) {
        renderJerseyGrid(container, cached);
      } else {
        container.innerHTML = '<div class="cart-empty"><p>Searching kits...</p></div>';
      }

      let jerseys = await apiFetch(`/api/jerseys?search=${encodeURIComponent(searchTerm)}`);
      if (jerseys && jerseys.error) {
        if (!cached) container.innerHTML = '<div class="cart-empty"><p>Couldn\'t load jerseys right now. Please check your connection and try again.</p></div>';
        return;
      }
      if (!Array.isArray(jerseys)) jerseys = [];
      if (!jerseys.length) {
        container.innerHTML = `<div class="cart-empty"><p>No results found for "<strong>${searchTerm}</strong>". Try a different search.</p></div>`;
        return;
      }
      cacheJerseys(cacheKey, jerseys);
      renderJerseyGrid(container, jerseys);
      return;
    }

    state.searchTerm = null;

    // Normalize legacy primary filter values (e.g., home/away/third/training) into category + subcategory
    const rawCat = (filter || state.activeCategory || 'all').toLowerCase().trim();
    const legacySubs = ['home', 'away', 'third', 'training', 'tracksuit', 'special', 'long-sleeve'];
    if (legacySubs.includes(rawCat)) {
      state.activeCategory = 'all';
      state.activeSubcategory = rawCat;
    } else {
      state.activeCategory = rawCat === 'new-drops' || rawCat === 'new_drops' ? 'new' : rawCat;
      if (subcategory !== undefined) state.activeSubcategory = subcategory || 'all';
    }
    if (teamFilter !== undefined) state.activeTeamFilter = teamFilter || 'all';

    if (!state.allJerseys || !state.allJerseys.length) {
      container.innerHTML = '<div class="cart-empty"><p>Loading kits...</p></div>';
    }

    const res = await ensureCatalogData();
    if (res.error && (!state.allJerseys || !state.allJerseys.length)) {
      container.innerHTML = '<div class="cart-empty"><p>Couldn\'t load jerseys right now. Please check your connection and try again.</p></div>';
      return;
    }

    renderCatalogState();
  }

  // ─── Jersey Cache (instant load from localStorage) ──────────────────────────
  function cacheJerseys(key, data) {
    try { localStorage.setItem('jrzees_cache_' + key, JSON.stringify(data)); } catch(e) {}
  }
  function getCachedJerseys(key) {
    try { return JSON.parse(localStorage.getItem('jrzees_cache_' + key)) || null; } catch(e) { return null; }
  }
  function renderJerseyGrid(container, jerseys) {
    container.innerHTML = jerseys.map(jersey => renderJerseyCardHtml(jersey)).join('');
    container.querySelectorAll('.jersey-card').forEach(card => {
      card.addEventListener('click', () => {
        navigateTo('detail', { jerseyId: card.getAttribute('data-id') });
      });
    });
  }

  async function loadFeaturedJerseys(category = 'all') {
    const container = document.getElementById('featured-jerseys');
    if (!container) return;

    const cacheKey = 'featured_v6_' + category;
    const cached = getCachedJerseys(cacheKey);

    if (cached && cached.length) {
      renderJerseyGrid(container, cached);
    } else {
      container.innerHTML = '<div class="cart-empty"><p>Loading exclusive products...</p></div>';
    }

    let url = '/api/jerseys?featured=1';
    if (category === 'new') url = '/api/jerseys?category=new&sort=new&limit=8';
    else if (category === 'retro') url = '/api/jerseys?category=retro&limit=8';

    const data = await apiFetch(url);
    if (data && data.error) {
      if (!cached) container.innerHTML = '<div class="cart-empty"><p>Couldn\'t load products right now. Please try again.</p></div>';
      return;
    }
    let jerseys = Array.isArray(data) ? data : [];
    if (category === 'new') {
      jerseys = jerseys.filter(j => matchesPrimaryCategory(j, 'new')).slice(0, 8);
    } else if (category === 'retro') {
      jerseys = jerseys.filter(j => isRetroJersey(j)).slice(0, 8);
    }
    if (!jerseys.length && !cached) {
      container.innerHTML = '<div class="cart-empty"><p>No products found.</p></div>';
      return;
    }
    if (jerseys.length) {
      cacheJerseys(cacheKey, jerseys);
      renderJerseyGrid(container, jerseys);
    }
  }

  function renderTeamsList() {
    const container = document.getElementById('teams-list');
    if (!container) return;
    const group = state.activeTeamsGroup || 'all';
    document.querySelectorAll('#teams-filter-bar .cat-filter-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-team-group') === group);
    });

    const filteredTeams = (state.teams || []).filter(team => {
      if (group === 'clubs') return isClubTeam(team);
      if (group === 'national') return isNationalTeam(team);
      return true;
    });

    if (!filteredTeams.length) {
      container.innerHTML = '<div class="cart-empty"><p>No teams found in this category.</p></div>';
      return;
    }

    container.innerHTML = filteredTeams.map(team => `
      <div class="team-card" data-id="${team.id}">
        <div class="team-crest-wrapper">
          <div class="team-crest-img">${team.name.substring(0, 3).toUpperCase()}</div>
        </div>
        <h3>${team.name}</h3>
        <p>${team.country || 'Elite Football'}${team.jersey_count ? ' • ' + team.jersey_count + ' Kits' : ''}</p>
      </div>
    `).join('');

    container.querySelectorAll('.team-card').forEach(card => {
      card.addEventListener('click', () => {
        const id = card.getAttribute('data-id');
        navigateTo('team', { teamId: id });
      });
    });
  }

  // Load All Teams List
  async function loadTeams() {
    const container = document.getElementById('teams-list');
    if (!container) return;
    if (!state.teams.length) {
      container.innerHTML = '<div class="cart-empty"><p>Loading teams...</p></div>';
    }

    const data = await apiFetch('/api/teams');
    if (data && data.error) {
      if (!state.teams.length) container.innerHTML = '<div class="cart-empty"><p>Couldn\'t load clubs right now.</p></div>';
      return;
    }
    state.teams = Array.isArray(data) ? data : [];
    renderTeamsList();
  }

  // Load Jerseys Filtered by Team (with functional sub-category pills)
  async function loadTeamJerseys(teamId) {
    const container = document.getElementById('team-jerseys');
    const headerTitle = document.getElementById('team-name');
    const subBar = document.getElementById('team-subcategory-bar');
    if (!container) return;
    container.innerHTML = '<div class="cart-empty"><p>Loading team collection...</p></div>';
    if (subBar) subBar.innerHTML = '';

    const data = await apiFetch(`/api/jerseys?team_id=${teamId}`);
    if (data && data.error) {
      container.innerHTML = '<div class="cart-empty"><p>Couldn\'t load team jerseys right now.</p></div>';
      return;
    }
    const teamJerseys = Array.isArray(data) ? data : [];

    if (!teamJerseys.length) {
      headerTitle.textContent = 'Collection';
      container.innerHTML = '<div class="cart-empty"><p>No jerseys available for this team yet.</p></div>';
      return;
    }

    headerTitle.innerHTML = `${teamJerseys[0].team_name} <span class="fancy-italic">Collection</span>`;
    state.activeTeamSubcategory = 'all';

    const teamSubDefs = [
      { key: 'all', label: 'ALL KITS' },
      { key: 'home', label: 'HOME' },
      { key: 'away', label: 'AWAY' },
      { key: 'third', label: 'THIRD' },
      { key: 'retro', label: 'RETRO' },
      { key: 'training', label: 'TRAINING' },
      { key: 'long-sleeve', label: 'LONG SLEEVE' },
      { key: 'tracksuit', label: 'TRACKSUITS' }
    ];

    function renderTeamFiltered() {
      const sub = state.activeTeamSubcategory || 'all';
      if (subBar) {
        const available = teamSubDefs.filter(d => d.key === 'all' || teamJerseys.some(j => matchesSubcategory(j, d.key)));
        subBar.innerHTML = available.map(d => {
          const cnt = d.key === 'all' ? teamJerseys.length : teamJerseys.filter(j => matchesSubcategory(j, d.key)).length;
          return `<button class="subcat-filter-btn ${sub === d.key ? 'active' : ''}" data-subcategory="${d.key}">${d.label} <span class="subcat-count">(${cnt})</span></button>`;
        }).join('');
        subBar.querySelectorAll('.subcat-filter-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            state.activeTeamSubcategory = btn.getAttribute('data-subcategory') || 'all';
            renderTeamFiltered();
          });
        });
      }
      const list = teamJerseys.filter(j => matchesSubcategory(j, sub));
      renderJerseyGrid(container, list);
    }

    renderTeamFiltered();
  }

  // Load Single Jersey Detail Panel
  async function loadJerseyDetail(jerseyId) {
    const container = document.getElementById('jersey-detail');
    container.innerHTML = '<div class="cart-empty"><p>Loading details...</p></div>';

    const jersey = await apiFetch(`/api/jerseys/${jerseyId}`);
    if (!jersey || typeof jersey !== 'object' || Array.isArray(jersey) || jersey.error) {
      container.innerHTML = '<div class="cart-empty"><p>Jersey not found.</p></div>';
      return;
    }

    const isRetro = isRetroJersey(jersey);
    let selectedVersion = isRetro ? 'retro' : 'fan';
    let selectedSize = 'M';
    let printNameText = '';

    const priceTiers = {
      fan: PRICING.fan,
      player: PRICING.player,
      retro: PRICING.retro
    };
    const wasTiers = {
      fan: PRICING.wasFan,
      player: PRICING.wasPlayer,
      retro: PRICING.wasRetro
    };

    function getCombinedPrice() {
      const base = priceTiers[selectedVersion];
      const printing = printNameText.trim().length > 0 ? FEES.namePrinting : 0;
      return base + printing;
    }

    function renderDetailContent() {
      let allImages = [];
      if (jersey.images && jersey.images.length) {
        allImages = jersey.images.map(img => img.image_url).filter(Boolean);
      }
      if (!allImages.length && jersey.image_url) {
        allImages = [jersey.image_url];
      }
      const hasMultipleImages = allImages.length > 1;

      const isPlaceholder = !allImages.length;
      const svgFallback = `<div class="jersey-placeholder-container img-fallback" style="width:100%;height:100%;${isPlaceholder ? '' : 'display:none;'}">${getJerseySvg(jersey.team_slug, 'jersey-placeholder-svg')}</div>`;

      const carouselImgs = allImages.map((url, i) =>
        `<div class="detail-carousel-slide"><img class="carousel-img" src="${proxyImg(url)}" alt="${jersey.name} - View ${i + 1}" loading="eager" /></div>`
      ).join('');

      const carouselDots = allImages.map((_, i) =>
        `<button class="detail-carousel-dot ${i === 0 ? 'active' : ''}" data-index="${i}" aria-label="View image ${i + 1}"></button>`
      ).join('');

      const carouselNav = hasMultipleImages ? `
        <button class="detail-carousel-nav detail-carousel-prev" aria-label="Previous image">
          <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <button class="detail-carousel-nav detail-carousel-next" aria-label="Next image">
          <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><polyline points="9 6 15 12 9 18"/></svg>
        </button>
        <div class="detail-carousel-counter"><span id="carousel-current">1</span> / ${allImages.length}</div>
      ` : '';

      container.innerHTML = `
        <div class="detail-carousel-column">
          <div class="detail-carousel" id="detail-carousel">
            <div class="detail-carousel-track" id="detail-carousel-track">
              ${carouselImgs}${svgFallback}
            </div>
            ${carouselNav}
            <div class="zoom-overlay" id="detail-zoom-trigger" style="position:absolute;bottom:16px;right:16px;z-index:10;">
              <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M15 15l6 6m-11-4a7 7 0 110-14 7 7 0 010 14z"></path></svg>
              Click to Expand
            </div>
          </div>
          ${hasMultipleImages ? `<div class="detail-carousel-dots" id="detail-carousel-dots">${carouselDots}</div>` : ''}
        </div>
        <div class="detail-info">
          <h2>${jersey.name}</h2>
          <span class="team-label">${jersey.team_name}</span>
          
          <div class="version-selector">
            <h4 class="selector-title">Select Fit Version</h4>
            <div class="version-options">
              ${isRetro ? `
              <div class="version-option active" data-version="retro">
                <h5>Retro Fit</h5>
                <span>${formatPrice(priceTiers.retro)} <span class="version-was">${formatPrice(wasTiers.retro)}</span></span>
              </div>
              ` : `
              <div class="version-option ${selectedVersion === 'fan' ? 'active' : ''}" data-version="fan">
                <h5>Fan Fit</h5>
                <span>${formatPrice(priceTiers.fan)} <span class="version-was">${formatPrice(wasTiers.fan)}</span></span>
              </div>
              <div class="version-option ${selectedVersion === 'player' ? 'active' : ''}" data-version="player">
                <h5>Player Fit</h5>
                <span>${formatPrice(priceTiers.player)} <span class="version-was">${formatPrice(wasTiers.player)}</span></span>
              </div>
              `}
            </div>
          </div>

          <div class="size-selector">
            <h4 class="selector-title">Select Sizing</h4>
            <div class="size-options">
              ${['S', 'M', 'L', 'XL', '2XL'].map(s => `
                <div class="size-option ${selectedSize === s ? 'active' : ''}" data-size="${s}">${s}</div>
              `).join('')}
            </div>
          </div>

          ${!jersey.has_name_behind ? `
          <div class="name-printing">
            <div class="name-printing-header">
              <h4 class="selector-title" style="margin-bottom:0;">Custom Name Printing (At Back)</h4>
              <span class="name-printing-price">+${formatPrice(FEES.namePrinting)}</span>
            </div>
            <input type="text" id="name-print-input" placeholder="e.g. CR7, MESSI, RONALDINHO" maxlength="15" value="${printNameText}">
            <p class="fee-note">Add custom name & number on back of jersey. Real-time price updates.</p>
          </div>
          ` : `
          <div class="name-printing" style="background: rgba(30, 40, 60, 0.4); border-color: rgba(229, 193, 88, 0.3);">
            <div class="name-printing-header">
              <h4 class="selector-title" style="margin-bottom:0; color: var(--accent-gold, #e5c158);">Player Name Edition (Back)</h4>
              <span class="badge" style="background: #e5c158; color: #000; font-weight:700; padding: 3px 8px; border-radius: 4px; font-size:11px;">Included on Back</span>
            </div>
            <p class="fee-note" style="margin-top:6px;">This kit comes pre-printed with the official player name & number on the back.</p>
          </div>
          `}

          <div class="detail-price-box">
            <div style="display:flex; align-items:baseline; gap:10px; flex-wrap:wrap;">
              <span class="label">Jersey Price:</span>
              <span class="detail-price" id="detail-total-price">${formatPrice(getCombinedPrice())}</span>
              <span class="detail-price-was" id="detail-was-price">${formatPrice(wasTiers[selectedVersion])}</span>
            </div>
          </div>

          <button class="btn btn-primary btn-block" id="add-to-cart-btn">Add to Cart Bag</button>
        </div>
      `;

      // ─── Carousel Logic ───
      if (hasMultipleImages) {
        let currentSlide = 0;
        const track = document.getElementById('detail-carousel-track');
        const dots = document.querySelectorAll('.detail-carousel-dot');
        const counter = document.getElementById('carousel-current');
        const prevBtn = document.querySelector('.detail-carousel-prev');
        const nextBtn = document.querySelector('.detail-carousel-next');

        function goToSlide(index) {
          if (index < 0) index = allImages.length - 1;
          if (index >= allImages.length) index = 0;
          currentSlide = index;
          track.style.transform = 'translateX(-' + (currentSlide * 100) + '%)';
          dots.forEach(function(d, i) { d.classList.toggle('active', i === currentSlide); });
          if (counter) counter.textContent = currentSlide + 1;
        }

        dots.forEach(function(dot) {
          dot.addEventListener('click', function() {
            goToSlide(parseInt(dot.dataset.index));
          });
        });
        if (prevBtn) prevBtn.addEventListener('click', function() { goToSlide(currentSlide - 1); });
        if (nextBtn) nextBtn.addEventListener('click', function() { goToSlide(currentSlide + 1); });

        // Touch/swipe support
        var touchStartX = 0;
        var touchDeltaX = 0;
        var carousel = document.getElementById('detail-carousel');
        carousel.addEventListener('touchstart', function(e) {
          touchStartX = e.touches[0].clientX;
          touchDeltaX = 0;
          track.classList.add('dragging');
        }, { passive: true });
        carousel.addEventListener('touchmove', function(e) {
          touchDeltaX = e.touches[0].clientX - touchStartX;
          track.style.transform = 'translateX(calc(-' + (currentSlide * 100) + '% + ' + touchDeltaX + 'px))';
        }, { passive: true });
        carousel.addEventListener('touchend', function() {
          track.classList.remove('dragging');
          if (Math.abs(touchDeltaX) > 50) {
            goToSlide(touchDeltaX > 0 ? currentSlide - 1 : currentSlide + 1);
          } else {
            goToSlide(currentSlide);
          }
        });

        // Store reference for zoom modal
        window._detailCarouselImages = allImages;
        window._detailCarouselGetCurrentIndex = function() { return currentSlide; };
      } else {
        window._detailCarouselImages = allImages;
        window._detailCarouselGetCurrentIndex = function() { return 0; };
      }

      // Set zoom event listener
      document.getElementById('detail-zoom-trigger').addEventListener('click', function() {
        openZoomModal(jersey);
      });

      // Version toggle listeners
      container.querySelectorAll('.version-option').forEach(opt => {
        opt.addEventListener('click', () => {
          selectedVersion = opt.getAttribute('data-version');
          container.querySelectorAll('.version-option').forEach(o => o.classList.remove('active'));
          opt.classList.add('active');
          updatePriceDisplay();
        });
      });

      // Size toggle listeners
      container.querySelectorAll('.size-option').forEach(opt => {
        opt.addEventListener('click', () => {
          selectedSize = opt.getAttribute('data-size');
          container.querySelectorAll('.size-option').forEach(o => o.classList.remove('active'));
          opt.classList.add('active');
        });
      });

      // Live Name printing text listener
      const nameInput = document.getElementById('name-print-input');
      if (nameInput) {
        nameInput.addEventListener('input', (e) => {
          printNameText = e.target.value.toUpperCase();
          updatePriceDisplay();
        });
      }

      // Add to Cart Bag action listener
      document.getElementById('add-to-cart-btn').addEventListener('click', () => {
        addToCart(jersey, selectedVersion, selectedSize, printNameText, priceTiers[selectedVersion]);
      });
    }

    function updatePriceDisplay() {
      const priceText = document.getElementById('detail-total-price');
      if (priceText) {
        priceText.textContent = formatPrice(getCombinedPrice());
      }
      const wasText = document.getElementById('detail-was-price');
      if (wasText) {
        wasText.textContent = formatPrice(wasTiers[selectedVersion]);
      }
    }

    renderDetailContent();
  }

  // Zoom Modal Handler
  function openZoomModal(jersey) {
    var modal = document.getElementById('image-modal');
    var allImages = window._detailCarouselImages || (jersey.images && jersey.images.length ? jersey.images.map(function(i){ return i.image_url; }).filter(Boolean) : []) || (jersey.image_url ? [jersey.image_url] : []);
    var startIdx = window._detailCarouselGetCurrentIndex ? window._detailCarouselGetCurrentIndex() : 0;
    var modalIdx = startIdx;

    function renderModalImage() {
      var url = allImages[modalIdx];
      var isPlaceholder = !url;
      var modalSvg = '<div style="width:75%;height:75%;display:flex;align-items:center;justify-content:center;' + (isPlaceholder ? '' : 'display:none;') + '">' + getJerseySvg(jersey.team_slug, 'jersey-placeholder-svg') + '</div>';
      var modalImgHtml = isPlaceholder ? '' : '<img id="modal-image" src="' + proxyImg(url) + '" alt="' + jersey.name + '" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\';">';
      var navHtml = allImages.length > 1 ?
        '<button class="modal-nav-prev" style="position:absolute;left:16px;top:50%;transform:translateY(-50%);background:rgba(0,0,0,0.5);border:1px solid rgba(255,255,255,0.15);color:#fff;width:44px;height:44px;border-radius:50%;cursor:pointer;display:flex;align-items:center;justify-content:center;z-index:10;backdrop-filter:blur(8px);font-size:1.2rem;">&#8249;</button>' +
        '<button class="modal-nav-next" style="position:absolute;right:16px;top:50%;transform:translateY(-50%);background:rgba(0,0,0,0.5);border:1px solid rgba(255,255,255,0.15);color:#fff;width:44px;height:44px;border-radius:50%;cursor:pointer;display:flex;align-items:center;justify-content:center;z-index:10;backdrop-filter:blur(8px);font-size:1.2rem;">&#8250;</button>' +
        '<div style="position:absolute;bottom:16px;left:50%;transform:translateX(-50%);font-family:var(--font-display);font-size:0.7rem;font-weight:700;letter-spacing:1px;color:var(--gray);background:rgba(0,0,0,0.6);padding:4px 12px;border-radius:999px;backdrop-filter:blur(8px);">' + (modalIdx + 1) + ' / ' + allImages.length + '</div>' : '';

      modal.innerHTML = '<span class="modal-close" id="modal-close-btn">&times;</span>' + modalImgHtml + modalSvg + navHtml;

      var closeBtn = document.getElementById('modal-close-btn');
      if (closeBtn) closeBtn.addEventListener('click', function() { modal.classList.remove('active'); });

      if (allImages.length > 1) {
        var prev = modal.querySelector('.modal-nav-prev');
        var next = modal.querySelector('.modal-nav-next');
        if (prev) prev.addEventListener('click', function(e) { e.stopPropagation(); modalIdx = (modalIdx - 1 + allImages.length) % allImages.length; renderModalImage(); });
        if (next) next.addEventListener('click', function(e) { e.stopPropagation(); modalIdx = (modalIdx + 1) % allImages.length; renderModalImage(); });
      }
    }

    modal.classList.add('active');
    renderModalImage();
    modal.addEventListener('click', function() { modal.classList.remove('active'); });
  }

  // Cart operations
  function addToCart(jersey, version, size, nameText, basePrice) {
    const existingIndex = state.cart.findIndex(item => 
      item.jersey_id === jersey.id && 
      item.version === version && 
      item.size === size && 
      item.name_text === nameText
    );

    if (existingIndex > -1) {
      state.cart[existingIndex].quantity += 1;
    } else {
      state.cart.push({
        jersey_id: jersey.id,
        name: jersey.name,
        team_name: jersey.team_name,
        team_slug: jersey.team_slug,
        image_url: jersey.image_url,
        version: version,
        size: size,
        name_text: nameText.trim() || null,
        price: basePrice,
        quantity: 1
      });
    }

    saveCart();
    updateCartCount();
    
    // Visual Notification
    const btn = document.getElementById('add-to-cart-btn');
    const oldText = btn.textContent;
    btn.textContent = 'ADDED TO BAG!';
    btn.style.background = '#10b981';
    btn.style.boxShadow = '0 0 15px rgba(16, 185, 129, 0.4)';
    setTimeout(() => {
      btn.textContent = oldText;
      btn.style.background = '';
      btn.style.boxShadow = '';
      navigateTo('cart');
    }, 800);
  }

  function saveCart() {
    localStorage.setItem('cart', JSON.stringify(state.cart));
  }

  function updateCartCount() {
    const totalQty = state.cart.reduce((sum, item) => sum + item.quantity, 0);
    document.getElementById('cart-count').textContent = totalQty;
  }

  // Render Shopping Cart Elements
  function renderCart() {
    const container = document.getElementById('cart-items');
    const summary = document.getElementById('cart-summary');

    if (!state.cart.length) {
      container.innerHTML = `
        <div class="cart-empty">
          <svg class="cart-empty-svg" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 10.5V6a3.75 3.75 0 10-7.5 0v4.5m11.356-1.993l1.263 12c.07.665-.45 1.243-1.119 1.243H4.25a1.125 1.125 0 01-1.12-1.243l1.264-12A1.125 1.125 0 015.513 7.5h12.974c.576 0 1.059.435 1.119 1.007zM8.625 10.5a.375.375 0 11-.75 0 .375.375 0 01.75 0zm7.5 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" />
          </svg>
          <p>Your shopping cart bag is empty.</p>
          <button class="btn btn-outline-gold" style="margin-top:20px;" id="cart-start-shopping">Browse Collection</button>
        </div>
      `;
      summary.style.display = 'none';

      document.getElementById('cart-start-shopping')?.addEventListener('click', () => {
        navigateTo('home');
      });
      return;
    }

    summary.style.display = 'block';

    container.innerHTML = state.cart.map((item, idx) => {
      const isPlaceholder = !item.image_url;
      const imgTag = isPlaceholder 
        ? getJerseySvg(item.team_slug, 'jersey-placeholder-svg')
        : `<img src="${proxyImg(item.image_url)}" alt="${item.name}">`;

      const hasCustomPrint = item.name_text && item.name_text.trim();
      const customPrintPrice = hasCustomPrint ? FEES.namePrinting : 0;
      const unitTotalPrice = item.price + customPrintPrice;

      return `
        <div class="cart-item">
          <div class="cart-item-img">
            ${imgTag}
          </div>
          <div class="cart-item-info">
            <h4>${item.name}</h4>
            <p>Fit: <span style="text-transform: uppercase;">${item.version}</span> | Size: ${item.size}</p>
            ${hasCustomPrint ? `<p class="item-customization">Printed Back Name: ${item.name_text} (+${formatPrice(FEES.namePrinting)})</p>` : ''}
          </div>
          <div class="cart-item-price-qty">
            <span class="cart-item-price">${formatPrice(unitTotalPrice * item.quantity)}</span>
            <div class="cart-item-qty">
              <button class="qty-btn" data-action="decrease" data-index="${idx}">-</button>
              <span>${item.quantity}</span>
              <button class="qty-btn" data-action="increase" data-index="${idx}">+</button>
            </div>
            <button class="cart-item-remove" data-index="${idx}">Remove</button>
          </div>
        </div>
      `;
    }).join('');

    // Attach cart controls
    container.querySelectorAll('.qty-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const action = btn.getAttribute('data-action');
        const index = parseInt(btn.getAttribute('data-index'));
        if (action === 'increase') {
          state.cart[index].quantity += 1;
        } else if (action === 'decrease') {
          if (state.cart[index].quantity > 1) {
            state.cart[index].quantity -= 1;
          } else {
            state.cart.splice(index, 1);
          }
        }
        saveCart();
        renderCart();
        updateCartCount();
      });
    });

    container.querySelectorAll('.cart-item-remove').forEach(btn => {
      btn.addEventListener('click', () => {
        const index = parseInt(btn.getAttribute('data-index'));
        state.cart.splice(index, 1);
        saveCart();
        renderCart();
        updateCartCount();
      });
    });

    // Calculate Summary totals
    let itemsSubtotal = 0;
    let namePrintCount = 0;
    state.cart.forEach(item => {
      itemsSubtotal += item.price * item.quantity;
      if (item.name_text && item.name_text.trim()) {
        namePrintCount += item.quantity;
      }
    });

    const namePrintTotal = namePrintCount * FEES.namePrinting;
    const deliveryTotal = FEES.delivery;
    const finalTotal = itemsSubtotal + namePrintTotal + deliveryTotal;

    summary.innerHTML = `
      <div class="bill-section">
        <div class="row">
          <span>Jerseys Subtotal</span>
          <span>${formatPrice(itemsSubtotal)}</span>
        </div>
        ${namePrintCount > 0 ? `
        <div class="row">
          <span>Custom Printing <small style="color:var(--accent-gold);font-size:0.78em;">(${namePrintCount} × ${formatPrice(FEES.namePrinting)})</small></span>
          <span>${formatPrice(namePrintTotal)}</span>
        </div>` : ''}
        <div class="row">
          <span>Shipping</span>
          <span>${formatPrice(deliveryTotal)}</span>
        </div>
      </div>
      <div class="row total" style="margin-top:4px;">
        <span>Grand Total</span>
        <span>${formatPrice(finalTotal)}</span>
      </div>
      <button class="btn btn-primary btn-block" style="margin-top:24px;" id="proceed-to-checkout-btn">Checkout Securely</button>
    `;

    document.getElementById('proceed-to-checkout-btn').addEventListener('click', () => {
      navigateTo('checkout');
    });
  }

  // Render Checkout Summary sidepanel
  function renderCheckoutSummary() {
    const container = document.getElementById('checkout-summary');
    if (!container) return;

    let itemsSubtotal = 0;
    let namePrintTotal = 0;
    state.cart.forEach(item => {
      itemsSubtotal += item.price * item.quantity;
      if (item.name_text && item.name_text.trim()) {
        namePrintTotal += FEES.namePrinting * item.quantity;
      }
    });

    const deliveryTotal = FEES.delivery;
    const finalTotal = itemsSubtotal + namePrintTotal + deliveryTotal;
    const namePrintCount = state.cart.reduce((acc, item) => {
      return acc + ((item.name_text && item.name_text.trim()) ? item.quantity : 0);
    }, 0);

    const checkoutCountrySelect = document.getElementById('checkout-country');
    if (checkoutCountrySelect && state.country) {
      checkoutCountrySelect.value = state.country;
    }

    container.innerHTML = `
      <div class="checkout-summary-box" style="background:var(--bg-secondary); border:1px solid var(--border-color); border-radius:16px; padding:24px; box-shadow:var(--card-shadow); margin-bottom:24px;">
        <h4 style="margin:0 0 16px; font-size:1rem; color:var(--text-primary); border-bottom:1px solid var(--border-color); padding-bottom:12px;">Order Summary</h4>
        <div style="border-bottom:1px solid var(--border-color); padding-bottom:16px; margin-bottom:16px;">
          ${state.cart.map(item => `
            <div style="display:flex; justify-content:space-between; font-size:0.88rem; margin-bottom:10px; gap:8px;">
              <span style="color:var(--text-primary); font-weight:500; flex:1;">${item.name} <span style="opacity:0.6;">(${item.version} / ${item.size})</span> ×${item.quantity}${item.name_text ? ` <span style="color:var(--accent-gold);font-size:0.8em;">+ print</span>` : ''}</span>
              <span style="color:var(--accent-gold); font-weight:600; white-space:nowrap;">${formatPrice((item.price + (item.name_text ? FEES.namePrinting : 0)) * item.quantity)}</span>
            </div>
          `).join('')}
        </div>
        <div style="display:flex; flex-direction:column; gap:8px; font-size:0.9rem;">
          <div style="display:flex; justify-content:space-between; color:var(--text-secondary);">
            <span>Jerseys Subtotal</span>
            <span>${formatPrice(itemsSubtotal)}</span>
          </div>
          ${namePrintCount > 0 ? `
          <div style="display:flex; justify-content:space-between; color:var(--text-secondary);">
            <span>Custom Printing <small style="color:var(--accent-gold);">(${namePrintCount} × ${formatPrice(FEES.namePrinting)})</small></span>
            <span>${formatPrice(namePrintTotal)}</span>
          </div>` : ''}
          <div style="display:flex; justify-content:space-between; color:var(--text-secondary);">
            <span>Shipping</span>
            <span>${formatPrice(deliveryTotal)}</span>
          </div>
          <div style="display:flex; justify-content:space-between; font-size:1.2rem; font-weight:700; border-top:1px solid var(--border-color); padding-top:14px; margin-top:6px; color:var(--text-primary);">
            <span>Grand Total</span>
            <span style="color:var(--accent-gold);">${formatPrice(finalTotal)}</span>
          </div>
        </div>
      </div>
    `;

    // Fetch Ziina config to show or hide the Online Payment card
    if (state.ziinaConfigured === undefined) {
      fetch(API_BASE + '/api/ziina-config')
        .then(res => res.json())
        .then(data => {
          state.ziinaConfigured = data.configured;
          const ziinaCard = document.getElementById('pay-ziina-label');
          if (ziinaCard) {
            ziinaCard.style.display = data.configured ? 'block' : 'none';
          }
        })
        .catch(() => {
          state.ziinaConfigured = false;
        });
    } else {
      const ziinaCard = document.getElementById('pay-ziina-label');
      if (ziinaCard) {
        ziinaCard.style.display = state.ziinaConfigured ? 'block' : 'none';
      }
    }

    // Generate/retrieve checkout_id to prevent double-charging/idempotency
    if (!state.checkoutId) {
      state.checkoutId = (typeof crypto !== 'undefined' && crypto.randomUUID) 
        ? crypto.randomUUID() 
        : Math.random().toString(36).substring(2) + Date.now().toString(36);
    }

    // Wire up payment method card selection handlers
    const codLabel = document.getElementById('pay-cod-label');
    const ziinaLabel = document.getElementById('pay-ziina-label');

    if (codLabel && ziinaLabel) {
      codLabel.onclick = (e) => {
        e.preventDefault();
        codLabel.classList.add('active');
        ziinaLabel.classList.remove('active');
        codLabel.querySelector('input[type="radio"]').checked = true;
      };
      ziinaLabel.onclick = (e) => {
        e.preventDefault();
        ziinaLabel.classList.add('active');
        codLabel.classList.remove('active');
        ziinaLabel.querySelector('input[type="radio"]').checked = true;
      };
    }
  }

  // Handle Place Order submit form
  const checkoutForm = document.getElementById('checkout-form');
  if (checkoutForm) {
    checkoutForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = checkoutForm.querySelector('button[type="submit"]');
      const originalText = submitBtn ? submitBtn.textContent : 'Place Order';
      if (submitBtn) {
        submitBtn.textContent = 'Processing Order...';
        submitBtn.disabled = true;
      }

    const formData = new FormData(checkoutForm);
    const selectedCountry = formData.get('country') || state.country || 'United Arab Emirates';
    const paymentMethod = formData.get('payment_method') || 'ziina';

    const orderData = {
      customer_name: formData.get('customer_name'),
      email: formData.get('email'),
      phone: formData.get('phone'),
      country: selectedCountry,
      address: formData.get('address'),
      notes: formData.get('notes'),
      currency_symbol: 'DHS',
      currency: 'AED',
      checkout_id: state.checkoutId,
      payment_method: paymentMethod,
      items: state.cart.map(item => ({
        jersey_id: item.jersey_id,
        size: item.size,
        version: item.version,
        name_text: item.name_text || '',
        quantity: item.quantity
      }))
    };

    try {
      if (paymentMethod === 'ziina') {
        const piRes = await fetch(API_BASE + '/api/create-payment-intent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-session-id': state.sessionId, ...getAuthHeaders() },
          body: JSON.stringify(orderData)
        });
        const piResult = await piRes.json();
        if (piRes.ok && piResult.url) {
          localStorage.setItem('pending_order_id', piResult.order_id);
          // Do NOT clear cart yet (cleared on success redirect)
          checkoutForm.reset();
          window.location.href = piResult.url;
          return;
        } else {
          alert(piResult.error || 'Failed to create payment intent. Please try COD or try again.');
          submitBtn.textContent = originalText;
          submitBtn.disabled = false;
          return;
        }
      }

      // Direct order placement (COD)
      const response = await fetch(API_BASE + '/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-session-id': state.sessionId, ...getAuthHeaders() },
        body: JSON.stringify(orderData)
      });

      const result = await response.json();
      if (!response.ok || result.error) {
        alert(result.error || 'Failed to place order. Please try again.');
        submitBtn.textContent = originalText;
        submitBtn.disabled = false;
        return;
      }

      state.cart = [];
      saveCart();
      updateCartCount();
      checkoutForm.reset();
      state.checkoutId = null;

      renderOrderConfirmation(result.order_id);
      navigateTo('order-confirmed');
    } catch (err) {
      console.error(err);
      alert('Network error. Failed to connect to server.');
      submitBtn.textContent = originalText;
      submitBtn.disabled = false;
    }
  });
}

  // Render Confirmation Details (accepts order id or payment intent id)
  async function renderOrderConfirmation(orderId) {
    const container = document.getElementById('order-details');
    container.innerHTML = '<div class="cart-empty" style="padding:60px 20px;text-align:center;"><p style="font-size:1.1rem;color:var(--gray);">Loading official order receipt...</p></div>';

    // Trigger celebration confetti
    if (typeof confetti === 'function') {
      try {
        confetti({
          particleCount: 100,
          spread: 70,
          origin: { y: 0.6 }
        });
        setTimeout(() => {
          confetti({ particleCount: 50, angle: 60, spread: 55, origin: { x: 0 } });
          confetti({ particleCount: 50, angle: 120, spread: 55, origin: { x: 1 } });
        }, 300);
      } catch (e) {}
    }

    const order = await apiFetch(`/api/orders/${encodeURIComponent(orderId)}`);
    if (!order || order.error) {
      container.innerHTML = `<div class="cart-empty" style="padding:40px;text-align:center;"><p>Order #${orderId} details couldn't be loaded.</p></div>`;
      return;
    }

    const items = order.items || [];
    const customerName = order.customer_name || 'Valued Customer';
    const email = order.email || order.customer_email || 'your email';
    const subtotal = Number(order.subtotal || (order.total - (order.delivery_fee || PRICING.delivery) - (order.name_printing_fee || 0)));
    const deliveryFee = Number(order.delivery_fee != null ? order.delivery_fee : PRICING.delivery);
    const namePrintingFee = Number(order.name_printing_fee || 0);
    const grandTotal = Number(order.total);
    const paymentMethodLabel = order.payment_method === 'COD' ? 'Cash on Delivery (COD)' : (order.payment_method || 'Online Payment');
    const isPaid = order.payment_status === 'paid';
    const formattedDate = order.created_at ? new Date(order.created_at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });

    const itemRows = items.map(item => {
      const vLabel = item.version === 'player' ? 'Player Issue' : item.version === 'retro' ? 'Retro Edition' : 'Fan Version';
      const itemPrice = Number(item.unit_price || item.price || 0);
      const lineTotal = itemPrice * (item.quantity || 1);
      const fallbackImg = item.image_url || '/images/jrzees_logo.png';

      return `
        <tr>
          <td>
            <div class="receipt-item-cell">
              <img src="${fallbackImg}" alt="${item.jersey_name || 'Jersey'}" class="receipt-item-img" onerror="this.src='/images/jrzees_logo.png'">
              <div>
                <div class="receipt-item-title">${item.jersey_name || 'Football Jersey'}</div>
                <div class="receipt-item-tags">
                  <span class="receipt-tag">${vLabel}</span>
                  <span class="receipt-tag">Size: ${item.size || 'M'}</span>
                  ${item.name_text ? `<span class="receipt-tag custom-print">Print: ${item.name_text}</span>` : ''}
                </div>
              </div>
            </div>
          </td>
          <td style="text-align:center;font-weight:600;color:#e5e7eb;">${item.quantity || 1}</td>
          <td style="text-align:right;font-family:'Courier New',monospace;color:#9ca3af;">${formatPrice(itemPrice)}</td>
          <td style="text-align:right;font-family:'Courier New',monospace;font-weight:700;color:#ffffff;">${formatPrice(lineTotal)}</td>
        </tr>
      `;
    }).join('');

    container.innerHTML = `
      <div class="confirmation-wrapper">
        <!-- Hero Confirmation -->
        <div class="confirmation-hero">
          <div class="confirmation-hero-badge">
            <span>${isPaid ? '✓ Payment Confirmed' : '✓ Order Verified'}</span>
          </div>
          <div class="confirmation-hero-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
              <polyline points="22 4 12 14.01 9 11.01"></polyline>
            </svg>
          </div>
          <h2>Thank You for Shopping with Us!</h2>
          <p>
            Hey <strong>${customerName}</strong>, your payment and order have been successfully processed. An itemized copy of your receipt has been emailed to <strong>${email}</strong>.
          </p>
        </div>

        <!-- Official Itemized Digital Receipt -->
        <div class="digital-receipt-card" id="digital-receipt-card">
          <div class="receipt-top-bar">
            <div class="receipt-brand-col">
              <span class="receipt-brand-title">JRZEES</span>
              <span class="receipt-sub-badge">Official Order Receipt & Tax Invoice</span>
            </div>
            <div class="receipt-meta-col">
              <div class="receipt-order-id">ORD-${order.id}</div>
              <div class="receipt-date-time">${formattedDate}</div>
              <div class="receipt-status-pill" style="${isPaid ? '' : 'color:#f59e0b;background:rgba(245,158,11,0.15);border-color:rgba(245,158,11,0.4);'}">
                ${isPaid ? 'PAID & VERIFIED' : (order.status || 'PENDING').toUpperCase()}
              </div>
            </div>
          </div>

          <!-- Customer & Shipping Grid -->
          <div class="receipt-info-grid">
            <div class="receipt-info-block">
              <h4>Customer Information</h4>
              <p>
                <strong>${customerName}</strong><br>
                ${email}<br>
                ${order.phone ? order.phone : ''}
              </p>
            </div>
            <div class="receipt-info-block">
              <h4>Delivery Destination</h4>
              <p>
                ${order.address || 'Address on file'}<br>
                <strong>${order.address_country || order.country || ''}</strong>
              </p>
            </div>
          </div>

          <!-- Itemized Items Table -->
          <div class="receipt-items-section">
            <div class="receipt-section-heading">Purchased Items</div>
            <table class="receipt-table">
              <thead>
                <tr>
                  <th>Item Details</th>
                  <th style="text-align:center;">Qty</th>
                  <th style="text-align:right;">Unit Price</th>
                  <th style="text-align:right;">Total</th>
                </tr>
              </thead>
              <tbody>
                ${itemRows || '<tr><td colspan="4" style="text-align:center;color:#888;">Items loaded.</td></tr>'}
              </tbody>
            </table>
          </div>

          <!-- Financial Breakdown -->
          <div class="receipt-summary-box">
            <div class="receipt-summary-row">
              <span>Subtotal</span>
              <span class="val">${formatPrice(subtotal > 0 ? subtotal : 0)}</span>
            </div>
            <div class="receipt-summary-row">
              <span>Delivery / Shipping Fee</span>
              <span class="val">${formatPrice(deliveryFee)}</span>
            </div>
            ${namePrintingFee > 0 ? `
            <div class="receipt-summary-row">
              <span>Custom Player Name Printing</span>
              <span class="val">${formatPrice(namePrintingFee)}</span>
            </div>` : ''}
            <div class="receipt-summary-row">
              <span>Payment Method</span>
              <span class="val" style="color:#e5e7eb;">${paymentMethodLabel}</span>
            </div>
            <div class="receipt-summary-row total-row">
              <span>Grand Total Paid</span>
              <span class="val">${formatPrice(grandTotal)}</span>
            </div>
          </div>

          <!-- Actions -->
          <div class="receipt-actions">
            <div class="receipt-email-pill">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                <polyline points="22,6 12,13 2,6"></polyline>
              </svg>
              <span>Receipt emailed to ${email}</span>
            </div>
            <div class="receipt-btn-group">
              <button type="button" class="btn btn-secondary" onclick="window.print()" id="print-receipt-btn" style="display:inline-flex;align-items:center;gap:8px;">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="6 9 6 2 18 2 18 9"></polyline>
                  <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path>
                  <rect x="6" y="14" width="12" height="8"></rect>
                </svg>
                Print / Save PDF
              </button>
              <a href="#" class="btn btn-primary" data-page="home">Continue Shopping</a>
            </div>
          </div>
        </div>
      </div>
    `;

    // Re-bind continue shopping click inside confirmation
    container.querySelectorAll('[data-page="home"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        navigateTo('home');
      });
    });
  }

    // Handle confirmation back routing
  document.querySelector('[data-page="home"]').addEventListener('click', (e) => {
    e.preventDefault();
    navigateTo('home');
  });

  // ═══════════════════════════════════════════════
  // PREMIUM AESTHETIC SYSTEMS (AWWWARDS-GRADE EXPANSION)
  // ═══════════════════════════════════════════════

  // ── 1. Web Audio Synthesizer Cues (Zero External Assets) ──
  let audioCtx = null;
  let isSoundEnabled = false;

  function initAudio() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
  }

  // Sound generator helpers
  function playSoundCue(type) {
    if (!isSoundEnabled) return;
    initAudio();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }

    const osc = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    osc.connect(gainNode);
    gainNode.connect(audioCtx.destination);

    const now = audioCtx.currentTime;

    if (type === 'tick') {
      // Sub-frequency mechanical click for nav elements
      osc.type = 'sine';
      osc.frequency.setValueAtTime(800, now);
      osc.frequency.exponentialRampToValueAtTime(150, now + 0.05);
      gainNode.gain.setValueAtTime(0.04, now);
      gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      osc.start(now);
      osc.stop(now + 0.05);
    } else if (type === 'drop') {
      // Deep bass feedback on adding items to cart
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(45, now + 0.4);
      gainNode.gain.setValueAtTime(0.35, now);
      gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
      osc.start(now);
      osc.stop(now + 0.4);
    } else if (type === 'success') {
      // Chime synthesis for purchase completion
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now); // C5
      osc.frequency.setValueAtTime(659.25, now + 0.1); // E5
      osc.frequency.setValueAtTime(783.99, now + 0.2); // G5
      gainNode.gain.setValueAtTime(0.12, now);
      gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.start(now);
      osc.stop(now + 0.45);
    }
  }

  // Register Sound Toggle Event Listener
  const soundToggle = document.getElementById('audio-toggle-btn');
  if (soundToggle) {
    soundToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      isSoundEnabled = !isSoundEnabled;
      soundToggle.classList.toggle('active', isSoundEnabled);
      if (isSoundEnabled) {
        initAudio();
        playSoundCue('tick');
      }
    });
  }

  // Play ticks on nav interactions
  document.addEventListener('click', (e) => {
    if (e.target.closest('a, button, .nav-icon, .version-option, .size-option')) {
      playSoundCue('tick');
    }
  });

  // ── 2. Particle Canvas System (Stadium Atmosphere) ──
  const canvas = document.getElementById('particles-canvas');
  if (canvas) {
    const ctx = canvas.getContext('2d');
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    // Particle class
    class Particle {
      constructor() {
        this.reset();
      }
      reset() {
        this.x = Math.random() * width;
        this.y = Math.random() * height;
        this.vx = (Math.random() - 0.5) * 0.25;
        this.vy = (Math.random() - 0.5) * 0.25;
        this.radius = Math.random() * 1.5 + 0.5;
        this.alpha = Math.random() * 0.45 + 0.1;
        this.decay = Math.random() * 0.002 + 0.0005;
      }
      update(mX, mY) {
        this.x += this.vx;
        this.y += this.vy;

        // Mild repelling motion from cursor spotlight
        const dx = this.x - mX;
        const dy = this.y - mY;
        const dist = Math.hypot(dx, dy);
        if (dist < 220) {
          const force = (220 - dist) / 220;
          this.x += (dx / dist) * force * 0.8;
          this.y += (dy / dist) * force * 0.8;
        }

        // Keep inside screen
        if (this.x < 0 || this.x > width || this.y < 0 || this.y > height) {
          this.reset();
        }
      }
      draw() {
        ctx.fillStyle = `rgba(179, 240, 0, ${this.alpha})`;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const particles = Array.from({ length: 70 }, () => new Particle());
    let mouseX = -9999, mouseY = -9999;

    document.addEventListener('mousemove', (e) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
    });

    // Particle loop with Constellation Lines
    function loop() {
      ctx.clearRect(0, 0, width, height);
      
      // Draw links first
      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const dx = particles[i].x - particles[j].x;
          const dy = particles[i].y - particles[j].y;
          const dist = Math.hypot(dx, dy);
          if (dist < 110) {
            ctx.strokeStyle = `rgba(179, 240, 0, ${(1 - dist/110) * 0.12})`;
            ctx.lineWidth = 0.5;
            ctx.beginPath();
            ctx.moveTo(particles[i].x, particles[i].y);
            ctx.lineTo(particles[j].x, particles[j].y);
            ctx.stroke();
          }
        }
      }

      // Draw particle nodes
      for (const p of particles) {
        p.update(mouseX, mouseY);
        p.draw();
      }
      requestAnimationFrame(loop);
    }
    loop();

    // Handle screen resize
    window.addEventListener('resize', () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    });
  }

  // ── 3. Text Scramble Animation (High-Tech Museum Reveal) ──
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789%@#$&';
  function scrambleText(element, finalString) {
    let progress = 0;
    const length = finalString.length;
    
    function updateText() {
      let output = '';
      for (let i = 0; i < length; i++) {
        if (i < progress) {
          output += finalString[i];
        } else if (finalString[i] === ' ') {
          output += ' ';
        } else {
          output += chars[Math.floor(Math.random() * chars.length)];
        }
      }
      element.textContent = output;
      
      if (progress < length) {
        progress += Math.ceil(length / 15);
        if (progress > length) progress = length;
        setTimeout(updateText, 30);
      }
    }
    
    element.classList.add('scramble-reveal', 'active');
    updateText();
  }

  // IntersectionObserver for elements with 'scramble-trigger' class
  const scrambleObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        scrambleText(entry.target, entry.target.textContent);
        scrambleObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1 });

  // ── 4. Card 3D Tilt + Radial Spotlight (delegated, perf-optimised) ──
  let _hoveredCard = null;

  document.addEventListener('mousemove', (e) => {
    const card = e.target.closest('.jersey-card, .team-card');

    if (_hoveredCard && _hoveredCard !== card) {
      _hoveredCard.style.transform = '';
      _hoveredCard.style.zIndex = '';
      _hoveredCard = null;
    }
    if (!card) return;

    _hoveredCard = card;
    const rect = card.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top)  / rect.height;

    card.style.setProperty('--cx', (x * 100).toFixed(1) + '%');
    card.style.setProperty('--cy', (y * 100).toFixed(1) + '%');

    const tX = (y - 0.5) * -10;
    const tY = (x - 0.5) *  10;
    card.style.transform = `perspective(1100px) rotateX(${tX}deg) rotateY(${tY}deg) translateY(-8px) scale(1.02)`;
    card.style.zIndex = '3';
  });

  document.addEventListener('mouseleave', () => {
    if (_hoveredCard) {
      _hoveredCard.style.transform = '';
      _hoveredCard.style.zIndex = '';
      _hoveredCard = null;
    }
  });

  // ── 5. Stagger Card Entrance Animations ──
  function staggerCards(container) {
    if (!container) return;
    container.querySelectorAll('.jersey-card, .team-card').forEach((card, i) => {
      card.style.animationDelay = (i * 55) + 'ms';
    });
  }

  // Auto-stagger when grids are populated
  ['featured-jerseys', 'team-jerseys', 'teams-list', 'catalog-jerseys'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    new MutationObserver(() => staggerCards(el)).observe(el, { childList: true });
  });

  // ── 6. Animated Stat Counters ──
  function animateCounter(el) {
    const target  = parseInt(el.dataset.target, 10);
    const prefix  = el.dataset.prefix  || '';
    const suffix  = el.dataset.suffix  || '';
    const duration = 1800;
    const start   = performance.now();
    const tick = (now) => {
      const p = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);          // cubic ease-out
      el.textContent = prefix + Math.round(eased * target) + suffix;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  const counterObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        animateCounter(entry.target);
        counterObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.5 });

  document.querySelectorAll('.stat-number[data-target]').forEach(el => {
    counterObserver.observe(el);
  });

  // ── 7. Header Scroll Class ──
  const siteHeader = document.getElementById('site-header');
  window.addEventListener('scroll', () => {
    if (siteHeader) siteHeader.classList.toggle('scrolled', window.scrollY > 20);
  }, { passive: true });

  // ── 8. Cart Count Bump Animation + Sound Cue ──
  const cartCountEl = document.getElementById('cart-count');
  function bumpCartCount() {
    if (!cartCountEl) return;
    playSoundCue('drop');
    cartCountEl.classList.remove('bump');
    void cartCountEl.offsetWidth; // reflow
    cartCountEl.classList.add('bump');
    setTimeout(() => cartCountEl.classList.remove('bump'), 350);
  }

  // Intercept add-to-cart
  document.addEventListener('click', (e) => {
    if (e.target && e.target.id === 'add-to-cart-btn') {
      setTimeout(bumpCartCount, 100);
    }
  });

  // Trigger sound cue on success route
  const origNavigateTo = navigateTo;
  navigateTo = function(page, params) {
    origNavigateTo(page, params);
    if (page === 'order-confirmed') {
      playSoundCue('success');
    }
    // Auto-trigger scramble reveals on new headings
    document.querySelectorAll(`main h2, main h3`).forEach(h => {
      if (!h.classList.contains('scramble-processed')) {
        h.classList.add('scramble-processed');
        scrambleText(h, h.textContent);
      }
    });
  };

  // Cursor Spotlight Position Tracker
  const spotlight = document.getElementById('cursor-spotlight');
  if (spotlight) {
    let spotX = 0, spotY = 0, rafSpot = null;
    document.addEventListener('mousemove', (e) => {
      spotX = e.clientX; spotY = e.clientY;
      spotlight.style.opacity = '1';
      if (!rafSpot) {
        rafSpot = requestAnimationFrame(() => {
          spotlight.style.left = spotX + 'px';
          spotlight.style.top  = spotY + 'px';
          rafSpot = null;
        });
      }
    });
    document.addEventListener('mouseleave', () => { spotlight.style.opacity = '0'; });
  }

  // Magnetic Cursor Elements (Pull interactive controls toward cursor slightly)
  const magneticItems = document.querySelectorAll('.nav-icon, .cart-btn, .btn-browse, .logo');

  document.addEventListener('mousemove', (e) => {
    magneticItems.forEach(el => {
      const rect = el.getBoundingClientRect();
      const elX = rect.left + rect.width / 2;
      const elY = rect.top + rect.height / 2;
      const dist = Math.hypot(e.clientX - elX, e.clientY - elY);
      
      if (dist < 80) {
        const pullX = (e.clientX - elX) * 0.28;
        const pullY = (e.clientY - elY) * 0.28;
        el.style.transform = `translate(${pullX}px, ${pullY}px) scale(1.05)`;
      } else {
        el.style.transform = '';
      }
    });
  });

  const scrollFadeObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        scrollFadeObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1 });
  document.querySelectorAll('.fade-up').forEach(el => {
    el.classList.add('animate-in');
    scrollFadeObserver.observe(el);
  });

  // ─── HAMBURGER MENU ───────────────────────────────────────────────────────
  const hamburger = document.getElementById('hamburger-btn');
  const mainNav = document.getElementById('main-nav');

  // iOS-safe scroll lock: preserve scroll position, use position:fixed
  let scrollY = 0;
  function lockScroll() {
    scrollY = window.scrollY;
    document.body.style.position = 'fixed';
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = '100%';
    document.body.style.overflowY = 'scroll'; // prevent width jump
  }
  function unlockScroll() {
    document.body.style.position = '';
    document.body.style.top = '';
    document.body.style.width = '';
    document.body.style.overflowY = '';
    window.scrollTo(0, scrollY);
  }

  if (hamburger && mainNav) {
    hamburger.addEventListener('click', () => {
      const isActive = hamburger.classList.toggle('active');
      mainNav.classList.toggle('active', isActive);
      if (isActive) lockScroll(); else unlockScroll();
    });
    mainNav.querySelectorAll('a').forEach(a => {
      a.addEventListener('click', () => {
        scrollY = 0;
        hamburger.classList.remove('active');
        mainNav.classList.remove('active');
        unlockScroll();
      });
    });
    // Also close on tap outside nav
    mainNav.addEventListener('click', (e) => {
      if (e.target === mainNav) {
        hamburger.classList.remove('active');
        mainNav.classList.remove('active');
        unlockScroll();
      }
    });
  }

  // ─── AUTH UI WIRING ─────────────────────────────────────────────────────

  // Account icon click → open modal or dropdown
  const navAccount = document.getElementById('nav-account');
  if (navAccount) {
    navAccount.addEventListener('click', () => {
      if (state.user) {
        // Toggle dropdown
        const dd = document.getElementById('user-dropdown');
        const isVisible = dd.style.display !== 'none';
        dd.style.display = isVisible ? 'none' : 'block';
        document.getElementById('dropdown-user-name').textContent = state.user.name;
        document.getElementById('dropdown-user-email').textContent = state.user.email;
      } else {
        openAuthModal('login');
      }
    });
  }

  // Auth modal events
  document.getElementById('auth-modal-close').addEventListener('click', closeAuthModal);
  document.getElementById('auth-modal').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeAuthModal();
  });

  document.getElementById('auth-show-register').addEventListener('click', (e) => {
    e.preventDefault();
    openAuthModal('register');
  });
  document.getElementById('auth-show-login').addEventListener('click', (e) => {
    e.preventDefault();
    openAuthModal('login');
  });

  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('login-submit');
    const errorEl = document.getElementById('login-error');
    btn.textContent = 'Signing in...';
    btn.disabled = true;
    errorEl.textContent = '';
    const ok = await handleLogin(
      document.getElementById('login-email').value,
      document.getElementById('login-password').value
    );
    if (ok) {
      document.getElementById('login-email').value = '';
      document.getElementById('login-password').value = '';
    }
    btn.textContent = 'Sign In';
    btn.disabled = false;
  });

  document.getElementById('register-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('register-submit');
    const errorEl = document.getElementById('register-error');
    btn.textContent = 'Creating account...';
    btn.disabled = true;
    errorEl.textContent = '';
    const ok = await handleRegister(
      document.getElementById('reg-name').value,
      document.getElementById('reg-email').value,
      document.getElementById('reg-password').value
    );
    if (ok) {
      document.getElementById('reg-name').value = '';
      document.getElementById('reg-email').value = '';
      document.getElementById('reg-password').value = '';
    }
    btn.textContent = 'Create Account';
    btn.disabled = false;
  });

  document.getElementById('dropdown-sign-out').addEventListener('click', () => {
    handleLogout();
    document.getElementById('user-dropdown').style.display = 'none';
  });

  document.getElementById('dropdown-my-orders').addEventListener('click', () => {
    document.getElementById('user-dropdown').style.display = 'none';
    if (state.user) {
      navigateTo('profile');
    }
  });

  // Close dropdown on outside click
  document.addEventListener('click', (e) => {
    const dd = document.getElementById('user-dropdown');
    if (dd.style.display !== 'none' && !dd.contains(e.target) && e.target !== navAccount) {
      dd.style.display = 'none';
    }
  });

  // ─── SEARCH WIRING ──────────────────────────────────────────────────────

  document.getElementById('nav-search').addEventListener('click', openSearch);
  document.getElementById('search-close-btn').addEventListener('click', closeSearch);
  document.getElementById('search-overlay').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeSearch();
  });

  document.getElementById('search-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const q = e.target.value.trim();
      if (q.length >= 2) { closeSearch(); navigateTo('catalog', { search: q }); }
    }
  });

  document.getElementById('search-btn').addEventListener('click', () => {
    const q = document.getElementById('search-input').value.trim();
    if (q.length >= 2) { closeSearch(); navigateTo('catalog', { search: q }); }
  });

  document.getElementById('search-input').addEventListener('input', async (e) => {
    const q = e.target.value.trim();
    const results = document.getElementById('search-results');
    if (q.length < 2) { results.innerHTML = ''; return; }
    try {
      const res = await fetch(API_BASE + '/api/jerseys?search=' + encodeURIComponent(q));
      const jerseys = await res.json();
      if (!jerseys.length) {
        results.innerHTML = '<div class="search-empty">No results found for "' + q + '"</div>';
        return;
      }
      results.innerHTML = jerseys.slice(0, 8).map(j => {
        const img = j.image_url
          ? '<img src="' + j.image_url + '" alt="" onerror="this.style.display=\'none\'">'
          : '<div class="jersey-placeholder-svg" style="width:48px;height:48px;"></div>';
        return '<div class="search-result-item" data-id="' + j.id + '">' +
          img +
          '<div class="search-result-info"><h4>' + j.name + '</h4><span>' + j.team_name + '</span></div>' +
          '</div>';
      }).join('');
      results.querySelectorAll('.search-result-item').forEach(el => {
        el.addEventListener('click', () => {
          closeSearch();
          navigateTo('detail', { jerseyId: el.getAttribute('data-id') });
        });
      });
    } catch (_) { results.innerHTML = '<div class="search-empty">Search error. Try again.</div>'; }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeSearch(); closeAuthModal(); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); openSearch(); }
  });

  // ─── PROFILE / ORDERS PAGE ──────────────────────────────────────────────

  function renderProfilePage() {
    const container = document.getElementById('profile-content');
    if (!container) return;
    if (!state.user) {
      container.innerHTML = '<div class="cart-empty"><p>Please sign in to view your orders.</p></div>';
      return;
    }
    container.innerHTML = '<div class="cart-empty"><p>Loading orders...</p></div>';
    apiGet('/api/auth/me').then(data => {
      if (!data.user) {
        container.innerHTML = '<div class="cart-empty"><p>Session expired. Please sign in again.</p></div>';
        return;
      }
      state.userOrders = data.orders || [];
      if (!state.userOrders.length) {
        container.innerHTML = '<div class="cart-empty"><p style="margin-bottom:12px;">No orders yet.</p><p style="color:var(--gray);font-size:0.9rem;">When you place an order, it will appear here.</p></div>';
        return;
      }
      const orderCards = state.userOrders.map(o => {
        const printFee = Number(o.name_printing_fee || 0);
        const shipFee = Number(o.delivery_fee != null ? o.delivery_fee : PRICING.delivery);
        const subtotal = Number(o.subtotal || 0);
        return '<div class="confirmation-card" style="text-align:left;padding:28px;margin:16px 0;">' +
          '<div class="confirmation-details" style="border:none;padding:0;margin:0;">' +
          '<div class="row"><span>Order #' + o.id + '</span><span style="color:var(--green);text-transform:uppercase;">' + o.status + '</span></div>' +
          (subtotal > 0 ? '<div class="row"><span>Jerseys</span><span>' + formatPrice(subtotal) + '</span></div>' : '') +
          (printFee > 0 ? '<div class="row"><span>Custom Printing</span><span>' + formatPrice(printFee) + '</span></div>' : '') +
          '<div class="row"><span>Shipping</span><span>' + formatPrice(shipFee) + '</span></div>' +
          '<div class="row" style="font-weight:700;"><span>Grand Total</span><span style="color:var(--accent-gold);">' + formatPrice(Number(o.total)) + '</span></div>' +
          '<div class="row" style="margin-bottom:0;"><span>' + new Date(o.created_at).toLocaleDateString() + '</span><span>' + o.item_count + ' item(s)</span></div>' +
          '</div></div>';
      }).join('');
      container.innerHTML = orderCards;
    });
  }

  // ─── ADMIN PANEL ────────────────────────────────────────────────────────

  let adminCharts = {};

  async function renderAdminPage() {
    if (!state.user || !state.user.is_admin) {
      navigateTo('home');
      return;
    }
    loadAdminDashboard();
    loadAdminJerseys();
    loadAdminSales();
    initAdminTabs();
  }

  function initAdminTabs() {
    document.querySelectorAll('.admin-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.admin-tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.admin-tab-content').forEach(c => c.classList.remove('active'));
        tab.classList.add('active');
        const content = document.getElementById('admin-' + tab.getAttribute('data-tab'));
        if (content) content.classList.add('active');
        if (tab.getAttribute('data-tab') === 'dashboard') loadAdminDashboard();
        if (tab.getAttribute('data-tab') === 'jerseys') loadAdminJerseys();
        if (tab.getAttribute('data-tab') === 'sales') loadAdminSales();
      });
    });
  }

  async function loadAdminDashboard() {
    try {
      const summary = await apiGet('/api/admin/sales/summary');
      document.getElementById('stat-today-rev').textContent = formatPrice(summary.today?.revenue_today || 0);
      document.getElementById('stat-today-orders').textContent = summary.today?.orders_today || 0;
      document.getElementById('stat-month-rev').textContent = formatPrice(summary.thisMonth?.revenue_month || 0);
      document.getElementById('stat-total-rev').textContent = formatPrice(summary.total?.total_revenue || 0);
      document.getElementById('stat-total-orders').textContent = summary.total?.total_orders || 0;
      document.getElementById('stat-pending').textContent = summary.pendingOrders || 0;

      const sales = await apiGet('/api/admin/sales?period=month');
      renderRevenueChart(sales.dailySales || []);
      renderTopSellersChart(sales.topSellers || []);
      renderRecentOrders(sales.recentOrders || []);
    } catch (e) { console.error('Admin dashboard error:', e); }
  }

  function renderRevenueChart(dailySales) {
    const canvas = document.getElementById('chart-revenue');
    if (!canvas) return;
    if (adminCharts.revenue) { adminCharts.revenue.destroy(); }
    const ctx = canvas.getContext('2d');
    adminCharts.revenue = new Chart(ctx, {
      type: 'line',
      data: {
        labels: dailySales.map(d => { const dt = new Date(d.date); return (dt.getMonth()+1)+'/'+dt.getDate(); }),
        datasets: [{
          label: 'Revenue (DHS)',
          data: dailySales.map(d => Number(d.revenue)),
          borderColor: '#f5b042',
          backgroundColor: 'rgba(245,176,66,0.1)',
          fill: true,
          tension: 0.3,
          pointRadius: 3,
        }]
      },
      options: {
        responsive: true,
        plugins: { legend: { labels: { color: '#aaa' } } },
        scales: {
          x: { ticks: { color: '#666' }, grid: { color: 'rgba(255,255,255,0.05)' } },
          y: { ticks: { color: '#666', callback: v => v + ' DHS' }, grid: { color: 'rgba(255,255,255,0.05)' } }
        }
      }
    });
  }

  function renderTopSellersChart(topSellers) {
    const canvas = document.getElementById('chart-sellers');
    if (!canvas) return;
    if (adminCharts.sellers) { adminCharts.sellers.destroy(); }
    const ctx = canvas.getContext('2d');
    const labels = topSellers.map(s => (s.team_name + ' ' + s.name).substring(0, 25));
    adminCharts.sellers = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [{
          label: 'Units Sold',
          data: topSellers.map(s => Number(s.units_sold)),
          backgroundColor: '#f5b042',
          borderRadius: 4,
        }]
      },
      options: {
        responsive: true,
        indexAxis: 'y',
        plugins: { legend: { labels: { color: '#aaa' } } },
        scales: {
          x: { ticks: { color: '#666' }, grid: { color: 'rgba(255,255,255,0.05)' } },
          y: { ticks: { color: '#aaa', font: { size: 10 } }, grid: { display: false } }
        }
      }
    });
  }

  function renderRecentOrders(orders) {
    const container = document.getElementById('admin-recent-orders');
    if (!container) return;
    if (!orders.length) {
      container.innerHTML = '<div class="cart-empty"><p>No orders yet.</p></div>';
      return;
    }
    container.innerHTML = '<div class="admin-table-wrapper"><table class="admin-table"><thead><tr><th>ID</th><th>Customer</th><th>Subtotal</th><th>Printing</th><th>Shipping</th><th>Total</th><th>Status</th><th>Method</th><th>Payment Status</th><th>Date</th></tr></thead><tbody>' +
      orders.map(o => '<tr><td>#' + o.id + '</td><td>' + (o.customer_name || 'Guest') + '</td>' +
      '<td>' + formatPrice(o.subtotal || 0) + '</td>' +
      '<td>' + (Number(o.name_printing_fee || 0) > 0 ? formatPrice(o.name_printing_fee) : '—') + '</td>' +
      '<td>' + formatPrice(o.delivery_fee != null ? o.delivery_fee : PRICING.delivery) + '</td>' +
      '<td style="font-weight:700;color:var(--accent-gold);">' + formatPrice(o.total) + '</td>' +
      '<td style="color:var(--green);text-transform:uppercase;">' + o.status + '</td>' +
      '<td style="text-transform:uppercase;">' + (o.payment_method || '—').toUpperCase() + '</td>' +
      '<td style="text-transform:uppercase;">' + o.payment_status + '</td>' +
      '<td>' + new Date(o.created_at).toLocaleDateString() + '</td></tr>').join('') +
      '</tbody></table></div>';
  }

  // ─── ADMIN JERSEYS ──────────────────────────────────────────────────────

  async function loadAdminJerseys() {
    const tbody = document.getElementById('admin-jersey-list');
    if (!tbody) return;
    try {
      const jerseys = await apiGet('/api/admin/jerseys');
      if (!jerseys.length) {
        tbody.innerHTML = '<tr><td colspan="8"><div class="cart-empty"><p>No jerseys found.</p></div></td></tr>';
        return;
      }
      tbody.innerHTML = jerseys.map(j => {
        const img = j.image_url ? '<img src="' + j.image_url + '" class="jersey-thumb" onerror="this.style.display=\'none\'">' : '<div class="jersey-placeholder-svg" style="width:40px;height:40px;"></div>';
        return '<tr>' +
          '<td>' + j.id + '</td>' +
          '<td>' + img + '</td>' +
          '<td><strong>' + j.name + '</strong></td>' +
          '<td>' + (j.team_name || '') + '</td>' +
          '<td>' + (j.season || '-') + '</td>' +
          '<td>' + (j.type || '-') + '</td>' +
          '<td>' + (j.featured ? '★' : '-') + '</td>' +
          '<td><button class="btn btn-small btn-outline admin-images-btn" data-id="' + j.id + '">Images</button> ' +
          '<button class="btn btn-small btn-danger" data-id="' + j.id + '" data-name="' + j.name.replace(/'/g, '\\\'') + '">Delete</button></td>' +
          '</tr>';
      }).join('');
      tbody.querySelectorAll('.btn-danger').forEach(btn => {
        btn.addEventListener('click', async () => {
          if (!confirm('Delete "' + btn.getAttribute('data-name') + '"?')) return;
          try {
            await apiPost('/api/admin/jerseys/' + btn.getAttribute('data-id'), {}, 'DELETE');
            loadAdminJerseys();
          } catch (e) { alert('Delete failed'); }
        });
      });
      tbody.querySelectorAll('.admin-images-btn').forEach(btn => {
        btn.addEventListener('click', () => openImageReorderModal(btn.getAttribute('data-id')));
      });
    } catch (e) { tbody.innerHTML = '<tr><td colspan="8">Error loading jerseys.</td></tr>'; }

    // Load teams for add form
    try {
      const teams = await apiGet('/api/admin/teams');
      const sel = document.getElementById('aj-team');
      sel.innerHTML = teams.map(t => '<option value="' + t.id + '">' + t.name + '</option>').join('');
    } catch (e) {}

    // Add jersey form events
    document.getElementById('admin-add-jersey-btn').addEventListener('click', () => {
      const form = document.getElementById('admin-jersey-form');
      form.style.display = form.style.display === 'none' ? 'block' : 'none';
    });
    document.getElementById('aj-cancel').addEventListener('click', () => {
      document.getElementById('admin-jersey-form').style.display = 'none';
    });
    document.getElementById('aj-submit').addEventListener('click', async () => {
      const team_id = document.getElementById('aj-team').value;
      const name = document.getElementById('aj-name').value.trim();
      if (!team_id || !name) { alert('Team and Name are required'); return; }
      const body = {
        team_id: parseInt(team_id),
        name: name,
        season: document.getElementById('aj-season').value.trim() || null,
        type: document.getElementById('aj-type').value || null,
        description: null,
        featured: document.getElementById('aj-featured').checked ? 1 : 0,
        image_urls: document.getElementById('aj-images').value.split('\n').map(s => s.trim()).filter(Boolean),
      };
      document.getElementById('aj-submit').textContent = 'Adding...';
      document.getElementById('aj-submit').disabled = true;
      try {
        await apiPost('/api/admin/jerseys', body);
        document.getElementById('admin-jersey-form').style.display = 'none';
        document.getElementById('aj-name').value = '';
        document.getElementById('aj-season').value = '';
        document.getElementById('aj-images').value = '';
        document.getElementById('aj-featured').checked = false;
        loadAdminJerseys();
      } catch (e) { alert('Failed to add jersey'); }
      document.getElementById('aj-submit').textContent = 'Add Jersey';
      document.getElementById('aj-submit').disabled = false;
    });
  }

  // ─── ADMIN SALES ─────────────────────────────────────────────────────────

  async function loadAdminSales() {
    try {
      const sales = await apiGet('/api/admin/sales?period=month');
      renderStatusChart(sales.statusBreakdown || []);

      const container = document.getElementById('admin-daily-sales');
      if (!container) return;
      const ds = sales.dailySales || [];
      if (!ds.length) {
        container.innerHTML = '<div class="cart-empty"><p>No sales data yet.</p></div>';
        return;
      }
      container.innerHTML = '<div class="admin-table-wrapper"><table class="admin-table"><thead><tr><th>Date</th><th>Orders</th><th>Revenue</th></tr></thead><tbody>' +
        ds.map(d => '<tr><td>' + d.date + '</td><td>' + d.order_count + '</td><td>$' + Number(d.revenue).toFixed(2) + '</td></tr>').join('') +
        '</tbody></table></div>';
    } catch (e) { console.error('Admin sales error:', e); }
  }

  function renderStatusChart(breakdown) {
    const canvas = document.getElementById('chart-status');
    if (!canvas) return;
    if (adminCharts.status) { adminCharts.status.destroy(); }
    const ctx = canvas.getContext('2d');
    const colors = { pending: '#f5b042', confirmed: '#22c55e', processing: '#3b82f6', shipped: '#8b5cf6', delivered: '#06b6d4', cancelled: '#ef4444' };
    adminCharts.status = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: breakdown.map(b => b.status),
        datasets: [{
          data: breakdown.map(b => Number(b.count)),
          backgroundColor: breakdown.map(b => colors[b.status] || '#666'),
        }]
      },
      options: {
        responsive: true,
        plugins: {
          legend: { labels: { color: '#aaa' } }
        }
      }
    });
  }

  // ─── IMAGE REORDER MODAL ──────────────────────────────────────────────────
  let reorderImages = [];
  let reorderJerseyId = null;

  async function openImageReorderModal(jerseyId) {
    reorderJerseyId = jerseyId;
    const overlay = document.getElementById('image-reorder-overlay');
    const list = document.getElementById('img-reorder-list');
    overlay.style.display = 'flex';
    list.innerHTML = '<p style="color:var(--text-2);">Loading images...</p>';
    try {
      reorderImages = await apiGet('/api/admin/jerseys/' + jerseyId + '/images');
      renderReorderList();
    } catch (e) {
      list.innerHTML = '<p style="color:var(--danger);">Failed to load images.</p>';
    }
  }

  function renderReorderList() {
    const list = document.getElementById('img-reorder-list');
    if (!reorderImages.length) {
      list.innerHTML = '<p style="color:var(--text-2);">No images found.</p>';
      return;
    }
    list.innerHTML = reorderImages.map((img, i) =>
      '<div class="reorder-card" data-idx="' + i + '" style="position:relative;background:var(--bg-2);border:1px solid var(--border);border-radius:var(--radius);overflow:hidden;">' +
        '<img src="' + proxyImg(img.image_url) + '" style="width:100%;height:120px;object-fit:cover;display:block;" onerror="this.style.display=\'none\'">' +
        '<div style="padding:6px;display:flex;justify-content:center;gap:4px;">' +
          '<button class="btn btn-tiny reorder-up" data-idx="' + i + '"' + (i === 0 ? ' disabled' : '') + ' title="Move up">&#9650;</button>' +
          '<button class="btn btn-tiny reorder-down" data-idx="' + i + '"' + (i === reorderImages.length - 1 ? ' disabled' : '') + ' title="Move down">&#9660;</button>' +
          (i === 0 ? '<span style="font-size:10px;color:var(--accent);line-height:26px;margin-left:4px;">FRONT</span>' : '') +
        '</div>' +
      '</div>'
    ).join('');
    list.querySelectorAll('.reorder-up').forEach(btn => {
      btn.addEventListener('click', () => moveImage(parseInt(btn.dataset.idx), -1));
    });
    list.querySelectorAll('.reorder-down').forEach(btn => {
      btn.addEventListener('click', () => moveImage(parseInt(btn.dataset.idx), 1));
    });
  }

  function moveImage(idx, dir) {
    const newIdx = idx + dir;
    if (newIdx < 0 || newIdx >= reorderImages.length) return;
    const temp = reorderImages[idx];
    reorderImages[idx] = reorderImages[newIdx];
    reorderImages[newIdx] = temp;
    renderReorderList();
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('img-reorder-close').addEventListener('click', () => {
      document.getElementById('image-reorder-overlay').style.display = 'none';
    });
    document.getElementById('image-reorder-overlay').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) e.currentTarget.style.display = 'none';
    });
    document.getElementById('img-reorder-save').addEventListener('click', async () => {
      try {
        await apiPost('/api/admin/jerseys/' + reorderJerseyId + '/images/reorder', {
          imageIds: reorderImages.map(img => img.id)
        }, 'PUT');
        document.getElementById('image-reorder-overlay').style.display = 'none';
        loadAdminJerseys();
      } catch (e) {
        alert('Failed to save order.');
      }
    });
  });

  function updatePricingInfoStrip() {
    const fanEl = document.getElementById('price-fan');
    const playerEl = document.getElementById('price-player');
    const retroEl = document.getElementById('price-retro');
    const delivEl = document.getElementById('price-delivery');
    const customEl = document.getElementById('price-custom');
    if (fanEl) fanEl.innerHTML = `${formatPrice(PRICING.fan)} <span class="pricing-was">${formatPrice(PRICING.wasFan)}</span>`;
    if (playerEl) playerEl.innerHTML = `${formatPrice(PRICING.player)} <span class="pricing-was">${formatPrice(PRICING.wasPlayer)}</span>`;
    if (retroEl) retroEl.innerHTML = `${formatPrice(PRICING.retro)} <span class="pricing-was">${formatPrice(PRICING.wasRetro)}</span>`;
    if (delivEl) delivEl.textContent = formatPrice(PRICING.delivery);
    if (customEl) customEl.textContent = '+' + formatPrice(PRICING.namePrinting);
  }

  function initCategoryFilters() {
    document.querySelectorAll('#category-filter-bar .cat-filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const cat = btn.getAttribute('data-category') || 'all';
        state.activeCategory = cat;
        loadCatalogJerseys(cat, null, state.activeSubcategory, state.activeTeamFilter);
      });
    });

    const teamSelect = document.getElementById('catalog-team-filter');
    if (teamSelect) {
      teamSelect.addEventListener('change', (e) => {
        state.activeTeamFilter = e.target.value || 'all';
        renderCatalogState();
      });
    }

    document.querySelectorAll('#home-filter-bar .cat-filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#home-filter-bar .cat-filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const filter = btn.getAttribute('data-filter') || 'all';
        loadFeaturedJerseys(filter);
      });
    });

    document.querySelectorAll('#teams-filter-bar .cat-filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeTeamsGroup = btn.getAttribute('data-team-group') || 'all';
        renderTeamsList();
      });
    });
  }

  // ─── INIT ───────────────────────────────────────────────────────────────

  updatePricingInfoStrip();
  initCategoryFilters();

  // Check if user is already logged in
  checkAuth().then(() => {
    // Handle Ziina Checkout return (full page redirect)
    const urlParams = new URLSearchParams(window.location.search);
    const checkoutStatus = urlParams.get('checkout');
    const orderId = urlParams.get('order_id');

    if (checkoutStatus === 'success' && orderId) {
      state.cart = [];
      saveCart();
      updateCartCount();
      state.checkoutId = null;

      navigateTo('order-confirmed');
      renderOrderConfirmation(orderId);
      window.history.replaceState({}, '', window.location.pathname);
    } else if (checkoutStatus === 'cancel' || checkoutStatus === 'failed') {
      const msg = document.createElement('div');
      msg.style.cssText = 'position:fixed;top:100px;left:50%;transform:translateX(-50%);background:#ef4444;color:white;padding:16px 32px;border-radius:12px;z-index:9999;font-weight:600;letter-spacing:0.5px;';
      msg.textContent = checkoutStatus === 'cancel'
        ? 'Payment cancelled. Your cart items are still saved.'
        : 'Payment failed. Please try again.';
      document.body.appendChild(msg);
      setTimeout(() => msg.remove(), 4000);
      window.history.replaceState({}, '', window.location.pathname);
      navigateTo('cart');
    } else {
      navigateTo('home');
    }
  });
});

