'use client';

import React, { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { masterAdminApi } from '@/api/master';
import {
  useMasterBootstrap,
  useMasterCities,
  useMasterCountries,
  useMasterStates,
} from '@/hooks/useLocal';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type {
  MasterCategory,
  MasterCity,
  MasterCountry,
  MasterState,
} from '@/types/local.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, RetryErrorState } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { Typography } from '@/design-system/components/Typography';
import { extractErrorMessage, invalidateAllMasterCaches } from './masterEntities.config';

interface MasterGeoPanelProps {
  categories: MasterCategory[];
  onPermissionError: (msg: string) => void;
}

type GeoModalKind = 'country' | 'state' | 'city';

interface GeoEditingTarget {
  kind: GeoModalKind;
  id?: string;
  slug?: string;
  isActive: boolean;
  code: string;
}

function getGeoItemStyle(selected: boolean, active: boolean): React.CSSProperties {
  return {
    minHeight: 'var(--token-semantic-sizes-touch-target-min)',
    borderRadius: 'var(--token-semantic-radii-control)',
    borderColor: selected
      ? 'var(--token-semantic-colors-interaction-primary-default)'
      : 'var(--token-semantic-colors-border-subtle)',
    backgroundColor: selected
      ? 'var(--token-semantic-colors-interaction-primary-soft)'
      : 'var(--token-semantic-colors-surface-raised)',
    opacity: active ? 1 : 0.65,
  };
}

function buildGeoSlug(kind: GeoModalKind, iso2: string, stateCode: string, codeOrName: string): string {
  const safe = codeOrName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  if (kind === 'country') {
    return `geo_country_${safe}`.slice(0, 60);
  }
  if (kind === 'state') {
    return `geo_state_${iso2.toLowerCase()}_${safe}`.slice(0, 60);
  }
  return `geo_city_${iso2.toLowerCase()}_${stateCode.toLowerCase()}_${safe}`.slice(0, 60);
}

export function MasterGeoPanel({
  categories,
  onPermissionError,
}: MasterGeoPanelProps) {
  const queryClient = useQueryClient();
  const { regionCode } = useMasterBootstrap();
  const countriesQuery = useMasterCountries(true);
  const countries: MasterCountry[] = useMemo(
    () => (countriesQuery.isError ? [] : countriesQuery.data || []),
    [countriesQuery.data, countriesQuery.isError],
  );

  const [selectedIso2, setSelectedIso2] = useState<string>('IN');
  const effectiveIso2 = useMemo(() => {
    if (countries.some((c) => c.iso2 === selectedIso2)) return selectedIso2;
    return countries[0]?.iso2 || selectedIso2 || 'IN';
  }, [countries, selectedIso2]);

  const statesQuery = useMasterStates(effectiveIso2, true);
  const states: MasterState[] = useMemo(
    () => (statesQuery.isError ? [] : statesQuery.data || []),
    [statesQuery.data, statesQuery.isError],
  );

  const [selectedStateCode, setSelectedStateCode] = useState<string>('');
  const effectiveStateCode = useMemo(() => {
    if (states.some((s) => s.stateCode === selectedStateCode)) {
      return selectedStateCode;
    }
    return states[0]?.stateCode || '';
  }, [states, selectedStateCode]);

  const effectiveStateName = useMemo(
    () => states.find((s) => s.stateCode === effectiveStateCode)?.name || '',
    [states, effectiveStateCode],
  );

  const citiesQuery = useMasterCities(effectiveIso2, effectiveStateCode, true);
  const cities: MasterCity[] = citiesQuery.isError ? [] : citiesQuery.data || [];

  const [countrySearch, setCountrySearch] = useState('');
  const [stateSearch, setStateSearch] = useState('');
  const [citySearch, setCitySearch] = useState('');

  const [modalKind, setModalKind] = useState<GeoModalKind | null>(null);
  const [editingTarget, setEditingTarget] = useState<GeoEditingTarget | null>(null);
  const [geoName, setGeoName] = useState('');
  const [geoCode, setGeoCode] = useState('');
  const [geoIso3, setGeoIso3] = useState('');
  const [geoEmoji, setGeoEmoji] = useState('');
  const [geoCurrency, setGeoCurrency] = useState('INR');
  const [geoPhoneCode, setGeoPhoneCode] = useState('+91');
  const [geoRegion, setGeoRegion] = useState(regionCode || 'IN');
  const [geoLat, setGeoLat] = useState('0');
  const [geoLng, setGeoLng] = useState('0');

  const categoryIdBySlug = useMemo(() => {
    const map: Record<string, string> = {};
    categories.forEach((cat) => {
      if (cat.slug && cat.id) {
        map[cat.slug] = cat.id;
      }
    });
    return map;
  }, [categories]);

  const refreshAllGeo = () => {
    invalidateAllMasterCaches(queryClient);
    void countriesQuery.refetch();
    void statesQuery.refetch();
    void citiesQuery.refetch();
  };

  const syncDefaultsMutation = useMutation({
    mutationFn: () => masterAdminApi.syncDefaults(),
    onSuccess: () => {
      refreshAllGeo();
      showToast.success(
        'Geo Defaults Synced',
        'Curated Countries, States & Cities are now persisted in Master Data.',
      );
    },
    onError: (err: unknown) => {
      const parsed = extractErrorMessage(err, 'Could not sync default geography.');
      if (parsed.isForbidden) onPermissionError(parsed.message);
      showToast.error('Sync Failed', parsed.message);
    },
  });

  const saveGeoMutation = useMutation({
    mutationFn: async (kind: GeoModalKind) => {
      const targetCategorySlug =
        kind === 'country'
          ? 'geo_countries'
          : kind === 'state'
            ? 'geo_states'
            : 'geo_cities';
      const masterCategoryId = categoryIdBySlug[targetCategorySlug] || targetCategorySlug;

      const trimmedName = geoName.trim();
      const trimmedCode = geoCode.trim().toUpperCase();
      if (!trimmedName || !trimmedCode) {
        throw new Error('Name and code are required.');
      }

      const metadata: Record<string, unknown> =
        kind === 'country'
          ? {
              iso2: trimmedCode,
              ...(geoIso3.trim() ? { iso3: geoIso3.trim().toUpperCase() } : {}),
              ...(geoEmoji.trim() ? { emoji: geoEmoji.trim() } : {}),
              name: trimmedName,
              currency: geoCurrency.trim().toUpperCase() || 'INR',
              phoneCode: geoPhoneCode.trim() || '+91',
              marketplaceRegion: geoRegion.trim().toUpperCase() || trimmedCode,
            }
          : kind === 'state'
            ? {
                countryIso2: effectiveIso2,
                stateCode: trimmedCode,
                name: trimmedName,
              }
            : {
                countryIso2: effectiveIso2,
                stateCode: effectiveStateCode,
                ...(effectiveStateName ? { stateName: effectiveStateName } : {}),
                name: trimmedName,
                lat: Number.parseFloat(geoLat || '0') || 0,
                lng: Number.parseFloat(geoLng || '0') || 0,
              };

      if (editingTarget?.id) {
        return masterAdminApi.updateItem(editingTarget.id, {
          name: trimmedName,
          metadata,
        });
      }

      const rawSlug =
        editingTarget?.slug ||
        buildGeoSlug(
          kind,
          effectiveIso2,
          effectiveStateCode,
          kind === 'city' ? trimmedName : trimmedCode,
        );

      return masterAdminApi.createItem({
        masterCategoryId,
        slug: rawSlug,
        name: trimmedName,
        metadata,
        isActive: editingTarget ? editingTarget.isActive : true,
        sortOrder: 0,
      });
    },
    onSuccess: () => {
      refreshAllGeo();
      setModalKind(null);
      setEditingTarget(null);
      setGeoName('');
      setGeoCode('');
      showToast.success(
        editingTarget ? 'Geography Updated' : 'Geography Added',
        editingTarget
          ? 'Changes saved to Master Data.'
          : 'New geo entry created and synced.',
      );
    },
    onError: (err: unknown) => {
      const parsed = extractErrorMessage(err, 'Could not save geography entry.');
      if (parsed.isForbidden) {
        onPermissionError(parsed.message);
      }
      showToast.error('Save Failed', parsed.message);
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: async (input: {
      kind: GeoModalKind;
      id?: string;
      slug?: string;
      name: string;
      code: string;
      nextActive: boolean;
      metadata: Record<string, unknown>;
    }) => {
      if (input.id) {
        return masterAdminApi.setItemStatus(input.id, input.nextActive);
      }
      const targetCategorySlug =
        input.kind === 'country'
          ? 'geo_countries'
          : input.kind === 'state'
            ? 'geo_states'
            : 'geo_cities';
      const masterCategoryId = categoryIdBySlug[targetCategorySlug] || targetCategorySlug;
      const slug =
        input.slug ||
        buildGeoSlug(
          input.kind,
          effectiveIso2,
          effectiveStateCode,
          input.kind === 'city' ? input.name : input.code,
        );
      return masterAdminApi.createItem({
        masterCategoryId,
        slug,
        name: input.name,
        metadata: input.metadata,
        isActive: input.nextActive,
        sortOrder: 0,
      });
    },
    onSuccess: (_res, vars) => {
      refreshAllGeo();
      showToast.success(
        vars.nextActive ? 'Enabled' : 'Disabled',
        `"${vars.name}" is now ${vars.nextActive ? 'active' : 'hidden from dropdowns'}.`,
      );
    },
    onError: (err: unknown) => {
      const parsed = extractErrorMessage(err, 'Failed to update status.');
      if (parsed.isForbidden) onPermissionError(parsed.message);
      showToast.error('Status Update Failed', parsed.message);
    },
  });

  const deleteGeoMutation = useMutation({
    mutationFn: async (id: string) => masterAdminApi.deleteItem(id),
    onSuccess: () => {
      refreshAllGeo();
      showToast.success('Deleted', 'Custom geography item deleted from database.');
    },
    onError: (err: unknown) => {
      const parsed = extractErrorMessage(err, 'Could not delete geography entry.');
      if (parsed.isForbidden) onPermissionError(parsed.message);
      showToast.error('Delete Failed', parsed.message);
    },
  });

  const filteredCountries = countries.filter((c) => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.iso2.toLowerCase().includes(q) ||
      c.currency.toLowerCase().includes(q)
    );
  });

  const filteredStates = states.filter((s) => {
    const q = stateSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.stateCode.toLowerCase().includes(q)
    );
  });

  const filteredCities = cities.filter((c) => {
    const q = citySearch.trim().toLowerCase();
    if (!q) return true;
    return c.name.toLowerCase().includes(q);
  });

  const openCreateModal = (kind: GeoModalKind) => {
    setEditingTarget(null);
    setGeoName('');
    setGeoCode('');
    setGeoIso3('');
    setGeoEmoji('');
    setGeoCurrency('INR');
    setGeoPhoneCode('+91');
    setGeoRegion(regionCode || 'IN');
    setGeoLat('0');
    setGeoLng('0');
    setModalKind(kind);
  };

  const openEditCountry = (country: MasterCountry) => {
    setEditingTarget({
      kind: 'country',
      id: country.id,
      slug: country.slug,
      isActive: country.isActive !== false,
      code: country.iso2,
    });
    setGeoName(country.name);
    setGeoCode(country.iso2);
    setGeoIso3(country.iso3 || '');
    setGeoEmoji(country.emoji || '');
    setGeoCurrency(country.currency || 'INR');
    setGeoPhoneCode(country.phoneCode || '+91');
    setGeoRegion(country.marketplaceRegion || country.iso2);
    setModalKind('country');
  };

  const openEditState = (st: MasterState) => {
    setEditingTarget({
      kind: 'state',
      id: st.id,
      slug: st.slug,
      isActive: st.isActive !== false,
      code: st.stateCode,
    });
    setGeoName(st.name);
    setGeoCode(st.stateCode);
    setModalKind('state');
  };

  const openEditCity = (city: MasterCity) => {
    setEditingTarget({
      kind: 'city',
      id: city.id,
      slug: city.slug,
      isActive: city.isActive !== false,
      code: city.name.toUpperCase(),
    });
    setGeoName(city.name);
    setGeoCode(city.name.toUpperCase().slice(0, 12));
    setGeoLat(String(city.lat ?? 0));
    setGeoLng(String(city.lng ?? 0));
    setModalKind('city');
  };

  return (
    <div
      className="flex flex-1 min-h-0 flex-col"
      style={{ gap: 'var(--token-semantic-spacing-list-gap)' }}
    >
      <Card variant="outlined" padding="sm" className="shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Typography variant="body" weight="semibold" color="textPrimary">
              Global Country, State &amp; City Control
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Curated defaults merge automatically with database overrides. Edit, disable, or add new regions anytime.
            </Typography>
          </div>
          <Button
            size="sm"
            variant="outline"
            isLoading={syncDefaultsMutation.isPending}
            onClick={() => syncDefaultsMutation.mutate()}
            leftIcon={<AppIcon name="refresh-cw" size={14} />}
          >
            Sync Geo Defaults to DB
          </Button>
        </div>
      </Card>

      <div className="grid flex-1 min-h-0 grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Countries Column */}
        <Card variant="outlined" padding="md" className="flex min-h-0 flex-col gap-3">
          <div className="shrink-0 flex items-center justify-between gap-2">
            <div>
              <Typography variant="h3" weight="bold" color="textPrimary">
                Countries ({countries.length})
              </Typography>
              <Typography variant="caption" color="textSecondary">
                Currency, dial code &amp; region mapping
              </Typography>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={countriesQuery.isError || countriesQuery.isLoading}
              onClick={() => openCreateModal('country')}
              leftIcon={<AppIcon name="plus" size={14} />}
            >
              Add
            </Button>
          </div>

          <div className="shrink-0">
            <Input
              placeholder="Search country, ISO2, currency..."
              value={countrySearch}
              onChangeText={setCountrySearch}
            />
          </div>

          <div className="max-h-96 flex-1 min-h-0 space-y-1.5 overflow-y-auto pr-1 lg:max-h-none app-scroll-region">
            {countriesQuery.isError ? (
              <RetryErrorState
                title="Could not load countries"
                message={extractErrorMessage(
                  countriesQuery.error,
                  'Failed to load countries. Offline defaults are hidden in admin mode.',
                ).message}
                isRetrying={countriesQuery.isFetching}
                onRetry={() => void countriesQuery.refetch()}
              />
            ) : filteredCountries.length === 0 ? (
              <EmptyState
                compact
                contained={false}
                icon="globe"
                title="No Countries"
                description="No matching countries."
              />
            ) : (
              filteredCountries.map((country) => {
                const selected = country.iso2 === effectiveIso2;
                const active = country.isActive !== false;
                return (
                  <div
                    key={country.iso2}
                    className="border px-3 py-2 transition-colors"
                    style={getGeoItemStyle(selected, active)}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedIso2(country.iso2);
                        setSelectedStateCode('');
                      }}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 text-left"
                    >
                      <div className="min-w-0">
                        <Typography variant="body" weight="semibold" color="textPrimary">
                          {country.emoji ? `${country.emoji} ` : ''}
                          {country.name}
                        </Typography>
                        <Typography variant="caption" color="textSecondary">
                          {country.iso2} · {country.phoneCode} · {country.currency}
                        </Typography>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {!active && <Badge variant="warning" size="sm">Off</Badge>}
                        <Badge variant={selected ? 'info' : 'neutral'} size="sm">
                          {country.marketplaceRegion || country.iso2}
                        </Badge>
                      </div>
                    </button>
                    <div className="mt-2 flex flex-wrap justify-end gap-1.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => openEditCountry(country)}
                      >
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          toggleStatusMutation.mutate({
                            kind: 'country',
                            id: country.id,
                            slug: country.slug,
                            name: country.name,
                            code: country.iso2,
                            nextActive: !active,
                            metadata: {
                              iso2: country.iso2,
                              iso3: country.iso3,
                              name: country.name,
                              phoneCode: country.phoneCode,
                              currency: country.currency,
                              currencySymbol: country.currencySymbol,
                              region: country.region,
                              marketplaceRegion: country.marketplaceRegion || country.iso2,
                              emoji: country.emoji,
                            },
                          })
                        }
                      >
                        {active ? 'Disable' : 'Enable'}
                      </Button>
                      {country.id ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            showConfirmDialog({
                              title: `Delete ${country.name}?`,
                              message: 'Remove this DB country record? Curated defaults will remain if part of the built-in pack.',
                              confirmLabel: 'Delete',
                              destructive: true,
                              onConfirm: () => deleteGeoMutation.mutate(country.id!),
                            })
                          }
                        >
                          Delete
                        </Button>
                      ) : null}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Card>

        {/* States Column */}
        <Card variant="outlined" padding="md" className="flex min-h-0 flex-col gap-3">
          <div className="shrink-0 flex items-center justify-between gap-2">
            <div>
              <Typography variant="h3" weight="bold" color="textPrimary">
                States · {effectiveIso2} ({states.length})
              </Typography>
              <Typography variant="caption" color="textSecondary">
                Provinces and federal territories
              </Typography>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={!effectiveIso2 || countriesQuery.isError || statesQuery.isError || statesQuery.isLoading}
              onClick={() => openCreateModal('state')}
              leftIcon={<AppIcon name="plus" size={14} />}
            >
              Add
            </Button>
          </div>

          <div className="shrink-0">
            <Input
              placeholder="Search state or code..."
              value={stateSearch}
              onChangeText={setStateSearch}
            />
          </div>

          <div className="max-h-96 flex-1 min-h-0 space-y-1.5 overflow-y-auto pr-1 lg:max-h-none app-scroll-region">
            {statesQuery.isError ? (
              <RetryErrorState
                title="Could not load states"
                message={extractErrorMessage(
                  statesQuery.error,
                  'Failed to load states. Offline defaults are hidden in admin mode.',
                ).message}
                isRetrying={statesQuery.isFetching}
                onRetry={() => void statesQuery.refetch()}
              />
            ) : filteredStates.length === 0 ? (
              <EmptyState
                compact
                contained={false}
                icon="map"
                title="No States"
                description={`No states listed for ${effectiveIso2} yet.`}
              />
            ) : (
              filteredStates.map((st) => {
                const selected = st.stateCode === effectiveStateCode;
                const active = st.isActive !== false;
                return (
                  <div
                    key={`${st.countryIso2}-${st.stateCode}`}
                    className="border px-3 py-2 transition-colors"
                    style={getGeoItemStyle(selected, active)}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedStateCode(st.stateCode)}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 text-left"
                    >
                      <Typography variant="body" weight="semibold" color="textPrimary">
                        {st.name}
                      </Typography>
                      <div className="flex items-center gap-1">
                        {!active && <Badge variant="warning" size="sm">Off</Badge>}
                        <Badge variant={selected ? 'info' : 'neutral'} size="sm">
                          {st.stateCode}
                        </Badge>
                      </div>
                    </button>
                    <div className="mt-2 flex flex-wrap justify-end gap-1.5">
                      <Button size="sm" variant="ghost" onClick={() => openEditState(st)}>
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          toggleStatusMutation.mutate({
                            kind: 'state',
                            id: st.id,
                            slug: st.slug,
                            name: st.name,
                            code: st.stateCode,
                            nextActive: !active,
                            metadata: {
                              countryIso2: st.countryIso2,
                              stateCode: st.stateCode,
                              name: st.name,
                            },
                          })
                        }
                      >
                        {active ? 'Disable' : 'Enable'}
                      </Button>
                      {st.id ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            showConfirmDialog({
                              title: `Delete ${st.name}?`,
                              message: 'Remove this DB state record?',
                              confirmLabel: 'Delete',
                              destructive: true,
                              onConfirm: () => deleteGeoMutation.mutate(st.id!),
                            })
                          }
                        >
                          Delete
                        </Button>
                      ) : null}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Card>

        {/* Cities Column */}
        <Card variant="outlined" padding="md" className="flex min-h-0 flex-col gap-3">
          <div className="shrink-0 flex items-center justify-between gap-2">
            <div>
              <Typography variant="h3" weight="bold" color="textPrimary">
                Cities · {effectiveStateCode || '—'} ({cities.length})
              </Typography>
              <Typography variant="caption" color="textSecondary">
                GPS coordinates &amp; discovery hubs
              </Typography>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={
                !effectiveIso2 ||
                !effectiveStateCode ||
                countriesQuery.isError ||
                statesQuery.isError ||
                citiesQuery.isError ||
                citiesQuery.isLoading
              }
              onClick={() => openCreateModal('city')}
              leftIcon={<AppIcon name="plus" size={14} />}
            >
              Add
            </Button>
          </div>

          <div className="shrink-0">
            <Input
              placeholder="Search city..."
              value={citySearch}
              onChangeText={setCitySearch}
            />
          </div>

          <div className="max-h-96 flex-1 min-h-0 space-y-1.5 overflow-y-auto pr-1 lg:max-h-none app-scroll-region">
            {citiesQuery.isError ? (
              <RetryErrorState
                title="Could not load cities"
                message={extractErrorMessage(
                  citiesQuery.error,
                  'Failed to load cities. Offline defaults are hidden in admin mode.',
                ).message}
                isRetrying={citiesQuery.isFetching}
                onRetry={() => void citiesQuery.refetch()}
              />
            ) : filteredCities.length === 0 ? (
              <EmptyState
                compact
                contained={false}
                icon="map-pin"
                title="No Cities"
                description={
                  effectiveStateCode
                    ? `No cities found in ${effectiveStateCode}.`
                    : 'Select a state to inspect cities.'
                }
              />
            ) : (
              filteredCities.map((city) => {
                const active = city.isActive !== false;
                return (
                  <div
                    key={`${city.countryIso2}-${city.stateCode}-${city.name}`}
                    className="border px-3 py-2"
                    style={getGeoItemStyle(false, active)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <Typography variant="body" weight="semibold" color="textPrimary">
                          {city.name}
                        </Typography>
                        <Typography variant="caption" color="textSecondary" className="tabular-nums">
                          {Number(city.lat).toFixed(4)}, {Number(city.lng).toFixed(4)}
                        </Typography>
                      </div>
                      <div className="flex items-center gap-1">
                        {!active && <Badge variant="warning" size="sm">Off</Badge>}
                        <Badge variant="neutral" size="sm">
                          {city.stateCode}
                        </Badge>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap justify-end gap-1.5">
                      <Button size="sm" variant="ghost" onClick={() => openEditCity(city)}>
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          toggleStatusMutation.mutate({
                            kind: 'city',
                            id: city.id,
                            slug: city.slug,
                            name: city.name,
                            code: city.name,
                            nextActive: !active,
                            metadata: {
                              countryIso2: city.countryIso2,
                              stateCode: city.stateCode,
                              stateName: city.stateName || effectiveStateName,
                              name: city.name,
                              lat: Number(city.lat ?? 0),
                              lng: Number(city.lng ?? 0),
                            },
                          })
                        }
                      >
                        {active ? 'Disable' : 'Enable'}
                      </Button>
                      {city.id ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            showConfirmDialog({
                              title: `Delete ${city.name}?`,
                              message: 'Remove this DB city record?',
                              confirmLabel: 'Delete',
                              destructive: true,
                              onConfirm: () => deleteGeoMutation.mutate(city.id!),
                            })
                          }
                        >
                          Delete
                        </Button>
                      ) : null}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Card>
      </div>

      {/* Add / Edit Geo Item Modal */}
      <Modal
        isOpen={Boolean(modalKind)}
        onClose={() => {
          setModalKind(null);
          setEditingTarget(null);
        }}
        title={
          editingTarget
            ? modalKind === 'country'
              ? `Edit Country · ${editingTarget.code}`
              : modalKind === 'state'
                ? `Edit State · ${editingTarget.code}`
                : `Edit City · ${geoName || editingTarget.code}`
            : modalKind === 'country'
              ? 'Add Master Country'
              : modalKind === 'state'
                ? `Add State in ${effectiveIso2}`
                : `Add City in ${effectiveIso2} · ${effectiveStateCode}`
        }
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setModalKind(null);
                setEditingTarget(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={saveGeoMutation.isPending}
              onClick={() => modalKind && saveGeoMutation.mutate(modalKind)}
            >
              {editingTarget ? 'Save Changes' : 'Create Geo Entry'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Input
            label="Display Name *"
            placeholder={
              modalKind === 'country'
                ? 'Singapore'
                : modalKind === 'state'
                  ? 'Karnataka'
                  : 'Bengaluru'
            }
            value={geoName}
            onChangeText={setGeoName}
          />
          <Input
            label={
              modalKind === 'country'
                ? 'ISO2 Code *'
                : modalKind === 'state'
                  ? 'State Code *'
                  : 'City Key / Short Code *'
            }
            placeholder={
              modalKind === 'country'
                ? 'SG'
                : modalKind === 'state'
                  ? 'KA'
                  : 'BLR'
            }
            value={geoCode}
            disabled={Boolean(editingTarget)}
            onChangeText={(val) => setGeoCode(val.toUpperCase())}
          />

          {modalKind === 'country' && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Input
                  label="Currency"
                  value={geoCurrency}
                  onChangeText={(v) => setGeoCurrency(v.toUpperCase())}
                />
                <Input
                  label="Phone Code"
                  value={geoPhoneCode}
                  onChangeText={setGeoPhoneCode}
                />
                <Input
                  label="Marketplace Region"
                  value={geoRegion}
                  onChangeText={(v) => setGeoRegion(v.toUpperCase())}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="ISO3 Code (Optional)"
                  placeholder="IND"
                  value={geoIso3}
                  onChangeText={(v) => setGeoIso3(v.toUpperCase())}
                />
                <Input
                  label="Flag Emoji (Optional)"
                  placeholder="🇮🇳"
                  value={geoEmoji}
                  onChangeText={setGeoEmoji}
                />
              </div>
            </>
          )}

          {modalKind === 'city' && (
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Latitude"
                type="number"
                value={geoLat}
                onChangeText={setGeoLat}
              />
              <Input
                label="Longitude"
                type="number"
                value={geoLng}
                onChangeText={setGeoLng}
              />
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}// 'use client';

// import React, { useMemo, useState } from 'react';
// import { useMutation, useQueryClient } from '@tanstack/react-query';
// import { masterAdminApi } from '@/api/master';
// import {
//   useMasterBootstrap,
//   useMasterCities,
//   useMasterCountries,
//   useMasterStates,
// } from '@/hooks/useLocal';
// import { showConfirmDialog } from '@/stores/dialog.store';
// import { showToast } from '@/stores/toast.store';
// import type {
//   MasterCategory,
//   MasterCity,
//   MasterCountry,
//   MasterState,
// } from '@/types/local.types';
// import { AppIcon } from '@/design-system/components/AppIcon';
// import { Badge } from '@/design-system/components/Badge';
// import { Button } from '@/design-system/components/Button';
// import { Card } from '@/design-system/components/Card';
// import { EmptyState } from '@/design-system/components/Feedback';
// import { Input } from '@/design-system/components/Input';
// import { Modal } from '@/design-system/components/Modal';
// import { Typography } from '@/design-system/components/Typography';
// import { extractErrorMessage, invalidateAllMasterCaches } from './masterEntities.config';

// interface MasterGeoPanelProps {
//   categories: MasterCategory[];
//   onPermissionError: (msg: string) => void;
// }

// type GeoModalKind = 'country' | 'state' | 'city';

// interface GeoEditingTarget {
//   kind: GeoModalKind;
//   id?: string;
//   slug?: string;
//   isActive: boolean;
//   code: string;
// }

// function buildGeoSlug(kind: GeoModalKind, iso2: string, stateCode: string, codeOrName: string): string {
//   const safe = codeOrName
//     .trim()
//     .toLowerCase()
//     .replace(/[^a-z0-9]+/g, '_')
//     .replace(/^_|_$/g, '');
//   if (kind === 'country') {
//     return `geo_country_${safe}`.slice(0, 60);
//   }
//   if (kind === 'state') {
//     return `geo_state_${iso2.toLowerCase()}_${safe}`.slice(0, 60);
//   }
//   return `geo_city_${iso2.toLowerCase()}_${stateCode.toLowerCase()}_${safe}`.slice(0, 60);
// }

// export function MasterGeoPanel({
//   categories,
//   onPermissionError,
// }: MasterGeoPanelProps) {
//   const queryClient = useQueryClient();
//   const { regionCode } = useMasterBootstrap();
//   const countriesQuery = useMasterCountries(true);
//   const countries: MasterCountry[] = useMemo(
//     () => countriesQuery.data || [],
//     [countriesQuery.data],
//   );

//   const [selectedIso2, setSelectedIso2] = useState<string>('IN');
//   const effectiveIso2 = useMemo(() => {
//     if (countries.some((c) => c.iso2 === selectedIso2)) return selectedIso2;
//     return countries[0]?.iso2 || selectedIso2 || 'IN';
//   }, [countries, selectedIso2]);

//   const statesQuery = useMasterStates(effectiveIso2, true);
//   const states: MasterState[] = useMemo(
//     () => statesQuery.data || [],
//     [statesQuery.data],
//   );

//   const [selectedStateCode, setSelectedStateCode] = useState<string>('');
//   const effectiveStateCode = useMemo(() => {
//     if (states.some((s) => s.stateCode === selectedStateCode)) {
//       return selectedStateCode;
//     }
//     return states[0]?.stateCode || '';
//   }, [states, selectedStateCode]);

//   const effectiveStateName = useMemo(
//     () => states.find((s) => s.stateCode === effectiveStateCode)?.name || '',
//     [states, effectiveStateCode],
//   );

//   const citiesQuery = useMasterCities(effectiveIso2, effectiveStateCode, true);
//   const cities: MasterCity[] = citiesQuery.data || [];

//   const [countrySearch, setCountrySearch] = useState('');
//   const [stateSearch, setStateSearch] = useState('');
//   const [citySearch, setCitySearch] = useState('');

//   const [modalKind, setModalKind] = useState<GeoModalKind | null>(null);
//   const [editingTarget, setEditingTarget] = useState<GeoEditingTarget | null>(null);
//   const [geoName, setGeoName] = useState('');
//   const [geoCode, setGeoCode] = useState('');
//   const [geoIso3, setGeoIso3] = useState('');
//   const [geoEmoji, setGeoEmoji] = useState('');
//   const [geoCurrency, setGeoCurrency] = useState('INR');
//   const [geoPhoneCode, setGeoPhoneCode] = useState('+91');
//   const [geoRegion, setGeoRegion] = useState(regionCode || 'IN');
//   const [geoLat, setGeoLat] = useState('0');
//   const [geoLng, setGeoLng] = useState('0');

//   const categoryIdBySlug = useMemo(() => {
//     const map: Record<string, string> = {};
//     categories.forEach((cat) => {
//       if (cat.slug && cat.id) {
//         map[cat.slug] = cat.id;
//       }
//     });
//     return map;
//   }, [categories]);

//   const refreshAllGeo = () => {
//     invalidateAllMasterCaches(queryClient);
//     void countriesQuery.refetch();
//     void statesQuery.refetch();
//     void citiesQuery.refetch();
//   };

//   const syncDefaultsMutation = useMutation({
//     mutationFn: () => masterAdminApi.syncDefaults(),
//     onSuccess: () => {
//       refreshAllGeo();
//       showToast.success(
//         'Geo Defaults Synced',
//         'Curated Countries, States & Cities are now persisted in Master Data.',
//       );
//     },
//     onError: (err: unknown) => {
//       const parsed = extractErrorMessage(err, 'Could not sync default geography.');
//       if (parsed.isForbidden) onPermissionError(parsed.message);
//       showToast.error('Sync Failed', parsed.message);
//     },
//   });

//   const saveGeoMutation = useMutation({
//     mutationFn: async (kind: GeoModalKind) => {
//       const targetCategorySlug =
//         kind === 'country'
//           ? 'geo_countries'
//           : kind === 'state'
//             ? 'geo_states'
//             : 'geo_cities';
//       const masterCategoryId = categoryIdBySlug[targetCategorySlug] || targetCategorySlug;

//       const trimmedName = geoName.trim();
//       const trimmedCode = geoCode.trim().toUpperCase();
//       if (!trimmedName || !trimmedCode) {
//         throw new Error('Name and code are required.');
//       }

//       const metadata: Record<string, unknown> =
//         kind === 'country'
//           ? {
//               iso2: trimmedCode,
//               ...(geoIso3.trim() ? { iso3: geoIso3.trim().toUpperCase() } : {}),
//               ...(geoEmoji.trim() ? { emoji: geoEmoji.trim() } : {}),
//               name: trimmedName,
//               currency: geoCurrency.trim().toUpperCase() || 'INR',
//               phoneCode: geoPhoneCode.trim() || '+91',
//               marketplaceRegion: geoRegion.trim().toUpperCase() || trimmedCode,
//             }
//           : kind === 'state'
//             ? {
//                 countryIso2: effectiveIso2,
//                 stateCode: trimmedCode,
//                 name: trimmedName,
//               }
//             : {
//                 countryIso2: effectiveIso2,
//                 stateCode: effectiveStateCode,
//                 ...(effectiveStateName ? { stateName: effectiveStateName } : {}),
//                 name: trimmedName,
//                 lat: Number.parseFloat(geoLat || '0') || 0,
//                 lng: Number.parseFloat(geoLng || '0') || 0,
//               };

//       if (editingTarget?.id) {
//         return masterAdminApi.updateItem(editingTarget.id, {
//           name: trimmedName,
//           metadata,
//         });
//       }

//       const rawSlug =
//         editingTarget?.slug ||
//         buildGeoSlug(
//           kind,
//           effectiveIso2,
//           effectiveStateCode,
//           kind === 'city' ? trimmedName : trimmedCode,
//         );

//       return masterAdminApi.createItem({
//         masterCategoryId,
//         slug: rawSlug,
//         name: trimmedName,
//         metadata,
//         isActive: editingTarget ? editingTarget.isActive : true,
//         sortOrder: 0,
//       });
//     },
//     onSuccess: () => {
//       refreshAllGeo();
//       setModalKind(null);
//       setEditingTarget(null);
//       setGeoName('');
//       setGeoCode('');
//       showToast.success(
//         editingTarget ? 'Geography Updated' : 'Geography Added',
//         editingTarget
//           ? 'Changes saved to Master Data.'
//           : 'New geo entry created and synced.',
//       );
//     },
//     onError: (err: unknown) => {
//       const parsed = extractErrorMessage(err, 'Could not save geography entry.');
//       if (parsed.isForbidden) {
//         onPermissionError(parsed.message);
//       }
//       showToast.error('Save Failed', parsed.message);
//     },
//   });

//   const toggleStatusMutation = useMutation({
//     mutationFn: async (input: {
//       kind: GeoModalKind;
//       id?: string;
//       slug?: string;
//       name: string;
//       code: string;
//       nextActive: boolean;
//       metadata: Record<string, unknown>;
//     }) => {
//       if (input.id) {
//         return masterAdminApi.setItemStatus(input.id, input.nextActive);
//       }
//       const targetCategorySlug =
//         input.kind === 'country'
//           ? 'geo_countries'
//           : input.kind === 'state'
//             ? 'geo_states'
//             : 'geo_cities';
//       const masterCategoryId = categoryIdBySlug[targetCategorySlug] || targetCategorySlug;
//       const slug =
//         input.slug ||
//         buildGeoSlug(
//           input.kind,
//           effectiveIso2,
//           effectiveStateCode,
//           input.kind === 'city' ? input.name : input.code,
//         );
//       return masterAdminApi.createItem({
//         masterCategoryId,
//         slug,
//         name: input.name,
//         metadata: input.metadata,
//         isActive: input.nextActive,
//         sortOrder: 0,
//       });
//     },
//     onSuccess: (_res, vars) => {
//       refreshAllGeo();
//       showToast.success(
//         vars.nextActive ? 'Enabled' : 'Disabled',
//         `"${vars.name}" is now ${vars.nextActive ? 'active' : 'hidden from dropdowns'}.`,
//       );
//     },
//     onError: (err: unknown) => {
//       const parsed = extractErrorMessage(err, 'Failed to update status.');
//       if (parsed.isForbidden) onPermissionError(parsed.message);
//       showToast.error('Status Update Failed', parsed.message);
//     },
//   });

//   const deleteGeoMutation = useMutation({
//     mutationFn: async (id: string) => masterAdminApi.deleteItem(id),
//     onSuccess: () => {
//       refreshAllGeo();
//       showToast.success('Deleted', 'Custom geography item deleted from database.');
//     },
//     onError: (err: unknown) => {
//       const parsed = extractErrorMessage(err, 'Could not delete geography entry.');
//       if (parsed.isForbidden) onPermissionError(parsed.message);
//       showToast.error('Delete Failed', parsed.message);
//     },
//   });

//   const filteredCountries = countries.filter((c) => {
//     const q = countrySearch.trim().toLowerCase();
//     if (!q) return true;
//     return (
//       c.name.toLowerCase().includes(q) ||
//       c.iso2.toLowerCase().includes(q) ||
//       c.currency.toLowerCase().includes(q)
//     );
//   });

//   const filteredStates = states.filter((s) => {
//     const q = stateSearch.trim().toLowerCase();
//     if (!q) return true;
//     return (
//       s.name.toLowerCase().includes(q) ||
//       s.stateCode.toLowerCase().includes(q)
//     );
//   });

//   const filteredCities = cities.filter((c) => {
//     const q = citySearch.trim().toLowerCase();
//     if (!q) return true;
//     return c.name.toLowerCase().includes(q);
//   });

//   const openCreateModal = (kind: GeoModalKind) => {
//     setEditingTarget(null);
//     setGeoName('');
//     setGeoCode('');
//     setGeoIso3('');
//     setGeoEmoji('');
//     setGeoCurrency('INR');
//     setGeoPhoneCode('+91');
//     setGeoRegion(regionCode || 'IN');
//     setGeoLat('0');
//     setGeoLng('0');
//     setModalKind(kind);
//   };

//   const openEditCountry = (country: MasterCountry) => {
//     setEditingTarget({
//       kind: 'country',
//       id: country.id,
//       slug: country.slug,
//       isActive: country.isActive !== false,
//       code: country.iso2,
//     });
//     setGeoName(country.name);
//     setGeoCode(country.iso2);
//     setGeoIso3(country.iso3 || '');
//     setGeoEmoji(country.emoji || '');
//     setGeoCurrency(country.currency || 'INR');
//     setGeoPhoneCode(country.phoneCode || '+91');
//     setGeoRegion(country.marketplaceRegion || country.iso2);
//     setModalKind('country');
//   };

//   const openEditState = (st: MasterState) => {
//     setEditingTarget({
//       kind: 'state',
//       id: st.id,
//       slug: st.slug,
//       isActive: st.isActive !== false,
//       code: st.stateCode,
//     });
//     setGeoName(st.name);
//     setGeoCode(st.stateCode);
//     setModalKind('state');
//   };

//   const openEditCity = (city: MasterCity) => {
//     setEditingTarget({
//       kind: 'city',
//       id: city.id,
//       slug: city.slug,
//       isActive: city.isActive !== false,
//       code: city.name.toUpperCase(),
//     });
//     setGeoName(city.name);
//     setGeoCode(city.name.toUpperCase().slice(0, 12));
//     setGeoLat(String(city.lat ?? 0));
//     setGeoLng(String(city.lng ?? 0));
//     setModalKind('city');
//   };

//   return (
//     <div className="space-y-4">
//       <Card variant="outlined" padding="sm">
//         <div className="flex flex-wrap items-center justify-between gap-3">
//           <div>
//             <Typography variant="body" weight="semibold" color="textPrimary">
//               Global Country, State &amp; City Control
//             </Typography>
//             <Typography variant="caption" color="textSecondary">
//               Curated defaults merge automatically with database overrides. Edit, disable, or add new regions anytime.
//             </Typography>
//           </div>
//           <Button
//             size="sm"
//             variant="outline"
//             isLoading={syncDefaultsMutation.isPending}
//             onClick={() => syncDefaultsMutation.mutate()}
//             leftIcon={<AppIcon name="refresh-cw" size={14} />}
//           >
//             Sync Geo Defaults to DB
//           </Button>
//         </div>
//       </Card>

//       <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
//         {/* Countries Column */}
//         <Card variant="outlined" padding="md" className="space-y-3">
//           <div className="flex items-center justify-between gap-2">
//             <div>
//               <Typography variant="h3" weight="bold" color="textPrimary">
//                 Countries ({countries.length})
//               </Typography>
//               <Typography variant="caption" color="textSecondary">
//                 Currency, dial code &amp; region mapping
//               </Typography>
//             </div>
//             <Button
//               size="sm"
//               variant="outline"
//               onClick={() => openCreateModal('country')}
//               leftIcon={<AppIcon name="plus" size={14} />}
//             >
//               Add
//             </Button>
//           </div>

//           <Input
//             placeholder="Search country, ISO2, currency..."
//             value={countrySearch}
//             onChangeText={setCountrySearch}
//           />

//           <div className="max-h-96 space-y-1.5 overflow-y-auto pr-1">
//             {filteredCountries.length === 0 ? (
//               <EmptyState
//                 compact
//                 contained={false}
//                 icon="globe"
//                 title="No Countries"
//                 description="No matching countries."
//               />
//             ) : (
//               filteredCountries.map((country) => {
//                 const selected = country.iso2 === effectiveIso2;
//                 const active = country.isActive !== false;
//                 return (
//                   <div
//                     key={country.iso2}
//                     className="rounded-xl border px-3 py-2 transition-colors"
//                     style={{
//                       minHeight: 'var(--token-semantic-sizes-touch-target-min)',
//                       borderColor: selected
//                         ? 'var(--token-semantic-colors-accent)'
//                         : 'var(--token-semantic-colors-border-light)',
//                       backgroundColor: selected
//                         ? 'var(--token-semantic-colors-surface-muted)'
//                         : 'var(--token-semantic-colors-surface)',
//                       opacity: active ? 1 : 0.65,
//                     }}
//                   >
//                     <button
//                       type="button"
//                       onClick={() => {
//                         setSelectedIso2(country.iso2);
//                         setSelectedStateCode('');
//                       }}
//                       className="flex w-full items-center justify-between gap-2 text-left"
//                     >
//                       <div className="min-w-0">
//                         <Typography variant="body" weight="semibold" color="textPrimary">
//                           {country.emoji ? `${country.emoji} ` : ''}
//                           {country.name}
//                         </Typography>
//                         <Typography variant="caption" color="textSecondary">
//                           {country.iso2} · {country.phoneCode} · {country.currency}
//                         </Typography>
//                       </div>
//                       <div className="flex shrink-0 items-center gap-1">
//                         {!active && <Badge variant="warning" size="sm">Off</Badge>}
//                         <Badge variant={selected ? 'info' : 'neutral'} size="sm">
//                           {country.marketplaceRegion || country.iso2}
//                         </Badge>
//                       </div>
//                     </button>
//                     <div className="mt-2 flex flex-wrap justify-end gap-1.5">
//                       <Button
//                         size="sm"
//                         variant="ghost"
//                         onClick={() => openEditCountry(country)}
//                       >
//                         Edit
//                       </Button>
//                       <Button
//                         size="sm"
//                         variant="ghost"
//                         onClick={() =>
//                           toggleStatusMutation.mutate({
//                             kind: 'country',
//                             id: country.id,
//                             slug: country.slug,
//                             name: country.name,
//                             code: country.iso2,
//                             nextActive: !active,
//                             metadata: {
//                               iso2: country.iso2,
//                               iso3: country.iso3,
//                               name: country.name,
//                               phoneCode: country.phoneCode,
//                               currency: country.currency,
//                               currencySymbol: country.currencySymbol,
//                               region: country.region,
//                               marketplaceRegion: country.marketplaceRegion || country.iso2,
//                               emoji: country.emoji,
//                             },
//                           })
//                         }
//                       >
//                         {active ? 'Disable' : 'Enable'}
//                       </Button>
//                       {country.id ? (
//                         <Button
//                           size="sm"
//                           variant="ghost"
//                           onClick={() =>
//                             showConfirmDialog({
//                               title: `Delete ${country.name}?`,
//                               message: 'Remove this DB country record? Curated defaults will remain if part of the built-in pack.',
//                               confirmLabel: 'Delete',
//                               destructive: true,
//                               onConfirm: () => deleteGeoMutation.mutate(country.id!),
//                             })
//                           }
//                         >
//                           Delete
//                         </Button>
//                       ) : null}
//                     </div>
//                   </div>
//                 );
//               })
//             )}
//           </div>
//         </Card>

//         {/* States Column */}
//         <Card variant="outlined" padding="md" className="space-y-3">
//           <div className="flex items-center justify-between gap-2">
//             <div>
//               <Typography variant="h3" weight="bold" color="textPrimary">
//                 States · {effectiveIso2} ({states.length})
//               </Typography>
//               <Typography variant="caption" color="textSecondary">
//                 Provinces and federal territories
//               </Typography>
//             </div>
//             <Button
//               size="sm"
//               variant="outline"
//               disabled={!effectiveIso2}
//               onClick={() => openCreateModal('state')}
//               leftIcon={<AppIcon name="plus" size={14} />}
//             >
//               Add
//             </Button>
//           </div>

//           <Input
//             placeholder="Search state or code..."
//             value={stateSearch}
//             onChangeText={setStateSearch}
//           />

//           <div className="max-h-96 space-y-1.5 overflow-y-auto pr-1">
//             {filteredStates.length === 0 ? (
//               <EmptyState
//                 compact
//                 contained={false}
//                 icon="map"
//                 title="No States"
//                 description={`No states listed for ${effectiveIso2} yet.`}
//               />
//             ) : (
//               filteredStates.map((st) => {
//                 const selected = st.stateCode === effectiveStateCode;
//                 const active = st.isActive !== false;
//                 return (
//                   <div
//                     key={`${st.countryIso2}-${st.stateCode}`}
//                     className="rounded-xl border px-3 py-2 transition-colors"
//                     style={{
//                       minHeight: 'var(--token-semantic-sizes-touch-target-min)',
//                       borderColor: selected
//                         ? 'var(--token-semantic-colors-accent)'
//                         : 'var(--token-semantic-colors-border-light)',
//                       backgroundColor: selected
//                         ? 'var(--token-semantic-colors-surface-muted)'
//                         : 'var(--token-semantic-colors-surface)',
//                       opacity: active ? 1 : 0.65,
//                     }}
//                   >
//                     <button
//                       type="button"
//                       onClick={() => setSelectedStateCode(st.stateCode)}
//                       className="flex w-full items-center justify-between gap-2 text-left"
//                     >
//                       <Typography variant="body" weight="semibold" color="textPrimary">
//                         {st.name}
//                       </Typography>
//                       <div className="flex items-center gap-1">
//                         {!active && <Badge variant="warning" size="sm">Off</Badge>}
//                         <Badge variant={selected ? 'info' : 'neutral'} size="sm">
//                           {st.stateCode}
//                         </Badge>
//                       </div>
//                     </button>
//                     <div className="mt-2 flex flex-wrap justify-end gap-1.5">
//                       <Button size="sm" variant="ghost" onClick={() => openEditState(st)}>
//                         Edit
//                       </Button>
//                       <Button
//                         size="sm"
//                         variant="ghost"
//                         onClick={() =>
//                           toggleStatusMutation.mutate({
//                             kind: 'state',
//                             id: st.id,
//                             slug: st.slug,
//                             name: st.name,
//                             code: st.stateCode,
//                             nextActive: !active,
//                             metadata: {
//                               countryIso2: st.countryIso2,
//                               stateCode: st.stateCode,
//                               name: st.name,
//                             },
//                           })
//                         }
//                       >
//                         {active ? 'Disable' : 'Enable'}
//                       </Button>
//                       {st.id ? (
//                         <Button
//                           size="sm"
//                           variant="ghost"
//                           onClick={() =>
//                             showConfirmDialog({
//                               title: `Delete ${st.name}?`,
//                               message: 'Remove this DB state record?',
//                               confirmLabel: 'Delete',
//                               destructive: true,
//                               onConfirm: () => deleteGeoMutation.mutate(st.id!),
//                             })
//                           }
//                         >
//                           Delete
//                         </Button>
//                       ) : null}
//                     </div>
//                   </div>
//                 );
//               })
//             )}
//           </div>
//         </Card>

//         {/* Cities Column */}
//         <Card variant="outlined" padding="md" className="space-y-3">
//           <div className="flex items-center justify-between gap-2">
//             <div>
//               <Typography variant="h3" weight="bold" color="textPrimary">
//                 Cities · {effectiveStateCode || '—'} ({cities.length})
//               </Typography>
//               <Typography variant="caption" color="textSecondary">
//                 GPS coordinates &amp; discovery hubs
//               </Typography>
//             </div>
//             <Button
//               size="sm"
//               variant="outline"
//               disabled={!effectiveIso2 || !effectiveStateCode}
//               onClick={() => openCreateModal('city')}
//               leftIcon={<AppIcon name="plus" size={14} />}
//             >
//               Add
//             </Button>
//           </div>

//           <Input
//             placeholder="Search city..."
//             value={citySearch}
//             onChangeText={setCitySearch}
//           />

//           <div className="max-h-96 space-y-1.5 overflow-y-auto pr-1">
//             {filteredCities.length === 0 ? (
//               <EmptyState
//                 compact
//                 contained={false}
//                 icon="map-pin"
//                 title="No Cities"
//                 description={
//                   effectiveStateCode
//                     ? `No cities found in ${effectiveStateCode}.`
//                     : 'Select a state to inspect cities.'
//                 }
//               />
//             ) : (
//               filteredCities.map((city) => {
//                 const active = city.isActive !== false;
//                 return (
//                   <div
//                     key={`${city.countryIso2}-${city.stateCode}-${city.name}`}
//                     className="rounded-xl border px-3 py-2"
//                     style={{
//                       minHeight: 'var(--token-semantic-sizes-touch-target-min)',
//                       borderColor: 'var(--token-semantic-colors-border-light)',
//                       opacity: active ? 1 : 0.65,
//                     }}
//                   >
//                     <div className="flex items-center justify-between gap-2">
//                       <div>
//                         <Typography variant="body" weight="semibold" color="textPrimary">
//                           {city.name}
//                         </Typography>
//                         <Typography variant="caption" color="textSecondary" className="tabular-nums">
//                           {Number(city.lat).toFixed(4)}, {Number(city.lng).toFixed(4)}
//                         </Typography>
//                       </div>
//                       <div className="flex items-center gap-1">
//                         {!active && <Badge variant="warning" size="sm">Off</Badge>}
//                         <Badge variant="neutral" size="sm">
//                           {city.stateCode}
//                         </Badge>
//                       </div>
//                     </div>
//                     <div className="mt-2 flex flex-wrap justify-end gap-1.5">
//                       <Button size="sm" variant="ghost" onClick={() => openEditCity(city)}>
//                         Edit
//                       </Button>
//                       <Button
//                         size="sm"
//                         variant="ghost"
//                         onClick={() =>
//                           toggleStatusMutation.mutate({
//                             kind: 'city',
//                             id: city.id,
//                             slug: city.slug,
//                             name: city.name,
//                             code: city.name,
//                             nextActive: !active,
//                             metadata: {
//                               countryIso2: city.countryIso2,
//                               stateCode: city.stateCode,
//                               stateName: city.stateName || effectiveStateName,
//                               name: city.name,
//                               lat: Number(city.lat ?? 0),
//                               lng: Number(city.lng ?? 0),
//                             },
//                           })
//                         }
//                       >
//                         {active ? 'Disable' : 'Enable'}
//                       </Button>
//                       {city.id ? (
//                         <Button
//                           size="sm"
//                           variant="ghost"
//                           onClick={() =>
//                             showConfirmDialog({
//                               title: `Delete ${city.name}?`,
//                               message: 'Remove this DB city record?',
//                               confirmLabel: 'Delete',
//                               destructive: true,
//                               onConfirm: () => deleteGeoMutation.mutate(city.id!),
//                             })
//                           }
//                         >
//                           Delete
//                         </Button>
//                       ) : null}
//                     </div>
//                   </div>
//                 );
//               })
//             )}
//           </div>
//         </Card>
//       </div>

//       {/* Add / Edit Geo Item Modal */}
//       <Modal
//         isOpen={Boolean(modalKind)}
//         onClose={() => {
//           setModalKind(null);
//           setEditingTarget(null);
//         }}
//         title={
//           editingTarget
//             ? modalKind === 'country'
//               ? `Edit Country · ${editingTarget.code}`
//               : modalKind === 'state'
//                 ? `Edit State · ${editingTarget.code}`
//                 : `Edit City · ${geoName || editingTarget.code}`
//             : modalKind === 'country'
//               ? 'Add Master Country'
//               : modalKind === 'state'
//                 ? `Add State in ${effectiveIso2}`
//                 : `Add City in ${effectiveIso2} · ${effectiveStateCode}`
//         }
//         size="md"
//         footer={
//           <div className="flex justify-end gap-2">
//             <Button
//               variant="outline"
//               onClick={() => {
//                 setModalKind(null);
//                 setEditingTarget(null);
//               }}
//             >
//               Cancel
//             </Button>
//             <Button
//               variant="primary"
//               isLoading={saveGeoMutation.isPending}
//               onClick={() => modalKind && saveGeoMutation.mutate(modalKind)}
//             >
//               {editingTarget ? 'Save Changes' : 'Create Geo Entry'}
//             </Button>
//           </div>
//         }
//       >
//         <div className="space-y-4">
//           <Input
//             label="Display Name *"
//             placeholder={
//               modalKind === 'country'
//                 ? 'Singapore'
//                 : modalKind === 'state'
//                   ? 'Karnataka'
//                   : 'Bengaluru'
//             }
//             value={geoName}
//             onChangeText={setGeoName}
//           />
//           <Input
//             label={
//               modalKind === 'country'
//                 ? 'ISO2 Code *'
//                 : modalKind === 'state'
//                   ? 'State Code *'
//                   : 'City Key / Short Code *'
//             }
//             placeholder={
//               modalKind === 'country'
//                 ? 'SG'
//                 : modalKind === 'state'
//                   ? 'KA'
//                   : 'BLR'
//             }
//             value={geoCode}
//             disabled={Boolean(editingTarget)}
//             onChangeText={(val) => setGeoCode(val.toUpperCase())}
//           />

//           {modalKind === 'country' && (
//             <>
//               <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
//                 <Input
//                   label="Currency"
//                   value={geoCurrency}
//                   onChangeText={(v) => setGeoCurrency(v.toUpperCase())}
//                 />
//                 <Input
//                   label="Phone Code"
//                   value={geoPhoneCode}
//                   onChangeText={setGeoPhoneCode}
//                 />
//                 <Input
//                   label="Marketplace Region"
//                   value={geoRegion}
//                   onChangeText={(v) => setGeoRegion(v.toUpperCase())}
//                 />
//               </div>
//               <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
//                 <Input
//                   label="ISO3 Code (Optional)"
//                   placeholder="IND"
//                   value={geoIso3}
//                   onChangeText={(v) => setGeoIso3(v.toUpperCase())}
//                 />
//                 <Input
//                   label="Flag Emoji (Optional)"
//                   placeholder="🇮🇳"
//                   value={geoEmoji}
//                   onChangeText={setGeoEmoji}
//                 />
//               </div>
//             </>
//           )}

//           {modalKind === 'city' && (
//             <div className="grid grid-cols-2 gap-3">
//               <Input
//                 label="Latitude"
//                 type="number"
//                 value={geoLat}
//                 onChangeText={setGeoLat}
//               />
//               <Input
//                 label="Longitude"
//                 type="number"
//                 value={geoLng}
//                 onChangeText={setGeoLng}
//               />
//             </div>
//           )}
//         </div>
//       </Modal>
//     </div>
//   );
// }
