import {civilDateTimeAt,civilWallTimeCandidates,normalizeCivilDateTime,isListingCivilZone} from './listingCivilTime.ts';
/** Form wall times use a verified listing timezone or explicitly labeled UTC. */
export type OfferScheduleForm = {
  startMode: 'now' | 'scheduled';
  startUtc: string;
  endMode: 'never' | 'scheduled';
  endUtc: string;
  zone?:string;
  originalStart?:string;
  originalEnd?:string;
};

export type OfferWindowState = 'Scheduled' | 'Active' | 'Paused' | 'Expired' | 'Timing unavailable';

export const newOfferSchedule = (zone='UTC'): OfferScheduleForm => ({
  startMode: 'now', startUtc: '', endMode: 'never', endUtc: '',zone,
});

/** Never pass an offset-less date directly to Date, which would use the viewer's timezone. */
export function parseUtcOfferInput(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/.test(value)) return null;
  const [date, time] = value.split('T');
  const [clock, fraction = ''] = time.split('.');
  const normalized = `${date}T${clock.length === 5 ? clock + ':00' : clock}.${fraction.padEnd(3, '0')}Z`;
  const millis = Date.parse(normalized);
  if (!Number.isFinite(millis)) return null;
  return new Date(millis).toISOString() === normalized ? normalized : null;
}

function parseOfferInstant(value: string | null | undefined): number | null {
  if (value == null || value === '') return null;
  // Explicit offsets only: an offset-less legacy timestamp is ambiguous.
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return NaN;
  if (!parseUtcOfferInput(value.replace(/(?:Z|[+-]\d{2}:\d{2})$/, ''))) return NaN;
  return Date.parse(value);
}

export function offerWindowState(
  offer: { status: string; startAt?: string | null; endAt?: string | null },
  now: number = Date.now(),
): OfferWindowState {
  const status = offer.status?.toLowerCase();
  if (status === 'inactive') return 'Paused';
  if (status === 'expired') return 'Expired';
  if (status !== 'active') return 'Timing unavailable';
  const start = parseOfferInstant(offer.startAt), end = parseOfferInstant(offer.endAt);
  if ((start !== null && !Number.isFinite(start)) || (end !== null && !Number.isFinite(end))
      || (start !== null && end !== null && end <= start)) return 'Timing unavailable';
  if (end !== null && now >= end) return 'Expired';
  if (start !== null && now < start) return 'Scheduled';
  return 'Active';
}
export function offerScheduleFromRecord(offer: { startAt?: string | null; endAt?: string | null },zone='UTC'): OfferScheduleForm {
  const toInput = (value?: string | null) => {
    const parsed = parseOfferInstant(value);
    return parsed !== null && Number.isFinite(parsed)
      ? civilDateTimeAt(parsed,zone)??''
      : '';
  };
  const original=(value?:string|null)=>{const millis=parseOfferInstant(value);return millis!==null&&Number.isFinite(millis)?new Date(millis).toISOString():undefined;};
  return {
    zone,originalStart:original(offer.startAt),originalEnd:original(offer.endAt),
    startMode: offer.startAt ? 'scheduled' : 'now',
    startUtc: toInput(offer.startAt),
    endMode: offer.endAt ? 'scheduled' : 'never',
    endUtc: toInput(offer.endAt),
  };
}
export function validateOfferWindow(
  form: OfferScheduleForm,
  options: { now?: number; creating?: boolean;timeZone?:string } = {},
): { error: string } | { startAt: string | null; endAt: string | null } {
  const now = options.now ?? Date.now();
  const zone=options.timeZone??form.zone??'UTC';
  if(!isListingCivilZone(zone)||(form.zone!==undefined&&form.zone!==zone))return {error:'Listing time zone changed. Refresh and review the schedule again.'};
  const wallToInstant=(value:string,original?:string):string|null=>{
    const normalized=normalizeCivilDateTime(value);
    // A historical ambiguous instant remains exact if the unchanged displayed input is retained.
    if(original&&normalized&&civilDateTimeAt(Date.parse(original),zone)===normalized)return original;
    const candidates=zone==='UTC'?[parseUtcOfferInput(value)].filter((item):item is string=>item!==null):civilWallTimeCandidates(value,zone);
    return candidates.length===1?candidates[0]:null;
  };
  const startAt=form.startMode==='scheduled'?wallToInstant(form.startUtc,form.originalStart):null;
  const endAt=form.endMode==='scheduled'?wallToInstant(form.endUtc,form.originalEnd):null;
  if(form.startMode==='scheduled'&&!startAt)return {error:`Enter a valid, unambiguous start date and time in ${zone}. Repeated or skipped clock times cannot be scheduled.`};
  if(form.endMode==='scheduled'&&!endAt)return {error:`Enter a valid, unambiguous end date and time in ${zone}. Repeated or skipped clock times cannot be scheduled.`};
  if (options.creating && startAt && Date.parse(startAt) <= now) return { error: 'A scheduled start must be in the future. Select Publish now for an immediate offer.' };
  if (endAt && startAt && Date.parse(endAt) <= Date.parse(startAt)) return { error: 'End must be after the start.' };
  if (options.creating && endAt && Date.parse(endAt) <= now) return { error: 'End must be in the future.' };
  return { startAt, endAt };
}
export function formatOfferInstant(value: string | null | undefined, missing: string,zone='UTC'): string {
  const parsed = parseOfferInstant(value);
  if (parsed === null) return missing;
  if(Number.isFinite(parsed)&&zone!=='UTC'){const wall=civilDateTimeAt(parsed,zone);return wall?`${wall.replace('T',' ').replace(/\.000$/,'')} ${zone} (${new Date(parsed).toISOString()})`:'Unavailable';}
  return Number.isFinite(parsed) ? new Date(parsed).toISOString().replace('T', ' ').replace(/\.000Z$/, ' UTC').replace(/Z$/, ' UTC') : 'Unavailable';
}
