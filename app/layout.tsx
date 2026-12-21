import type { Metadata } from "next";
import type { Viewport } from "next";
import ReactDOM from "react-dom";
import "@/styles/index.css";
import { SiteShell } from "@/site/components/templates/SiteShell";
import { fontFaceCss, fontPreloads } from "@/site/config/fonts";
import { getSiteSettings } from "@/site/content";
import { SiteSettingsProvider } from "@/site/content/SiteSettingsProvider";
import { openingHoursSpecification } from "@/site/content/site";
import { specialOpeningHoursSpecification } from "@/site/content/notice";
import { StoryblokProvider } from "@/site/components/providers/StoryblokProvider";
import type { SiteSettings } from "@/site/content/types";
import {
  SITE_URL,
  SITE_NAME,
  SITE_TITLE_TEMPLATE,
  ALTERNATE_NAMES,
  DEFAULT_TITLE,
  DEFAULT_DESCRIPTION,
  OG_IMAGE,
  LOCALE,
  INDEXABLE_ROBOTS,
} from "@/site/config/seo";
import {
  AREA_SERVED,
  BUSINESS_ID,
  KNOWS_ABOUT,
  graph,
  mapsSearchUrl,
  websiteJsonLd,
} from "@/site/config/jsonld";
import { JsonLd } from "@/site/components/atoms/JsonLd";

// Vercel-Vorschau-Deployments (Branch-/Preview-Builds) NICHT indexieren –
// nur die Produktions-Domain soll in Google landen. Lokal (kein VERCEL_ENV)
// bleibt es indexierbar.
const IS_PREVIEW = process.env.VERCEL_ENV
  ? process.env.VERCEL_ENV !== "production"
  : false;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: DEFAULT_TITLE,
    template: SITE_TITLE_TEMPLATE,
  },
  description: DEFAULT_DESCRIPTION,
  applicationName: SITE_NAME,
  authors: [{ name: SITE_NAME, url: SITE_URL }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  generator: "Next.js",
  keywords: [
    "Fliesen",
    "Fliesenleger",
    "Fliesenleger Pfullingen",
    "Naturstein",
    "Badgestaltung",
    "Fliesenverlegung",
    "Meisterbetrieb",
    "Wohlfahrt & Wohlfahrt",
    "Fliesen Reutlingen",
    "Ausstellung Fliesen",
  ],
  alternates: { canonical: "/" },
  robots: IS_PREVIEW ? { index: false, follow: false } : INDEXABLE_ROBOTS,
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: SITE_NAME,
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    locale: LOCALE,
    images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: SITE_NAME }],
  },
  twitter: {
    card: "summary_large_image",
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    images: [OG_IMAGE],
  },
  formatDetection: { telephone: true, address: true, email: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#c41e1e",
};

function buildJsonLd(s: SiteSettings) {
  return {
    "@context": "https://schema.org",
    "@type": "HomeAndConstructionBusiness",
    "@id": BUSINESS_ID,
    name: SITE_NAME,
    legalName: s.legalName,
    alternateName: ALTERNATE_NAMES,
    description: DEFAULT_DESCRIPTION,
    url: SITE_URL,
    logo: "https://a.storyblok.com/f/293408914760698/0f09b370c5/logo.png",
    image: OG_IMAGE,
    telephone: s.phoneHref,
    email: s.email,
    foundingDate: String(s.foundingYear),
    priceRange: "€€",
    address: {
      "@type": "PostalAddress",
      streetAddress: s.street,
      postalCode: s.zip,
      addressLocality: s.city,
      addressRegion: s.region,
      addressCountry: s.country,
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: s.geo.latitude,
      longitude: s.geo.longitude,
    },
    hasMap: mapsSearchUrl(`${s.street}, ${s.zip} ${s.city}`),
    openingHoursSpecification: openingHoursSpecification(s),
    // Gepflegte Betriebsruhe (z. B. Betriebsferien) – entfaellt sonst.
    specialOpeningHoursSpecification: specialOpeningHoursSpecification(
      s.notice,
    ),
    // Am Betrieb selbst statt nur auf der Kontaktseite: Google wertet
    // Strukturdaten je Seite aus, der Kontaktweg soll ueberall gelten.
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer service",
      telephone: s.phoneHref,
      email: s.email,
      availableLanguage: ["de"],
      areaServed: "DE",
    },
    areaServed: AREA_SERVED,
    // Explizite Fakten, die KI-Suchen sonst aus dem Fliesstext raten muessten.
    knowsAbout: KNOWS_ABOUT,
    knowsLanguage: "de-DE",
    slogan: s.tagline,
    sameAs: [s.social.facebook, s.social.instagram].filter(Boolean),
  };
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Globale Geschaeftsdaten zur Build-Zeit laden (Storyblok oder Defaults).
  const settings = await getSiteSettings();
  const jsonLd = buildJsonLd(settings);

  // Kritische Schriften vorab laden (React 19 dedupliziert automatisch und
  // hoistet die Preload-Hints in den <head>).
  fontPreloads.forEach((href) =>
    ReactDOM.preload(href, {
      as: "font",
      type: "font/woff2",
      crossOrigin: "anonymous",
    }),
  );

  return (
    <html lang="de">
      <head>
        {/* Strukturierte Daten: Betrieb + Website als verknuepfter Graph.
            Unterseiten haengen ihre Knoten per `@id` daran (siehe
            src/site/config/jsonld.ts). */}
        <JsonLd data={graph([jsonLd, websiteJsonLd()])} />
        {/* Selbst gehostete @font-face-Regeln (Base-Path-bewusst) */}
        <style
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{ __html: fontFaceCss }}
        />
      </head>
      <body>
        <StoryblokProvider>
          <SiteSettingsProvider settings={settings}>
            <SiteShell>{children}</SiteShell>
          </SiteSettingsProvider>
        </StoryblokProvider>
      </body>
    </html>
  );
}
