import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import Header from './components/Header';
import NavTabs from './components/NavTabs';
import RecorderView from './components/RecorderView';
import CasesView from './components/CasesView';
import StatisticsView from './components/StatisticsView';
import SettingsView from './components/SettingsView';
import LoginView from './components/LoginView';
import RegisterView from './components/RegisterView';
import ForgotPasswordView from './components/ForgotPasswordView';
import ResetPasswordView from './components/ResetPasswordView';
import ChangePasswordView from './components/ChangePasswordView';
import AdminMembersView from './components/AdminMembersView';
import EditCaseDialog from './components/EditCaseDialog';
import DeleteCaseDialog from './components/DeleteCaseDialog';
import CopyDialog from './components/CopyDialog';
import Toast from './components/Toast';
import { useAuth } from './auth/AuthProvider';
import { ProtectedRoute, PublicOnlyRoute, SuperadminRoute } from './auth/RouteGuards';
import {
  listCases,
  createCase,
  updateCase,
  setRecordingStatus,
  markCaseCopied,
  softDeleteCase,
} from './lib/caseService';
import { fetchStatistics } from './lib/statisticsService';
import { getJakartaDateKey, resolveCaseIdentifier } from './lib/payloadValidator';
import { parsePasswordRecoveryHash } from './lib/passwordRecovery';

const THEME_KEY = 'ticket-prep-theme';
const THEME_ORDER = ['light', 'dark', 'system'];
const LAST_COPIED_KEY_PREFIX = 'ticket-prep:last-copied-case:';

function lastCopiedStorageKey(userId) {
  return `${LAST_COPIED_KEY_PREFIX}${userId}`;
}

function readCachedLastCopied(userId) {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(lastCopiedStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.caseId !== 'string' || !parsed.caseId) return null;
    if (typeof parsed.copiedAt !== 'string' || !parsed.copiedAt) return null;
    return { caseId: parsed.caseId, copiedAt: parsed.copiedAt };
  } catch {
    return null;
  }
}

function writeCachedLastCopied(userId, value) {
  if (!userId) return;
  try {
    if (!value) localStorage.removeItem(lastCopiedStorageKey(userId));
    else localStorage.setItem(lastCopiedStorageKey(userId), JSON.stringify(value));
  } catch {
    /* ignore storage restrictions */
  }
}

function createInitialFilters() {
  return {
    search: '',
    status: 'all',
    date: getJakartaDateKey(new Date()),
    showAllDates: false,
    sort: 'newest',
    page: 1,
    pageSize: 12,
  };
}

function readThemePreference() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (THEME_ORDER.includes(saved)) return saved;
  } catch {
    /* ignore */
  }
  return 'system';
}

function resolveTheme(pref) {
  if (pref === 'dark') return 'dark';
  if (pref === 'light') return 'light';
  const media = typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;
  return media && media.matches ? 'dark' : 'light';
}

function applyTheme(pref) {
  const normalized = THEME_ORDER.includes(pref) ? pref : 'system';
  const resolved = resolveTheme(normalized);
  document.documentElement.setAttribute('data-theme', resolved);
  document.documentElement.setAttribute('data-theme-preference', normalized);
  document.documentElement.style.colorScheme = resolved;
}

function legacyCopy(text) {
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.cssText = 'position:fixed;top:-1000px;left:-1000px;opacity:0;';
  document.body.appendChild(area);
  const active = document.activeElement;
  let copied = false;
  try {
    area.focus();
    area.select();
    area.setSelectionRange(0, text.length);
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  if (area.parentNode) area.parentNode.removeChild(area);
  if (active && typeof active.focus === 'function') {
    try {
      active.focus({ preventScroll: true });
    } catch {
      /* ignore */
    }
  }
  return copied;
}

function NotFoundView() {
  return (
    <section className="shell ws-view" aria-labelledby="notfound-heading">
      <div className="ws-empty">
        <p className="ws-empty-title" id="notfound-heading">Halaman tidak ditemukan</p>
        <p className="ws-empty-desc">Alamat yang Anda buka tidak tersedia.</p>
        <Link className="btn btn-primary btn-sm" to="/">Kembali ke Case Recorder</Link>
      </div>
    </section>
  );
}

export default function App() {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [themePref, setThemePref] = useState(readThemePreference);
  const [logoutPending, setLogoutPending] = useState(false);

  const [cases, setCases] = useState([]);
  const [total, setTotal] = useState(0);
  const [casesLoading, setCasesLoading] = useState(false);
  const [casesError, setCasesError] = useState('');
  const [filters, setFilters] = useState(createInitialFilters);
  const [casesRefreshTick, setCasesRefreshTick] = useState(0);
  const [lastCopied, setLastCopied] = useState(null);

  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState('');
  const [statsRefreshTick, setStatsRefreshTick] = useState(0);

  const [editingCase, setEditingCase] = useState(null);
  const [deletingCase, setDeletingCase] = useState(null);
  const [savingCase, setSavingCase] = useState(false);

  const [toast, setToast] = useState(null);
  const [copyDialog, setCopyDialog] = useState({ open: false, text: '', description: '' });

  const [recoveryFragment] = useState(() => parsePasswordRecoveryHash(window.location.hash));
  const [recoveryState, setRecoveryState] = useState(() => (recoveryFragment ? 'exchanging' : 'idle'));
  const recoveryHandledRef = useRef(false);

  const toastIdRef = useRef(0);
  const toastTimerRef = useRef(null);
  const toastLeaveTimerRef = useRef(null);

  const loggedIn = auth.status === 'authenticated' && !!auth.user;
  const mustChangePassword = loggedIn && auth.user?.mustChangePassword === true;
  const authenticated = loggedIn && !mustChangePassword;
  const isSuperadmin = authenticated && auth.user?.role === 'superadmin';
  const pathname = location.pathname;
  const isAuthPage = pathname === '/login'
    || pathname === '/register'
    || pathname === '/forgot-password'
    || pathname === '/reset-password'
    || pathname === '/change-password';

  /* ---------- Password recovery fallback ---------- */

  // Template email default Supabase memverifikasi token lalu me-redirect ke
  // Site URL dengan token di fragmen URL. Tukar refresh token menjadi cookie
  // reset HttpOnly di backend, lalu bersihkan URL sebelum lanjut ke form reset.
  useEffect(() => {
    if (recoveryHandledRef.current || !recoveryFragment) return undefined;
    recoveryHandledRef.current = true;
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);

    if (recoveryFragment.error || !recoveryFragment.refreshToken) {
      setRecoveryState('idle');
      navigate('/forgot-password?status=invalid', { replace: true });
      return undefined;
    }

    auth
      .exchangePasswordResetToken(recoveryFragment.refreshToken)
      .then(() => {
        setRecoveryState('idle');
        navigate('/reset-password', { replace: true });
      })
      .catch(() => {
        setRecoveryState('idle');
        navigate('/forgot-password?status=invalid', { replace: true });
      });
    return undefined;
  }, [auth, navigate, recoveryFragment]);

  /* ---------- Theme ---------- */

  useEffect(() => {
    applyTheme(themePref);
    const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    if (!media || themePref !== 'system') return undefined;
    const onChange = () => applyTheme('system');
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    }
    if (typeof media.addListener === 'function') {
      media.addListener(onChange);
      return () => media.removeListener(onChange);
    }
    return undefined;
  }, [themePref]);

  function handleThemeChange(next) {
    const normalized = THEME_ORDER.includes(next) ? next : 'system';
    setThemePref(normalized);
    try {
      localStorage.setItem(THEME_KEY, normalized);
    } catch {
      /* ignore storage restrictions */
    }
  }

  /* ---------- Toast & clipboard ---------- */

  const showToast = useCallback((message, tone = 'info') => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    if (toastLeaveTimerRef.current) {
      clearTimeout(toastLeaveTimerRef.current);
      toastLeaveTimerRef.current = null;
    }
    toastIdRef.current += 1;
    const id = toastIdRef.current;
    setToast({ id, message, tone, leaving: false });
    toastTimerRef.current = setTimeout(() => {
      setToast((current) => (current && current.id === id ? { ...current, leaving: true } : current));
      toastLeaveTimerRef.current = setTimeout(() => {
        setToast((current) => (current && current.id === id ? null : current));
        toastLeaveTimerRef.current = null;
      }, 200);
      toastTimerRef.current = null;
    }, 4400);
  }, []);

  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    if (toastLeaveTimerRef.current) clearTimeout(toastLeaveTimerRef.current);
  }, []);

  const copyText = useCallback(async (text, fallbackDescription) => {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Try legacy fallback below.
      }
    }
    if (legacyCopy(text)) return true;
    setCopyDialog({
      open: true,
      text,
      description: fallbackDescription || '',
    });
    return false;
  }, []);

  function closeCopyDialog() {
    setCopyDialog((current) => ({ ...current, open: false }));
  }

  /* ---------- Clear user data on logout / session expiry ---------- */

  useEffect(() => {
    if (authenticated) return;
    setCases([]);
    setTotal(0);
    setCasesError('');
    setCasesLoading(false);
    setLastCopied(null);
    setStats(null);
    setStatsError('');
    setStatsLoading(false);
    setEditingCase(null);
    setDeletingCase(null);
  }, [authenticated]);

  useEffect(() => {
    if (!authenticated) return;
    setLastCopied(readCachedLastCopied(auth.user?.id));
  }, [authenticated, auth.user?.id]);

  /* ---------- Statistics ---------- */

  const loadStatistics = useCallback(async () => {
    if (!authenticated) {
      setStats(null);
      setStatsError('');
      setStatsLoading(false);
      return;
    }
    setStatsLoading(true);
    setStatsError('');
    try {
      const result = await fetchStatistics();
      setStats(result);
    } catch (err) {
      setStats(null);
      setStatsError(err?.message || 'Gagal mengambil statistik.');
    } finally {
      setStatsLoading(false);
    }
  }, [authenticated]);

  // Muat statistik saat login agar badge pending tetap akurat.
  useEffect(() => {
    if (authenticated) {
      loadStatistics();
    }
  }, [authenticated, loadStatistics]);

  // Muat ulang saat membuka halaman Statistics atau menekan "Muat ulang".
  useEffect(() => {
    if (pathname !== '/statistics' || !authenticated) return undefined;
    loadStatistics();
    return undefined;
  }, [pathname, statsRefreshTick, authenticated, loadStatistics]);

  /* ---------- Case list ---------- */

  const loadCases = useCallback(async () => {
    if (!authenticated) {
      setCases([]);
      setTotal(0);
      setCasesError('');
      setCasesLoading(false);
      return;
    }
    setCasesLoading(true);
    setCasesError('');
    try {
      const res = await listCases({
        ...filters,
        date: filters.showAllDates ? '' : filters.date,
      });
      setCases(res.items);
      setTotal(res.total);
      if (res && Object.prototype.hasOwnProperty.call(res, 'lastCopied')) {
        const nextLastCopied = res.lastCopied || null;
        setLastCopied(nextLastCopied);
        writeCachedLastCopied(auth.user?.id, nextLastCopied);
      }
    } catch (err) {
      setCases([]);
      setTotal(0);
      setCasesError(err?.message || 'Gagal memuat daftar case.');
    } finally {
      setCasesLoading(false);
    }
  }, [authenticated, auth.user?.id, filters]);

  // Debounced load saat filter berubah atau tombol refresh ditekan.
  useEffect(() => {
    if (pathname !== '/cases' || !authenticated) {
      setCasesLoading(false);
      return undefined;
    }
    setCasesLoading(true);
    const timer = setTimeout(() => {
      loadCases();
    }, 260);
    return () => clearTimeout(timer);
  }, [pathname, filters, casesRefreshTick, authenticated, loadCases]);

  function handleFilterChange(patch) {
    setFilters((prev) => {
      const next = { ...prev, ...patch };
      if (patch.date === '') {
        next.showAllDates = true;
      }
      if (!next.showAllDates && !next.date) {
        next.date = getJakartaDateKey(new Date());
      }
      return next;
    });
  }

  function handleRefreshCases() {
    setCasesRefreshTick((tick) => tick + 1);
  }

  function handleRefreshStatistics() {
    setStatsRefreshTick((tick) => tick + 1);
  }

  function handleGoSettings() {
    navigate('/settings');
  }

  /* ---------- Save from Case Recorder ---------- */

  async function handleSaveCase(payload, recordingStatus = 'pending', copied = false) {
    if (!authenticated) {
      showToast('Silakan masuk terlebih dahulu untuk menyimpan case.', 'error');
      navigate('/login', { state: { from: '/' } });
      return null;
    }
    const isRecorded = recordingStatus === 'recorded';
    setSavingCase(true);
    try {
      const created = await createCase(payload, '', recordingStatus, copied === true);
      if (copied === true) {
        const entry = {
          caseId: created.id,
          copiedAt: created.last_copied_at || new Date().toISOString(),
        };
        setLastCopied(entry);
        writeCachedLastCopied(auth.user?.id, entry);
      }
      let message;
      if (isRecorded) {
        message = copied
          ? `Payload tersalin. Case tersimpan: ${resolveCaseIdentifier(created)} (${created.merchant_name}). Status: RECORDED.`
          : `Case tersimpan: ${resolveCaseIdentifier(created)} (${created.merchant_name}). Status: RECORDED. Payload belum tersalin; salin manual lewat dialog.`;
      } else {
        message = `Case tersimpan: ${resolveCaseIdentifier(created)} (${created.merchant_name}). Status: pending.`;
      }
      showToast(message, 'success');
      await loadStatistics();
      return created;
    } catch (err) {
      showToast(err?.message || 'Gagal menyimpan case.', 'error');
      return null;
    } finally {
      setSavingCase(false);
    }
  }

  /* ---------- Case actions ---------- */

  async function handleCopyCase(item) {
    const jsonText = JSON.stringify(item.payload, null, 2);
    const ok = await copyText(jsonText, `Salin payload JSON untuk ${resolveCaseIdentifier(item)}:`);
    if (!ok) return;

    const entry = { caseId: item.id, copiedAt: new Date().toISOString() };
    setLastCopied(entry);
    writeCachedLastCopied(auth.user?.id, entry);

    let marked = true;
    try {
      const updated = await markCaseCopied(item.id);
      if (updated?.last_copied_at) {
        const synced = { caseId: item.id, copiedAt: updated.last_copied_at };
        setLastCopied(synced);
        writeCachedLastCopied(auth.user?.id, synced);
      }
    } catch {
      marked = false;
    }

    if (marked) {
      showToast(
        `Payload tersalin untuk ${resolveCaseIdentifier(item)} (${item.merchant_name}). Status tidak diubah otomatis.`,
        'success'
      );
    } else {
      showToast(
        `Payload tersalin untuk ${resolveCaseIdentifier(item)} (${item.merchant_name}), tetapi penanda terakhir disalin gagal disimpan ke database. Penanda sementara disimpan di perangkat ini.`,
        'info'
      );
    }
  }

  async function handleToggleStatus(item) {
    const nextStatus = item.recording_status === 'recorded' ? 'pending' : 'recorded';
    try {
      await setRecordingStatus(item.id, nextStatus);
      showToast(
        nextStatus === 'recorded'
          ? `${resolveCaseIdentifier(item)} ditandai RECORDED.`
          : `${resolveCaseIdentifier(item)} dikembalikan ke PENDING.`,
        'success'
      );
      await Promise.all([loadCases(), loadStatistics()]);
    } catch (err) {
      showToast(err?.message || 'Gagal mengubah status case.', 'error');
    }
  }

  async function handleEditSave(id, patch) {
    await updateCase(id, patch);
    setEditingCase(null);
    showToast('Case berhasil diperbarui.', 'success');
    await loadCases();
  }

  async function handleDeleteConfirm(id) {
    try {
      await softDeleteCase(id);
      setDeletingCase(null);
      showToast('Case dihapus dari daftar aktif dan statistik.', 'success');
      await Promise.all([loadCases(), loadStatistics()]);
    } catch (err) {
      showToast(err?.message || 'Gagal menghapus case.', 'error');
    }
  }

  /* ---------- Auth handlers ---------- */

  async function handleLogout() {
    if (logoutPending) return;
    setLogoutPending(true);
    try {
      await auth.logout();
      navigate('/', { replace: true });
      showToast('Anda telah keluar.', 'success');
    } catch (err) {
      showToast(err?.message || 'Gagal keluar. Coba lagi.', 'error');
    } finally {
      setLogoutPending(false);
    }
  }

  if (recoveryState === 'exchanging') {
    return (
      <main className="shell auth-page" id="main">
        <section className="card auth-card" aria-live="polite">
          <div className="auth-inline-loading">
            <span className="spinner" aria-hidden="true" />
            <span>Menyiapkan halaman atur ulang kata sandi…</span>
          </div>
        </section>
      </main>
    );
  }

  return (
    <>
      <a className="skip-link" href="#main">Lewati ke konten</a>

      <Header
        themePref={themePref}
        onThemeChange={handleThemeChange}
        user={authenticated ? auth.user : null}
        onLogout={handleLogout}
        logoutPending={logoutPending}
      />

      {!isAuthPage && !mustChangePassword && (
        <NavTabs
          pendingCount={stats ? stats.pendingTotal : 0}
          showPendingBadge={authenticated}
          isSuperadmin={isSuperadmin}
        />
      )}

      {mustChangePassword ? (
        <Routes>
          <Route path="/change-password" element={<ChangePasswordView />} />
          <Route path="*" element={<Navigate to="/change-password" replace />} />
        </Routes>
      ) : (
      <Routes>
        <Route
          path="/"
          element={(
            <RecorderView
              authenticated={authenticated}
              onCopyText={copyText}
              onToast={showToast}
              onSaveCase={handleSaveCase}
              savingCase={savingCase}
            />
          )}
        />

        <Route
          path="/login"
          element={(
            <PublicOnlyRoute>
              <LoginView />
            </PublicOnlyRoute>
          )}
        />

        <Route
          path="/register"
          element={(
            <PublicOnlyRoute>
              <RegisterView />
            </PublicOnlyRoute>
          )}
        />

        <Route path="/forgot-password" element={<ForgotPasswordView />} />

        <Route path="/reset-password" element={<ResetPasswordView />} />

        <Route
          path="/change-password"
          element={(
            <ProtectedRoute>
              <ChangePasswordView />
            </ProtectedRoute>
          )}
        />

        <Route
          path="/admin/members"
          element={(
            <SuperadminRoute>
              <AdminMembersView
                currentUserId={auth.user?.id}
                onToast={showToast}
              />
            </SuperadminRoute>
          )}
        />

        <Route
          path="/cases"
          element={(
            <ProtectedRoute>
              <CasesView
                configured
                authenticated={authenticated}
                cases={cases}
                total={total}
                loading={casesLoading}
                error={casesError}
                filters={filters}
                onFilterChange={handleFilterChange}
                onRefresh={handleRefreshCases}
                onGoSettings={handleGoSettings}
                onCopyCase={handleCopyCase}
                onToggleStatus={handleToggleStatus}
                onEditCase={setEditingCase}
                onDeleteCase={setDeletingCase}
                lastCopiedCaseId={lastCopied?.caseId || ''}
                lastCopiedAt={lastCopied?.copiedAt || ''}
              />
            </ProtectedRoute>
          )}
        />

        <Route
          path="/statistics"
          element={(
            <ProtectedRoute>
              <StatisticsView
                configured
                authenticated={authenticated}
                stats={stats}
                loading={statsLoading}
                error={statsError}
                onRefresh={handleRefreshStatistics}
                onGoSettings={handleGoSettings}
              />
            </ProtectedRoute>
          )}
        />

        <Route
          path="/settings"
          element={(
            <ProtectedRoute>
              <SettingsView
                user={auth.user}
                onLogout={handleLogout}
                logoutPending={logoutPending}
              />
            </ProtectedRoute>
          )}
        />

        <Route path="*" element={<NotFoundView />} />
      </Routes>
      )}

      <EditCaseDialog
        item={editingCase}
        onClose={() => setEditingCase(null)}
        onSave={handleEditSave}
      />
      <DeleteCaseDialog
        item={deletingCase}
        onClose={() => setDeletingCase(null)}
        onConfirm={handleDeleteConfirm}
      />
      <CopyDialog
        open={copyDialog.open}
        text={copyDialog.text}
        description={copyDialog.description}
        onClose={closeCopyDialog}
      />
      <Toast toast={toast} />
    </>
  );
}
