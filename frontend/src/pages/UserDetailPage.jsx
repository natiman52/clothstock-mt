/**
 * UserDetailPage – /backend/staff/:userId
 *
 * Tabs:
 *   Profile   – identity, role, email, status, timestamps
 *   Activity  – last login, auth tokens, session info
 *   Ledger    – stock ledger entries attributed to this user (via sales / server events)
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context';
import apiClient from '../api/client';
import { changePassword } from '../api/auth';
import { setToken } from '../utils/token';
import VariantIdentity from '../components/catalog/VariantIdentity';
import { formatApiError } from '../utils/apiError';
import formatMoney from '../utils/formatMoney';

const TABS = ['profile', 'activity', 'ledger'];

const REASON_META = {
  SALE:                     { icon: 'shopping_cart',    color: 'text-error',        badgeKey: 'ledger.badgeSale',      badgeClass: 'bg-error-container text-on-error-container' },
  RETURN:                   { icon: 'assignment_return',color: 'text-amber-700',    badgeKey: 'ledger.badgeReturn',    badgeClass: 'bg-amber-100 text-amber-800' },
  WAREHOUSE_TRANSFER:       { icon: 'local_shipping',   color: 'text-[#047857]',    badgeKey: 'ledger.badgeTransfer',  badgeClass: 'bg-[#ecfdf5] text-[#047857]' },
  STOCK_ADJUSTMENT:         { icon: 'tune',             color: 'text-amber-700',    badgeKey: 'ledger.badgeAdjust',    badgeClass: 'bg-amber-100 text-amber-800' },
  STOCKTAKE_RECONCILIATION: { icon: 'fact_check',       color: 'text-primary',      badgeKey: 'ledger.badgeStocktake', badgeClass: 'bg-primary-fixed text-on-primary-fixed' },
};

function LedgerEntryRow({ entry, t }) {
  const meta = REASON_META[entry.reason] || REASON_META.STOCK_ADJUSTMENT;
  const isPos = Number(entry.delta) > 0;
  return (
    <div className="p-space-md flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-surface-container-low/40 transition-colors border-b border-outline-variant/10 last:border-0">
      <div className="flex items-center gap-3">
        <span className={`material-symbols-outlined ${meta.color} text-[20px] shrink-0`}>{meta.icon}</span>
        <div className="flex flex-col min-w-0">
          <VariantIdentity name={entry.product_name} sku={entry.variant_sku || '—'} compact />
          <span className="font-label-sm text-[10px] text-outline font-mono">
            {entry.store_name || t('staff.centralStorage')} • {entry.sync_source || '—'} •{' '}
            {entry.timestamp ? new Date(entry.timestamp).toLocaleString() : '—'}
          </span>
        </div>
      </div>
      <div className="flex items-center gap-4 shrink-0">
        {(entry.unit_price != null) && (
          <div className="flex flex-col text-right">
            <span className="font-label-sm text-[10px] text-on-surface-variant font-mono">@ {formatMoney(entry.unit_price)}</span>
          </div>
        )}
        <div className="flex flex-col text-right">
          <span className={`font-body-md font-bold font-mono ${isPos ? 'text-[#047857]' : 'text-error'}`}>
            {isPos ? '+' : ''}{entry.delta} {t('common.pcs')}
          </span>
          <span className="font-label-sm text-[10px] text-on-surface-variant font-mono">{t('common.bal', { value: entry.resulting_balance })}</span>
        </div>
        <span className={`font-label-sm text-[9px] px-2 py-0.5 rounded font-bold font-mono ${meta.badgeClass}`}>
          {t(meta.badgeKey)}
        </span>
      </div>
    </div>
  );
}

function InfoRow({ label, value }) {
  return (
    <div className="flex items-start justify-between px-space-md py-3 gap-4 border-b border-outline-variant/20 last:border-0">
      <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider font-semibold w-36 shrink-0">{label}</span>
      <span className="font-body-md text-body-md text-on-surface text-right">{value ?? '—'}</span>
    </div>
  );
}

export default function UserDetailPage() {
  const { t } = useTranslation();
  const { userId } = useParams();
  const navigate = useNavigate();
  const { user: me, refreshUser } = useAuth();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('profile');
  const [profileForm, setProfileForm] = useState(null);
  const [passwordForm, setPasswordForm] = useState({
    current_password: '', new_password: '', new_password_confirm: '',
  });
  const [credentialMsg, setCredentialMsg] = useState('');
  const [credentialError, setCredentialError] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [selectedStoreIds, setSelectedStoreIds] = useState(null);

  const { data: userData, isLoading: loadingUser, isError } = useQuery({
    queryKey: ['user', userId],
    queryFn: () => apiClient.get(`/api/users/${userId}/`),
    enabled: !!userId,
  });
  const { data: storesData } = useQuery({
    queryKey: ['stores'],
    queryFn: () => apiClient.get('/api/stores/'),
    staleTime: 60_000,
  });
  const stores = storesData?.results || (Array.isArray(storesData) ? storesData : []);

  // Ledger: entries associated with server events triggered by this user
  const { data: ledgerData, isLoading: loadingLedger } = useQuery({
    queryKey: ['user-ledger', userId],
    queryFn: () =>
      apiClient.get(`/api/ledger/?ordering=-timestamp&limit=100&user=${userId}`).catch(() =>
        apiClient.get(`/api/ledger/?ordering=-timestamp&limit=50`)
      ),
    enabled: !!userId && activeTab === 'ledger',
  });

  const ledgerEntries = ledgerData?.results || (Array.isArray(ledgerData) ? ledgerData : []);

  const user = userData;
  const isSelf = String(me?.id) === String(userId) || me?.username === user?.username;
  const canManage = Boolean(me?.is_staff || me?.is_superuser || me?.status === 'owner' || isSelf);

  const form = profileForm || {
    username: user?.username || '',
    first_name: user?.first_name || '',
    last_name: user?.last_name || '',
    email: user?.email || '',
  };
  const assignedStoreIds = (selectedStoreIds ?? user?.stores ?? []).map(Number);

  const fieldLabels = {
    username: t('common.username'),
    first_name: t('common.firstName'),
    last_name: t('common.lastName'),
    email: t('common.email'),
  };

  async function saveProfile(event) {
    event.preventDefault();
    setCredentialError('');
    setCredentialMsg('');
    setSavingProfile(true);
    try {
      const payload = { ...form, stores: assignedStoreIds };
      const endpoint = isSelf && !me?.is_staff && me?.status !== 'owner'
        ? '/api/auth/me/'
        : `/api/users/${userId}/`;
      await apiClient.patch(endpoint, payload);
      await queryClient.invalidateQueries({ queryKey: ['user', userId] });
      await queryClient.invalidateQueries({ queryKey: ['users'] });
      if (isSelf) await refreshUser?.();
      setCredentialMsg(t('staff.profileSaved'));
    } catch (err) {
      setCredentialError(formatApiError(err, t('staff.profileFailed')));
    } finally {
      setSavingProfile(false);
    }
  }

  async function savePassword(event) {
    event.preventDefault();
    setCredentialError('');
    setCredentialMsg('');
    setSavingPassword(true);
    try {
      if (isSelf) {
        const data = await changePassword(passwordForm);
        if (data?.token) setToken(data.token);
        await refreshUser?.();
      } else {
        await apiClient.post(`/api/users/${userId}/set-password/`, passwordForm);
      }
      setPasswordForm({ current_password: '', new_password: '', new_password_confirm: '' });
      setCredentialMsg(t('staff.passwordUpdated'));
    } catch (err) {
      setCredentialError(formatApiError(err, t('staff.passwordFailed')));
    } finally {
      setSavingPassword(false);
    }
  }

  const initials = user
    ? ((user.first_name?.[0] || '') + (user.last_name?.[0] || '') || user.username?.[0] || '?').toUpperCase()
    : '?';

  const roleBadge = user?.is_superuser
    ? { label: t('staff.rootAdmin'), cls: 'bg-primary text-on-primary' }
    : user?.is_staff
    ? { label: t('staff.staffRole'), cls: 'bg-secondary text-on-secondary' }
    : { label: t('staff.worker'), cls: 'bg-secondary-fixed text-on-secondary-fixed' };

  if (isError) {
    return (
      <main className="flex-1 p-space-lg flex items-center justify-center">
        <div className="text-center space-y-3">
          <span className="material-symbols-outlined text-[48px] text-error block">person_off</span>
          <p className="font-body-md text-on-surface-variant">{t('staff.notFound')}</p>
          <button onClick={() => navigate('/backend/staff')} className="text-primary underline font-label-sm">{t('staff.backToStaff')}</button>
        </div>
      </main>
    );
  }

  return (
    <main className="flex-1 p-3 sm:p-space-lg max-w-5xl w-full mx-auto pb-24 md:pb-12 space-y-space-md">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-1.5 font-label-sm text-label-sm text-on-surface-variant">
        <Link to="/backend/staff" className="hover:text-primary transition-colors flex items-center gap-1">
          <span className="material-symbols-outlined text-[14px]">group</span>{t('staff.staffCrumb')}
        </Link>
        <span className="material-symbols-outlined text-[14px]">chevron_right</span>
        <span className="text-on-surface font-semibold truncate max-w-[200px]">
          {loadingUser ? '…' : (user?.username || t('staff.userNumber', { id: userId }))}
        </span>
        {isSelf && (
          <span className="font-label-sm text-[9px] bg-primary text-on-primary px-1.5 py-0.5 rounded font-mono font-bold">{t('common.you')}</span>
        )}
      </nav>

      {/* Header Card */}
      <div className="bg-surface-container-lowest rounded-xl shadow-sm border border-outline-variant/30 p-space-md sm:p-space-lg flex flex-col sm:flex-row items-start sm:items-center gap-space-md">
        {loadingUser ? (
          <div className="flex items-center gap-4 w-full animate-pulse">
            <div className="w-16 h-16 rounded-full bg-surface-container shrink-0" />
            <div className="space-y-2 flex-1">
              <div className="h-5 bg-surface-container rounded w-1/3" />
              <div className="h-4 bg-surface-container rounded w-1/2" />
            </div>
          </div>
        ) : (
          <>
            {/* Avatar */}
            <div className="w-16 h-16 rounded-full bg-primary flex items-center justify-center text-on-primary font-headline-md text-headline-md font-bold shrink-0 select-none">
              {initials}
            </div>
            <div className="flex flex-col gap-1 flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`font-label-sm text-[9px] px-2 py-0.5 rounded font-mono font-bold ${roleBadge.cls}`}>
                  {roleBadge.label}
                </span>
                <span className={`font-label-sm text-[9px] px-1.5 py-0.5 rounded font-mono font-bold ${user?.is_active ? 'bg-[#ecfdf5] text-[#047857]' : 'bg-error-container text-on-error-container'}`}>
                  {user?.is_active ? t('common.activeUpper') : t('common.inactiveUpper')}
                </span>
                {user?.status && (
                  <span className="font-label-sm text-[9px] bg-surface-container text-on-surface-variant px-1.5 py-0.5 rounded font-mono">
                    {user.status}
                  </span>
                )}
              </div>
              <h1 className="font-headline-md text-headline-sm sm:text-headline-md text-on-surface">
                {user?.first_name || user?.last_name
                  ? `${user.first_name} ${user.last_name}`.trim()
                  : user?.username}
              </h1>
              <span className="font-label-sm text-[11px] text-outline font-mono">
                @{user?.username} • {user?.email || t('common.noEmail')}
              </span>
            </div>
            <div className="flex flex-col items-end shrink-0 gap-1">
              <span className="font-label-sm text-[9px] text-on-surface-variant font-mono">ID: {user?.id}</span>
              <span className="font-label-sm text-[10px] text-on-surface-variant">
                {t('staff.joined', { date: user?.date_joined ? new Date(user.date_joined).toLocaleDateString() : '—' })}
              </span>
            </div>
          </>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-surface-container-low p-1 rounded-xl w-full sm:w-fit">
        {TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={`flex-1 sm:flex-none px-4 py-2 rounded-lg font-label-md text-label-md font-semibold transition-all ${
              activeTab === tab
                ? 'bg-surface-container-lowest text-primary shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            {t(`staff.${tab}`)}
          </button>
        ))}
      </div>

      {/* ── Profile Tab ──────────────────────────────────────────── */}
      {activeTab === 'profile' && (
        <div className="bg-surface-container-lowest rounded-xl shadow-sm border border-outline-variant/30">
          {loadingUser ? (
            <div className="p-space-lg animate-pulse space-y-3">
              {[1,2,3,4,5].map(i => <div key={i} className="h-4 bg-surface-container rounded w-3/4" />)}
            </div>
          ) : (
            <>
              <InfoRow label={t('common.username')}     value={<span className="font-mono">@{user?.username}</span>} />
              <InfoRow label={t('common.fullName')}    value={[user?.first_name, user?.last_name].filter(Boolean).join(' ') || '—'} />
              <InfoRow label={t('common.email')}        value={user?.email || '—'} />
              <InfoRow label={t('common.role')}         value={roleBadge.label} />
              <InfoRow label={t('common.status')}       value={user?.status || (user?.is_active ? t('common.active') : t('common.inactive'))} />
              <InfoRow label={t('common.superuser')}    value={user?.is_superuser ? t('common.yesCheck') : t('common.noCheck')} />
              <InfoRow label={t('common.staffAccess')} value={user?.is_staff ? t('common.yesCheck') : t('common.noCheck')} />
              <InfoRow label={t('common.dateJoined')}  value={user?.date_joined ? new Date(user.date_joined).toLocaleString() : '—'} />
              <InfoRow label={t('common.lastLogin')}   value={user?.last_login ? new Date(user.last_login).toLocaleString() : t('common.never')} />
              <InfoRow
                label={t('common.stores')}
                value={(user?.store_details || []).map((s) => s.code).join(', ') || '—'}
              />
            </>
          )}
        </div>
      )}

      {activeTab === 'profile' && canManage && !loadingUser && (
        <div className="grid grid-cols-1 gap-space-md lg:grid-cols-2">
          <form onSubmit={saveProfile} className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-space-md space-y-3">
            <h2 className="font-headline-sm text-on-surface">{t('staff.editCredentials')}</h2>
            {credentialError && <p className="rounded-lg bg-error-container p-2 text-sm text-on-error-container">{credentialError}</p>}
            {credentialMsg && <p className="rounded-lg bg-[#ecfdf5] p-2 text-sm text-[#047857]">{credentialMsg}</p>}
            {['username', 'first_name', 'last_name', 'email'].map((key) => (
              <label key={key} className="flex flex-col gap-1 text-sm font-semibold text-on-surface">
                {fieldLabels[key]}
                <input
                  value={form[key]}
                  onChange={(e) => setProfileForm({ ...form, [key]: e.target.value })}
                  className="h-10 rounded-lg border border-outline-variant/40 px-3 font-normal"
                />
              </label>
            ))}
            {(me?.is_staff || me?.is_superuser || me?.status === 'owner') && (
              <fieldset>
                <legend className="mb-1 text-sm font-semibold">{t('staff.assignedStores')}</legend>
                <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-outline-variant/30 p-2">
                  {stores.map((store) => {
                    const checked = assignedStoreIds.includes(Number(store.id));
                    return (
                      <label key={store.id} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            setSelectedStoreIds(
                              checked
                                ? assignedStoreIds.filter((id) => id !== store.id)
                                : [...assignedStoreIds, Number(store.id)],
                            );
                          }}
                        />
                        {store.name} <span className="font-mono text-[10px]">{store.code}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            )}
            <button type="submit" disabled={savingProfile} className="h-10 w-full rounded-lg bg-primary font-semibold text-on-primary disabled:opacity-50">
              {savingProfile ? t('common.saving') : t('staff.saveProfile')}
            </button>
          </form>
          <form onSubmit={savePassword} className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-space-md space-y-3">
            <h2 className="font-headline-sm text-on-surface">{t('staff.changePassword')}</h2>
            {isSelf && (
              <label className="flex flex-col gap-1 text-sm font-semibold">
                {t('staff.currentPassword')}
                <input
                  type="password"
                  value={passwordForm.current_password}
                  onChange={(e) => setPasswordForm({ ...passwordForm, current_password: e.target.value })}
                  className="h-10 rounded-lg border border-outline-variant/40 px-3 font-normal"
                  required
                />
              </label>
            )}
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {t('staff.newPassword')}
              <input
                type="password"
                required
                value={passwordForm.new_password}
                onChange={(e) => setPasswordForm({ ...passwordForm, new_password: e.target.value })}
                className="h-10 rounded-lg border border-outline-variant/40 px-3 font-normal"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {t('staff.confirmPassword')}
              <input
                type="password"
                required
                value={passwordForm.new_password_confirm}
                onChange={(e) => setPasswordForm({ ...passwordForm, new_password_confirm: e.target.value })}
                className="h-10 rounded-lg border border-outline-variant/40 px-3 font-normal"
              />
            </label>
            <button type="submit" disabled={savingPassword} className="h-10 w-full rounded-lg bg-secondary font-semibold text-on-secondary disabled:opacity-50">
              {savingPassword ? t('common.updating') : t('staff.updatePassword')}
            </button>
          </form>
        </div>
      )}

      {/* ── Activity Tab ─────────────────────────────────────────── */}
      {activeTab === 'activity' && (
        <div className="space-y-space-sm">
          {/* Session info card */}
          <div className="bg-surface-container-lowest rounded-xl shadow-sm border border-outline-variant/30 p-space-md space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b border-outline-variant/20">
              <span className="material-symbols-outlined text-[18px] text-primary">lock</span>
              <span className="font-label-sm text-label-sm text-on-surface uppercase tracking-wider font-semibold">{t('staff.authSession')}</span>
            </div>
            <InfoRow label={t('common.username')}     value={<span className="font-mono">@{user?.username}</span>} />
            <InfoRow label={t('common.lastLogin')}   value={user?.last_login ? new Date(user.last_login).toLocaleString() : t('common.never')} />
            <InfoRow label={t('staff.isActive')}    value={user?.is_active ? t('staff.activeCheck') : t('staff.disabledCheck')} />
          </div>

          {/* Permissions summary */}
          <div className="bg-surface-container-lowest rounded-xl shadow-sm border border-outline-variant/30 p-space-md space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b border-outline-variant/20">
              <span className="material-symbols-outlined text-[18px] text-secondary">verified_user</span>
              <span className="font-label-sm text-label-sm text-on-surface uppercase tracking-wider font-semibold">{t('staff.permissions')}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: t('common.superuser'),   val: user?.is_superuser, icon: 'admin_panel_settings' },
                { label: t('staff.staffRole'),       val: user?.is_staff,      icon: 'badge' },
                { label: t('common.active'),      val: user?.is_active,     icon: 'check_circle' },
              ].map(({ label, val, icon }) => (
                <div key={label} className={`flex items-center gap-2 p-3 rounded-lg border ${val ? 'border-[#047857]/30 bg-[#ecfdf5]' : 'border-outline-variant/20 bg-surface-container-low'}`}>
                  <span className={`material-symbols-outlined text-[18px] ${val ? 'text-[#047857]' : 'text-on-surface-variant'}`}>{icon}</span>
                  <span className={`font-label-sm text-label-sm font-semibold ${val ? 'text-[#047857]' : 'text-on-surface-variant'}`}>{label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── Ledger Tab ───────────────────────────────────────────── */}
      {activeTab === 'ledger' && (
        <div className="bg-surface-container-lowest rounded-xl shadow-sm border border-outline-variant/30 overflow-hidden">
          <div className="p-space-md border-b border-outline-variant/20 flex items-center justify-between">
            <span className="font-label-sm text-label-sm text-outline uppercase tracking-wider font-semibold">
              {t('staff.activityLedger', { username: user?.username })}
            </span>
            <span className="font-label-sm text-[10px] font-mono text-on-surface-variant">
              {loadingLedger ? t('common.loading') : t('staff.entries', { count: ledgerEntries.length })}
            </span>
          </div>
          <div>
            {ledgerEntries.map((entry) => (
              <LedgerEntryRow key={entry.id} entry={entry} t={t} />
            ))}
            {!loadingLedger && ledgerEntries.length === 0 && (
              <div className="py-16 text-center text-on-surface-variant font-body-md">
                <span className="material-symbols-outlined text-[48px] block mb-2 opacity-40">receipt_long</span>
                {t('staff.noLedger')}
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
