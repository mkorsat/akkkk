import fs from "fs";
import path from "path";
import cron from "node-cron";
import axios from "axios";
import { parseLffXml } from "./adapters/lffXml.js";
import { parseJsonFeed } from "./adapters/jsonFeed.js";
import { parseHtmlListing } from "./adapters/htmlListing.js";

const CONFIG_PATH = path.resolve("./config/sources.json");
const CACHE_PATH = path.resolve("./cache/listings.json");

let store = { listings: [], sources: [], updatedAt: null };

function loadConfig() {
  if (!fs.existsSync(CONFIG_PATH)) return { sources: [] };
  return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf-8"));
}

function loadCache() {
  if (fs.existsSync(CACHE_PATH)) {
    try {
      store = JSON.parse(fs.readFileSync(CACHE_PATH, "utf-8"));
    } catch {
      console.warn("Cache existant illisible, on repart d'un cache vide.");
    }
  }
}

function saveCache() {
  fs.mkdirSync(path.dirname(CACHE_PATH), { recursive: true });
  fs.writeFileSync(CACHE_PATH, JSON.stringify(store, null, 2));
}

function buildAuthHeaders(source) {
  const headers = {};
  if (source.auth?.type === "basic") {
    const token = Buffer.from(`${source.auth.user}:${source.auth.pass}`).toString("base64");
    headers.Authorization = `Basic ${token}`;
  }
  if (source.auth?.type === "apiKey") {
    headers[source.auth.header || "X-Api-Key"] = source.auth.key;
  }
  if (source.auth?.type === "bearer") {
    headers.Authorization = `Bearer ${source.auth.token}`;
  }
  return headers;
}

async function fetchSource(source) {
  if (source.format === "html") return parseHtmlListing(source);

  const headers = buildAuthHeaders(source);
  const res = await axios.get(source.url, { headers, timeout: 15000 });

  if (source.format === "lff-xml") return parseLffXml(res.data, source);
  if (source.format === "json") return parseJsonFeed(res.data, source);
  throw new Error(`Format de flux non pris en charge : "${source.format}"`);
}

/**
 * Récupère tous les flux configurés. Si une source échoue (site en panne,
 * identifiants expirés, etc.), on garde ses anciennes annonces en cache
 * plutôt que de faire disparaître l'agence du site le temps que ça se règle.
 */
export async function refreshAll() {
  const config = loadConfig();
  const allListings = [];
  const sourceStatus = [];

  for (const source of config.sources) {
    try {
      const listings = await fetchSource(source);
      allListings.push(...listings);
      sourceStatus.push({
        id: source.id,
        name: source.name,
        website: source.website || source.url,
        status: "ok",
        count: listings.length,
        lastSync: new Date().toISOString(),
      });
      console.log(`[${source.id}] ${listings.length} annonces récupérées.`);
    } catch (err) {
      const previous = store.listings.filter((l) => l.agenceId === source.id);
      allListings.push(...previous);
      sourceStatus.push({
        id: source.id,
        name: source.name,
        status: "erreur",
        error: err.message,
        count: previous.length,
        lastSync: new Date().toISOString(),
      });
      console.error(`[${source.id}] échec de récupération : ${err.message}`);
    }
  }

  store = { listings: allListings, sources: sourceStatus, updatedAt: new Date().toISOString() };
  saveCache();
  return store;
}

export function getListings() {
  return store.listings;
}

export function getSources() {
  return store.sources;
}

export function getUpdatedAt() {
  return store.updatedAt;
}

// --- initialisation au démarrage du serveur ---
loadCache();
const initialConfig = loadConfig();

if (initialConfig.sources.length > 0) {
  refreshAll();
  // Rafraîchissement automatique toutes les 30 minutes.
  cron.schedule("*/30 * * * *", refreshAll);
} else {
  console.log(
    "Aucune source configurée dans config/sources.json — l'API renverra une liste vide " +
      "tant qu'aucun flux d'agence n'y est ajouté. Voir config/sources.example.json."
  );
}
