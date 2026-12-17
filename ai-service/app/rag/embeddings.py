"""Locally generated semantic embeddings for the AtmosIQ knowledge base."""

from typing import List, Optional

from ..config import settings


class LocalEmbeddingService:
    def __init__(self) -> None:
        self._model = None

    def _load_model(self):
        if self._model is None:
            try:
                from sentence_transformers import SentenceTransformer
            except ImportError as exc:
                raise RuntimeError("Semantic RAG dependencies are missing; install ai-service requirements") from exc
            self._model = SentenceTransformer(settings.EMBEDDING_MODEL)
        return self._model

    def encode(self, texts: List[str]) -> List[List[float]]:
        if not texts:
            return []
        model = self._load_model()
        vectors = model.encode(texts, normalize_embeddings=True, convert_to_numpy=True, show_progress_bar=False)
        return [[float(value) for value in vector] for vector in vectors]

    @property
    def model_name(self) -> str:
        return settings.EMBEDDING_MODEL


embedding_service = LocalEmbeddingService()
