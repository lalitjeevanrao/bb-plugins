// Auto mode: pick an effect from the date, the hour and the time zone's climate.
// Pure and offline. No location, no network.

/** Time zones whose seasons are wet and dry rather than four temperate ones. */
const TROPICAL = new Set([
  'Asia/Kolkata', 'Asia/Calcutta', 'Asia/Kathmandu', 'Asia/Katmandu', 'Asia/Dhaka', 'Asia/Colombo', 'Asia/Thimphu',
  'Asia/Yangon', 'Asia/Rangoon', 'Asia/Bangkok', 'Asia/Vientiane', 'Asia/Phnom_Penh', 'Asia/Ho_Chi_Minh', 'Asia/Saigon',
  'Asia/Kuala_Lumpur', 'Asia/Singapore', 'Asia/Jakarta', 'Asia/Manila', 'Asia/Makassar', 'Indian/Maldives',
  'Africa/Lagos', 'Africa/Accra', 'Africa/Abidjan', 'Africa/Dakar', 'Africa/Kinshasa', 'Africa/Nairobi', 'Africa/Addis_Ababa',
  'Africa/Kampala', 'Africa/Dar_es_Salaam', 'America/Panama', 'America/Bogota', 'America/Caracas', 'America/Guayaquil',
  'America/Lima', 'America/Costa_Rica', 'America/Guatemala', 'America/El_Salvador', 'America/Managua', 'America/Tegucigalpa',
  'America/Belize', 'America/Jamaica', 'America/Puerto_Rico', 'America/Santo_Domingo', 'America/Port_of_Spain',
  'America/Manaus', 'America/Belem', 'America/Fortaleza', 'America/Recife', 'Pacific/Honolulu',
]);

/** Southern-hemisphere temperate zones: the same seasons, six months apart. */
const SOUTH_PREFIXES = ['Australia/', 'Antarctica/', 'America/Argentina/'];
const SOUTH = new Set([
  'Pacific/Auckland', 'Pacific/Chatham', 'America/Buenos_Aires', 'America/Santiago', 'America/Montevideo',
  'America/Sao_Paulo', 'America/Asuncion', 'Africa/Johannesburg', 'Africa/Maputo', 'Africa/Windhoek', 'Africa/Harare',
  'Africa/Lusaka', 'Africa/Gaborone', 'Indian/Mauritius', 'Indian/Reunion', 'Atlantic/Stanley',
]);

/** Time zones that celebrate Diwali widely enough to light Embers for its week. */
const DIWALI_ZONES = new Set(['Asia/Kolkata', 'Asia/Calcutta', 'Asia/Kathmandu', 'Asia/Katmandu']);
/** Diwali (Lakshmi Puja) dates, month index 0-11. Past the table, the week is skipped. */
const DIWALI = { 2026: [10, 8], 2027: [9, 29], 2028: [9, 17], 2029: [10, 5], 2030: [9, 26] };

/** 'north' | 'south' | 'tropical' for an IANA time zone. Unknown zones count as north. */
export function climateFor(timeZone) {
  const zone = String(timeZone ?? '');
  if (TROPICAL.has(zone)) return 'tropical';
  if (SOUTH.has(zone) || SOUTH_PREFIXES.some(prefix => zone.startsWith(prefix))) return 'south';
  return 'north';
}

/** The browser's own time zone, or '' when the platform cannot say. */
export function localTimeZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''; } catch { return ''; }
}

const isNight = hour => hour >= 22 || hour < 5;
const isEvening = hour => hour >= 19 && hour < 22;

function inDiwaliWeek(date) {
  const entry = DIWALI[date.getFullYear()];
  if (!entry) return false;
  const day = new Date(date.getFullYear(), entry[0], entry[1]);
  const diff = Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate()) - day) / 86_400_000);
  return diff >= -3 && diff <= 2;
}

/** Four seasons, northern months. A southern zone passes month + 6. */
function temperate(month, hour) {
  if (month === 11 || month <= 1) return isNight(hour) ? 'aurora' : 'snow'; // Dec-Feb
  if (month <= 4) return isNight(hour) ? 'stars' : 'blossoms'; // Mar-May
  if (month <= 7) return isNight(hour) ? 'stars' : 'fireflies'; // Jun-Aug
  if (month === 10 && (isEvening(hour) || isNight(hour))) return 'embers'; // cosy November evenings
  return isNight(hour) ? 'stars' : 'leaves'; // Sep-Nov
}

/** Wet and dry seasons, with a playful winter. */
function tropical(month, hour) {
  if (month === 11 || month === 0) return isNight(hour) ? 'aurora' : 'snow'; // Dec-Jan
  if (month <= 2) return isNight(hour) ? 'stars' : 'blossoms'; // Feb-Mar, spring and Holi
  if (month <= 4) return isNight(hour) ? 'stars' : 'embers'; // Apr-May, the hot season
  if (month <= 8) return month >= 6 && isEvening(hour) ? 'fireflies' : 'rain'; // Jun-Sep monsoon
  return isNight(hour) ? 'stars' : 'leaves'; // Oct-Nov
}

/** The effect Auto shows at `date` (local time) in `timeZone`. */
export function autoEffect(date = new Date(), timeZone = localTimeZone()) {
  const climate = climateFor(timeZone);
  const month = date.getMonth();
  const hour = date.getHours();
  if (DIWALI_ZONES.has(timeZone) && inDiwaliWeek(date)) return 'embers';
  if (climate === 'tropical') return tropical(month, hour);
  return temperate(climate === 'south' ? (month + 6) % 12 : month, hour);
}
