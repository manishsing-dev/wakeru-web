'use client';

import React, { useId, useMemo, useState } from 'react';
import {
  useMasterCities,
  useMasterCountries,
  useMasterStates,
} from '@/hooks/useLocal';
import { Input } from '@/design-system/components/Input';

export interface GeoLocationSelection {
  countryIso2: string;
  countryName: string;
  stateCode: string;
  stateName: string;
  city: string;
  lat?: number;
  lng?: number;
}

interface GeoCascadingSelectsProps {
  value: GeoLocationSelection;
  onChange: (next: GeoLocationSelection) => void;
}

const selectStyle: React.CSSProperties = {
  minHeight: 'var(--token-semantic-sizes-touch-target-min)',
  borderColor: 'var(--token-semantic-colors-border-default)',
  backgroundColor: 'var(--token-semantic-colors-surface)',
  color: 'var(--token-semantic-colors-text-primary)',
};

/**
 * Cascading Country -> State -> City selector backed by Master Geo APIs
 * with graceful fallback for custom locations and automatic city GPS resolution.
 */
export function GeoCascadingSelects({
  value,
  onChange,
}: GeoCascadingSelectsProps) {
  const id = useId();
  const [useCustomCity, setUseCustomCity] = useState(false);

  const countriesQuery = useMasterCountries();
  const countries = useMemo(
    () => countriesQuery.data || [],
    [countriesQuery.data],
  );

  const resolvedIso2 = useMemo(() => {
    const direct = value.countryIso2.trim().toUpperCase();
    if (direct && countries.some((c) => c.iso2.toUpperCase() === direct)) {
      return direct;
    }
    const byName = countries.find(
      (c) => c.name.trim().toLowerCase() === value.countryName.trim().toLowerCase(),
    );
    return byName?.iso2 || direct || countries[0]?.iso2 || 'IN';
  }, [countries, value.countryIso2, value.countryName]);

  const statesQuery = useMasterStates(resolvedIso2);
  const states = useMemo(() => statesQuery.data || [], [statesQuery.data]);

  const resolvedStateCode = useMemo(() => {
    const direct = value.stateCode.trim().toUpperCase();
    if (direct && states.some((s) => s.stateCode.toUpperCase() === direct)) {
      return direct;
    }
    const byName = states.find(
      (s) => s.name.trim().toLowerCase() === value.stateName.trim().toLowerCase(),
    );
    return byName?.stateCode || direct || '';
  }, [states, value.stateCode, value.stateName]);

  const citiesQuery = useMasterCities(resolvedIso2, resolvedStateCode);
  const cities = useMemo(() => citiesQuery.data || [], [citiesQuery.data]);

  const cityMatchesPreset =
    Boolean(value.city.trim()) &&
    cities.some((c) => c.name.toLowerCase() === value.city.trim().toLowerCase());
  const showingCustomCityInput =
    useCustomCity || (Boolean(value.city.trim()) && cities.length > 0 && !cityMatchesPreset);

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div className="space-y-1">
        <label htmlFor={`${id}-country`} className="block text-xs font-semibold text-text-secondary">
          Country <span aria-hidden="true">*</span>
        </label>
        {countries.length > 0 ? (
          <select
            id={`${id}-country`}
            required
            value={resolvedIso2}
            onChange={(e) => {
              const nextIso = e.target.value;
              const matched = countries.find((c) => c.iso2 === nextIso);
              setUseCustomCity(false);
              onChange({
                countryIso2: nextIso,
                countryName: matched?.name || value.countryName || 'India',
                stateCode: '',
                stateName: '',
                city: '',
                lat: undefined,
                lng: undefined,
              });
            }}
            className="w-full rounded-xl border px-3 py-2 text-sm"
            style={selectStyle}
          >
            {countries.map((c) => (
              <option key={c.iso2} value={c.iso2}>
                {c.emoji ? `${c.emoji} ` : ''}
                {c.name}
              </option>
            ))}
          </select>
        ) : (
          <Input
            id={`${id}-country`}
            required
            value={value.countryName}
            onChangeText={(countryName) =>
              onChange({ ...value, countryName })
            }
          />
        )}
      </div>

      <div className="space-y-1">
        <label htmlFor={`${id}-state`} className="block text-xs font-semibold text-text-secondary">
          State / Region
        </label>
        {states.length > 0 ? (
          <select
            id={`${id}-state`}
            value={resolvedStateCode}
            onChange={(e) => {
              const code = e.target.value;
              const matched = states.find((s) => s.stateCode === code);
              setUseCustomCity(false);
              onChange({
                ...value,
                countryIso2: resolvedIso2,
                stateCode: code,
                stateName: matched?.name || code,
                city: '',
                lat: undefined,
                lng: undefined,
              });
            }}
            className="w-full rounded-xl border px-3 py-2 text-sm"
            style={selectStyle}
          >
            <option value="">Select state...</option>
            {states.map((st) => (
              <option key={st.stateCode} value={st.stateCode}>
                {st.name}
              </option>
            ))}
          </select>
        ) : (
          <Input
            id={`${id}-state`}
            placeholder="State / Province"
            value={value.stateName}
            onChangeText={(stateName) =>
              onChange({ ...value, stateCode: '', stateName })
            }
          />
        )}
      </div>

      <div className="space-y-1">
        {cities.length > 0 ? (
          <>
            <label htmlFor={`${id}-city`} className="block text-xs font-semibold text-text-secondary">
              City <span aria-hidden="true">*</span>
            </label>
            <select
              id={`${id}-city`}
              required
              value={showingCustomCityInput ? '__custom__' : cityMatchesPreset ? value.city : ''}
              onChange={(e) => {
                const v = e.target.value;
                if (v === '__custom__') {
                  setUseCustomCity(true);
                  onChange({
                    ...value,
                    city: '',
                    lat: undefined,
                    lng: undefined,
                  });
                } else {
                  setUseCustomCity(false);
                  const matched = cities.find(
                    (c) => c.name.toLowerCase() === v.toLowerCase(),
                  );
                  onChange({
                    ...value,
                    city: v,
                    lat: matched?.lat,
                    lng: matched?.lng,
                  });
                }
              }}
              className="w-full rounded-xl border px-3 py-2 text-sm"
              style={selectStyle}
            >
              <option value="">Select city...</option>
              {cities.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
              <option value="__custom__">Other city...</option>
            </select>
            {showingCustomCityInput ? (
              <Input
                label="City name"
                required
                placeholder="Enter city name"
                value={value.city}
                onChangeText={(city) =>
                  onChange({ ...value, city, lat: undefined, lng: undefined })
                }
              />
            ) : null}
          </>
        ) : (
          <Input
            label="City"
            required
            placeholder="City"
            value={value.city}
            onChangeText={(city) =>
              onChange({ ...value, city, lat: undefined, lng: undefined })
            }
          />
        )}
      </div>
    </div>
  );
}
