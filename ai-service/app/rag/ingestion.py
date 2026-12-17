"""Document extraction, chunking, deduplication, and incremental semantic indexing."""

import csv
import hashlib
import io
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from .embeddings import embedding_service
from .vector_store import vector_store

SUPPORTED_EXTENSIONS = {".pdf", ".txt", ".md", ".docx", ".csv", ".json"}
CHUNK_CHARS = 1000
CHUNK_OVERLAP = 160


def _normalize(text: str) -> str:
    text = text.replace("\x00", " ").replace("\r\n", "\n")
    text = re.sub(r"[\t\f\v ]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _extract_file(filename: str, content: bytes) -> List[Dict[str, Any]]:
    extension = Path(filename).suffix.lower()
    if extension not in SUPPORTED_EXTENSIONS:
        raise ValueError(f"Unsupported document type: {extension or 'unknown'}")
    if not content or len(content) > 15 * 1024 * 1024:
        raise ValueError("Document must be non-empty and no larger than 15 MB")

    if extension in {".txt", ".md"}:
        return [{"text": content.decode("utf-8-sig"), "page_number": None}]
    if extension == ".pdf":
        try:
            from pypdf import PdfReader
        except ImportError as exc:
            raise RuntimeError("PDF ingestion requires pypdf") from exc
        pages = PdfReader(io.BytesIO(content)).pages
        return [{"text": page.extract_text() or "", "page_number": index + 1} for index, page in enumerate(pages)]
    if extension == ".docx":
        try:
            from docx import Document
        except ImportError as exc:
            raise RuntimeError("DOCX ingestion requires python-docx") from exc
        document = Document(io.BytesIO(content))
        paragraphs = [paragraph.text for paragraph in document.paragraphs if paragraph.text.strip()]
        tables = ["\n".join(" | ".join(cell.text for cell in row.cells) for row in table.rows) for table in document.tables]
        return [{"text": "\n\n".join(paragraphs + tables), "page_number": None}]
    if extension == ".csv":
        decoded = content.decode("utf-8-sig")
        rows = list(csv.DictReader(io.StringIO(decoded)))
        return [{"text": "\n".join("; ".join(f"{key}: {value}" for key, value in row.items() if value) for row in rows), "page_number": None}]
    parsed = json.loads(content.decode("utf-8-sig"))
    return [{"text": json.dumps(parsed, ensure_ascii=False, indent=2), "page_number": None}]


def _chunks(text: str) -> List[str]:
    normalized = _normalize(text)
    if not normalized:
        return []
    paragraphs = normalized.split("\n\n")
    chunks: List[str] = []
    current = ""
    for paragraph in paragraphs:
        while len(paragraph) > CHUNK_CHARS:
            piece, paragraph = paragraph[:CHUNK_CHARS], paragraph[CHUNK_CHARS - CHUNK_OVERLAP:]
            if current:
                chunks.append(current)
                current = ""
            chunks.append(piece.strip())
        candidate = f"{current}\n\n{paragraph}".strip() if current else paragraph
        if len(candidate) > CHUNK_CHARS and current:
            chunks.append(current)
            overlap = current[-CHUNK_OVERLAP:]
            current = f"{overlap}\n\n{paragraph}".strip()
        else:
            current = candidate
    if current:
        chunks.append(current)
    return [chunk for chunk in chunks if chunk]


def _metadata_value(value: Any) -> Any:
    if isinstance(value, (str, int, float, bool)):
        return value
    if value is None:
        return ""
    return str(value)


def ingest_document(
    filename: str,
    content: bytes,
    *,
    source: Optional[str] = None,
    source_url: Optional[str] = None,
    category: str = "weather_knowledge",
    document_id: Optional[str] = None,
    document_type: Optional[str] = None,
) -> Dict[str, Any]:
    filename = Path(filename).name
    pages = _extract_file(filename, content)
    joined_text = "\n\n".join(page["text"] for page in pages)
    normalized = _normalize(joined_text)
    if not normalized:
        raise ValueError("No extractable text was found in the document")

    content_hash = hashlib.sha256(normalized.encode("utf-8")).hexdigest()
    source_name = source or filename
    document_id = document_id or hashlib.sha256(f"{source_name}:{filename}".encode("utf-8")).hexdigest()[:24]
    title_match = re.search(r"^\s*#\s+(.+)$", normalized, re.MULTILINE)
    title = title_match.group(1).strip() if title_match else Path(filename).stem.replace("_", " ").replace("-", " ").title()
    existing = {item.get("document_id"): item for item in vector_store.list_documents()}
    if existing.get(document_id, {}).get("content_hash") == content_hash:
        return {"document_id": document_id, "filename": filename, "chunks_added": 0, "unchanged": True, "content_hash": content_hash}

    vector_store.delete_document(document_id)
    now = datetime.now(timezone.utc).isoformat()
    texts: List[str] = []
    metadatas: List[Dict[str, Any]] = []
    ids: List[str] = []
    for page in pages:
        page_text = _normalize(page["text"])
        for chunk_index, chunk in enumerate(_chunks(page_text)):
            chunk_id = hashlib.sha256(f"{document_id}:{page.get('page_number')}:{chunk_index}:{chunk}".encode("utf-8")).hexdigest()
            metadata = {
                "document_id": document_id,
                "filename": filename,
                "source": source_name,
                "source_url": source_url or "",
                "document_type": document_type or Path(filename).suffix.lstrip(".").lower(),
                "title": title,
                "category": category,
                "created_at": existing.get(document_id, {}).get("created_at") or now,
                "updated_at": now,
                "page_number": page.get("page_number") or 0,
                "chunk_index": chunk_index,
                "content_hash": content_hash,
            }
            ids.append(chunk_id)
            texts.append(chunk)
            metadatas.append({key: _metadata_value(value) for key, value in metadata.items()})

    if not texts:
        raise ValueError("No text chunks were created from the document")
    embeddings = embedding_service.encode(texts)
    vector_store.upsert(ids, texts, embeddings, metadatas)
    return {"document_id": document_id, "filename": filename, "chunks_added": len(texts), "unchanged": False, "content_hash": content_hash}


def ingest_builtin_documents(documents: List[Dict[str, Any]]) -> Dict[str, int]:
    added = 0
    unchanged = 0
    for document in documents:
        content = str(document.get("content", "")).encode("utf-8")
        result = ingest_document(
            filename=document.get("filename") or f"{document.get('id', 'knowledge')}.md",
            content=content,
            source=document.get("source"),
            source_url=document.get("source_url"),
            category=document.get("category", "weather_knowledge"),
            document_id=str(document.get("id") or ""),
            document_type="markdown",
        )
        added += result["chunks_added"]
        unchanged += int(result["unchanged"])
    return {"chunks_added": added, "documents_unchanged": unchanged}
