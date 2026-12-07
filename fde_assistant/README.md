# FDE Product Assistant with RAG

This FastAPI proof of concept answers Juice Shop product questions using
retrieved product records from the running app. It embeds the catalog with
Gemini's `gemini-embedding-001` model, stores the vectors in a persistent
ChromaDB Docker container, and uses Gemini to answer from the retrieved records.
Prices in API responses come from the indexed Juice Shop records, not generated
text.

## Run locally

From the repository root, create a virtual environment and install dependencies:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r fde_assistant\requirements.txt
```

Create or update the root `.env.gemini` file (ignored by Git):

```dotenv
GEMINI_API_KEY=your_gemini_api_key
JUICE_SHOP_API_URL=http://127.0.0.1:3000/api/Products
CHROMA_HOST=127.0.0.1
CHROMA_PORT=8001
```

Start Juice Shop in another terminal. Then start ChromaDB:

```powershell
docker compose -f fde_assistant\docker-compose.yml up -d
```

Fetch the current product list from Juice Shop and index it:

```powershell
python -m fde_assistant.ingest
```

Start the assistant API:

```powershell
python -m uvicorn fde_assistant.main:app --reload
```

Interactive API documentation is available at <http://127.0.0.1:8000/docs>.
ChromaDB is bound to localhost port 8001 and persists its data in a Docker
volume.

Open the Juice Shop storefront at <http://localhost:3000> and use the floating
product-assistant button in the lower-right corner. The frontend calls the
assistant at `http://localhost:8000`; the FastAPI app allows the local Juice
Shop origins on ports 3000 and 4200. For existing `.env.gemini` files, the
assistant also accepts `API_KEY` as the Gemini key variable.

## Endpoints

- `GET /health` checks that the assistant API is running.
- `GET /api/products` returns the current products from Juice Shop.
- `POST /api/assistant` accepts `{"question": "What is the deluxe price of product 1?"}`.
  The assistant retrieves matching ChromaDB records and returns only products
  from that retrieved context. Questions with no relevant product matches are
  refused; unrelated questions are not sent to Gemini for answer generation.

The API returns both `price` and `deluxePrice` from the source app. Juice Shop's
product records do not specify a currency, so the assistant does not add one.
The retrieval similarity cutoff is `MAX_COSINE_DISTANCE` in
`fde_assistant/vector_store.py`; tune it against your catalog and expected
questions if needed.

## Test locally

The offline tests mock Juice Shop, Gemini, and ChromaDB calls:

```powershell
python -B -m unittest discover -s fde_assistant -p "test_*.py" -v
```

Stop ChromaDB when finished:

```powershell
docker compose -f fde_assistant\docker-compose.yml down
```

Use `down -v` only if you intend to delete the persisted vector data.
