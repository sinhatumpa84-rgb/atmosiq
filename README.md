# AtmosIQ

**Intelligent Weather & Forecast Analytics**

AtmosIQ transforms the existing SIH 2026 WeatherGPT platform into a professional weather analysis dashboard for citizens, planners, and emergency teams. The platform combines live weather providers, 7-day forecasts, GIS alerts, conversational AI, and an evaluated machine-learning pipeline.

> Preserve existing SIH 2026 context: Problem Statement ID **26068**, Ministry of Earth Sciences / India Meteorological Department.

## Main Features

- Live current weather, humidity, wind, pressure, visibility, and sunrise/sunset data
- 24-hour and 7-day forecasts with rainfall and temperature trends
- Geographic alert maps, GeoJSON layers, and nearby-warning checks
- Grounded weather chat with provider fallback behavior
- IMD-oriented hazard assessment and risk explanations
- Saved locations, authentication, and conversation history
- React dashboard, Express API gateway, FastAPI AI/ML services, and PostgreSQL via Prisma

## Technology

- Frontend: React 18, Vite, Redux Toolkit, Tailwind CSS, Leaflet, Recharts
- API gateway: Node.js, Express, Prisma, JWT
- AI and ML: Python, FastAPI, XGBoost, LightGBM, ONNX tooling
- Weather sources: Open-Meteo, OpenWeather, and existing IMD integrations

## Local Setup

### Frontend

```bash
npm install --prefix frontend
npm --prefix frontend run dev
```

### Backend

```bash
npm install --prefix backend
npx --prefix backend prisma generate
npm --prefix backend run dev
```

### AI service

```bash
python -m pip install -r ai-service/requirements.txt
python -m uvicorn app.main:app --app-dir ai-service --host 0.0.0.0 --port 8000 --reload
```

## Environment

Configure service-specific environment variables for:

- `DATABASE_URL` for PostgreSQL
- Weather provider API keys where required
- AI provider credentials if an external LLM is enabled
- JWT secrets and allowed frontend origins

Never commit credentials or production secrets.

## Verification

```bash
npm --prefix frontend run build
npm --prefix backend test
npm run test:ai
```

The current standalone backend suite uses in-memory fallbacks when PostgreSQL or the AI service is unavailable.

## Deployment

The repository includes Docker Compose files and Azure-oriented container assets. Use Azure Static Web Apps or Azure Container Apps for the frontend, Azure Container Apps/App Service for the API services, Azure Database for PostgreSQL, Azure Container Registry, and Key Vault for secrets.

Before production deployment, configure database migrations, provider keys, CORS, health checks, logging, and CI/CD secrets.
