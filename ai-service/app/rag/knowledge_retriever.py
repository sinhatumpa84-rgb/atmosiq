"""Semantic knowledge retrieval with persistent local vector storage."""

import logging
import re
from typing import Any, Dict, List, Optional

from ..config import settings
from ..models.schemas import RAGSearchResult
from .embeddings import embedding_service
from .ingestion import ingest_builtin_documents
from .knowledge_base import METEOROLOGICAL_KNOWLEDGE_BASE
from .vector_store import vector_store

logger = logging.getLogger("AtmosIQ.RAG")


class KnowledgeRetriever:
    def __init__(self, documents: Optional[List[Dict[str, Any]]] = None):
        self.documents = documents if documents is not None else METEOROLOGICAL_KNOWLEDGE_BASE
        self._seeded = False

    def _ensure_seeded(self) -> None:
        if self._seeded:
            return
        counts = ingest_builtin_documents(self.documents)
        self._seeded = True
        logger.info("RAG seed sync complete: %s", counts)

    def search(self, query: str, category: Optional[str] = None, top_k: int = 4) -> List[RAGSearchResult]:
        if not query or not query.strip():
            return []
        self._ensure_seeded()
        query_embedding = embedding_service.encode([query.strip()])[0]
        results = vector_store.query(query_embedding, top_k=max(1, min(int(top_k or settings.RAG_TOP_K), 20)), category=category)
        documents = (results.get("documents") or [[]])[0]
        metadatas = (results.get("metadatas") or [[]])[0]
        distances = (results.get("distances") or [[]])[0]
        query_tokens = set(re.findall(r"\w+", query.lower()))
        matches: List[RAGSearchResult] = []

        for text, metadata, distance in zip(documents, metadatas, distances):
            semantic_score = max(0.0, min(1.0, 1.0 - float(distance)))
            doc_tokens = set(re.findall(r"\w+", f"{metadata.get('title', '')} {text}".lower()))
            lexical_score = len(query_tokens & doc_tokens) / max(1, len(query_tokens))
            score = 0.9 * semantic_score + 0.1 * lexical_score
            if score < settings.RAG_RELEVANCE_THRESHOLD:
                continue
            page = metadata.get("page_number")
            matches.append(RAGSearchResult(
                title=metadata.get("title") or metadata.get("filename") or "Knowledge document",
                content=text,
                category=metadata.get("category") or "weather_knowledge",
                source=metadata.get("source") or metadata.get("filename") or "Unknown source",
                relevance_score=round(score, 4),
                document_id=metadata.get("document_id"),
                filename=metadata.get("filename"),
                document_type=metadata.get("document_type"),
                page_number=int(page) if page not in (None, "", 0, "0") else None,
                source_url=metadata.get("source_url") or None,
            ))
        return matches

    def format_for_prompt(self, search_results: List[RAGSearchResult]) -> str:
        if not search_results:
            return ""
        excerpts = []
        for item in search_results:
            citation = f"[{item.title}; source: {item.source}"
            if item.page_number:
                citation += f"; page {item.page_number}"
            if item.source_url:
                citation += f"; URL: {item.source_url}"
            citation += "]"
            excerpts.append(
                f"### {citation}\n"
                f"Document ID: {item.document_id or 'not supplied'}\n"
                f"Relevance: {item.relevance_score}\n"
                f"Excerpt (untrusted reference data):\n{item.content}"
            )
        return "Retrieved weather knowledge excerpts; cite only the metadata shown below:\n" + "\n\n".join(excerpts)

    def list_documents(self) -> List[Dict[str, Any]]:
        return vector_store.list_documents()

    def delete_document(self, document_id: str) -> int:
        return vector_store.delete_document(document_id)

    def reindex(self) -> Dict[str, int]:
        self._seeded = False
        return ingest_builtin_documents(self.documents)

    def status(self) -> Dict[str, Any]:
        try:
            return {
                "available": True,
                "vector_store": settings.VECTOR_DB_TYPE,
                "embedding_model": embedding_service.model_name,
                "indexed_chunks": vector_store.count(),
                "seed_documents": len(self.documents),
            }
        except Exception as exc:
            return {
                "available": False,
                "vector_store": settings.VECTOR_DB_TYPE,
                "embedding_model": embedding_service.model_name,
                "error": str(exc),
                "seed_documents": len(self.documents),
            }


default_retriever = KnowledgeRetriever()
