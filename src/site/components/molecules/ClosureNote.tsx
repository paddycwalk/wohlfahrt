import type { Notice } from "@/site/content/types";
import { closureNoteLines } from "@/site/content/notice";

/**
 * Vermerk ueber den Oeffnungszeiten waehrend einer gepflegten Betriebsruhe,
 * z. B. "Betriebsferien: 23.12.2026 – 10.01.2027 geschlossen. Ab Montag,
 * 11.01.2027 wieder für Sie da." Wird in Footer, Kontakt und Ausstellung
 * genutzt; ohne Betriebsruhe wird nichts gerendert.
 */
export function ClosureNote({
  notice,
  className = "",
}: Readonly<{ notice: Notice | null; className?: string }>) {
  const lines = closureNoteLines(notice);
  if (!lines) return null;

  return (
    <p className={`text-sm ${className}`}>
      <strong className="font-semibold">{lines.label}:</strong> {lines.range}{" "}
      geschlossen.
      <br />
      Ab {lines.reopen} wieder für Sie da.
    </p>
  );
}
