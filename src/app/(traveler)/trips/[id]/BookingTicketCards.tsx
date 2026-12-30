'use client';

import React from 'react';
import { formatCurrency, formatShortDate } from '@/lib/formatters';
import { bookingCurrencyCode, recordedMinor } from '@/lib/bookingCostSummary';
import { validPlannerFlightNumber, validPlannerDuration, validPlannerName, validPlannerDate, validPlannerTime, plannerCurrencyDecimals } from '@/lib/plannerBookingValidation';
import type {
  IAccommodationDetail,
  IFlightDetail,
  ITransportDetail,
} from '@/types/travelPlan.types';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';

function recordedCostLabel(cost:unknown,currency:unknown) {
  if (cost==null || cost===0) return 'No recorded cost';
  if (typeof cost!=='number' || !Number.isFinite(cost) || cost<0) return 'Cost unavailable';
  const code=bookingCurrencyCode(currency);
  if (!code) return 'Cost currency unavailable';
  return recordedMinor({cost,currency:code}) ? formatCurrency(cost,code,undefined,plannerCurrencyDecimals(code)) : 'Cost needs review';
}

const NUMERIC_STYLE: React.CSSProperties = {
  fontFamily: 'var(--token-semantic-typography-numeric-family)',
  fontVariantNumeric: 'var(--token-semantic-typography-currency-variant)',
};


export interface QrPassTarget {
  title: string;
  subtitle: string;
  code: string;
  accentColor: string;
}

export interface TransportVisualMeta {
  typeKey: string;
  label: string;
  ticketHeader: string;
  icon: AppIconName;
  accent: string;
  headerGradient: string;
  softBg: string;
  borderTint: string;
  description: string;
}

export const TRANSPORT_VISUAL_MAP: Record<string, TransportVisualMeta> = {
  train: {
    typeKey: 'train',
    label: 'Train',
    ticketHeader: 'TRAIN TICKET',
    icon: 'train-front',
    accent: '#0f766e',
    headerGradient: 'linear-gradient(135deg, #134e4a 0%, #0f766e 58%, #14b8a6 100%)',
    softBg: 'color-mix(in oklab, #ecfdf5 72%, var(--token-semantic-colors-surface-raised))',
    borderTint: 'color-mix(in oklab, #0f766e 32%, var(--token-semantic-colors-border-subtle))',
    description: 'Rail ticket, PNR & coach route',
  },
  bus: {
    typeKey: 'bus',
    label: 'Bus',
    ticketHeader: 'BUS PASS',
    icon: 'bus',
    accent: '#4f46e5',
    headerGradient: 'linear-gradient(135deg, #312e81 0%, #4f46e5 60%, #818cf8 100%)',
    softBg: 'color-mix(in oklab, #eef2ff 68%, var(--token-semantic-colors-surface-raised))',
    borderTint: 'color-mix(in oklab, #4f46e5 28%, var(--token-semantic-colors-border-subtle))',
    description: 'Intercity coach or shuttle bus',
  },
  cab: {
    typeKey: 'cab',
    label: 'Cab',
    ticketHeader: 'CAB DISPATCH',
    icon: 'car-taxi-front',
    accent: '#d97706',
    headerGradient: 'linear-gradient(135deg, #92400e 0%, #d97706 58%, #fbbf24 100%)',
    softBg: 'color-mix(in oklab, #fffbeb 68%, var(--token-semantic-colors-surface-raised))',
    borderTint: 'color-mix(in oklab, #d97706 30%, var(--token-semantic-colors-border-subtle))',
    description: 'Airport pickup or local cab',
  },
  taxi: {
    typeKey: 'taxi',
    label: 'Taxi',
    ticketHeader: 'TAXI PASS',
    icon: 'car-taxi-front',
    accent: '#d97706',
    headerGradient: 'linear-gradient(135deg, #92400e 0%, #d97706 58%, #fbbf24 100%)',
    softBg: 'color-mix(in oklab, #fffbeb 68%, var(--token-semantic-colors-surface-raised))',
    borderTint: 'color-mix(in oklab, #d97706 30%, var(--token-semantic-colors-border-subtle))',
    description: 'City taxi or metered transfer',
  },
  ferry: {
    typeKey: 'ferry',
    label: 'Ferry',
    ticketHeader: 'FERRY BOARDING',
    icon: 'ship',
    accent: '#0284c7',
    headerGradient: 'linear-gradient(135deg, #0c4a6e 0%, #0284c7 58%, #38bdf8 100%)',
    softBg: 'color-mix(in oklab, #f0f9ff 70%, var(--token-semantic-colors-surface-raised))',
    borderTint: 'color-mix(in oklab, #0284c7 28%, var(--token-semantic-colors-border-subtle))',
    description: 'Boat, cruise or sea crossing',
  },
  'car rental': {
    typeKey: 'car rental',
    label: 'Car rental',
    ticketHeader: 'RENTAL VOUCHER',
    icon: 'key-round',
    accent: '#059669',
    headerGradient: 'linear-gradient(135deg, #064e3b 0%, #059669 58%, #34d399 100%)',
    softBg: 'color-mix(in oklab, #ecfdf5 68%, var(--token-semantic-colors-surface-raised))',
    borderTint: 'color-mix(in oklab, #059669 28%, var(--token-semantic-colors-border-subtle))',
    description: 'Self-drive rental pickup & drop',
  },
  'car-rental': {
    typeKey: 'car rental',
    label: 'Car rental',
    ticketHeader: 'RENTAL VOUCHER',
    icon: 'key-round',
    accent: '#059669',
    headerGradient: 'linear-gradient(135deg, #064e3b 0%, #059669 58%, #34d399 100%)',
    softBg: 'color-mix(in oklab, #ecfdf5 68%, var(--token-semantic-colors-surface-raised))',
    borderTint: 'color-mix(in oklab, #059669 28%, var(--token-semantic-colors-border-subtle))',
    description: 'Self-drive rental pickup & drop',
  },
  flight: {
    typeKey: 'flight',
    label: 'Charter / Hopper',
    ticketHeader: 'AIR TRANSFER',
    icon: 'plane',
    accent: '#0284c7',
    headerGradient: 'linear-gradient(135deg, #0369a1 0%, #0ea5e9 58%, #7dd3fc 100%)',
    softBg: 'color-mix(in oklab, #f0f9ff 70%, var(--token-semantic-colors-surface-raised))',
    borderTint: 'color-mix(in oklab, #0284c7 28%, var(--token-semantic-colors-border-subtle))',
    description: 'Seaplane or short air hop',
  },
  other: {
    typeKey: 'other',
    label: 'Other travel',
    ticketHeader: 'TRAVEL PASS',
    icon: 'compass',
    accent: '#475569',
    headerGradient: 'linear-gradient(135deg, #1e293b 0%, #475569 60%, #94a3b8 100%)',
    softBg: 'var(--token-semantic-colors-surface-sunken)',
    borderTint: 'var(--token-semantic-colors-border-default)',
    description: 'Cable car, bike, metro or custom',
  },
};

export function getTransportMeta(type?: string): TransportVisualMeta {
  const normalized = (type || 'other').trim().toLowerCase();
  return TRANSPORT_VISUAL_MAP[normalized] || TRANSPORT_VISUAL_MAP.other;
}

export function extractRouteCode(place?: string, fallback = 'TRV'): string {
  const cleaned = (place || '').trim();
  if (!cleaned) return fallback;
  const parenMatch = cleaned.match(/\(([A-Za-z]{3})\)/);
  if (parenMatch) return parenMatch[1].toUpperCase();
  if (/^[A-Za-z]{3}$/.test(cleaned)) return cleaned.toUpperCase();
  return fallback;
}

export function formatTime12h(timeStr?: string): string {
  if (!timeStr) return 'Time TBD';
  const trimmed = timeStr.trim();
  if (/^\d{1,2}:\d{2}$/.test(trimmed)) {
    const [h, m] = trimmed.split(':').map(Number);
    if (Number.isFinite(h) && Number.isFinite(m) && h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      const ampm = h >= 12 ? 'PM' : 'AM';
      const h12 = h % 12 || 12;
      return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ampm}`;
    }
  }
  return 'Time needs review';
}

export function getNightsCount(checkIn?: string, checkOut?: string): number | null {
  if (!checkIn || !checkOut) return null;
  const start = new Date(`${checkIn.slice(0, 10)}T00:00:00Z`).getTime();
  const end = new Date(`${checkOut.slice(0, 10)}T00:00:00Z`).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  return Math.round((end - start) / 86_400_000);
}

function TicketPerforationDivider() {
  return (
    <div className="relative flex items-center py-0.5" aria-hidden="true">
      <span
        className="-ml-2.5 h-5 w-5 shrink-0 rounded-full border"
        style={{
          borderColor: 'var(--token-semantic-colors-border-subtle)',
          backgroundColor: 'var(--token-semantic-colors-surface-raised)',
        }}
      />
      <div
        className="mx-1.5 flex-1 border-t-2 border-dashed"
        style={{ borderColor: 'var(--token-semantic-colors-border-default)' }}
      />
      <span
        className="-mr-2.5 h-5 w-5 shrink-0 rounded-full border"
        style={{
          borderColor: 'var(--token-semantic-colors-border-subtle)',
          backgroundColor: 'var(--token-semantic-colors-surface-raised)',
        }}
      />
    </div>
  );
}

function TicketActionRow({
  onLinkItinerary,
  onLinkExpense,
  onEdit,
  onDelete,
  isDeleting,
  isLinked,
  isLinking,
}: {
  onLinkItinerary: () => void;
  onLinkExpense: () => void;
  onEdit: () => void;
  onDelete: () => void;
  isDeleting?: boolean;
  isLinked?: boolean;
  isLinking?: boolean;
}) {
  return (
    <div
      className="flex flex-wrap items-center gap-1.5 border-t pt-2.5"
      style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
    >
      <Button
        variant="outline"
        size="sm"
        isLoading={isLinking}
        disabled={isLinking}
        onClick={onLinkItinerary}
        leftIcon={<AppIcon name={isLinked ? 'link' : 'calendar'} size={13} />}
      >
        {isLinked ? 'Open in itinerary' : 'Show in itinerary'}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={onLinkExpense}
        leftIcon={<AppIcon name="receipt" size={13} />}
      >
        Link expense
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={onEdit}
        leftIcon={<AppIcon name="pencil" size={13} />}
      >
        Edit
      </Button>
      <Button
        variant="ghost"
        size="sm"
        isLoading={isDeleting}
        disabled={isDeleting || isLinked}
        title={isLinked ? "A linked booking cannot be deleted independently of its itinerary" : undefined}
        onClick={onDelete}
        leftIcon={<AppIcon name="trash-2" size={13} />}
      >
        {isLinked ? "Delete (linked)" : "Delete"}
      </Button>
    </div>
  );
}

// ─── 1. FLIGHT BOARDING PASS CARD ────────────────────────────────────────────

export function FlightTicketCard({
  flight,
  canEdit,
  isDeleting,
  isLinked,
  isLinking,
  onShowQr,
  onLinkItinerary,
  onLinkExpense,
  onEdit,
  onDelete,
}: {
  flight: IFlightDetail;
  baseCurrency: string;
  canEdit: boolean;
  isDeleting?: boolean;
  isLinked?: boolean;
  isLinking?: boolean;
  onShowQr: (target: QrPassTarget) => void;
  onLinkItinerary: () => void;
  onLinkExpense: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const fromCode = extractRouteCode(flight.from, 'FROM');
  const toCode = extractRouteCode(flight.to, 'TO');
  const needsReview = !validPlannerName(flight.from ?? '',150,true) || !validPlannerName(flight.to ?? '',150,true) ||
    Boolean(flight.flightNo && !validPlannerFlightNumber(flight.flightNo)) || Boolean(flight.duration && !validPlannerDuration(flight.duration)) ||
    Boolean(flight.date && !validPlannerDate(flight.date.slice(0,10))) || Boolean(flight.time && !validPlannerTime(flight.time)) ||
    Boolean(flight.currency && !bookingCurrencyCode(flight.currency));
  const refCode = flight.bookingRef || flight.confirmationNo || '';
  const barcodeLabel = [flight.flightNo, flight.bookingRef || flight.confirmationNo]
    .filter(Boolean)
    .join(' · ') || 'No booking reference entered';

  const statusVariant =
    flight.status === 'confirmed'
      ? 'success'
      : flight.status === 'cancelled'
        ? 'danger'
        : 'warning';

  return (
    <article
      className="@container relative flex min-w-0 flex-col justify-between overflow-hidden border transition-shadow hover:shadow-md"
      style={{
        borderRadius: 'var(--token-semantic-radii-card)',
        borderColor: 'color-mix(in oklab, #0284c7 26%, var(--token-semantic-colors-border-subtle))',
        backgroundColor: 'var(--token-semantic-colors-surface-raised)',
      }}
    >
      {/* Sky Aviation Header Banner (inspired by mobile boarding pass) */}
      <div
        className="relative overflow-hidden px-3.5 py-2.5 text-white"
        style={{
          background: 'linear-gradient(120deg, #124866 0%, #145a77 70%, #1b7397 100%)',
        }}
      >
        {/* Subtle Stylized Wing & Cloud Motif */}
        <svg
          aria-hidden="true"
          viewBox="0 0 260 90"
          className="pointer-events-none absolute -right-4 -top-2 h-16 w-36 opacity-15"
        >
          <path
            d="M35 80 C85 45, 165 22, 245 8 L225 46 C165 56, 102 68, 35 80 Z"
            fill="#ffffff"
          />
          <circle cx="52" cy="24" r="14" fill="#ffffff" fillOpacity="0.5" />
          <circle cx="72" cy="28" r="18" fill="#ffffff" fillOpacity="0.45" />
          <circle cx="94" cy="25" r="13" fill="#ffffff" fillOpacity="0.4" />
        </svg>

        <div className="relative z-10 flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/20 backdrop-blur-sm">
              <AppIcon name="plane-takeoff" size={17} color="#ffffff" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold tracking-tight text-white">
                {flight.airline || 'Flight booking'}
              </p>
              <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-sky-100">
                {[flight.flightNo || 'Flight number not set', flight.type || 'departure'].join(' · ')}
              </p>
            </div>
          </div>
          <Badge variant={statusVariant} size="sm">
            {flight.status || 'pending'}
          </Badge>
        </div>
      </div>

      {/* Main Route Codes & Curved Flight Arc */}
      <div className="space-y-2.5 px-3.5 pt-3 pb-2">
        {needsReview ? <Badge variant="warning" size="sm" label="Saved details need review" /> : null}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="min-w-0">
            <p
              className={fromCode === 'FROM' ? 'text-xs font-bold uppercase tracking-wide' : 'text-2xl font-black tracking-tight'}
              style={{ color: 'var(--token-semantic-colors-text-primary)' }}
            >
              {fromCode}
            </p>
            <p
              className={fromCode === 'FROM' ? 'break-words text-sm font-bold' : 'break-words text-xs font-medium'}
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              {flight.from || 'Origin'}
            </p>
          </div>

          <div className="flex flex-col items-center gap-0.5 px-1">
            <svg viewBox="0 0 96 28" className="h-6 w-20 text-sky-600" aria-hidden="true">
              <path
                d="M6 22 Q48 2 90 22"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeDasharray="3 3"
                opacity="0.7"
              />
              <g transform="translate(41, 3)">
                <path
                  d="M12 6 L7 6 L4 1 L2.5 1 L4.5 6 L1.5 6 L0.5 4.5 L-0.5 4.5 L0.2 6.8 L-0.5 9 L0.5 9 L1.5 7.5 L4.5 7.5 L2.5 12.5 L4 12.5 L7 7.5 L12 7.5 C12.8 7.5 13.5 7.1 13.5 6.75 C13.5 6.4 12.8 6 12 6 Z"
                  fill="currentColor"
                />
              </g>
            </svg>
            <span
              className="text-[10px] font-semibold"
              style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
            >
              {flight.duration || 'Duration TBD'}
            </span>
          </div>

          <div className="min-w-0 text-right">
            <p
              className={toCode === 'TO' ? 'text-xs font-bold uppercase tracking-wide' : 'text-2xl font-black tracking-tight'}
              style={{ color: 'var(--token-semantic-colors-text-primary)' }}
            >
              {toCode}
            </p>
            <p
              className={toCode === 'TO' ? 'break-words text-sm font-bold' : 'break-words text-xs font-medium'}
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              {flight.to || 'Destination'}
            </p>
          </div>
        </div>

        {/* Date, Time & Spec Matrix */}
        <div
          className="grid grid-cols-2 gap-2 rounded-xl border p-2.5 @min-[30rem]:grid-cols-4"
          style={{
            borderColor: 'var(--token-semantic-colors-border-subtle)',
            backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
          }}
        >
          <div>
            <p
              className="text-[10px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
            >
              Date
            </p>
            <p
              className="truncate text-xs font-bold"
              style={{ color: 'var(--token-semantic-colors-text-primary)' }}
            >
              {flight.date ? validPlannerDate(flight.date.slice(0,10)) ? formatShortDate(flight.date) : 'Date needs review' : 'TBD'}
            </p>
          </div>
          <div>
            <p
              className="text-[10px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
            >
              Departure
            </p>
            <p
              className="truncate text-xs font-bold"
              style={{ color: 'var(--token-semantic-colors-text-primary)' }}
            >
              {formatTime12h(flight.time)}
            </p>
          </div>
          <div>
            <p
              className="text-[10px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
            >
              Term / Gate
            </p>
            <p
              className="truncate text-xs font-bold"
              style={{ color: 'var(--token-semantic-colors-text-primary)' }}
            >
              {[flight.terminal || '', flight.gate || '']
                .filter(Boolean)
                .join(' · ') || 'TBD'}
            </p>
          </div>
          <div>
            <p
              className="text-[10px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
            >
              Fare
            </p>
            <p
              className="truncate text-xs font-extrabold tabular-nums"
              style={{
                ...NUMERIC_STYLE,
                color: 'var(--token-semantic-colors-text-primary)',
              }}
            >
              {recordedCostLabel(flight.cost,flight.currency)}
            </p>
          </div>
        </div>
      </div>

      {/* Perforated Boarding Pass Cutout Tear Line */}
      <TicketPerforationDivider />

      {/* Barcode & Show QR Stub */}
      <div className="space-y-2 px-3.5 pt-1 pb-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
              Manual booking reference · not valid for boarding
            </p>
            <p
              className="mt-1 truncate font-mono text-[10px] font-semibold tracking-wider"
              style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
            >
              {barcodeLabel}
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              onShowQr({
                title: `${flight.airline || 'Flight'} · ${fromCode} → ${toCode}`,
                subtitle: [
                  flight.status || 'pending',
                  flight.flightNo,
                  flight.date ? formatShortDate(flight.date) : '',
                  flight.time ? formatTime12h(flight.time) : '',
                ]
                  .filter(Boolean)
                  .join(' · '),
                code: refCode,
                accentColor: '#0284c7',
              })
            }
            className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full bg-slate-900 px-3 py-1.5 text-xs font-bold text-white transition-transform hover:scale-[1.02] active:scale-[0.98]"
          >
            <span className="grid h-5 w-5 place-items-center rounded-full bg-sky-200 text-slate-900">
              <AppIcon name="file-text" size={12} />
            </span>
            <span>View reference</span>
            <span aria-hidden="true" className="text-sky-300">
              »
            </span>
          </button>
        </div>

        {canEdit && flight._id ? (
          <TicketActionRow
            onLinkItinerary={onLinkItinerary}
            onLinkExpense={onLinkExpense}
            onEdit={onEdit}
            onDelete={onDelete}
            isDeleting={isDeleting}
            isLinked={isLinked}
            isLinking={isLinking}
          />
        ) : null}
      </div>
    </article>
  );
}

// ─── 2. HOTEL / STAY VOUCHER CARD ────────────────────────────────────────────

export function StayTicketCard({
  stay,
  canEdit,
  isDeleting,
  isLinked,
  isLinking,
  onShowQr,
  onLinkItinerary,
  onLinkExpense,
  onEdit,
  onDelete,
}: {
  stay: IAccommodationDetail;
  baseCurrency: string;
  canEdit: boolean;
  isDeleting?: boolean;
  isLinked?: boolean;
  isLinking?: boolean;
  onShowQr: (target: QrPassTarget) => void;
  onLinkItinerary: () => void;
  onLinkExpense: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const nights = getNightsCount(stay.checkIn, stay.checkOut);
  const confCode = stay.confirmationNo || '';

  return (
    <article
      className="@container relative flex min-w-0 flex-col justify-between overflow-hidden border transition-shadow hover:shadow-md"
      style={{
        borderRadius: 'var(--token-semantic-radii-card)',
        borderColor: 'color-mix(in oklab, #d97706 28%, var(--token-semantic-colors-border-subtle))',
        backgroundColor: 'var(--token-semantic-colors-surface-raised)',
      }}
    >
      {/* Hospitality Pass Header */}
      <div
        className="relative overflow-hidden px-4 py-3 text-white"
        style={{
          background: 'linear-gradient(135deg, #92400e 0%, #d97706 58%, #f59e0b 100%)',
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/20 backdrop-blur-sm">
              <AppIcon name="bed-double" size={17} color="#ffffff" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold text-white">
                {stay.hotelName || 'Accommodation Stay'}
              </p>
              <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-amber-100">
                {nights ? `${nights} ${nights === 1 ? 'night' : 'nights'} stay` : 'Manual hotel booking'}
              </p>
            </div>
          </div>

          {stay.cost != null && stay.cost !== 0 ? (
            <span
              className="shrink-0 rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-extrabold text-white tabular-nums backdrop-blur-sm"
              style={NUMERIC_STYLE}
            >
              {recordedCostLabel(stay.cost,stay.currency)}
            </span>
          ) : null}
        </div>
      </div>

      {/* Stay Dates & Address */}
      <div className="space-y-2.5 px-4 pt-3.5 pb-2">
        {stay.address ? (
          <div
            className="flex items-center gap-1.5 text-xs"
            style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
          >
            <AppIcon name="map-pin" size={13} className="shrink-0" />
            <span className="truncate">{stay.address}</span>
          </div>
        ) : null}

        <div
          className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-xl border p-2.5"
          style={{
            borderColor: 'var(--token-semantic-colors-border-subtle)',
            backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
          }}
        >
          <div>
            <p
              className="text-[10px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
            >
              Check-in
            </p>
            <p
              className="text-xs font-extrabold"
              style={{ color: 'var(--token-semantic-colors-text-primary)' }}
            >
              {stay.checkIn ? formatShortDate(stay.checkIn) : 'TBD'}
            </p>
          </div>

          <div className="flex flex-col items-center gap-0.5">
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-700">
              {nights ? `${nights}N` : '→'}
            </span>
          </div>

          <div className="text-right">
            <p
              className="text-[10px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
            >
              Check-out
            </p>
            <p
              className="text-xs font-extrabold"
              style={{ color: 'var(--token-semantic-colors-text-primary)' }}
            >
              {stay.checkOut ? formatShortDate(stay.checkOut) : 'TBD'}
            </p>
          </div>
        </div>
      </div>

      <TicketPerforationDivider />

      <div className="space-y-2 px-3.5 pt-1 pb-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {stay.confirmationNo ? (
              <span
                className="rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-default)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  color: 'var(--token-semantic-colors-text-primary)',
                }}
              >
                CONF #{stay.confirmationNo}
              </span>
            ) : null}
            {stay.contact || stay.notes ? (
              <span
                className="truncate text-xs"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                {stay.contact || stay.notes}
              </span>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() =>
              onShowQr({
                title: stay.hotelName || 'Hotel Stay',
                subtitle: `${stay.status || 'pending'} · ${stay.checkIn ? formatShortDate(stay.checkIn) : 'TBD'} – ${stay.checkOut ? formatShortDate(stay.checkOut) : 'TBD'}`,
                code: confCode,
                accentColor: '#d97706',
              })
            }
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold transition-colors hover:bg-surface-muted"
            style={{
              borderColor: 'var(--token-semantic-colors-border-default)',
              color: 'var(--token-semantic-colors-text-primary)',
            }}
          >
            <AppIcon name="file-text" size={13} />
            <span>View reference</span>
          </button>
        </div>

        {canEdit && stay._id ? (
          <TicketActionRow
            onLinkItinerary={onLinkItinerary}
            onLinkExpense={onLinkExpense}
            onEdit={onEdit}
            onDelete={onDelete}
            isDeleting={isDeleting}
            isLinked={isLinked}
            isLinking={isLinking}
          />
        ) : null}
      </div>
    </article>
  );
}

// ─── 3. TRAIN & OTHER TRANSIT TICKET CARD ────────────────────────────────────

export function TransportTicketCard({
  item,
  canEdit,
  isDeleting,
  isLinked,
  isLinking,
  onShowQr,
  onLinkItinerary,
  onLinkExpense,
  onEdit,
  onDelete,
}: {
  item: ITransportDetail;
  baseCurrency: string;
  canEdit: boolean;
  isDeleting?: boolean;
  isLinked?: boolean;
  isLinking?: boolean;
  onShowQr: (target: QrPassTarget) => void;
  onLinkItinerary: () => void;
  onLinkExpense: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const meta = getTransportMeta(item.type);
  const isTrain = meta.typeKey === 'train';
  const refCode = item.pnr || item.bookingRef || '';
  const fromCode = extractRouteCode(item.from, 'FROM');
  const toCode = extractRouteCode(item.to, 'TO');

  return (
    <article
      className="@container relative flex min-w-0 flex-col justify-between overflow-hidden border transition-shadow hover:shadow-md"
      style={{
        borderRadius: 'var(--token-semantic-radii-card)',
        borderColor: meta.borderTint,
        backgroundColor: 'var(--token-semantic-colors-surface-raised)',
      }}
    >
      {/* Ticket Header Strip */}
      <div
        className="relative overflow-hidden px-4 py-3 text-white"
        style={{ background: meta.headerGradient }}
      >
        {/* Subtle Decorative Star/Track Band for Rail & Transit Tickets */}
        {isTrain ? (
          <div
            aria-hidden="true"
            className="mb-1 flex items-center justify-between text-[8px] tracking-[0.45em] text-teal-100/75"
          >
            <span>★ ★ ★ ★ ★ ★ ★ ★ ★ ★</span>
          </div>
        ) : null}

        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/20 backdrop-blur-sm">
              <AppIcon name={meta.icon} size={17} color="#ffffff" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-extrabold tracking-widest uppercase text-white">
                {meta.label} booking record
              </p>
              <p className="truncate text-xs font-medium text-white/85">
                {item.operator || meta.label}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {item.cost != null && item.cost !== 0 ? (
              <span
                className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-extrabold text-white tabular-nums backdrop-blur-sm"
                style={NUMERIC_STYLE}
              >
                {recordedCostLabel(item.cost,item.currency)}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Ticket Main Body: Classic Split Rail Layout (inspired by Sample 1) */}
      <div className="relative px-4 pt-3.5 pb-2" style={{ backgroundColor: meta.softBg }}>
        <div className="flex items-stretch gap-3">
          {/* Left QR / Operator Stub */}
          <button
            type="button"
            onClick={() =>
              onShowQr({
                title: `${meta.label} booking record · ${item.from || 'Origin'} → ${item.to || 'Destination'}`,
                subtitle: [
                  item.status || 'pending',
                  item.operator || meta.label,
                  item.date ? formatShortDate(item.date) : '',
                  item.time ? formatTime12h(item.time) : '',
                ]
                  .filter(Boolean)
                  .join(' · '),
                code: refCode,
                accentColor: meta.accent,
              })
            }
            title="View manual booking reference (not a ticket)"
            className="flex shrink-0 cursor-pointer flex-col items-center justify-center rounded-xl border bg-white p-1.5 shadow-xs transition-transform hover:scale-[1.03]"
            style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
          >
            <AppIcon name="file-text" size={24} />
            <span className="mt-1 font-mono text-[9px] font-bold text-slate-700">
              {refCode ? refCode.slice(0, 10) : 'No reference'}
            </span>
          </button>

          {/* Right Route & Schedule Column */}
          <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p
                  className="text-lg font-black tracking-tight"
                  style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                >
                  {fromCode}
                </p>
                <p
                  className="truncate text-xs"
                  style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                >
                  {item.from || 'Origin'}
                </p>
              </div>

              <div className="flex items-center gap-1 px-1" style={{ color: meta.accent }}>
                <span className="h-[1.5px] w-4 bg-current opacity-60" />
                <AppIcon name={meta.icon} size={14} color={meta.accent} />
                <span className="text-xs font-bold">→</span>
              </div>

              <div className="min-w-0 text-right">
                <p
                  className="text-lg font-black tracking-tight"
                  style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                >
                  {toCode}
                </p>
                <p
                  className="truncate text-xs"
                  style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                >
                  {item.to || 'Destination'}
                </p>
              </div>
            </div>

            <div
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t pt-2 text-xs"
              style={{
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                color: 'var(--token-semantic-colors-text-secondary)',
              }}
            >
              <span className="inline-flex items-center gap-1 font-semibold">
                <AppIcon name="calendar" size={12} />
                {item.date ? formatShortDate(item.date) : 'Date TBD'}
              </span>
              <span className="inline-flex items-center gap-1 font-semibold">
                <AppIcon name="clock" size={12} />
                {formatTime12h(item.time)}
              </span>
            </div>
          </div>
        </div>
      </div>

      <TicketPerforationDivider />

      <div className="space-y-2.5 px-4 pt-1 pb-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white"
              style={{ backgroundColor: meta.accent }}
            >
              <AppIcon name={meta.icon} size={11} color="#ffffff" />
              {meta.label}
            </span>
            {item.pnr ? (
              <span
                className="rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-default)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  color: 'var(--token-semantic-colors-text-primary)',
                }}
              >
                PNR {item.pnr}
              </span>
            ) : null}
            {item.notes ? (
              <span
                className="truncate text-xs"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                {item.notes}
              </span>
            ) : null}
          </div>
        </div>

        {canEdit && item._id ? (
          <TicketActionRow
            onLinkItinerary={onLinkItinerary}
            onLinkExpense={onLinkExpense}
            onEdit={onEdit}
            onDelete={onDelete}
            isDeleting={isDeleting}
            isLinked={isLinked}
            isLinking={isLinking}
          />
        ) : null}
      </div>
    </article>
  );
}
