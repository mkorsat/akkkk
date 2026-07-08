import axios from "axios";
import * as cheerio from "cheerio";

/**
 * Certaines petites agences n'exposent aucun flux XML/JSON : leur seul
 * "flux" est leur propre page de résultats. Cet adaptateur lit cette page
 * HTML directement et en extrait les annonces par motifs de texte
 * (prix, surface, pièces, référence), plutôt que par sélecteurs CSS figés
 * qui casseraient au moindre changement de thème.
 *
 * ⚠️ À n'utiliser qu'avec l'accord explicite du site concerné : c'est un
 * pis-aller, plus fragile qu'un vrai flux, et qui doit être revu si
 * l'agence refait son site. Si l'agence utilise un logiciel de gestion
 * (extranet du type moncompte.immo, Apimo, Netty, Hektor...), demandez-lui
 * plutôt si ce logiciel peut générer un vrai flux XML/JSON — ce sera
 * bien plus robuste que cette lecture directe de page.
 *
 * Options de config par source :
 * - itemLinkSelector / cardSelector : ajuster l'extraction si besoin
 * - cityFilter : ne garder que les annonces mentionnant cette ville
 *   (utile quand le site couvre plusieurs villes/régions, ex. Akorimmo)
 * - maxPages / paginationParam : parcourir plusieurs pages de résultats
 *   (le site doit utiliser un paramètre de type ?page=2)
 */
export async function parseHtmlListing(source) {
  const htmlPages = await fetchAllPages(source);

  const linkSelector = source.itemLinkSelector || 'a[href*="/properties/"], a[href*="/annonce"], a[href*="/bien"], a[href*="/propriete"]';
  const cardSelector = source.cardSelector || "article, li, div";
  const seenHrefs = new Set();
  const listings = [];
  let index = 0;

  for (const html of htmlPages) {
    const $ = cheerio.load(html);

    $(linkSelector).each((_, el) => {
      const hrefRaw = $(el).attr("href");
      if (!hrefRaw || seenHrefs.has(hrefRaw)) return;

      const href = hrefRaw.startsWith("http") ? hrefRaw : new URL(hrefRaw, source.url).toString();

      // Le texte du lien lui-même est souvent le descriptif complet de
      // l'annonce (comme sur les sites Apimo) ; on ne remonte au bloc
      // parent que si ce texte est trop court pour être exploitable.
      const linkText = $(el).text().replace(/\s+/g, " ").trim();
      const card = $(el).closest(cardSelector).first();
      const cardText = linkText.length > 20 ? linkText : (card.text() || "").replace(/\s+/g, " ").trim();

      if (source.cityFilter) {
        const cities = Array.isArray(source.cityFilter) ? source.cityFilter : [source.cityFilter];
        const matches = cities.some((c) => cardText.toLowerCase().includes(c.toLowerCase()));
        if (!matches) return;
      }

      seenHrefs.add(hrefRaw);

      const imgAlt = $(el).find("img").first().attr("alt");
      const heading = card.find("h1,h2,h3,h4").first().text().trim();
      const titre = (imgAlt || heading || $(el).attr("title") || cardText.slice(0, 100) || "Bien sans titre")
        .replace(/\s+/g, " ")
        .trim();

      const prixMatch = cardText.match(/([\d\s\u00A0]{4,})\s?€/);
      const surfaceMatch = cardText.match(/([\d]+[.,]?\d*)\s?m²/);
      const piecesMatch = cardText.match(/(\d+)\s?pi[eè]ces?/i);
      const refTextMatch = cardText.match(/#?Ref\.?\s?([A-Z0-9-]+)/i);
      const refUrlMatch = href.match(/(\d+)\/?$/);
      const ref = refTextMatch ? refTextMatch[1] : refUrlMatch ? refUrlMatch[1] : `${source.id}-${index}`;

      listings.push({
        id: `${source.id}-${ref}`,
        ref: String(ref),
        titre,
        quartier: extractQuartier(cardText, source.defaultQuartier),
        type: normalizeType(cardText, source.defaultType),
        prix: prixMatch ? Number(prixMatch[1].replace(/[\s\u00A0]/g, "")) : 0,
        surface: surfaceMatch ? Number(surfaceMatch[1].replace(",", ".")) : 0,
        pieces: piecesMatch ? Number(piecesMatch[1]) : 0,
        agenceId: source.id,
        agence: source.name,
        agenceUrl: href,
        agenceWebsite: source.website || source.url,
        updatedAt: new Date().toISOString(),
      });
      index += 1;
    });
  }

  return listings;
}

async function fetchAllPages(source) {
  const maxPages = source.maxPages || 1;
  const pages = [];

  for (let page = 1; page <= maxPages; page += 1) {
    const url = buildPageUrl(source, page);
    try {
      const res = await axios.get(url, {
        headers: { "User-Agent": "RivageBot/1.0 (accord agence — voir agenceWebsite)" },
        timeout: 15000,
      });
      pages.push(res.data);
    } catch (err) {
      // Une page au-delà de la dernière existante renvoie souvent une
      // erreur : on arrête simplement la pagination plutôt que de planter.
      break;
    }
  }
  return pages;
}

function buildPageUrl(source, page) {
  if (page === 1) return source.url;

  // Certains sites paginent par chemin (/nos-biens/2) plutôt que par
  // paramètre de requête (?page=2) : "paginationStyle": "path" gère ce cas.
  if (source.paginationStyle === "path") {
    return `${source.url.replace(/\/$/, "")}/${page}`;
  }
  return appendParam(source.url, source.paginationParam || "page", page);
}

function appendParam(url, param, value) {
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}${param}=${value}`;
}

function extractQuartier(text, fallback) {
  // Best-effort : certains libellés incluent un quartier ("Nice Cessole",
  // "Nice Carré d'or"...). À défaut, on retombe sur le quartier par défaut
  // configuré pour la source.
  const match = text.match(/Nice\s+([A-ZÀ-ÖÙ-Ý][\wÀ-ÖÙ-öù-ÿ'’-]+(?:\s+[A-ZÀ-ÖÙ-Ý][\wÀ-ÖÙ-öù-ÿ'’-]+)?)/);
  if (match && !/^(Vente|Location|Centre\s?ville)$/i.test(match[1])) return match[1];
  return fallback || "Nice";
}

function normalizeType(text, fallback) {
  const t = String(text).toLowerCase();
  if (t.includes("villa")) return "Villa";
  if (t.includes("maison")) return "Maison";
  if (t.includes("duplex")) return "Duplex";
  if (t.includes("penthouse") || t.includes("attique")) return "Penthouse";
  if (t.includes("appartement")) return "Appartement";
  return fallback || "Maison";
}
