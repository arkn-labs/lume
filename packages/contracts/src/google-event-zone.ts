/** The zone a Google event gets when neither the event, the device nor its calendar names a usable one. */
export const DEFAULT_EVENT_ZONE = 'America/Sao_Paulo';

const knownZone = (zone: string) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

/**
 * True for an IANA zone named after a place ("America/Sao_Paulo"), false for an offset alias such as "GMT", "UTC" or
 * "Etc/GMT+3": an Android emulator with no zone set reports "GMT", which says nothing about where the person is.
 */
export function isRegionZone(zone: string | null | undefined): zone is string {
  const name = zone?.trim() ?? '';
  return /^[A-Za-z]+\/[A-Za-z0-9_+\-/]+$/.test(name) && !/^Etc\//i.test(name) && knownZone(name);
}

/**
 * The zone the web and the app give a Google event's times: the event's own zone as Google keeps it; for a new event or
 * one without a zone, the device's zone when it names a region, else the chosen calendar's zone, else the default.
 */
export function googleEventZone({ event, device, calendar }: { event?: string | null; device?: string | null; calendar?: string | null }) {
  const own = event?.trim();
  if (own && knownZone(own)) return own;
  if (isRegionZone(device)) return device.trim();
  const calendarZone = calendar?.trim();
  if (calendarZone && knownZone(calendarZone)) return calendarZone;
  return DEFAULT_EVENT_ZONE;
}
