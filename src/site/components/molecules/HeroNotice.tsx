"use client";

import { motion } from "motion/react";
import { useId } from "react";
import { Link } from "react-router";
import { ArrowRight, CalendarOff, Info } from "lucide-react";
import type { Notice } from "@/site/content/types";
import {
  formatDate,
  formatDateLong,
  formatReopen,
} from "@/site/content/notice";
import { sbEditable } from "@/site/lib/editable";

/**
 * Hinweis-Banner im Hero der Startseite (Betriebsferien, Brueckentage,
 * Ankuendigungen). Inhalt und Zeitraum kommen aus Storyblok ("Einstellungen" →
 * "Hinweise"); ohne gueltigen Hinweis wird nichts gerendert.
 *
 * Gestaltet aus den Bausteinen der Seite: schwarze Flaeche (wie die
 * Stats-Leiste, leicht durchscheinend), rotes Icon-Quadrat (wie die
 * Kontaktangaben), gesperrtes Label und die Daten in der Hero-Schrift, getrennt
 * durch einen kurzen roten Strich.
 *
 * Barrierefreiheit:
 * - Das Label ist weiss, nicht rot: Durch die halbtransparente Flaeche
 *   scheint heller Marmor durch, Rot kaeme dort nur auf rund 3:1 (AA: 4,5:1).
 *   Weiss und Weiss/80 liegen auch im ungünstigsten Fall deutlich darueber.
 * - `role="note"` statt `<aside>`: ein Hinweis zum Inhalt, kein eigener
 *   Landmark-Bereich (ein `complementary` innerhalb von `main` waere falsch).
 * - Die grossen Daten sind fuer Screenreader verborgen und werden als
 *   ausgeschriebener Satz vorgelesen ("23.12." liest nicht jeder als Datum).
 * - Die Datumszeile darf umbrechen, damit bei 320 px Breite bzw. 400 % Zoom
 *   nichts horizontal ueberlaeuft (WCAG 1.4.10).
 */
export function HeroNotice({ notice }: Readonly<{ notice: Notice | null }>) {
  const titleId = useId();
  if (!notice) return null;

  const { closedFrom, closedUntil } = notice;
  const singleDay = closedFrom === closedUntil;
  const text =
    notice.text ||
    (notice.reopensOn
      ? `Ab ${formatReopen(notice.reopensOn)}, sind wir wieder für Sie da.`
      : "");
  const Icon = closedFrom ? CalendarOff : Info;

  return (
    <motion.div
      role="note"
      {...(notice.title
        ? { "aria-labelledby": titleId }
        : { "aria-label": "Hinweis" })}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.5, duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
      className="w-fit max-w-xl bg-primary/75 text-white border border-white/10 mb-8 md:mb-12 p-4 sm:p-5 md:p-7 flex gap-3 sm:gap-4 md:gap-6"
      {...sbEditable(notice.editable)}
    >
      <div
        className="w-8 h-8 sm:w-10 sm:h-10 bg-accent flex items-center justify-center shrink-0"
        aria-hidden="true"
      >
        <Icon className="size-4 sm:size-[18px] text-white" />
      </div>

      <div className="min-w-0">
        {notice.title && (
          <p
            id={titleId}
            className="min-h-8 sm:min-h-10 flex items-center text-xs tracking-[0.2em] sm:tracking-[0.3em] uppercase text-white"
          >
            {notice.title}
          </p>
        )}

        {closedFrom && closedUntil && (
          <>
            <p
              aria-hidden="true"
              className="font-['Bebas_Neue',sans-serif] text-4xl sm:text-5xl md:text-6xl leading-[0.9] tracking-tight tabular-nums mt-1.5 sm:mt-2 flex flex-wrap items-center gap-x-2 md:gap-x-3"
            >
              <span>{formatDate(closedFrom)}</span>
              {!singleDay && (
                <>
                  <span className="w-3 sm:w-4 md:w-6 h-0.5 bg-accent shrink-0" />
                  <span>{formatDate(closedUntil)}</span>
                </>
              )}
            </p>
            <p className="sr-only">
              {singleDay
                ? `Am ${formatDateLong(closedFrom)} geschlossen.`
                : `Geschlossen vom ${formatDateLong(closedFrom)} bis ${formatDateLong(closedUntil)}.`}
            </p>
          </>
        )}

        {text && (
          <p className="text-sm md:text-base text-white/80 mt-2.5 sm:mt-3 md:mt-4 max-w-sm whitespace-pre-line text-pretty">
            {text}
          </p>
        )}

        {notice.link && (
          <Link
            to={notice.link.href}
            // Fokusrahmen in Weiss: das globale Rot kaeme auf der dunklen
            // Flaeche nicht auf die fuer Fokusindikatoren noetigen 3:1.
            className="mt-4 inline-flex items-center gap-2 min-h-6 text-sm text-white underline underline-offset-4 decoration-white/40 hover:decoration-white transition-colors focus-visible:outline-white"
          >
            {notice.link.label} <ArrowRight size={14} aria-hidden="true" />
          </Link>
        )}
      </div>
    </motion.div>
  );
}
