import _ from "lodash";

/**
 * Transforme une réponse JSON (API d'un éditeur type Apimo/Hektor, ou flux
 * propriétaire) en tableau d'annonces normalisées au schéma commun de Rivage.
 * Même logique de fieldMap que l'adaptateur XML, voir config/sources.example.json.
 */
export function parseJsonFeed(data, source) {
  let items = source.itemPath ? _.get(data, source.itemPath, []) : data;
  if (!Array.isArray(items)) items = [];

  return items.map((item, index) => normalize(item, source, index));
}

function normalize(item, source, index) {
  const map = source.fieldMap || {};
  const val = (key, fallback) => _.get(item, map[key] || key, fallback);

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

function normalizeType(raw) {
  const t = String(raw).toLowerCase();
  if (t.includes("villa")) return "Villa";
  if (t.includes("maison") || t.includes("house")) return "Maison";
  if (t.includes("duplex")) return "Duplex";
  if (t.includes("penthouse") || t.includes("attique")) return "Penthouse";
  return "Appartement";
}
