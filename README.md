# Juice Shop FDE Product Assistant

A local proof-of-concept showing how to embed a grounded AI product and pricing assistant into an existing storefront without letting an LLM invent prices.

Built on top of **OWASP Juice Shop**, this project pairs a **FastAPI** backend and **ChromaDB** vector index with an **Angular** storefront widget. Rather than letting Gemini generate numbers from memory, the API retrieves matching catalog items and returns `price` and `deluxePrice` directly from validated source records.

> **Security note:** OWASP Juice Shop is intentionally vulnerable for security training. Keep this demo local—do not deploy it as a public storefront.

---

## How It Works

Catalog ingestion and user queries are separated into two paths:

1. **Ingestion (`ingest.py`):** Pulls live records from Juice Shop's `GET /api/Products`, validates them with Pydantic, embeds product text with `gemini-embedding-001` (768 dimensions), and stores the full product JSON as metadata in ChromaDB.
2. **Query (`POST /api/assistant`):** Embeds the user's question, runs a similarity search, and discards anything with a cosine distance above `0.65`. If nothing passes that threshold, the API immediately returns a fixed refusal without calling the generation model. Otherwise, `gemini-3.5-flash-lite` drafts a short answer while numeric prices are attached directly from the retrieved catalog metadata.

```mermaid
flowchart LR
  subgraph Ingestion["1. Catalog Ingestion"]
    SHOP["Juice Shop<br/>GET /api/Products"] --> FETCH["ingest.py"]
    FETCH --> EMBED["gemini-embedding-001"]
    EMBED --> STORE[("ChromaDB<br/>Docker volume")]
  end

  subgraph Runtime["2. Query Runtime"]
    CLIENT["Angular Widget / Client"] --> API["FastAPI<br/>POST /api/assistant"]
    API --> SEARCH["ChromaDB Search<br/>(top 5, cosine ≤ 0.65)"]
    STORE --> SEARCH
    SEARCH -->|No match| REFUSE["Fixed scope refusal"]
    SEARCH -->|Match found| GEN["gemini-3.5-flash-lite<br/>(structured draft)"]
    GEN --> GUARD["ID check + attach<br/>catalog price metadata"]
    GUARD --> RES["AssistantResponse"]
    REFUSE --> RES
    RES --> CLIENT
  end
```

---

## Design Trade-Offs & Guardrails

* **Prices come from metadata, not prose:** Asking an LLM to repeat prices in free text is an easy way to ship subtle rounding or hallucination bugs. The prompt instructs Gemini to avoid numeric prices in its prose, and the API attaches `price` and `deluxePrice` straight from the indexed JSON.
* **Strict ID validation:** Gemini outputs a structured `AssistantDraft` containing `product_ids`. Before responding, FastAPI verifies every returned ID exists in the retrieved ChromaDB candidates.
* **Threshold gating (`0.65`):** Off-topic or unsupported questions fail fast at the vector search step instead of burning generation tokens or forcing the model to guess.
* **Decoupled adapter design:** Catalog fetching (`catalog.py`), vector storage (`vector_store.py`), schemas (`schemas.py`), and the Angular widget live in separate modules so the Juice Shop source can be swapped for a real ERP/CRM catalog later.

---

## Project Structure

Only PoC-specific files and modified Juice Shop integration points are listed below:

```text
.
├── .gitignore
├── README.md
├── fde_assistant/
│   ├── __init__.py
│   ├── catalog.py          # Fetches and normalizes Juice Shop products
│   ├── docker-compose.yml  # Local ChromaDB service
│   ├── ingest.py           # CLI script to embed & upsert catalog snapshot
│   ├── main.py             # FastAPI app and routes
│   ├── requirements.txt
│   ├── schemas.py          # Pydantic request/response/draft contracts
│   ├── test_api.py         # Unit tests with mocked external calls
│   └── vector_store.py     # ChromaDB indexing & similarity search
└── frontend/src/
    ├── app/
    │   ├── Services/ai-assistant.service.ts
    │   └── ai-assistant-widget/
    └── environments/
```

---

## Local Setup

### Prerequisites
* Node.js & npm (compatible with Juice Shop's `package.json`)
* Python 3.10+
* Docker & Docker Compose
* A Google Gemini API key

### 1. Install dependencies

**Windows (PowerShell):**
```powershell
git clone [https://github.com/PiyushN-24/Juice-Shop-FDE-Demo.git](https://github.com/PiyushN-24/Juice-Shop-FDE-Demo.git)
cd Juice-Shop-FDE-Demo
npm ci

py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r fde_assistant\requirements.txt
```

**macOS / Linux:**
```bash
git clone [https://github.com/PiyushN-24/Juice-Shop-FDE-Demo.git](https://github.com/PiyushN-24/Juice-Shop-FDE-Demo.git)
cd Juice-Shop-FDE-Demo
npm ci

python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r fde_assistant/requirements.txt
```

### 2. Configure `.env.gemini`

Create `.env.gemini` in the repository root (already listed in `.gitignore`—never commit real keys):

```dotenv
GEMINI_API_KEY=your_gemini_api_key_here
JUICE_SHOP_API_URL=[http://127.0.0.1:3000/api/Products](http://127.0.0.1:3000/api/Products)
CHROMA_HOST=127.0.0.1
CHROMA_PORT=8001
```

### 3. Run the stack

Open four terminals from the repo root:

1. **Start Juice Shop** (`http://localhost:3000`):
   ```powershell
   npm start
   ```
2. **Start ChromaDB** (`127.0.0.1:8001`, persisted in `chroma_data`):
   ```powershell
   docker compose -f fde_assistant\docker-compose.yml up -d
   ```
3. **Index the catalog** (re-run whenever products or prices change):
   ```powershell
   python -B -m fde_assistant.ingest
   ```
4. **Start FastAPI** (`http://127.0.0.1:8000`, OpenAPI docs at `/docs`):
   ```powershell
   python -B -m uvicorn fde_assistant.main:app --host 127.0.0.1 --port 8000 --reload
   ```

> **Note on CORS:** Local CORS allows `localhost` and `127.0.0.1` on ports `3000` and `4200`. Update the allowlist in `main.py` and Angular's `environment.ts` if running on custom ports.

### Running Tests & Cleanup

```powershell
# Run unit tests (mocks Gemini, ChromaDB, and Juice Shop)
python -B -m unittest discover -s fde_assistant -p "test_*.py" -v

# Stop ChromaDB (keeps indexed volume; add -v to wipe data)
docker compose -f fde_assistant\docker-compose.yml down
```

---

## API Reference

Base URL: `http://127.0.0.1:8000` *(Examples use `curl.exe` for Windows PowerShell compatibility).*

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/health` | `GET` | Liveness check (`{"status":"ok"}`). |
| `/api/products` | `GET` | Live proxy to `JUICE_SHOP_API_URL`. |
| `/api/assistant` | `POST` | Embeds `question` (1–2,000 chars), retrieves matches, and returns grounded product data. |

**Status codes:** `200` for valid responses (including out-of-scope refusals where `answerable: false`), `422` for malformed requests, `502` on upstream Gemini errors or invalid structured output, and `503` if ChromaDB, catalog data, or API keys are unavailable.

### Example: Product & Pricing Query

```powershell
curl.exe -sS -X POST [http://127.0.0.1:8000/api/assistant](http://127.0.0.1:8000/api/assistant) `
  -H "Content-Type: application/json" `
  --data-raw '{"question":"What is the price of Apple Juice (1000ml)?"}'
```

```json
{
  "answer": "Verified prices are shown in the accompanying product results.",
  "products": [
    {
      "id": 1,
      "name": "Apple Juice (1000ml)",
      "description": "The all-time classic.",
      "price": "1.99",
      "deluxePrice": "0.99",
      "image": "apple_juice.jpg"
    }
  ],
  "answerable": true
}
```
*(Note: Juice Shop's schema does not store currency codes, so prices serialize as decimal strings without an inferred currency symbol.)*

---

## Next Steps for Production

To take this from a local FDE demo to a client deployment, I would prioritize four upgrades:
* **Webhook-driven catalog sync:** Replace manual `ingest.py` runs with event-driven updates triggered on ERP/catalog price changes.
* **Automated eval suite:** Run CI regression tests measuring retrieval recall, price field accuracy, and refusal rates on out-of-scope or prompt-injection queries.
* **Auth & rate limiting:** Put the API behind gateway authentication, tenant isolation, and per-user token budgets.
* **Telemetry:** Log retrieval cosine distances, latency, and refusal rates with OpenTelemetry to tune the `0.65` threshold against real user queries.