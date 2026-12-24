"use strict";
/*
 * amazon-sp-api — base de la integración Amazon Selling Partner API (SP-API)
 * para Moreka (Seller Central MX).
 *
 * Sin dependencias externas (Node >= 18, usa fetch global).
 * Credenciales en el .env junto a este archivo (nunca en el repo):
 *   LWA_CLIENT_ID, LWA_CLIENT_SECRET, REFRESH_TOKEN
 *   MARKETPLACE_ID (México = A1AM78C64UM0Y8)
 *   SP_API_ENDPOINT (NA = https://sellingpartnerapi-na.amazon.com)
 *
 * Endpoints internos (solo escucha en 127.0.0.1):
 *   GET /health                          -> estado del servicio y si hay credenciales
 *   GET /test/marketplace-participations -> prueba LWA + GET /sellers/v1/marketplaceParticipations
 */
const http = require("http");
const fs = require("fs");
const path = require("path");

// --- Carga simple de .env (sin dependencias) ---
(function loadEnv() {
  try {
    const raw = fs.readFileSync(path.join(__dirname, ".env"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith("#")) continue;
      const i = t.indexOf("=");
      if (i < 0) continue;
      const k = t.slice(0, i).trim();
      const v = t.slice(i + 1).trim();
      if (!(k in process.env)) process.env[k] = v;
    }
  } catch (_) {
    /* sin .env: arranca igual, reportando «sin credenciales» */
  }
})();

const CFG = {
  clientId: (process.env.LWA_CLIENT_ID || "").trim(),
  clientSecret: (process.env.LWA_CLIENT_SECRET || "").trim(),
  refreshToken: (process.env.REFRESH_TOKEN || "").trim(),
  marketplaceId: (process.env.MARKETPLACE_ID || "A1AM78C64UM0Y8").trim(),
  endpoint: (process.env.SP_API_ENDPOINT || "https://sellingpartnerapi-na.amazon.com").replace(/\/+$/, ""),
  host: process.env.HOST || "127.0.0.1",
  port: parseInt(process.env.PORT || "3120", 10),
};

const hasCredentials = () => Boolean(CFG.clientId && CFG.clientSecret && CFG.refreshToken);

// --- LWA: intercambio refresh_token -> access_token, con caché en memoria ---
let tokenCache = { accessToken: null, expiresAt: 0 };

async function getAccessToken() {
  const now = Date.now();
  if (tokenCache.accessToken && now < tokenCache.expiresAt - 60_000) {
    return tokenCache.accessToken;
  }
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: CFG.refreshToken,
    client_id: CFG.clientId,
    client_secret: CFG.clientSecret,
  });
  const resp = await fetch("https://api.amazon.com/auth/o2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.access_token) {
    throw new Error(`LWA token exchange falló (HTTP ${resp.status}): ${data.error_description || data.error || "sin detalle"}`);
  }
  tokenCache = {
    accessToken: data.access_token,
    expiresAt: now + (data.expires_in || 3600) * 1000,
  };
  return tokenCache.accessToken;
}

async function testMarketplaceParticipations() {
  if (!hasCredentials()) {
    return {
      ok: false,
      estado: "sin credenciales",
      detalle: "Faltan LWA_CLIENT_ID, LWA_CLIENT_SECRET y/o REFRESH_TOKEN en el .env del servidor.",
    };
  }
  const accessToken = await getAccessToken();
  const resp = await fetch(`${CFG.endpoint}/sellers/v1/marketplaceParticipations`, {
    headers: { "x-amz-access-token": accessToken, "Content-Type": "application/json" },
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    return { ok: false, estado: "error SP-API", httpStatus: resp.status, detalle: data };
  }
  const participations = ((data.payload || [])).map((p) => ({
    marketplaceId: p.marketplace && p.marketplace.id,
    nombre: p.marketplace && p.marketplace.name,
    pais: p.marketplace && p.marketplace.countryCode,
    participa: p.participation && p.participation.isParticipating,
    tieneSuspendidos: p.participation && p.participation.hasSuspendedListings,
  }));
  return {
    ok: true,
    estado: "credenciales aceptadas",
    marketplaceConfigurado: CFG.marketplaceId,
    participations,
  };
}

// --- Servidor HTTP interno ---
function sendJson(res, code, obj) {
  const body = JSON.stringify(obj, null, 2);
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  try {
    if (url.pathname === "/health") {
      return sendJson(res, 200, {
        servicio: "amazon-sp-api",
        status: "ok",
        credenciales: hasCredentials() ? "configuradas" : "sin credenciales",
        marketplaceId: CFG.marketplaceId,
        endpoint: CFG.endpoint,
        hora: new Date().toISOString(),
      });
    }
    if (url.pathname === "/test/marketplace-participations") {
      const result = await testMarketplaceParticipations();
      return sendJson(res, 200, result);
    }
    return sendJson(res, 404, { error: "ruta no encontrada" });
  } catch (err) {
    console.error(`[${new Date().toISOString()}] ERROR ${req.method} ${url.pathname}: ${err.message}`);
    return sendJson(res, 500, { ok: false, estado: "error interno", detalle: err.message });
  }
});

server.listen(CFG.port, CFG.host, () => {
  console.log(
    `[${new Date().toISOString()}] amazon-sp-api escuchando en http://${CFG.host}:${CFG.port} ` +
      `(credenciales: ${hasCredentials() ? "configuradas" : "sin credenciales"})`
  );
});
