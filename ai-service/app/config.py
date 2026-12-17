import os
from pydantic import BaseModel, Field
from dotenv import load_dotenv

load_dotenv()

class Settings(BaseModel):
    PORT: int = Field(default_factory=lambda: int(os.getenv("PORT", "8000")))
    HOST: str = Field(default_factory=lambda: os.getenv("HOST", "0.0.0.0"))
    ENVIRONMENT: str = Field(default_factory=lambda: os.getenv("ENVIRONMENT", "development"))
    LOG_LEVEL: str = Field(default_factory=lambda: os.getenv("LOG_LEVEL", "INFO"))

    AI_PROVIDER: str = "openrouter"
    OPENROUTER_API_KEY: str = Field(default_factory=lambda: os.getenv("OPENROUTER_API_KEY", ""))
    OPENROUTER_BASE_URL: str = Field(default_factory=lambda: os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1").rstrip("/"))
    OPENROUTER_MODEL: str = Field(default_factory=lambda: os.getenv("OPENROUTER_MODEL", "openrouter/free"))
    OPENROUTER_FREE_FALLBACK_MODELS: str = Field(default_factory=lambda: os.getenv("OPENROUTER_FREE_FALLBACK_MODELS", ""))
    OPENROUTER_HTTP_REFERER: str = Field(default_factory=lambda: os.getenv("OPENROUTER_HTTP_REFERER", ""))
    OPENROUTER_APP_TITLE: str = Field(default_factory=lambda: os.getenv("OPENROUTER_APP_TITLE", "AtmosIQ"))
    OPENROUTER_TIMEOUT: float = Field(default_factory=lambda: float(os.getenv("OPENROUTER_TIMEOUT", "60")))
    OPENROUTER_MAX_RETRIES: int = Field(default_factory=lambda: int(os.getenv("OPENROUTER_MAX_RETRIES", "1")))

    # Optional speech transcription credential; this is not used for LLM inference.
    OPENAI_STT_API_KEY: str = Field(default_factory=lambda: os.getenv("OPENAI_STT_API_KEY", ""))

    # Parameters
    AI_TEMPERATURE: float = Field(default_factory=lambda: float(os.getenv("AI_TEMPERATURE", "0.2")))
    AI_MAX_TOKENS: int = Field(default_factory=lambda: int(os.getenv("AI_MAX_TOKENS", "1024")))
    CHAT_MAX_HISTORY: int = Field(default_factory=lambda: int(os.getenv("CHAT_MAX_HISTORY", "20")))
    CHAT_TIMEOUT: int = Field(default_factory=lambda: int(os.getenv("CHAT_TIMEOUT", "60")))

    # Local semantic RAG index
    VECTOR_DB_TYPE: str = Field(default_factory=lambda: os.getenv("VECTOR_DB_TYPE", "chroma"))
    VECTOR_DB_PATH: str = Field(default_factory=lambda: os.getenv("VECTOR_DB_PATH", "./data/vector_store"))
    EMBEDDING_MODEL: str = Field(default_factory=lambda: os.getenv("EMBEDDING_MODEL", "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"))
    RAG_TOP_K: int = Field(default_factory=lambda: int(os.getenv("RAG_TOP_K", "4")))
    RAG_RELEVANCE_THRESHOLD: float = Field(default_factory=lambda: float(os.getenv("RAG_RELEVANCE_THRESHOLD", "0.28")))
    DOCUMENT_INGEST_TOKEN: str = Field(default_factory=lambda: os.getenv("DOCUMENT_INGEST_TOKEN", ""))

    # Gateways & CORS
    BACKEND_API_URL: str = Field(default_factory=lambda: os.getenv("BACKEND_API_URL", "http://localhost:5000/api/v1"))
    OPEN_METEO_BASE_URL: str = Field(default_factory=lambda: os.getenv("WEATHER_API_BASE_URL", "https://api.open-meteo.com/v1"))
    GEOCODING_API_URL: str = Field(default_factory=lambda: os.getenv("GEOCODING_API_URL", "https://geocoding-api.open-meteo.com/v1/search"))
    AIR_QUALITY_API_URL: str = Field(default_factory=lambda: os.getenv("AIR_QUALITY_API_URL", "https://air-quality-api.open-meteo.com/v1/air-quality"))
    HISTORICAL_API_URL: str = Field(default_factory=lambda: os.getenv("HISTORICAL_API_URL", "https://archive-api.open-meteo.com/v1/archive"))
    CORS_ORIGIN: str = Field(default_factory=lambda: os.getenv("CORS_ORIGIN", "http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173,http://localhost:80"))

settings = Settings()
