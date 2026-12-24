# amazon-sp-api

Base del programa de integración con **Amazon Selling Partner API (SP-API)** de Moreka,
desplegado en el droplet de DigitalOcean (`/opt/amazon-sp-api`, proceso PM2 `amazon-sp-api`).

## Qué hace hoy

- Intercambio **LWA** (`grant_type=refresh_token`) contra `https://api.amazon.com/auth/o2/token`,
  con el access_token cacheado en memoria hasta que expira.
- Endpoints internos (solo `127.0.0.1:3120`):
  - `GET /health` — estado del servicio y si ya hay credenciales cargadas.
  - `GET /test/marketplace-participations` — prueba de vida: obtiene token LWA y llama
    `GET /sellers/v1/marketplaceParticipations`; sin credenciales responde «sin credenciales» sin fallar.

## Credenciales

Viven SOLO en `/opt/amazon-sp-api/.env` del servidor (permisos 600, fuera del repo):

| Variable | Qué es |
|---|---|
| `LWA_CLIENT_ID` | Client ID de la app «Inventario» en Seller Central |
| `LWA_CLIENT_SECRET` | Client Secret de esa app |
| `REFRESH_TOKEN` | Refresh token de la autorización del vendedor |
| `MARKETPLACE_ID` | `A1AM78C64UM0Y8` (México) |
| `SP_API_ENDPOINT` | `https://sellingpartnerapi-na.amazon.com` |

## Operación

```bash
sudo pm2 status amazon-sp-api
sudo pm2 logs amazon-sp-api
curl http://127.0.0.1:3120/health
curl http://127.0.0.1:3120/test/marketplace-participations
```
