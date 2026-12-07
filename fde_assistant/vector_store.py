import os
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

import chromadb
import httpx
from dotenv import load_dotenv
from google import genai
from google.genai import errors, types
from pydantic import ValidationError

from .schemas import Product


load_dotenv(Path(__file__).resolve().parents[1] / ".env.gemini")

COLLECTION_NAME = "juice_shop_products"
EMBEDDING_MODEL = "gemini-embedding-001"
EMBEDDING_DIMENSIONS = 768
RETRIEVAL_LIMIT = 5
MAX_COSINE_DISTANCE = 0.65


class GeminiConfigurationError(RuntimeError):
    pass


class GeminiServiceError(RuntimeError):
    pass


class VectorStoreError(RuntimeError):
    pass


@dataclass(frozen=True)
class ProductMatch:
    product: Product
    document: str
    distance: float


def gemini_client() -> genai.Client:
    api_key = os.getenv("GEMINI_API_KEY") or os.getenv("API_KEY")
    if not api_key:
        raise GeminiConfigurationError(
            "Set GEMINI_API_KEY or API_KEY in the root .env.gemini file."
        )
    return genai.Client(api_key=api_key)


def _embed_texts(
    texts: list[str],
    task_type: Literal["RETRIEVAL_DOCUMENT", "RETRIEVAL_QUERY"],
) -> list[list[float]]:
    try:
        client = gemini_client()
        result = client.models.embed_content(
            model=EMBEDDING_MODEL,
            contents=texts,
            config=types.EmbedContentConfig(
                task_type=task_type,
                output_dimensionality=EMBEDDING_DIMENSIONS,
            ),
        )
    except errors.APIError as error:
        raise GeminiServiceError("Gemini could not create product embeddings.") from error

    if (
        not result.embeddings
        or len(result.embeddings) != len(texts)
        or any(
            embedding.values is None
            or len(embedding.values) != EMBEDDING_DIMENSIONS
            for embedding in result.embeddings
        )
    ):
        raise GeminiServiceError("Gemini returned incomplete product embeddings.")

    return [list(embedding.values) for embedding in result.embeddings]


def _collection():
    host = os.getenv("CHROMA_HOST", "127.0.0.1")
    try:
        port = int(os.getenv("CHROMA_PORT", "8001"))
    except ValueError as error:
        raise VectorStoreError("CHROMA_PORT must be a valid port number.") from error

    try:
        client = chromadb.HttpClient(host=host, port=port)
        return client.get_or_create_collection(
            name=COLLECTION_NAME,
            metadata={"hnsw:space": "cosine"},
        )
    except (ValueError, chromadb.errors.ChromaError, httpx.HTTPError) as error:
        raise VectorStoreError(
            "Could not connect to ChromaDB. Start its Docker container and retry."
        ) from error


def product_document(product: Product) -> str:
    return (
        f"Product ID: {product.id}\n"
        f"Product: {product.name}\n"
        f"Description: {product.description}\n"
        f"Standard price: {product.price}\n"
        f"Deluxe price: {product.deluxe_price}"
    )


def index_products(products: list[Product]) -> int:
    if not products:
        raise ValueError("Refusing to replace the product index with an empty catalog.")

    collection = _collection()
    documents = [product_document(product) for product in products]
    embeddings = _embed_texts(documents, "RETRIEVAL_DOCUMENT")
    ids = [str(product.id) for product in products]
    collection.upsert(
        ids=ids,
        documents=documents,
        embeddings=embeddings,
        metadatas=[
            {"product_json": product.model_dump_json(by_alias=True)}
            for product in products
        ],
    )

    existing_ids = collection.get()["ids"]
    stale_ids = [product_id for product_id in existing_ids if product_id not in ids]
    if stale_ids:
        collection.delete(ids=stale_ids)

    return len(products)


def search_products(question: str) -> list[ProductMatch]:
    collection = _collection()
    count = collection.count()
    if count == 0:
        return []

    query_embedding = _embed_texts(
        [question],
        "RETRIEVAL_QUERY",
    )[0]

    results = collection.query(
        query_embeddings=[query_embedding],
        n_results=min(RETRIEVAL_LIMIT, count),
        include=["documents", "metadatas", "distances"],
    )
    documents = results["documents"][0]
    metadatas = results["metadatas"][0]
    distances = results["distances"][0]

    matches = []
    for document, metadata, distance in zip(documents, metadatas, distances):
        if document is None or metadata is None or distance is None:
            raise VectorStoreError("ChromaDB returned incomplete product data.")
        if distance > MAX_COSINE_DISTANCE:
            continue
        try:
            product = Product.model_validate_json(metadata["product_json"])
        except (KeyError, ValidationError) as error:
            raise VectorStoreError("ChromaDB returned invalid product metadata.") from error
        matches.append(ProductMatch(product, document, distance))

    return matches
