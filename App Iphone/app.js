'use strict';

// ============================================================
// Bar Sergio's - App Cliente para iPhone (PWA)
// Conectada en tiempo real al mismo Firebase que Android y Admin
// ============================================================

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCTjocpYrYYgKEKiRENkdqjA1cYVfg2pEo",
  authDomain: "bar-sergios-fidelizacion.firebaseapp.com",
  projectId: "bar-sergios-fidelizacion",
  storageBucket: "bar-sergios-fidelizacion.firebasestorage.app",
  messagingSenderId: "301179739189",
  appId: "1:301179739189:android:88c517a07bcbd742cae57c"
};

const DEFAULT_FAMILIES = [
  { id: 'DESAYUNOS', name: 'Desayunos', iconEmoji: '🥐', order: 0, imageBase64: '' },
  { id: 'BOCADILLOS', name: 'Bocadillos', iconEmoji: '🥖', order: 1, imageBase64: '' },
  { id: 'VERMUTS', name: 'Vermuts', iconEmoji: '🍸', order: 2, imageBase64: '' },
  { id: 'TAPAS', name: 'Tapas', iconEmoji: '🥘', order: 3, imageBase64: '' },
  { id: 'TORRADAS', name: 'Torradas', iconEmoji: '🍞', order: 4, imageBase64: '' },
  { id: 'TABLAS', name: 'Tablas', iconEmoji: '🧀', order: 5, imageBase64: '' },
  { id: 'PLATOS_ESPECIALES', name: 'Platos Especiales', iconEmoji: '🍽️', order: 6, imageBase64: '' },
  { id: 'ARROZ', name: 'Tapa de Arroz', iconEmoji: '🍲', order: 7, imageBase64: '' },
  { id: 'CROQUETAS', name: 'Croquetas', iconEmoji: '🥟', order: 8, imageBase64: '' },
  { id: 'POSTRES', name: 'Postres', iconEmoji: '🍰', order: 9, imageBase64: '' }
];

const SESSION_UID_KEY = 'bs_iphone_session_uid';
const SESSION_PROFILE_KEY = 'bs_iphone_cached_profile';

const state = {
  user: null,
  sessionUid: null,
  activeListenUid: null,
  profile: null,
  menuFamilies: DEFAULT_FAMILIES.slice(),
  menuItems: [],
  selectedFamilyId: 'TODOS',
  rewards: [],
  selectedRewardCat: 'TODOS',
  promotions: [],
  events: [],
  showPastEvents: false,
  globalNotices: [],
  userNotices: [],
  history: [],
  coupons: [],
  tableServiceEnabled: true,
  adsEnabled: true,
  adBanners: [],
  adBannerIndex: 0,
  adCarouselTimer: null,
  authMode: 'login',
  selectedRating: 5,
  unsubs: []
};

let auth = null;
let db = null;

function getActiveUid() {
  return state.user?.uid || state.sessionUid || null;
}

function saveLocalSession(uid, profile) {
  if (!uid) return;
  state.sessionUid = uid;
  try {
    localStorage.setItem(SESSION_UID_KEY, uid);
    if (profile) {
      localStorage.setItem(SESSION_PROFILE_KEY, JSON.stringify(profile));
    }
  } catch (_) {}
}

function clearLocalSession() {
  state.sessionUid = null;
  state.activeListenUid = null;
  try {
    localStorage.removeItem(SESSION_UID_KEY);
    localStorage.removeItem(SESSION_PROFILE_KEY);
  } catch (_) {}
}

function loadCachedProfile() {
  try {
    const raw = localStorage.getItem(SESSION_PROFILE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

// --- Helpers ---
function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toImgSrc(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const t = raw.trim();
  if (!t || t.startsWith('drawable://')) return '';
  if (t.startsWith('http://') || t.startsWith('https://') || t.startsWith('data:image')) return t;
  return 'data:image/jpeg;base64,' + t;
}

function calculateTier(points) {
  if (points <= 5000) return { tier: 'Amigo de Barra', next: 5000 };
  if (points <= 10000) return { tier: 'Maestro del Vermut', next: 10000 };
  return { tier: "Leyenda de Sergio's", next: 30000 };
}

function timeAgo(ts) {
  if (!ts) return 'Reciente';
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  if (mins < 2) return 'Ahora';
  if (mins < 60) return `Hace ${mins} min`;
  if (hours < 24) return `Hace ${hours} h`;
  if (days < 7) return `Hace ${days} d`;
  return new Date(ts).toLocaleDateString('es-ES');
}

function showToast(msg, isError = false) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.toggle('error', isError);
  el.classList.add('show');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.remove('show'), 3200);
}

// --- Navigation & Modals ---
const SCREEN_TITLES = {
  home: "Bar Sergio's",
  menu: 'Carta del Bar',
  rewards: 'Canjear Premios',
  promotions: 'Promociones',
  events: 'Eventos',
  notices: 'Novedades y Avisos',
  profile: 'Mi Perfil'
};

window.navigateTo = function (screenId) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  const target = document.getElementById('screen-' + screenId);
  if (target) target.classList.add('active');

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.screen === screenId);
  });

  document.getElementById('topbarTitle').textContent = SCREEN_TITLES[screenId] || "Bar Sergio's";
  window.scrollTo({ top: 0, behavior: 'instant' });

  if (screenId === 'notices') {
    markAllNoticesReadLocally();
  }
};

window.openModal = function (id) {
  document.getElementById(id)?.classList.add('open');
};

window.closeModal = function (id) {
  document.getElementById(id)?.classList.remove('open');
};

window.closeModalOnBackdrop = function (e, id) {
  if (e.target && e.target.id === id) closeModal(id);
};

window.openInstallModal = function () {
  const ua = window.navigator.userAgent || '';
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isChromeIos = isIos && /CriOS/i.test(ua);
  const isInAppBrowser = isIos && /WhatsApp|FBAN|FBAV|Instagram|Line|TikTok/i.test(ua);

  const warn = document.getElementById('inAppBrowserWarning');
  const chromePtr = document.getElementById('chromeIosPointerTop');
  const safariPtr = document.getElementById('safariIosPointerBottom');
  const step1 = document.getElementById('installStep1Text');
  const title = document.getElementById('installModalTitle');

  if (warn) warn.style.display = isInAppBrowser ? 'block' : 'none';

  const shareSvg = `<span class="ios-share-icon" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 8 5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg></span>`;

  if (isChromeIos) {
    if (title) title.textContent = '📲 Añadir desde Chrome (iPhone)';
    if (chromePtr) chromePtr.style.display = 'block';
    if (safariPtr) safariPtr.style.display = 'none';
    if (step1) {
      step1.innerHTML = `En <strong>Chrome</strong>, pulsa el botón <strong>Compartir</strong> ${shareSvg} situado en la <strong>barra superior derecha</strong> (junto a la dirección web).`;
    }
  } else {
    if (title) title.textContent = '📲 Añadir a tu iPhone';
    if (chromePtr) chromePtr.style.display = 'none';
    if (safariPtr) safariPtr.style.display = isInAppBrowser ? 'none' : 'block';
    if (step1) {
      step1.innerHTML = `Pulsa el botón <strong>Compartir</strong> ${shareSvg} en la barra inferior de <strong>Safari</strong> (o arriba a la derecha si usas <strong>Chrome</strong>).`;
    }
  }

  openModal('installModal');
};

window.copyAppUrlForBrowser = async function () {
  const url = window.location.href;
  try {
    await navigator.clipboard.writeText(url);
    showToast('✅ Enlace copiado. Ábrelo en Safari o Chrome y pulsa Compartir.');
  } catch (_) {
    prompt('Copia este enlace y ábrelo en Safari o Chrome:', url);
  }
};

// --- iOS PWA Install Detection ---
function setupIosInstallPrompt() {
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const ua = window.navigator.userAgent || '';
  const isIos = /iPhone|iPad|iPod/i.test(ua);

  if (!isStandalone) {
    document.getElementById('btnInstallHeader').style.display = 'inline-flex';
    if (isIos) {
      document.getElementById('iosInstallBanner').classList.remove('hidden');
    }
  }
}

// --- Firebase Bootstrap ---
function initFirebase() {
  if (!window.firebase) {
    showToast('Error cargando Firebase. Revisa tu conexión.', true);
    return;
  }
  if (!firebase.apps.length) {
    firebase.initializeApp(FIREBASE_CONFIG);
  }
  auth = firebase.auth();
  db = firebase.firestore();

  // Forzar persistencia LOCAL en iOS Safari / PWA
  auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {});

  listenPublicCollections();

  // Restaurar sesión guardada inmediatamente al abrir el acceso directo en iPhone
  // (evita que iOS PWA pida volver a entrar con Google al cerrar/abrir el acceso directo)
  const savedUid = (() => {
    try { return localStorage.getItem(SESSION_UID_KEY); } catch (_) { return null; }
  })();
  if (savedUid) {
    state.sessionUid = savedUid;
    const cached = loadCachedProfile();
    if (cached) {
      state.profile = cached;
      renderProfileAndHome();
    }
    attachVerifiedUserSession(savedUid);
  }

  // Procesar resultado si regresamos de Google Sign-In por redirect (iOS Safari / PWA)
  auth.getRedirectResult()
    .then(async (result) => {
      if (result && result.user) {
        saveLocalSession(result.user.uid, null);
        await ensureGoogleUserProfile(result.user);
      }
    })
    .catch((e) => {
      if (e && e.code !== 'auth/no-auth-event') {
        showToast(mapGoogleAuthError(e), true);
      }
    });

  auth.onAuthStateChanged(async (user) => {
    state.user = user || null;
    if (!user) {
      // Si el usuario tiene sesión persistida en iPhone PWA (no pulsó Cerrar sesión), mantenerla activa
      if (state.sessionUid) {
        attachVerifiedUserSession(state.sessionUid);
        return;
      }
      clearUserListeners();
      state.profile = null;
      state.userNotices = [];
      state.history = [];
      state.coupons = [];
      renderAll();
      return;
    }

    saveLocalSession(user.uid, state.profile);
    await ensureGoogleUserProfile(user, true);
    await attachVerifiedUserSession(user.uid);
  });
}

async function attachVerifiedUserSession(uid) {
  if (!uid || !db) return;
  if (state.activeListenUid === uid && state.unsubs.length > 0) return;

  // Comprobar si el socio fue eliminado desde la App Admin
  try {
    const delDoc = await db.collection('deleted_users').doc(uid).get();
    if (delDoc.exists) {
      clearUserListeners();
      clearLocalSession();
      state.profile = null;
      await auth.signOut().catch(() => {});
      renderAll();
      showToast('Esta cuenta fue eliminada por el administrador.', true);
      return;
    }
  } catch (_) {}

  clearUserListeners();
  state.activeListenUid = uid;
  listenUserCollections(uid);
}

function mapGoogleAuthError(e) {
  if (!e) return 'No se pudo iniciar sesión con Google.';
  if (e.code === 'auth/unauthorized-domain') {
    return 'Autoriza el dominio dirneetapp.github.io en Firebase Console → Authentication → Settings.';
  }
  if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') {
    return 'Inicio de sesión con Google cancelado.';
  }
  return e.message || 'Error al acceder con Google.';
}

async function ensureGoogleUserProfile(user, silentIfExists = false) {
  if (!user || !db) return;
  try {
    const userRef = db.collection('users').doc(user.uid);
    const snap = await userRef.get();
    if (snap.exists) {
      if (!silentIfExists) {
        showToast(`👋 ¡Hola de nuevo, ${snap.data()?.name || user.displayName || 'Socio'}!`);
      }
      return;
    }

    const now = Date.now();
    const memberNumber = '#BS-' + Math.floor(1000 + Math.random() * 9000);
    const displayName = (user.displayName || '').trim() || (user.email ? user.email.split('@')[0] : 'Socio Sergio\'s');

    await db.collection('deleted_users').doc(user.uid).delete().catch(() => {});
    await userRef.set({
      uid: user.uid,
      name: displayName,
      email: (user.email || '').trim().toLowerCase(),
      phone: (user.phoneNumber || '').trim(),
      points: 50,
      nextTierPoints: 5000,
      tier: 'Amigo de Barra',
      memberNumber,
      notificationsEnabled: true,
      language: 'Español',
      birthDate: '',
      lastWheelSpinTimestamp: 0,
      createdAt: now
    });

    await userRef.collection('history').add({
      id: 'h_welcome_' + now,
      dateText: 'Hoy',
      title: '🎉 Regalo de Bienvenida Club Sergio\'s',
      price: 0,
      pointsChange: 50,
      category: 'TODO',
      timestamp: now
    });

    showToast('🎉 ¡Bienvenido con Google! +50 piticlines añadidos a tu carnet.');
  } catch (e) {
    console.error('Error creating Google profile:', e);
  }
}

window.signInWithGoogle = async function () {
  if (!auth) {
    showToast('Conectando con Firebase, inténtalo en un segundo...', true);
    return;
  }
  const provider = new firebase.auth.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {});
    // Usar signInWithPopup primero (en iOS Safari 16+ funciona mucho mejor que redirect,
    // ya que Safari ITP bloquea cookies cross-domain de firebaseapp.com en redirects)
    const result = await auth.signInWithPopup(provider);
    closeModal('authModal');
    if (result && result.user) {
      saveLocalSession(result.user.uid, null);
      await ensureGoogleUserProfile(result.user);
      await attachVerifiedUserSession(result.user.uid);
    }
  } catch (e) {
    if (
      e.code === 'auth/popup-blocked' ||
      e.code === 'auth/operation-not-supported-in-this-environment'
    ) {
      try {
        showToast('Redirigiendo a Google...');
        await auth.signInWithRedirect(provider);
        return;
      } catch (redirectErr) {
        showToast(mapGoogleAuthError(redirectErr), true);
        return;
      }
    }
    showToast(mapGoogleAuthError(e), true);
  }
};

function clearUserListeners() {
  state.unsubs.forEach((u) => { try { u(); } catch (_) {} });
  state.unsubs = [];
}

function listenPublicCollections() {
  // 1. Familias dinámicas
  db.collection('config').doc('menu_families').onSnapshot((snap) => {
    if (snap.exists) {
      const raw = snap.data()?.families;
      if (Array.isArray(raw) && raw.length > 0) {
        state.menuFamilies = raw
          .filter((f) => f && f.id && f.name)
          .map((f, idx) => ({
            id: String(f.id).trim(),
            name: String(f.name).trim(),
            iconEmoji: f.iconEmoji || '🍽️',
            order: typeof f.order === 'number' ? f.order : idx,
            imageBase64: f.imageBase64 || ''
          }))
          .sort((a, b) => a.order - b.order);
      }
    }
    renderMenuFamilies();
    renderMenu();
  });

  // 2. Carta de platos
  db.collection('menu').onSnapshot((snaps) => {
    state.menuItems = snaps.docs.map((doc) => {
      const d = doc.data() || {};
      return {
        id: d.id || doc.id,
        name: d.name || '',
        description: d.description || '',
        price: Number(d.price || 0),
        categoryId: d.category || 'TAPAS',
        iconEmoji: d.iconEmoji || '🍽️',
        isPopular: !!d.isPopular,
        isAvailable: d.isAvailable !== false,
        isOutOfStock: !!d.isOutOfStock,
        isNew: !!d.isNew,
        imageBase64: d.imageBase64 || '',
        order: Number(d.order ?? d.updatedAt ?? 0)
      };
    }).filter((i) => i.name && i.isAvailable).sort((a, b) => a.order - b.order);
    renderMenu();
  });

  // 3. Recompensas
  db.collection('rewards').onSnapshot((snaps) => {
    state.rewards = snaps.docs.map((doc) => {
      const d = doc.data() || {};
      return {
        id: d.id || doc.id,
        title: d.title || '',
        pointsRequired: Number(d.pointsRequired || 500),
        category: d.category || 'COMIDA',
        description: d.description || '',
        iconEmoji: d.iconEmoji || '🎁',
        voucherCode: d.voucherCode || ('CANJE-' + doc.id),
        isAvailable: d.isAvailable !== false
      };
    }).filter((r) => r.title && r.isAvailable).sort((a, b) => a.pointsRequired - b.pointsRequired);
    renderRewards();
  });

  // 4. Promociones (con programación de días, horario y fechas)
  db.collection('promotions').onSnapshot((snaps) => {
    state.promotions = snaps.docs.map((doc) => {
      const d = doc.data() || {};
      const validDays = Array.isArray(d.validDays) && d.validDays.length
        ? d.validDays.map(Number).filter((n) => n >= 1 && n <= 7)
        : [1, 2, 3, 4, 5, 6, 7];
      return {
        id: d.id || doc.id,
        title: d.title || '',
        subtitle: d.subtitle || '',
        description: d.description || '',
        discountTag: d.discountTag || 'OFERTA',
        iconEmoji: d.iconEmoji || '🔥',
        validUntil: d.validUntil || '',
        isHero: !!d.isHero,
        isActive: d.isActive !== false,
        scheduleEnabled: !!d.scheduleEnabled,
        validDays,
        startTime: d.startTime || '',
        endTime: d.endTime || '',
        startDate: d.startDate || '',
        endDate: d.endDate || '',
        hideOutsideSchedule: d.hideOutsideSchedule !== false,
        order: Number(d.order ?? d.updatedAt ?? 0)
      };
    }).filter((p) => p.title && p.isActive).sort((a, b) => a.order - b.order);
    renderPromotions();
    renderHomeHeroPromo();
  });

  // 5. Eventos (refleja exactamente Firestore, incluyendo lista vacía)
  db.collection('events').onSnapshot((snaps) => {
    state.events = snaps.docs.map((doc) => {
      const d = doc.data() || {};
      const attendees = Array.isArray(d.attendees) ? d.attendees.map(String) : [];
      return {
        id: d.id || doc.id,
        title: d.title || '',
        dateText: d.dateText || '',
        timeText: d.timeText || '',
        description: d.description || '',
        iconEmoji: d.iconEmoji || '🎸',
        isPast: !!d.isPast,
        attendees,
        order: Number(d.order ?? d.createdAt ?? 0)
      };
    }).filter((e) => e.title).sort((a, b) => a.order - b.order);
    renderEvents();
  });

  // 6. Comunicados masivos del Bar
  db.collection('broadcast_notifications').onSnapshot((snaps) => {
    state.globalNotices = snaps.docs.map((doc) => {
      const d = doc.data() || {};
      return {
        id: d.id || doc.id,
        title: d.title || 'Aviso del Bar',
        message: d.message || '',
        iconEmoji: d.iconEmoji || '📢',
        timestamp: Number(d.timestamp || 0)
      };
    }).sort((a, b) => b.timestamp - a.timestamp);
    renderNotices();
  });

  // 7. Configuración en tiempo real (Servicio en mesa + Publicidad)
  db.collection('config').doc('app_settings').onSnapshot((snap) => {
    if (snap.exists) {
      const d = snap.data() || {};
      state.tableServiceEnabled = d.tableServiceEnabled !== false;
      state.adsEnabled = d.adsEnabled !== false;
      const rawAds = Array.isArray(d.adBanners) ? d.adBanners : [];
      state.adBanners = rawAds
        .filter((b) => b && b.isActive !== false && (String(b.title || '').trim() || String(b.imageBase64OrUrl || '').trim()))
        .sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
    }
    const tableTile = document.getElementById('tileTableService');
    if (tableTile) tableTile.style.display = state.tableServiceEnabled ? 'flex' : 'none';
    renderHomeAds();
  });
}

function listenUserCollections(uid) {
  // Perfil en tiempo real
  state.unsubs.push(
    db.collection('users').doc(uid).onSnapshot((snap) => {
      if (!snap.exists) return;
      const d = snap.data() || {};
      const pts = Number(d.points || 0);
      const t = calculateTier(pts);
      state.profile = {
        uid,
        name: d.name || 'Socio Sergio\'s',
        email: d.email || state.user?.email || '',
        phone: d.phone || '',
        points: pts,
        tier: d.tier || t.tier,
        nextTierPoints: Number(d.nextTierPoints || t.next),
        memberNumber: d.memberNumber || ('#BS-' + uid.slice(0, 4).toUpperCase()),
        birthDate: d.birthDate || ''
      };
      saveLocalSession(uid, state.profile);
      renderProfileAndHome();
      renderRewards();
      renderEvents();
    })
  );

  // Historial del socio
  state.unsubs.push(
    db.collection('users').doc(uid).collection('history')
      .orderBy('timestamp', 'desc')
      .limit(25)
      .onSnapshot((snaps) => {
        state.history = snaps.docs.map((doc) => doc.data() || {});
        renderProfileHistory();
      })
  );

  // Cupones del socio
  state.unsubs.push(
    db.collection('users').doc(uid).collection('coupons')
      .onSnapshot((snaps) => {
        state.coupons = snaps.docs.map((doc) => ({ id: doc.id, ...(doc.data() || {}) }))
          .filter((c) => !c.isUsed);
        renderProfileCoupons();
      })
  );

  // Notificaciones personales del socio
  state.unsubs.push(
    db.collection('users').doc(uid).collection('notifications')
      .orderBy('timestamp', 'desc')
      .limit(25)
      .onSnapshot((snaps) => {
        state.userNotices = snaps.docs.map((doc) => {
          const d = doc.data() || {};
          return {
            id: d.id || doc.id,
            title: d.title || 'Notificación',
            message: d.message || '',
            iconEmoji: d.iconEmoji || '⭐',
            timestamp: Number(d.timestamp || 0)
          };
        });
        renderNotices();
      })
  );
}

// --- Auth Actions ---
window.openAuthModal = function (mode) {
  switchAuthMode(mode || 'login');
  document.getElementById('authErrorMsg').style.display = 'none';
  openModal('authModal');
};

window.switchAuthMode = function (mode) {
  state.authMode = mode;
  const isReg = mode === 'register';
  document.getElementById('authModalTitle').textContent = isReg ? 'Únete al Club (+50 ptc)' : 'Entrar al Club';
  document.getElementById('registerExtraFields').style.display = isReg ? 'block' : 'none';
  document.getElementById('authSubmitBtn').textContent = isReg ? 'Crear Cuenta Gratis' : 'Entrar';
  document.getElementById('authTabLogin').classList.toggle('active', !isReg);
  document.getElementById('authTabRegister').classList.toggle('active', isReg);
};

window.submitAuthForm = async function (event) {
  event.preventDefault();
  const errEl = document.getElementById('authErrorMsg');
  const btn = document.getElementById('authSubmitBtn');
  errEl.style.display = 'none';

  const email = document.getElementById('authEmail').value.trim().toLowerCase();
  const pass = document.getElementById('authPass').value;

  btn.disabled = true;
  btn.textContent = 'Conectando...';

  try {
    await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {});
    if (state.authMode === 'register') {
      const name = document.getElementById('authName').value.trim();
      const phone = document.getElementById('authPhone').value.trim();
      if (!name) throw new Error('Introduce tu nombre.');
      if (phone.length < 9) throw new Error('Introduce un teléfono válido.');
      if (pass.length < 6) throw new Error('La contraseña debe tener al menos 6 caracteres.');

      const cred = await auth.createUserWithEmailAndPassword(email, pass);
      const uid = cred.user.uid;
      const memberNumber = '#BS-' + Math.floor(1000 + Math.random() * 9000);
      const now = Date.now();

      await db.collection('deleted_users').doc(uid).delete().catch(() => {});
      await db.collection('users').doc(uid).set({
        uid,
        name,
        email,
        phone,
        points: 50,
        nextTierPoints: 5000,
        tier: 'Amigo de Barra',
        memberNumber,
        notificationsEnabled: true,
        language: 'Español',
        birthDate: '',
        lastWheelSpinTimestamp: 0,
        createdAt: now
      });

      await db.collection('users').doc(uid).collection('history').add({
        id: 'h_welcome_' + now,
        dateText: 'Hoy',
        title: '🎉 Regalo de Bienvenida Club Sergio\'s',
        price: 0,
        pointsChange: 50,
        category: 'TODO',
        timestamp: now
      });

      saveLocalSession(uid, null);
      closeModal('authModal');
      showToast('🎉 ¡Bienvenido! +50 piticlines añadidos a tu carnet.');
    } else {
      const cred = await auth.signInWithEmailAndPassword(email, pass);
      if (cred && cred.user) {
        saveLocalSession(cred.user.uid, null);
        await attachVerifiedUserSession(cred.user.uid);
      }
      closeModal('authModal');
      showToast('👋 ¡Hola de nuevo en Bar Sergio\'s!');
    }
  } catch (e) {
    let msg = e.message || 'No se pudo completar el acceso.';
    if (e.code === 'auth/email-already-in-use') msg = 'Ese correo ya está registrado. Prueba a Iniciar Sesión.';
    if (e.code === 'auth/wrong-password' || e.code === 'auth/invalid-credential') msg = 'Correo o contraseña incorrectos.';
    if (e.code === 'auth/user-not-found') msg = 'No existe ninguna cuenta con ese correo.';
    errEl.textContent = msg;
    errEl.style.display = 'block';
  } finally {
    btn.disabled = false;
    btn.textContent = state.authMode === 'register' ? 'Crear Cuenta Gratis' : 'Entrar';
  }
};

window.logoutUser = async function () {
  clearUserListeners();
  clearLocalSession();
  state.profile = null;
  state.userNotices = [];
  state.history = [];
  state.coupons = [];
  await auth.signOut().catch(() => {});
  renderAll();
  showToast('Sesión cerrada correctamente.');
  navigateTo('home');
};

window.saveBirthDate = async function () {
  const uid = getActiveUid();
  if (!uid) return;
  const val = document.getElementById('profBirthDate').value.trim();
  try {
    await db.collection('users').doc(uid).update({ birthDate: val });
    showToast('🎂 Fecha de cumpleaños guardada.');
  } catch (e) {
    showToast('No se pudo guardar: ' + e.message, true);
  }
};

// --- QR Code Carnet ---
window.openQrModal = function () {
  if (!state.profile) {
    openAuthModal('login');
    return;
  }
  const box = document.getElementById('qrCodeBox');
  box.innerHTML = '';
  const qrPayload = state.profile.memberNumber || state.profile.uid;
  if (window.QRCode) {
    new QRCode(box, {
      text: qrPayload,
      width: 210,
      height: 210,
      colorDark: '#000000',
      colorLight: '#FFFFFF',
      correctLevel: QRCode.CorrectLevel.H
    });
  } else {
    box.innerHTML = `<div style="color:#000;font-weight:900;padding:24px;">${esc(qrPayload)}</div>`;
  }
  document.getElementById('qrMemberCodeText').textContent = state.profile.memberNumber;
  document.getElementById('qrMemberNameText').textContent = `${state.profile.name} · ${state.profile.points} piticlines`;
  openModal('qrModal');
};

// --- Redeem Reward (100% compatible con App Admin) ---
window.redeemReward = async function (rewardId) {
  const uid = getActiveUid();
  if (!state.profile || !uid) {
    openAuthModal('login');
    return;
  }
  const reward = state.rewards.find((r) => r.id === rewardId);
  if (!reward) return;

  if (state.profile.points < reward.pointsRequired) {
    showToast(`Te faltan ${reward.pointsRequired - state.profile.points} piticlines para este premio.`, true);
    return;
  }

  if (!confirm(`¿Canjear "${reward.title}" por ${reward.pointsRequired} piticlines?`)) return;

  try {
    const newPoints = state.profile.points - reward.pointsRequired;
    const t = calculateTier(newPoints);
    const now = Date.now();
    const txId = 'tx_' + now;

    await db.collection('users').doc(uid).update({
      points: newPoints,
      tier: t.tier,
      nextTierPoints: t.next
    });

    await db.collection('users').doc(uid).collection('history').add({
      id: 'h_' + now,
      dateText: 'Hoy',
      title: `Premio: ${reward.title}`,
      price: 0,
      pointsChange: -reward.pointsRequired,
      category: reward.category === 'COMIDA' ? 'COMIDA' : 'BEBIDAS',
      timestamp: now
    });

    await db.collection('users').doc(uid).collection('coupons').add({
      id: 'coup_' + now,
      title: reward.title,
      description: `Canje por ${reward.pointsRequired} piticlines`,
      iconEmoji: reward.iconEmoji,
      voucherCode: reward.voucherCode,
      dateEarned: 'Hoy',
      isUsed: false,
      timestamp: now
    });

    await db.collection('transactions').doc(txId).set({
      id: txId,
      clientId: uid,
      clientName: state.profile.name,
      memberNumber: state.profile.memberNumber,
      type: 'REWARD_REDEEMED',
      pointsDelta: -reward.pointsRequired,
      amountEuros: 0,
      note: `Canje: ${reward.title}`,
      timestamp: now,
      staffName: 'Canje Socio (iPhone)',
      status: 'PENDIENTE',
      voucherCode: reward.voucherCode
    });

    document.getElementById('redeemSuccessTitle').textContent = `¡${reward.title} canjeado!`;
    document.getElementById('redeemSuccessDesc').textContent = 'Muestra este código al camarero para que te sirva tu premio en barra.';
    document.getElementById('redeemSuccessCode').textContent = reward.voucherCode;
    openModal('redeemSuccessModal');
  } catch (e) {
    showToast('Error al canjear: ' + e.message, true);
  }
};

// --- Events RSVP ---
window.setEventsFilter = function (past) {
  state.showPastEvents = past;
  document.getElementById('tabEventsUpcoming').classList.toggle('active', !past);
  document.getElementById('tabEventsPast').classList.toggle('active', past);
  renderEvents();
};

window.toggleEventRsvp = async function (eventId) {
  const uid = getActiveUid();
  if (!uid) {
    openAuthModal('login');
    return;
  }
  const ev = state.events.find((e) => e.id === eventId);
  if (!ev) return;
  const isGoing = ev.attendees.includes(uid);
  try {
    await db.collection('events').doc(eventId).update({
      attendees: isGoing
        ? firebase.firestore.FieldValue.arrayRemove(uid)
        : firebase.firestore.FieldValue.arrayUnion(uid),
      rsvpsCount: firebase.firestore.FieldValue.increment(isGoing ? -1 : 1)
    });
    showToast(isGoing ? 'Has cancelado tu asistencia.' : '🎉 ¡Apuntado al evento!');
  } catch (e) {
    showToast('Error actualizando asistencia.', true);
  }
};

// --- Table Service, Reservations & Feedback ---
window.openTableCallModal = function () {
  if (!state.tableServiceEnabled) {
    showToast('El servicio en mesa está pausado en este momento.', true);
    return;
  }
  openModal('tableCallModal');
};

window.sendTableCall = async function (callType) {
  const tableNumber = document.getElementById('tableNumberInput').value.trim();
  if (!tableNumber) {
    showToast('Indica tu número de mesa primero.', true);
    return;
  }
  try {
    await db.collection('table_calls').add({
      tableNumber,
      type: callType,
      status: 'PENDIENTE',
      timestamp: Date.now(),
      userMemberNumber: state.profile?.memberNumber || '',
      userName: state.profile?.name || 'Cliente iPhone',
      userId: getActiveUid() || 'anon'
    });
    closeModal('tableCallModal');
    showToast('🛎️ ¡Aviso enviado a barra! Enseguida vamos.');
  } catch (e) {
    showToast('No se pudo enviar la llamada.', true);
  }
};

window.openReservationModal = function () {
  if (!getActiveUid()) { openAuthModal('login'); return; }
  const today = new Date().toISOString().split('T')[0];
  document.getElementById('resDate').value = today;
  openModal('reservationModal');
};

window.submitReservation = async function (event) {
  event.preventDefault();
  const uid = getActiveUid();
  if (!state.profile || !uid) return;
  try {
    await db.collection('table_reservations').add({
      name: state.profile.name,
      phone: state.profile.phone,
      guestsCount: Number(document.getElementById('resGuests').value || 2),
      dateText: document.getElementById('resDate').value,
      timeText: document.getElementById('resTime').value,
      notes: document.getElementById('resNotes').value.trim(),
      status: 'PENDIENTE',
      timestamp: Date.now(),
      userId: uid
    });
    closeModal('reservationModal');
    showToast('📅 Reserva enviada. Te confirmaremos pronto.');
  } catch (e) {
    showToast('Error enviando reserva.', true);
  }
};

window.openFeedbackModal = function () {
  if (!getActiveUid()) { openAuthModal('login'); return; }
  state.selectedRating = 5;
  renderRatingStars();
  document.getElementById('feedbackComment').value = '';
  openModal('feedbackModal');
};

function renderRatingStars() {
  const row = document.getElementById('ratingStarsRow');
  row.innerHTML = [1, 2, 3, 4, 5].map((n) => `
    <span style="cursor:pointer; color:${n <= state.selectedRating ? '#FFD700' : '#444'};" onclick="setRating(${n})">★</span>
  `).join('');
}

window.setRating = function (n) {
  state.selectedRating = n;
  renderRatingStars();
};

window.submitFeedback = async function () {
  if (!state.profile) return;
  try {
    await db.collection('customer_feedback').add({
      rating: state.selectedRating,
      comment: document.getElementById('feedbackComment').value.trim(),
      userName: state.profile.name,
      userMemberNumber: state.profile.memberNumber,
      timestamp: Date.now()
    });
    closeModal('feedbackModal');
    showToast('⭐ ¡Gracias por tu valoración!');
  } catch (e) {
    showToast('No se pudo enviar tu opinión.', true);
  }
};

// --- Renderers ---
function renderAll() {
  renderProfileAndHome();
  renderMenuFamilies();
  renderMenu();
  renderRewards();
  renderPromotions();
  renderHomeHeroPromo();
  renderHomeAds();
  renderEvents();
  renderNotices();
  renderProfileCoupons();
  renderProfileHistory();
}

function renderProfileAndHome() {
  const p = state.profile;
  document.getElementById('homeGuestCard').style.display = p ? 'none' : 'block';
  document.getElementById('homeMemberCard').style.display = p ? 'block' : 'none';
  document.getElementById('profileGuestBox').style.display = p ? 'none' : 'block';
  document.getElementById('profileLoggedBox').style.display = p ? 'block' : 'none';

  if (!p) {
    document.getElementById('rewardsPointsBalance').textContent = '0';
    return;
  }

  const pct = Math.min(100, Math.max(4, Math.round((p.points / Math.max(1, p.nextTierPoints)) * 100)));
  document.getElementById('memberTierPill').textContent = `👑 ${p.tier}`;
  document.getElementById('memberName').textContent = p.name;
  document.getElementById('memberCode').textContent = p.memberNumber;
  document.getElementById('memberPoints').textContent = p.points.toLocaleString('es-ES');
  document.getElementById('tierProgressFill').style.width = pct + '%';
  document.getElementById('tierProgressLabel').textContent = `Nivel actual (${pct}%)`;
  document.getElementById('tierNextTarget').textContent = `${p.nextTierPoints.toLocaleString('es-ES')} ptc`;

  document.getElementById('rewardsPointsBalance').textContent = p.points.toLocaleString('es-ES');
  document.getElementById('profName').textContent = p.name;
  document.getElementById('profMeta').textContent = `${p.memberNumber} · ${p.tier} · ${p.points} ptc`;
  const bdayInput = document.getElementById('profBirthDate');
  if (document.activeElement !== bdayInput) bdayInput.value = p.birthDate || '';
}

function stopAdCarousel() {
  if (state.adCarouselTimer) {
    clearInterval(state.adCarouselTimer);
    state.adCarouselTimer = null;
  }
}

function startAdCarousel() {
  stopAdCarousel();
  if (!state.adsEnabled || state.adBanners.length <= 1) return;
  state.adCarouselTimer = setInterval(() => {
    if (!state.adsEnabled || state.adBanners.length <= 1) {
      stopAdCarousel();
      return;
    }
    state.adBannerIndex = (state.adBannerIndex + 1) % state.adBanners.length;
    renderCurrentAdSlide();
  }, 4500);
}

window.selectAdSlide = function (idx) {
  if (!state.adBanners.length) return;
  state.adBannerIndex = ((idx % state.adBanners.length) + state.adBanners.length) % state.adBanners.length;
  renderCurrentAdSlide();
  startAdCarousel();
};

window.handleAdBannerClick = function (idx) {
  const ad = state.adBanners[idx];
  if (!ad || !ad.targetUrl) return;
  const url = String(ad.targetUrl).trim();
  if (!url) return;
  if (url.startsWith('app://')) {
    const target = url.replace('app://', '').toLowerCase();
    if (target.includes('menu')) navigateTo('menu');
    else if (target.includes('reward')) navigateTo('rewards');
    else if (target.includes('promo')) navigateTo('promotions');
    else if (target.includes('event')) navigateTo('events');
    else if (target.includes('notice') || target.includes('news')) navigateTo('notices');
    else navigateTo('profile');
  } else if (url.startsWith('http://') || url.startsWith('https://')) {
    window.open(url, '_blank', 'noopener');
  }
};

function renderCurrentAdSlide() {
  const box = document.getElementById('homeAdContainer');
  if (!box) return;
  if (!state.adsEnabled || !state.adBanners.length) {
    box.innerHTML = '';
    return;
  }
  if (state.adBannerIndex >= state.adBanners.length) {
    state.adBannerIndex = 0;
  }
  const idx = state.adBannerIndex;
  const ad = state.adBanners[idx];
  const img = toImgSrc(ad.imageBase64OrUrl);
  const accent = /^#[0-9A-Fa-f]{6}$/.test((ad.accentColorHex || '').trim())
    ? ad.accentColorHex.trim()
    : '#8CFF00';

  const dotsHtml = state.adBanners.length > 1
    ? `<div class="ad-dots">${state.adBanners.map((_, i) => `
        <button type="button" class="ad-dot ${i === idx ? 'active' : ''}" aria-label="Banner ${i + 1}" onclick="selectAdSlide(${i})"></button>
      `).join('')}</div>`
    : '';

  const hasTextContent = Boolean(
    String(ad.title || '').trim() ||
    String(ad.subtitle || '').trim() ||
    (String(ad.ctaText || '').trim() && String(ad.targetUrl || '').trim())
  );

  box.innerHTML = `
    <div class="ad-carousel" id="adCarouselTouch">
      <div class="ad-card" style="border-color:${accent}88; ${ad.targetUrl ? 'cursor:pointer;' : ''}" ${ad.targetUrl ? `onclick="handleAdBannerClick(${idx})"` : ''}>
        ${img ? `<img src="${esc(img)}" alt="${esc(ad.title || 'Publicidad Bar Sergios')}" />` : ''}
        ${hasTextContent ? `
          <div class="ad-body">
            <div class="row-between">
              ${ad.sponsorTag ? `<span class="tag" style="background:${accent}26; color:${accent};">${esc(ad.sponsorTag)}</span>` : '<span></span>'}
              ${ad.ctaText && ad.targetUrl ? `<span class="small" style="color:${accent}; font-weight:800;">${esc(ad.ctaText)} ➜</span>` : ''}
            </div>
            ${ad.title ? `<div style="font-size:15px; font-weight:900; margin-top:6px;">${esc(ad.title)}</div>` : ''}
            ${ad.subtitle ? `<div class="small muted" style="margin-top:3px;">${esc(ad.subtitle)}</div>` : ''}
          </div>
        ` : ''}
      </div>
      ${dotsHtml}
    </div>
  `;

  // Deslizamiento táctil (swipe) para iPhone
  if (state.adBanners.length > 1) {
    const touchEl = document.getElementById('adCarouselTouch');
    let startX = 0;
    if (touchEl) {
      touchEl.addEventListener('touchstart', (e) => {
        startX = e.touches[0]?.clientX || 0;
      }, { passive: true });
      touchEl.addEventListener('touchend', (e) => {
        const endX = e.changedTouches[0]?.clientX || 0;
        const delta = endX - startX;
        if (Math.abs(delta) > 40) {
          selectAdSlide(delta < 0 ? state.adBannerIndex + 1 : state.adBannerIndex - 1);
        }
      }, { passive: true });
    }
  }
}

function renderHomeAds() {
  if (!state.adsEnabled || !state.adBanners.length) {
    stopAdCarousel();
    const box = document.getElementById('homeAdContainer');
    if (box) box.innerHTML = '';
    return;
  }
  if (state.adBannerIndex >= state.adBanners.length) {
    state.adBannerIndex = 0;
  }
  renderCurrentAdSlide();
  startAdCarousel();
}

function parseHhMm(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const parts = raw.trim().split(':');
  if (parts.length !== 2) return null;
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function getTodayYmd(now) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isPromoInScheduleNow(p) {
  if (!p || !p.isActive) return false;
  if (!p.scheduleEnabled) return true;

  const now = new Date();
  const todayYmd = getTodayYmd(now);
  if (p.endDate && todayYmd > p.endDate) return false;
  if (p.startDate && todayYmd < p.startDate) return false;

  const jsDay = now.getDay(); // 0=Dom..6=Sab
  const isoDay = jsDay === 0 ? 7 : jsDay;
  if (Array.isArray(p.validDays) && p.validDays.length && !p.validDays.includes(isoDay)) {
    return false;
  }

  const startMin = parseHhMm(p.startTime);
  const endMin = parseHhMm(p.endTime);
  if (startMin !== null || endMin !== null) {
    const nowMin = now.getHours() * 60 + now.getMinutes();
    if (startMin !== null && endMin !== null) {
      const inWin = startMin <= endMin
        ? (nowMin >= startMin && nowMin <= endMin)
        : (nowMin >= startMin || nowMin <= endMin);
      if (!inWin) return false;
    } else if (startMin !== null && nowMin < startMin) {
      return false;
    } else if (endMin !== null && nowMin > endMin) {
      return false;
    }
  }
  return true;
}

function isPromoVisibleNow(p) {
  if (!p || !p.isActive) return false;
  if (!p.scheduleEnabled) return true;
  const todayYmd = getTodayYmd(new Date());
  if (p.endDate && todayYmd > p.endDate) return false;
  return p.hideOutsideSchedule ? isPromoInScheduleNow(p) : true;
}

function renderHomeHeroPromo() {
  const box = document.getElementById('homeHeroPromoContainer');
  const inEffect = state.promotions.filter(isPromoInScheduleNow);
  const hero = inEffect.find((p) => p.isHero) || inEffect[0];
  if (!hero) { box.innerHTML = ''; return; }
  box.innerHTML = `
    <div class="card card-red" style="cursor:pointer;" onclick="navigateTo('promotions')">
      <div>
        <span class="tag tag-red">${esc(hero.discountTag)}</span>
      </div>
      <div style="font-size:17px; font-weight:900; margin-top:8px;">${esc(hero.iconEmoji)} ${esc(hero.title)}</div>
      <div class="small muted mt-8">${esc(hero.subtitle)}</div>
    </div>
  `;
}

function renderMenuFamilies() {
  const row = document.getElementById('menuFamiliesRow');
  const allChip = `<button class="chip ${state.selectedFamilyId === 'TODOS' ? 'active' : ''}" onclick="selectFamily('TODOS')">🍽️ Todos</button>`;
  const famChips = state.menuFamilies.map((f) => {
    const img = toImgSrc(f.imageBase64);
    const active = state.selectedFamilyId === f.id ? 'active' : '';
    return `
      <button class="chip ${active}" onclick="selectFamily('${esc(f.id)}')">
        ${img ? `<img class="chip-thumb" src="${esc(img)}" alt="" />` : `<span>${esc(f.iconEmoji)}</span>`}
        <span>${esc(f.name)}</span>
      </button>
    `;
  }).join('');
  row.innerHTML = allChip + famChips;
}

window.selectFamily = function (famId) {
  state.selectedFamilyId = famId;
  renderMenuFamilies();
  renderMenu();
};

window.renderMenu = function () {
  const container = document.getElementById('menuListContainer');
  const q = (document.getElementById('menuSearchInput')?.value || '').trim().toLowerCase();
  const list = state.menuItems.filter((item) => {
    const matchFam = state.selectedFamilyId === 'TODOS' || item.categoryId === state.selectedFamilyId;
    const matchQ = !q || item.name.toLowerCase().includes(q) || item.description.toLowerCase().includes(q);
    return matchFam && matchQ;
  });

  if (!list.length) {
    container.innerHTML = `
      <div class="empty-box">
        <div class="empty-ico">🍽️</div>
        <strong>Sin resultados en la carta</strong>
        <p>Prueba otra familia o borra la búsqueda.</p>
      </div>`;
    return;
  }

  container.innerHTML = list.map((item) => {
    const img = toImgSrc(item.imageBase64);
    return `
      <div class="dish-card ${item.isOutOfStock ? 'out-of-stock' : ''}">
        <div class="dish-thumb">
          ${img ? `<img src="${esc(img)}" alt="${esc(item.name)}" loading="lazy" />` : esc(item.iconEmoji)}
        </div>
        <div class="dish-body">
          <div class="dish-top">
            <span class="dish-name">${esc(item.name)}</span>
            <span class="dish-price">${item.price.toFixed(2).replace('.', ',')} €</span>
          </div>
          ${item.description ? `<div class="dish-desc">${esc(item.description)}</div>` : ''}
          <div class="tags-row">
            ${item.isOutOfStock ? `<span class="tag tag-red">Agotado hoy</span>` : ''}
            ${item.isPopular ? `<span class="tag tag-gold">⭐ Popular</span>` : ''}
            ${item.isNew ? `<span class="tag tag-neon">Nuevo</span>` : ''}
          </div>
        </div>
      </div>
    `;
  }).join('');
};

window.setRewardCategory = function (cat, btnEl) {
  state.selectedRewardCat = cat;
  document.querySelectorAll('#rewardCategoryChips .chip').forEach((c) => c.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  renderRewards();
};

function renderRewards() {
  const container = document.getElementById('rewardsListContainer');
  const pts = state.profile?.points || 0;
  const list = state.rewards.filter((r) => state.selectedRewardCat === 'TODOS' || r.category === state.selectedRewardCat);

  if (!list.length) {
    container.innerHTML = `<div class="empty-box"><div class="empty-ico">🎁</div><strong>Sin premios en esta categoría</strong></div>`;
    return;
  }

  container.innerHTML = list.map((r) => {
    const canRedeem = state.profile && pts >= r.pointsRequired;
    return `
      <div class="dish-card">
        <div class="dish-thumb">${esc(r.iconEmoji)}</div>
        <div class="dish-body">
          <div class="dish-top">
            <span class="dish-name">${esc(r.title)}</span>
            <span class="dish-price">${r.pointsRequired} ptc</span>
          </div>
          <div class="dish-desc">${esc(r.description)}</div>
          <div class="mt-8">
            <button class="btn ${canRedeem ? 'btn-neon' : 'btn-outline'} btn-sm" onclick="redeemReward('${esc(r.id)}')">
              ${canRedeem ? '🎁 Canjear ahora' : `Necesitas ${r.pointsRequired} ptc`}
            </button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function renderPromotions() {
  const container = document.getElementById('promotionsListContainer');
  const visible = state.promotions.filter(isPromoVisibleNow);
  if (!visible.length) {
    container.innerHTML = `
      <div class="empty-box">
        <div class="empty-ico">🔥</div>
        <strong>Sin promociones activas en este horario</strong>
        <p>¡Pronto lanzaremos o activaremos nuevas ofertas en barra!</p>
      </div>`;
    return;
  }
  container.innerHTML = visible.map((p) => {
    const activeNow = isPromoInScheduleNow(p);
    return `
    <div class="card ${p.isHero && activeNow ? 'card-red' : ''}">
      <div>
        <span class="tag ${p.isHero && activeNow ? 'tag-red' : 'tag-neon'}">${esc(p.discountTag)}</span>
      </div>
      <div style="font-size:17px; font-weight:900; margin-top:8px;">${esc(p.iconEmoji)} ${esc(p.title)}</div>
      <div class="small" style="margin-top:4px; font-weight:700;">${esc(p.subtitle)}</div>
      <div class="small muted mt-8" style="line-height:1.45;">${esc(p.description)}</div>
    </div>
  `;
  }).join('');
}

function renderEvents() {
  const container = document.getElementById('eventsListContainer');
  const uid = getActiveUid() || '';
  const list = state.events.filter((e) => e.isPast === state.showPastEvents);

  if (!list.length) {
    container.innerHTML = `
      <div class="empty-box">
        <div class="empty-ico">📅</div>
        <strong>${state.showPastEvents ? 'Sin eventos pasados' : 'No hay eventos próximos'}</strong>
        <p>Cuando Bar Sergio's publique nuevos eventos, aparecerán aquí al instante.</p>
      </div>`;
    return;
  }

  container.innerHTML = list.map((ev) => {
    const going = uid && ev.attendees.includes(uid);
    return `
      <div class="card ${going ? 'card-neon' : ''}">
        <div class="row-between">
          <strong style="font-size:16px;">${esc(ev.iconEmoji)} ${esc(ev.title)}</strong>
          <span class="tag tag-gold">${esc(ev.dateText)} · ${esc(ev.timeText)}</span>
        </div>
        <p class="small muted mt-8" style="line-height:1.45;">${esc(ev.description)}</p>
        ${!ev.isPast ? `
          <button class="btn ${going ? 'btn-outline' : 'btn-neon'} btn-sm mt-8" onclick="toggleEventRsvp('${esc(ev.id)}')">
            ${going ? '✓ Apuntado (Cancelar)' : '🎟️ ¡Me apunto!'}
          </button>` : ''}
      </div>
    `;
  }).join('');
}

function getMergedNotices() {
  const map = new Map();
  [...state.globalNotices, ...state.userNotices].forEach((n) => {
    if (!map.has(n.id)) map.set(n.id, n);
  });
  return Array.from(map.values()).sort((a, b) => b.timestamp - a.timestamp);
}

function getReadNoticeIds() {
  try {
    return new Set(JSON.parse(localStorage.getItem('bs_iphone_read_notices') || '[]'));
  } catch (_) {
    return new Set();
  }
}

function markAllNoticesReadLocally() {
  const ids = getMergedNotices().map((n) => n.id);
  localStorage.setItem('bs_iphone_read_notices', JSON.stringify(ids));
  renderNotices();
}

function renderNotices() {
  const merged = getMergedNotices();
  const readIds = getReadNoticeIds();
  const unread = merged.filter((n) => !readIds.has(n.id)).length;

  const badge = document.getElementById('notifBadge');
  badge.textContent = unread > 9 ? '9+' : String(unread);
  badge.style.display = unread > 0 ? 'flex' : 'none';

  const latestBox = document.getElementById('homeLatestNotice');
  if (!merged.length) {
    latestBox.innerHTML = `<div class="empty-box"><p>Aún no hay avisos publicados por el bar.</p></div>`;
  } else {
    const n = merged[0];
    latestBox.innerHTML = `
      <div class="card card-neon" style="cursor:pointer;" onclick="navigateTo('notices')">
        <div class="row-between">
          <strong>${esc(n.iconEmoji)} ${esc(n.title)}</strong>
          <span class="small" style="color:var(--neon); font-weight:800;">${esc(timeAgo(n.timestamp))}</span>
        </div>
        <div class="small muted mt-8">${esc(n.message)}</div>
      </div>`;
  }

  const listBox = document.getElementById('noticesListContainer');
  if (!merged.length) {
    listBox.innerHTML = `
      <div class="empty-box">
        <div class="empty-ico">📢</div>
        <strong>Sin avisos recientes</strong>
        <p>Aquí aparecerán los comunicados y novedades directas de Bar Sergio's en tiempo real.</p>
      </div>`;
    return;
  }

  listBox.innerHTML = merged.map((n) => `
    <div class="card card-neon">
      <div class="row-between">
        <strong style="font-size:15px;">${esc(n.iconEmoji)} ${esc(n.title)}</strong>
        <span class="small" style="color:var(--neon); font-weight:800;">${esc(timeAgo(n.timestamp))}</span>
      </div>
      <p class="small muted mt-8" style="margin-bottom:0; line-height:1.48;">${esc(n.message)}</p>
    </div>
  `).join('');
}

function renderProfileCoupons() {
  const box = document.getElementById('profileCouponsList');
  if (!state.coupons.length) {
    box.innerHTML = `<div class="empty-box"><p>No tienes cupones activos ahora mismo. Canjea tus piticlines en Premios.</p></div>`;
    return;
  }
  box.innerHTML = state.coupons.map((c) => `
    <div class="card card-neon row-between">
      <div>
        <strong>${esc(c.iconEmoji || '🎟️')} ${esc(c.title)}</strong>
        <div class="small muted">${esc(c.description || '')}</div>
      </div>
      <span class="tag tag-neon">${esc(c.voucherCode || 'CANJE')}</span>
    </div>
  `).join('');
}

function renderProfileHistory() {
  const box = document.getElementById('profileHistoryList');
  if (!state.history.length) {
    box.innerHTML = `<div class="empty-box"><p>Todavía no tienes movimientos registrados.</p></div>`;
    return;
  }
  box.innerHTML = state.history.map((h) => {
    const delta = Number(h.pointsChange || 0);
    return `
      <div class="card row-between" style="padding:12px 14px; margin-bottom:8px;">
        <div>
          <strong style="font-size:13.5px;">${esc(h.title || 'Consumo')}</strong>
          <div class="small muted">${esc(timeAgo(h.timestamp))}</div>
        </div>
        <strong style="color:${delta >= 0 ? 'var(--neon)' : 'var(--red-light)'};">
          ${delta >= 0 ? '+' + delta : delta} ptc
        </strong>
      </div>
    `;
  }).join('');
}

// --- Boot ---
window.addEventListener('DOMContentLoaded', () => {
  setupIosInstallPrompt();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js?v=11')
      .then((reg) => { try { reg.update(); } catch (_) {} })
      .catch(() => {});
  }

  initFirebase();

  // Re-evaluar horarios de promociones cada 30s
  setInterval(() => {
    renderHomeHeroPromo();
    renderPromotions();
  }, 30000);

  setTimeout(() => {
    document.getElementById('splash')?.classList.add('hidden');
  }, 950);
});
