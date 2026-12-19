import type { Notice, OpeningDay, Weekday } from "./types";

/**
 * Hinweise (Storyblok: Blok `notice` in der Story "settings", Feld `notices`).
 *
 * Ein Hinweis ist wiederverwendbar: Er wird ueber einen Sichtbarkeits-Zeitraum
 * und einen Aktiv-Schalter gesteuert, nicht durch Loeschen und Neuanlegen. So
 * koennen Betriebsferien, Brueckentage oder Ankuendigungen im Voraus gepflegt
 * werden und erscheinen bzw. verschwinden von selbst.
 *
 * Alle Vergleiche laufen auf Kalendertagen in deutscher Zeit (Europe/Berlin),
 * unabhaengig von der Zeitzone des Servers. Die Auswahl passiert pro Anfrage
 * auf dem Server, damit Server- und Client-Rendering denselben Stand zeigen.
 */

const TIME_ZONE = "Europe/Berlin";

/** Heutiges Datum in deutscher Zeit als `YYYY-MM-DD`. */
export function berlinToday(now: Date = new Date()): string {
  // en-CA formatiert als YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Storyblok-Datumsfeld ("2026-12-23 00:00") auf `YYYY-MM-DD` kuerzen. */
function dateOnly(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match?.[1];
}

/** Ein ISO-Datum als UTC-Mitternacht – nur zum Rechnen, nie zur Anzeige der Uhrzeit. */
function toDate(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

function addDays(iso: string, days: number): string {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const WEEKDAY_BY_INDEX: Weekday[] = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/** Hat der Betrieb an diesem Wochentag regulaer geoeffnet? */
function isOpenOn(iso: string, openingHours: OpeningDay[]): boolean {
  const weekday = WEEKDAY_BY_INDEX[toDate(iso).getUTCDay()];
  const entry = openingHours.find((d) => d.day === weekday);
  return Boolean(
    entry && !entry.closed && entry.slots.some((s) => s.opens && s.closes),
  );
}

/**
 * Erster regulaerer Oeffnungstag nach dem Ende der Betriebsruhe. Endet sie an
 * einem Freitag, ist das der Montag – nicht der Samstag.
 */
function firstOpenDayAfter(iso: string, openingHours: OpeningDay[]): string {
  for (let i = 1; i <= 7; i++) {
    const day = addDays(iso, i);
    if (isOpenOn(day, openingHours)) return day;
  }
  return addDays(iso, 1);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function linkHref(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const l = value as { cached_url?: string; url?: string; linktype?: string };
    const href = l.url || l.cached_url || "";
    // Interne Story-Links kommen ohne fuehrenden Slash.
    if (href && l.linktype === "story" && !href.startsWith("/")) {
      return `/${href}`;
    }
    return href;
  }
  return "";
}

/**
 * Waehlt aus den gepflegten Hinweisen den, der heute gilt: der erste aktive in
 * der Liste, dessen Zeitraum den heutigen Tag einschliesst.
 *
 * - "Sichtbar ab" leer: sofort sichtbar.
 * - "Sichtbar bis" leer: bis zum Ende der Betriebsruhe, ohne Betriebsruhe
 *   unbegrenzt (bis der Schalter "Aktiv" aus ist).
 */
export function pickNotice(
  raw: unknown,
  openingHours: OpeningDay[],
  today: string = berlinToday(),
  editableOf: (obj: unknown) => string | undefined = () => undefined,
): Notice | null {
  if (!Array.isArray(raw)) return null;

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const b = item as Record<string, unknown>;
    if (b.active === false) continue;

    const title = text(b.title);
    const body = text(b.text);
    if (!title && !body) continue;

    let closedFrom = dateOnly(b.closedFrom);
    let closedUntil = dateOnly(b.closedUntil);
    // Nur ein Datum gepflegt: als einzelner Schliesstag lesen.
    closedFrom ??= closedUntil;
    closedUntil ??= closedFrom;
    if (closedFrom && closedUntil && closedUntil < closedFrom) {
      [closedFrom, closedUntil] = [closedUntil, closedFrom];
    }

    const showFrom = dateOnly(b.showFrom);
    const showUntil = dateOnly(b.showUntil) ?? closedUntil;
    if (showFrom && today < showFrom) continue;
    if (showUntil && today > showUntil) continue;

    const linkLabel = text(b.linkLabel);
    const href = linkHref(b.link);

    return {
      title,
      text: body,
      ...(closedFrom && closedUntil
        ? {
            closedFrom,
            closedUntil,
            reopensOn: firstOpenDayAfter(closedUntil, openingHours),
          }
        : {}),
      ...(linkLabel && href ? { link: { label: linkLabel, href } } : {}),
      editable: editableOf(b),
    };
  }
  return null;
}

/* ------------------------------------------------------------------------ *
 * Anzeige
 * ------------------------------------------------------------------------ */

const fmt = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("de-DE", { timeZone: "UTC", ...options });

const SHORT = fmt({ day: "2-digit", month: "2-digit" });
const FULL = fmt({ day: "2-digit", month: "2-digit", year: "numeric" });
const WEEKDAY_LONG = fmt({ weekday: "long" });
const DAY_MONTH_LONG = fmt({ day: "numeric", month: "long" });

/** "23.12." bzw. "23.12.2026" */
export function formatDate(iso: string, withYear = false): string {
  return (withYear ? FULL : SHORT).format(toDate(iso));
}

/** Zeitraum der Betriebsruhe, z. B. "23.12. – 10.01." */
export function closureRange(notice: Notice, withYear = false): string | null {
  if (!notice.closedFrom || !notice.closedUntil) return null;
  if (notice.closedFrom === notice.closedUntil) {
    return formatDate(notice.closedFrom, withYear);
  }
  return `${formatDate(notice.closedFrom, withYear)} – ${formatDate(notice.closedUntil, withYear)}`;
}

const LONG = fmt({ day: "numeric", month: "long", year: "numeric" });

/** "23. Dezember 2026" – fuer Screenreader, die "23.12." uneinheitlich vorlesen. */
export function formatDateLong(iso: string): string {
  return LONG.format(toDate(iso));
}

/** "Montag, 11. Januar" */
export function formatReopen(iso: string): string {
  const d = toDate(iso);
  // Geschuetztes Leerzeichen: "11." und "Januar" sollen nicht getrennt umbrechen.
  return `${WEEKDAY_LONG.format(d)}, ${DAY_MONTH_LONG.format(d).replace(" ", "\u00a0")}`;
}

/** "Montag, 11.01.2027" */
export function formatReopenShort(iso: string): string {
  const d = toDate(iso);
  return `${WEEKDAY_LONG.format(d)}, ${FULL.format(d)}`;
}

/**
 * Vermerk bei den Oeffnungszeiten, z. B.
 * "Betriebsferien: 23.12.2026 – 10.01.2027 geschlossen.
 *  Ab Montag, 11.01.2027 wieder für Sie da."
 * Nur fuer Hinweise mit Betriebsruhe.
 */
export function closureNoteLines(
  notice: Notice | null,
): { label: string; range: string; reopen: string } | null {
  if (!notice?.reopensOn) return null;
  const range = closureRange(notice, true);
  if (!range) return null;
  return {
    label: notice.title || "Betriebsruhe",
    range,
    reopen: formatReopenShort(notice.reopensOn),
  };
}

/**
 * Betriebsruhe als schema.org-Sonderoeffnungszeit. `00:00`–`00:00` ist die von
 * Google dokumentierte Schreibweise fuer "ganztaegig geschlossen".
 */
export function specialOpeningHoursSpecification(notice: Notice | null) {
  if (!notice?.closedFrom || !notice.closedUntil) return undefined;
  return [
    {
      "@type": "OpeningHoursSpecification" as const,
      opens: "00:00",
      closes: "00:00",
      validFrom: notice.closedFrom,
      validThrough: notice.closedUntil,
    },
  ];
}
