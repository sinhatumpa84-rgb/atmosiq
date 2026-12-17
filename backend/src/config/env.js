const dotenv = require('dotenv');
const { z } = require('zod');

const path = require('path');
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

const envSchema = z.object({
  HOST: z.string().default('0.0.0.0'),
  PORT: z.string().default('5000').transform(val => parseInt(val, 10)),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  API_PREFIX: z.string().default('/api/v1'),
  DATABASE_URL: z.string().optional(),
  JWT_SECRET: z.string().default('local-development-only-change-before-production'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  WEATHER_PROVIDER: z.enum(['open-meteo', 'openweather', 'imd']).default('open-meteo'),
  OPENWEATHER_API_KEY: z.string().optional(),
  AI_SERVICE_URL: z.string().default('http://localhost:8000'),
  AI_REQUEST_TIMEOUT_MS: z.string().default('120000').transform(val => parseInt(val, 10)),
  GIS_SERVICE_URL: z.string().default('http://localhost:8001'),
  CORS_ORIGIN: z.string().default('http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173,http://localhost:80').refine(val => val !== '*', 'CORS_ORIGIN must be a comma-separated origin allowlist in production')
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Environment configuration validation error:', parsed.error.format());
  process.exit(1);
}

module.exports = parsed.data;
