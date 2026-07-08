import { parseStringPromise } from "xml2js";
import _ from "lodash";

/**
 * Transforme un flux XML (FNAIM/LFF ou XML propriétaire) en tableau d'annonces
 * normalisées au schéma commun de Rivage.
 *
 * `source.itemPath` indique où trouver la liste de biens dans le XML une fois
 * parsé (ex: "annonces.annonce" si le XML ressemble à <annonces><annonce>...).
 * `source.fieldMap` fait correspondre les noms de champs du flux de l'agence
 * aux champs attendus par Rivage (ref, titre, quartier, type, prix, surface, pieces).
 */
export async function parseLffXml(xmlString, source) {
  const parsed = await parseStringPromise(xmlString, { explicitArray: false, trim: true });

  let items = _.get(parsed, source.itemPath || "annonces.annonce", []);
  if (!items) items = [];
  if (!Array.isArray(items)) items = [items];

  return items.map((item, index) => normalize(item, source, index));
}

function normalize(item, source, index) {
  const map = source.fieldMap || {};
  const val = (key, fallback) => {
    const raw = _.get(item, map[key] || key, fallback);
    return raw && typeof raw === "object" && "_" in raw ? raw._ : raw;
  };

  return {
    id: `${source.id}-${val("ref", index)}`,
    ref: String(val("ref", `${source.id}-${index}`)),
    titre: String(val("titre", "Bien sans titre")),
    quartier: String(val("quartier", "Nice")),
    type: normalizeType(val("type", "Appartement")),
    prix: Number(val("prix", 0)) || 0,
    surface: Number(val("surface", 0)) || 0,
    pieces: Number(val("pieces", 0)) || 0,
    agenceId: source.id,
    agence: source.name,
    agenceUrl: source.url,
    agenceWebsite: source.website || source.url,
    updatedAt: new Date().toISOString(),
  };
}

// Les flux d'agences utilisent des libellés très variables pour le type de bien.
// On ramène tout au vocabulaire utilisé par l'interface Rivage.
function normalizeType(raw) {
  const t = String(raw).toLowerCase();
  if (t.includes("villa")) return "Villa";
  if (t.includes("maison")) return "Maison";
  if (t.includes("duplex")) return "Duplex";
  if (t.includes("penthouse") || t.includes("attique")) return "Penthouse";
  return "Appartement";
}
