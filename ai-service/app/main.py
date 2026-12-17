import asyncio
import time
import logging
import hmac
from typing import Dict, Any, List, Optional
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from .config import settings
from .models.schemas import (
    AgentQueryRequest,
    AgentQueryResponse,
    IntentResult,
    RAGSearchResult,
    VoiceQueryRequest,
    VoiceQueryResponse,
    TranscribeRequest,
    TranscribeResponse,
    SynthesizeRequest,
    SynthesizeResponse
)
from .agents.weather_agent import default_weather_agent
from .agents.intent_classifier import default_intent_classifier
from .tools.tool_definitions import LLM_TOOL_DEFINITIONS
from .rag.knowledge_retriever import default_retriever
from .services.voice_service import default_voice_service
from .services.llm_client import LLMProviderError, default_llm_client
from .rag.ingestion import ingest_document

# Setup logging
logging.basicConfig(
    level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("WeatherGPT.AIService")

app = FastAPI(
    title="WeatherGPT AI/LLM Microservice",
    description="Agentic Natural-Language Weather Intelligence, RAG Retrieval, and Multilingual Reasoning for SIH 2026",
    version="1.0.0"
)

# Enable CORS for frontend and gateway communication
allowed_origins = [o.strip() for o in settings.CORS_ORIGIN.split(",") if o.strip()]
if "*" in allowed_origins:
    allowed_origins = ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class RAGQueryRequest(BaseModel):
    query: str
    category: Optional[str] = None
    top_k: Optional[int] = 4

@app.get("/")
async def root():
    return {
        "service": "WeatherGPT AI/LLM Microservice",
        "version": "1.0.0",
        "status": "operational",
        "configured_provider": settings.AI_PROVIDER,
        "voice_engine": "Native STT & Regional TTS Enabled",
        "docs_url": "/docs"
    }

@app.get("/health")
async def health():
    return {
        "status": "healthy",
        "service": "ai-service",
        "provider": settings.AI_PROVIDER,
        "voice_stt_tts": "active",
        "environment": settings.ENVIRONMENT
    }

@app.get("/ready")
async def readiness():
    return {
        "status": "ready",
        "tools_registered": len(LLM_TOOL_DEFINITIONS),
        "seed_documents": len(default_retriever.documents),
        "rag": default_retriever.status()
    }

@app.post("/api/v1/agent/query", response_model=AgentQueryResponse)
async def query_agent(request: AgentQueryRequest):
    """
    Main conversational AI entrypoint called by Backend chatService
    """
    try:
        response = await default_weather_agent.process_query(request)
        return response
    except LLMProviderError as err:
        raise HTTPException(status_code=503, detail=str(err)) from err
    except Exception as err:
        logger.exception("Agent processing failure")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="AI agent failed to process the request"
        )

@app.post("/api/v1/voice/query", response_model=VoiceQueryResponse)
async def query_voice_agent(request: VoiceQueryRequest):
    """
    Full Voice-in, Voice-out conversational entrypoint:
    Transcribes spoken audio -> Runs ReAct Meteorological Reasoning -> Synthesizes Regional Spoken Audio.
    """
    start_time = time.time()
    try:
        lang = request.language or "en"
        fmt = request.audio_format or "wav"

        # 1. Speech-to-Text Transcription
        transcript, confidence = await default_voice_service.transcribe_audio(
            audio_base64=request.audio_base64 or "",
            audio_format=fmt,
            language=lang
        )

        # 2. Run ReAct Agent Reasoning
        agent_req = AgentQueryRequest(
            message=transcript,
            latitude=request.latitude,
            longitude=request.longitude,
            language=lang,
            conversationId=request.conversationId,
            sector=request.sector
        )
        agent_resp = await default_weather_agent.process_query(agent_req)

        answer_text = agent_resp.answer
        weather_card = agent_resp.data.weatherCard if agent_resp.data else None
        loc_name = agent_resp.location
        risk_lvl = agent_resp.risk
        sources = agent_resp.sources

        # 3. Text-to-Speech Audio Synthesis (if requested)
        audio_b64 = None
        audio_mime = "audio/mp3"
        if request.synthesize_audio:
            audio_b64, audio_mime = await default_voice_service.synthesize_speech(
                text=answer_text,
                language=lang,
                speed=request.voice_speed or 1.0
            )

        proc_ms = round((time.time() - start_time) * 1000, 2)

        return VoiceQueryResponse(
            status="success",
            transcript=transcript,
            answer=answer_text,
            location=loc_name,
            risk=risk_lvl,
            sources=sources,
            conversationId=request.conversationId or agent_resp.conversationId,
            weatherCard=weather_card,
            audio_base64=audio_b64,
            audio_format=audio_mime,
            language=lang,
            processing_time_ms=proc_ms
        )

    except Exception as err:
        logger.error(f"Voice Agent processing failure: {err}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Voice Agent failed to process query: {str(err)}"
        )

@app.post("/api/v1/voice/transcribe", response_model=TranscribeResponse)
async def transcribe_audio_endpoint(request: TranscribeRequest):
    """
    Direct Speech-to-Text (STT) transcription endpoint
    """
    try:
        transcript, conf = await default_voice_service.transcribe_audio(
            audio_base64=request.audio_base64,
            audio_format=request.audio_format or "wav",
            language=request.language or "en"
        )
        return TranscribeResponse(
            status="success",
            transcript=transcript,
            confidence=conf,
            language=request.language or "en"
        )
    except Exception as err:
        raise HTTPException(status_code=500, detail=str(err))

@app.post("/api/v1/voice/synthesize", response_model=SynthesizeResponse)
async def synthesize_speech_endpoint(request: SynthesizeRequest):
    """
    Direct Text-to-Speech (TTS) audio generation endpoint
    """
    try:
        audio_b64, audio_mime = await default_voice_service.synthesize_speech(
            text=request.text,
            language=request.language or "en",
            speed=request.speed or 1.0
        )
        return SynthesizeResponse(
            status="success",
            audio_base64=audio_b64,
            audio_format=audio_mime,
            language=request.language or "en"
        )
    except Exception as err:
        raise HTTPException(status_code=500, detail=str(err))

@app.post("/api/v1/agent/intent", response_model=IntentResult)
async def extract_intent(request: AgentQueryRequest):
    """
    Direct NLU intent detection & slot extraction endpoint
    """
    try:
        msg = request.message or request.prompt or ""
        return default_intent_classifier.classify_intent(
            message=msg,
            explicit_lat=request.latitude,
            explicit_lon=request.longitude
        )
    except Exception as err:
        raise HTTPException(status_code=500, detail=str(err))

@app.get("/api/v1/agent/tools")
async def get_available_tools():
    """
    Retrieve registered LLM tool schemas for external agent integration
    """
    return {
        "status": "success",
        "tools": LLM_TOOL_DEFINITIONS
    }

@app.post("/api/v1/rag/search", response_model=List[RAGSearchResult])
async def search_domain_knowledge(request: RAGQueryRequest):
    """
    Query meteorological RAG domain knowledge base
    """
    try:
        results = default_retriever.search(
            query=request.query,
            category=request.category,
            top_k=request.top_k or 2
        )
        return results
    except Exception as err:
        logger.exception("RAG search failed")
        raise HTTPException(status_code=503, detail="Semantic knowledge retrieval is unavailable") from err

def _authorize_document_write(token: Optional[str]) -> None:
    configured_token = settings.DOCUMENT_INGEST_TOKEN
    if not configured_token:
        if settings.ENVIRONMENT.lower() != "development":
            raise HTTPException(status_code=503, detail="Document administration is not configured")
        return
    if not token or not hmac.compare_digest(token, configured_token):
        raise HTTPException(status_code=401, detail="Document administration token is invalid")


@app.post("/api/v1/documents/ingest")
async def ingest_document_endpoint(
    file: UploadFile = File(...),
    category: str = Form("weather_knowledge"),
    source: Optional[str] = Form(None),
    source_url: Optional[str] = Form(None),
    document_id: Optional[str] = Form(None),
    x_document_token: Optional[str] = Header(None),
):
    _authorize_document_write(x_document_token)
    try:
        content = await file.read(15 * 1024 * 1024 + 1)
        result = await asyncio.to_thread(
            ingest_document,
            file.filename or "upload.txt",
            content,
            source=source,
            source_url=source_url,
            category=category,
            document_id=document_id,
        )
        return {"status": "success", **result}
    except ValueError as err:
        raise HTTPException(status_code=400, detail=str(err)) from err
    except Exception as err:
        logger.exception("Document ingestion failed")
        raise HTTPException(status_code=503, detail="Document indexing is unavailable") from err
    finally:
        await file.close()


@app.get("/api/v1/documents")
async def list_documents():
    try:
        documents = await asyncio.to_thread(default_retriever.list_documents)
        return {"documents": documents, "count": len(documents)}
    except Exception as err:
        logger.exception("Document listing failed")
        raise HTTPException(status_code=503, detail="Document index is unavailable") from err


@app.delete("/api/v1/documents/{document_id}")
async def delete_document(document_id: str, x_document_token: Optional[str] = Header(None)):
    _authorize_document_write(x_document_token)
    try:
        deleted_chunks = await asyncio.to_thread(default_retriever.delete_document, document_id)
        return {"status": "success", "document_id": document_id, "deleted_chunks": deleted_chunks}
    except Exception as err:
        logger.exception("Document deletion failed")
        raise HTTPException(status_code=503, detail="Document deletion is unavailable") from err


@app.post("/api/v1/documents/reindex")
async def reindex_documents(x_document_token: Optional[str] = Header(None)):
    _authorize_document_write(x_document_token)
    try:
        result = await asyncio.to_thread(default_retriever.reindex)
        return {"status": "success", **result}
    except Exception as err:
        logger.exception("RAG reindex failed")
        raise HTTPException(status_code=503, detail="Document reindexing is unavailable") from err


@app.get("/api/chat/status")
@app.get("/api/v1/chat/status")
async def chat_status():
    configured = default_llm_client.configured
    return {
        "configured": configured,
        "connected": None,
        "provider": "openrouter",
        "model": settings.OPENROUTER_MODEL,
        "lastModel": default_llm_client.last_model_id,
        "rag": default_retriever.status(),
        "message": "OpenRouter key configured; provider connectivity is checked during a chat request" if configured else "Set OPENROUTER_API_KEY on the AI service",
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "app.main:app",
        host=settings.HOST,
        port=settings.PORT,
        reload=True
    )

