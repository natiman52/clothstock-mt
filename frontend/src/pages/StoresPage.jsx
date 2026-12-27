import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import apiClient from '../api/client';
import { formatApiError } from '../utils/apiError';

export default function StoresPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'inactive'
  const [sortBy, setSortBy] = useState('name_asc'); // 'name_asc' | 'name_desc' | 'code_asc'

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [formData, setFormData] = useState({
    name: '',
    code: '',
    address: '',
    phone: '',
    is_active: true,
  });
  const [assignStore, setAssignStore] = useState(null);
  const [assignUserIds, setAssignUserIds] = useState([]);
  const [assignBusy, setAssignBusy] = useState(false);
  const [assignError, setAssignError] = useState('');

  const { data: storesData, isLoading, isError, refetch } = useQuery({
    queryKey: ['stores'],
    queryFn: () => apiClient.get('/api/stores/'),
  });
  const { data: usersData } = useQuery({
    queryKey: ['users'],
    queryFn: () => apiClient.get('/api/users/'),
    staleTime: 60_000,
  });
  const users = usersData?.results || (Array.isArray(usersData) ? usersData : []);

  const stores = storesData?.results || (Array.isArray(storesData) ? storesData : []);

  const filteredStores = useMemo(() => {
    let list = stores.filter((s) => {
      const q = search.toLowerCase().trim();
      const matchesSearch =
        !q ||
        s.name?.toLowerCase().includes(q) ||
        s.code?.toLowerCase().includes(q) ||
        s.address?.toLowerCase().includes(q) ||
        s.phone?.toLowerCase().includes(q);

      if (!matchesSearch) return false;

      if (statusFilter === 'active' && !s.is_active) return false;
      if (statusFilter === 'inactive' && s.is_active) return false;

      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'name_asc') return (a.name || '').localeCompare(b.name || '');
      if (sortBy === 'name_desc') return (b.name || '').localeCompare(a.name || '');
      if (sortBy === 'code_asc') return (a.code || '').localeCompare(b.code || '');
      return 0;
    });
  }, [stores, search, statusFilter, sortBy]);

  const activeFiltersCount =
    (search.trim() ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0) +
    (sortBy !== 'name_asc' ? 1 : 0);

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setSortBy('name_asc');
  };

  const handleCreateStore = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!formData.name.trim() || !formData.code.trim()) {
      setErrorMsg(t('stores.nameCodeRequired'));
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        name: formData.name.trim(),
        code: formData.code.trim().toUpperCase(),
        address: formData.address.trim(),
        phone: formData.phone.trim(),
        is_active: formData.is_active,
      };

      if (editingId) {
        await apiClient.patch(`/api/stores/${editingId}/`, payload);
      } else {
        await apiClient.post('/api/stores/', payload);
      }
      await queryClient.invalidateQueries({ queryKey: ['stores'] });
      setIsDrawerOpen(false);
      setEditingId(null);
      setFormData({
        name: '',
        code: '',
        address: '',
        phone: '',
        is_active: true,
      });
    } catch (err) {
      setErrorMsg(formatApiError(err, t('stores.saveFailed')));
    } finally {
      setIsSubmitting(false);
    }
  };

  const storeCount = stores.length;
  const sortLabel = sortBy === 'name_desc' ? t('common.nameZa') : t('stores.codeZa');

  return (
    <main className="flex-1 p-3 sm:p-space-lg max-w-7xl w-full mx-auto pb-24 md:pb-12 space-y-space-md">
      {/* Header Bar */}
      <div className="bg-surface-container-lowest p-space-md sm:p-space-lg rounded-xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-space-md">
        <div>
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-[20px]">storefront</span>
            <span className="font-label-sm text-label-sm uppercase tracking-wider text-secondary font-semibold">
              {t('stores.kicker')}
            </span>
          </div>
          <h1 className="font-headline-lg text-headline-sm sm:text-headline-lg text-on-surface tracking-tight mt-0.5">
            {t('stores.title')}
          </h1>
          <p className="font-body-md text-body-sm sm:text-body-md text-on-surface-variant mt-0.5 max-w-2xl">
            {t('stores.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2 sm:gap-space-md flex-wrap shrink-0">
          <div className="hidden xl:flex items-center gap-space-lg px-space-md py-1 rounded bg-surface-container-low shadow-sm">
            <div className="flex flex-col">
              <span className="font-label-sm text-[10px] text-on-surface-variant uppercase">{t('stores.retailStores')}</span>
              <span className="font-headline-sm text-body-lg text-primary font-mono font-bold">
                {isLoading ? '…' : storeCount}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setErrorMsg('');
              setEditingId(null);
              setFormData({ name: '', code: '', address: '', phone: '', is_active: true });
              setIsDrawerOpen(true);
            }}
            className="h-10 px-space-md sm:px-space-lg bg-primary hover:bg-primary-container text-on-primary font-body-md text-body-md font-semibold rounded-lg shadow-sm flex items-center gap-2 transition-all active:scale-95 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">add_business</span>
            <span>{t('stores.create')}</span>
          </button>
        </div>
      </div>

      {/* Filter / Search Bar */}
      <div className="bg-surface-container-lowest p-space-sm sm:p-space-md rounded-xl shadow-sm space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {/* Search */}
          <div className="relative flex-1 min-w-[200px]">
            <span className="material-symbols-outlined text-outline text-[18px] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
              search
            </span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('stores.searchPlaceholder')}
              className="w-full h-10 pl-9 pr-8 bg-surface-container-low rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:bg-surface-container-lowest focus:ring-1 focus:ring-secondary transition-all"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface cursor-pointer text-sm"
              >✕</button>
            )}
          </div>

          {/* Status filter */}
          <div className="relative">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-10 pl-3 pr-8 bg-surface-container-low rounded-lg font-body-sm text-body-sm text-on-surface appearance-none focus:outline-none focus:ring-1 focus:ring-secondary cursor-pointer"
            >
              <option value="all">{t('common.allStatus')}</option>
              <option value="active">{t('common.active')}</option>
              <option value="inactive">{t('common.inactive')}</option>
            </select>
            <span className="material-symbols-outlined text-on-surface-variant text-[16px] absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none">expand_more</span>
          </div>

          {/* Sort */}
          <div className="relative">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="h-10 pl-3 pr-8 bg-surface-container-low rounded-lg font-body-sm text-body-sm text-on-surface appearance-none focus:outline-none focus:ring-1 focus:ring-secondary cursor-pointer"
            >
              <option value="name_asc">{t('common.nameAsc')}</option>
              <option value="name_desc">{t('common.nameDesc')}</option>
              <option value="code_asc">{t('stores.codeAsc')}</option>
            </select>
            <span className="material-symbols-outlined text-on-surface-variant text-[16px] absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none">expand_more</span>
          </div>

          <button
            type="button"
            onClick={() => refetch()}
            className="h-10 px-3 bg-surface-container hover:bg-surface-container-high rounded-lg text-on-surface flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]">refresh</span>
            <span className="font-label-md text-label-md font-semibold hidden sm:inline">{t('common.refresh')}</span>
          </button>

          {activeFiltersCount > 0 && (
            <button
              type="button"
              onClick={resetFilters}
              className="h-10 px-3 text-error hover:bg-error-container/30 rounded-lg font-label-md text-label-md font-semibold transition-colors cursor-pointer shrink-0"
            >
              {t('common.resetFilters')}
            </button>
          )}
        </div>

        {/* Active filter chips */}
        {activeFiltersCount > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
            <span className="text-outline font-medium">{t('common.filters')}</span>
            {search && (
              <span className="inline-flex items-center gap-1 bg-surface-container px-2 py-0.5 rounded-full text-on-surface">
                {t('common.searchChip', { value: search })}
                <button onClick={() => setSearch('')} className="hover:text-error cursor-pointer">✕</button>
              </span>
            )}
            {statusFilter !== 'all' && (
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full ${statusFilter === 'active' ? 'bg-[#ecfdf5] text-[#047857]' : 'bg-error-container text-on-error-container'}`}>
                {t('common.statusChip', { value: statusFilter === 'active' ? t('common.active') : t('common.inactive') })}
                <button onClick={() => setStatusFilter('all')} className="hover:opacity-70 cursor-pointer">✕</button>
              </span>
            )}
            {sortBy !== 'name_asc' && (
              <span className="inline-flex items-center gap-1 bg-surface-container px-2 py-0.5 rounded-full text-on-surface">
                {t('stores.sorted', { value: sortLabel })}
                <button onClick={() => setSortBy('name_asc')} className="hover:text-error cursor-pointer">✕</button>
              </span>
            )}
            <span className="text-outline ml-auto font-mono">
              {t('stores.ofLocations', { shown: filteredStores.length, total: stores.length })}
            </span>
          </div>
        )}
      </div>

      {/* Loading & Error States */}
      {isLoading && (
        <div className="bg-surface-container-lowest rounded-xl p-space-lg text-center text-on-surface-variant animate-pulse font-body-md">
          {t('stores.loading')}
        </div>
      )}
      {isError && (
        <div className="bg-error-container text-on-error-container rounded-xl p-space-md font-body-md flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px]">error</span>
          {t('stores.fetchFailed')}
        </div>
      )}

      {/* Stores Grid */}
      {!isLoading && !isError && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-space-sm">
          {filteredStores.map((store) => (
            <div
              key={store.id}
              className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm border border-outline-variant/30 flex flex-col justify-between hover:shadow-md transition-shadow"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="font-headline-sm text-body-lg text-on-surface font-semibold leading-snug">
                    {store.name}
                  </span>
                  <span
                    className="font-label-sm text-[10px] px-1.5 py-0.5 rounded font-mono font-bold shrink-0 bg-secondary-fixed text-on-secondary-fixed"
                  >
                    {store.code}
                  </span>
                </div>
                <div className="mt-2 space-y-1 font-body-sm text-body-sm text-on-surface-variant">
                  {store.address && (
                    <div className="flex items-center gap-1.5 text-[12px]">
                      <span className="material-symbols-outlined text-[15px] text-outline">location_on</span>
                      <span className="truncate">{store.address}</span>
                    </div>
                  )}
                  {store.phone && (
                    <div className="flex items-center gap-1.5 text-[12px] font-mono">
                      <span className="material-symbols-outlined text-[15px] text-outline">call</span>
                      <span>{store.phone}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-space-md pt-space-xs border-t border-outline-variant/20 flex items-center justify-between font-label-sm text-[11px]">
                <span className="font-mono text-outline">
                  {t('stores.retailBranch')}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded font-mono font-bold ${
                    store.is_active ? 'bg-[#ecfdf5] text-[#047857]' : 'bg-error-container text-on-error-container'
                  }`}
                >
                  {store.is_active ? t('common.activeUpper') : t('common.inactiveUpper')}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(store.id);
                    setFormData({
                      name: store.name || '',
                      code: store.code || '',
                      address: store.address || '',
                      phone: store.phone || '',
                      is_active: store.is_active !== false,
                    });
                    setErrorMsg('');
                    setIsDrawerOpen(true);
                  }}
                  className="h-9 rounded-lg border border-outline-variant/40 text-xs font-semibold text-on-surface hover:bg-surface-container"
                >
                  {t('stores.editStore')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const assigned = users
                      .filter((u) => (u.stores || []).map(Number).includes(Number(store.id)))
                      .map((u) => u.id);
                    setAssignStore(store);
                    setAssignUserIds(assigned);
                    setAssignError('');
                  }}
                  className="h-9 rounded-lg border border-outline-variant/40 text-xs font-semibold text-on-surface hover:bg-surface-container"
                >
                  {t('stores.assignWorkers', { count: users.filter((u) => (u.stores || []).map(Number).includes(Number(store.id))).length })}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {assignStore && (
        <div className="fixed inset-0 z-50 flex justify-end bg-on-surface/40 backdrop-blur-xs" onClick={() => setAssignStore(null)}>
          <div className="flex h-full w-full flex-col bg-surface-container-lowest shadow-2xl sm:max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-outline-variant/30 p-space-lg">
              <h2 className="font-headline-sm">{t('stores.assignStaff', { name: assignStore.name })}</h2>
              <button type="button" onClick={() => setAssignStore(null)}>
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-space-lg">
              {assignError && <p className="rounded-lg bg-error-container p-2 text-sm text-on-error-container">{assignError}</p>}
              {users.map((staffUser) => (
                <label key={staffUser.id} className="flex items-center gap-2 rounded-lg border border-outline-variant/20 p-2 text-sm">
                  <input
                    type="checkbox"
                    checked={assignUserIds.includes(staffUser.id)}
                    onChange={() => {
                      setAssignUserIds((current) => (
                        current.includes(staffUser.id)
                          ? current.filter((id) => id !== staffUser.id)
                          : [...current, staffUser.id]
                      ));
                    }}
                  />
                  <span>{[staffUser.first_name, staffUser.last_name].filter(Boolean).join(' ') || staffUser.username}</span>
                  <span className="font-mono text-[10px] text-on-surface-variant">@{staffUser.username}</span>
                </label>
              ))}
            </div>
            <div className="border-t border-outline-variant/30 p-space-lg">
              <button
                type="button"
                disabled={assignBusy}
                onClick={async () => {
                  setAssignBusy(true);
                  setAssignError('');
                  try {
                    await apiClient.post(`/api/stores/${assignStore.id}/assign-users/`, {
                      user_ids: assignUserIds,
                      mode: 'set',
                    });
                    await queryClient.invalidateQueries({ queryKey: ['users'] });
                    await queryClient.invalidateQueries({ queryKey: ['stores'] });
                    setAssignStore(null);
                  } catch (err) {
                    setAssignError(formatApiError(err, t('stores.assignFailed')));
                  } finally {
                    setAssignBusy(false);
                  }
                }}
                className="h-11 w-full rounded-lg bg-primary font-semibold text-on-primary disabled:opacity-50"
              >
                {assignBusy ? t('common.saving') : t('stores.saveAssignments')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Drawer: Create Store */}
      {isDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-on-surface/40 backdrop-blur-xs"
          onClick={() => setIsDrawerOpen(false)}
        >
          <div
            className="w-full sm:max-w-md bg-surface-container-lowest h-full shadow-2xl flex flex-col justify-between overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="p-space-lg border-b border-outline-variant/30 flex items-center justify-between bg-surface-container-low">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded bg-primary flex items-center justify-center text-on-primary">
                    <span className="material-symbols-outlined text-[18px]">add_business</span>
                  </div>
                  <h2 className="font-headline-sm text-headline-sm text-on-surface">{editingId ? t('stores.edit') : t('stores.create')}</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                  className="p-1 rounded text-on-surface-variant hover:text-on-surface cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px]">close</span>
                </button>
              </div>

              <form id="create-store-form" onSubmit={handleCreateStore} className="p-space-lg space-y-space-md">
                {errorMsg && (
                  <div className="bg-error-container text-on-error-container rounded-lg px-3 py-2 font-body-sm text-body-sm flex items-start gap-2">
                    <span className="material-symbols-outlined text-[16px] mt-0.5 shrink-0">error</span>
                    <span>{errorMsg}</span>
                  </div>
                )}

                <div>
                  <label className="font-label-sm text-label-sm text-on-surface uppercase tracking-wider font-semibold block mb-1">
                    {t('stores.name')} <span className="text-error">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder={t('stores.namePlaceholder')}
                    className="w-full h-10 px-3 bg-surface-container-low rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:bg-surface-container-lowest focus:ring-1 focus:ring-secondary shadow-sm"
                  />
                </div>

                <div>
                  <label className="font-label-sm text-label-sm text-on-surface uppercase tracking-wider font-semibold block mb-1">
                    {t('stores.code')} <span className="text-error">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                    placeholder={t('stores.codePlaceholder')}
                    className="w-full h-10 px-3 bg-surface-container-low rounded-lg font-body-md text-body-md text-on-surface font-mono uppercase focus:outline-none focus:bg-surface-container-lowest focus:ring-1 focus:ring-secondary shadow-sm"
                  />
                  <span className="font-label-sm text-[10px] text-outline font-mono mt-1 block">
                    {t('stores.codeHint')}
                  </span>
                </div>

                <div>
                  <label className="font-label-sm text-label-sm text-on-surface uppercase tracking-wider font-semibold block mb-1">
                    {t('stores.address')}
                  </label>
                  <textarea
                    rows={2}
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    placeholder={t('stores.addressPlaceholder')}
                    className="w-full p-3 bg-surface-container-low rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:bg-surface-container-lowest focus:ring-1 focus:ring-secondary shadow-sm resize-none"
                  />
                </div>

                <div>
                  <label className="font-label-sm text-label-sm text-on-surface uppercase tracking-wider font-semibold block mb-1">
                    {t('stores.phone')}
                  </label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder={t('stores.phonePlaceholder')}
                    className="w-full h-10 px-3 bg-surface-container-low rounded-lg font-body-md text-body-md text-on-surface font-mono focus:outline-none focus:bg-surface-container-lowest focus:ring-1 focus:ring-secondary shadow-sm"
                  />
                </div>

                <div className="flex items-center justify-between p-3 bg-surface-container-low rounded-lg">
                  <div>
                    <span className="font-body-md font-semibold text-on-surface block text-[13px]">
                      {t('stores.activeLocation')}
                    </span>
                    <span className="font-label-sm text-[10px] text-on-surface-variant font-mono">
                      {t('stores.activeHint')}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={formData.is_active}
                    onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                    className="w-4 h-4 accent-primary cursor-pointer"
                  />
                </div>
              </form>
            </div>

            <div className="p-space-lg border-t border-outline-variant/30 bg-surface-container-low flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsDrawerOpen(false)}
                className="flex-1 h-11 bg-surface-container hover:bg-surface-container-high text-on-surface font-body-md font-semibold rounded-lg transition-colors cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                form="create-store-form"
                disabled={isSubmitting}
                className="flex-1 h-11 bg-primary hover:bg-primary-container text-on-primary font-body-md font-semibold rounded-lg shadow-md transition-colors disabled:opacity-60 cursor-pointer"
              >
                {isSubmitting ? t('common.saving') : editingId ? t('common.saveChanges') : t('stores.save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
