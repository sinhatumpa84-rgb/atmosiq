"""Persistent ChromaDB adapter; document text is embedded locally before storage."""

from typing import Any, Dict, List, Optional

from ..config import settings


class ChromaVectorStore:
    def __init__(self) -> None:
        self._collection = None

    @property
    def collection(self):
        if self._collection is None:
            if settings.VECTOR_DB_TYPE.lower() != "chroma":
                raise RuntimeError(f"Unsupported VECTOR_DB_TYPE: {settings.VECTOR_DB_TYPE}")
            try:
                import chromadb
            except ImportError as exc:
                raise RuntimeError("ChromaDB is not installed; install ai-service requirements") from exc
            client = chromadb.PersistentClient(path=settings.VECTOR_DB_PATH)
            self._collection = client.get_or_create_collection(
                name="atmosiq_weather_knowledge",
                metadata={"hnsw:space": "cosine"},
            )
        return self._collection

    def upsert(self, ids: List[str], texts: List[str], embeddings: List[List[float]], metadata: List[Dict[str, Any]]) -> None:
        if ids:
            self.collection.upsert(ids=ids, documents=texts, embeddings=embeddings, metadatas=metadata)

    def query(self, embedding: List[float], top_k: int, category: Optional[str] = None) -> Dict[str, Any]:
        kwargs: Dict[str, Any] = {
            "query_embeddings": [embedding],
            "n_results": max(1, top_k),
            "include": ["documents", "metadatas", "distances"],
        }
        if category:
            kwargs["where"] = {"category": category}
        return self.collection.query(**kwargs)

    def delete_document(self, document_id: str) -> int:
        found = self.collection.get(where={"document_id": document_id}, include=[])
        ids = found.get("ids", [])
        if ids:
            self.collection.delete(ids=ids)
        return len(ids)

    def list_documents(self) -> List[Dict[str, Any]]:
        result = self.collection.get(include=["metadatas"])
        unique: Dict[str, Dict[str, Any]] = {}
        for metadata in result.get("metadatas", []):
            if not metadata:
                continue
            document_id = metadata.get("document_id")
            if document_id and document_id not in unique:
                unique[document_id] = {
                    key: metadata.get(key)
                    for key in ("document_id", "filename", "source", "document_type", "title", "category", "created_at", "updated_at", "source_url", "content_hash")
                }
        return list(unique.values())

    def count(self) -> int:
        return self.collection.count()


vector_store = ChromaVectorStore()
