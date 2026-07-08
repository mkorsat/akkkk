import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { getListings, getSources, getUpdatedAt, refreshAll } from "./ingest.js";

dotenv.config();
const app = express();

// CORS ouvert : c'est précisément le rôle de ce backend de servir de pont
// entre les flux d'agences et le site Rivage, qui tourne sur un autre domaine.
app.use(cors());

app.get("/api/health", (req, res) => {
  res.json({ ok: true, updatedAt: getUpdatedAt() });
});

app.get("/api/listings", (req, res) => {
  const { quartier, type, prixMax, piecesMin, sort } = req.query;
  let listings = getListings();

  if (quartier && quartier !== "Tous") {
    listings = listings.filter((l) => l.quartier === quartier);
  }
  if (type) {
    const types = type.split(",");
    listings = listings.filter((l) => types.includes(l.type));
  }
  if (prixMax) {
    listings = listings.filter((l) => l.prix <= Number(prixMax));
  }
  if (piecesMin) {
    listings = listings.filter((l) => l.pieces >= Number(piecesMin));
  }
  if (sort === "prix-asc") listings = [...listings].sort((a, b) => a.prix - b.prix);
  if (sort === "prix-desc") listings = [...listings].sort((a, b) => b.prix - a.prix);
  if (sort === "surface") listings = [...listings].sort((a, b) => b.surface - a.surface);

  res.json({ count: listings.length, updatedAt: getUpdatedAt(), listings });
});

app.get("/api/sources", (req, res) => {
  res.json({ sources: getSources(), updatedAt: getUpdatedAt() });
});

// Déclenche un rafraîchissement immédiat de tous les flux (utile après avoir
// ajouté une nouvelle source dans config/sources.json, sans attendre le cron).
app.post("/api/refresh", async (req, res) => {
  const result = await refreshAll();
  res.json({ ok: true, count: result.listings.length, updatedAt: result.updatedAt });
});

const port = process.env.PORT || 3001;
app.listen(port, () => {
  console.log(`Rivage backend en écoute sur http://localhost:${port}`);
});
