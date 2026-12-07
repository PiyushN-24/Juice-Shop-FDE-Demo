# Juice Shop FDE Product Assistant

**A client-facing proof of concept for grounded product and pricing support**

## 1. Executive Summary

Product specifications and prices are often spread across storefronts,
spreadsheets, and internal systems, leaving sales and support teams to search
manually. This proof of concept (PoC) adds an API-first AI assistant to OWASP
Juice Shop that retrieves product context from the live catalog and answers
product questions through a FastAPI service.

The assistant indexes Juice Shop product records in ChromaDB, uses Google
Gemini embeddings to retrieve relevant records, and uses Gemini to produce a
concise, scoped answer. Product and pricing fields in the API response come
from the indexed catalog records, not generated prose. The included Angular
widget demonstrates how an existing storefront can call the API.

> **PoC scope:** This implementation uses the Juice Shop product API as its
> source of truth. It is a local integration demonstration, not a production
> commerce assistant. OWASP Juice Shop is intentionally insecure; do not expose
> this application or its infrastructure as a production storefront.

## 2. Architecture & Request Flow

The catalog is fetched and indexed as a separate ingestion step. At request
time, the assistant embeds the question, retrieves relevant product records,
and only then asks Gemini to draft a response. The API validates the generated
draft and returns product data from the retrieved records.

```mermaid
flowchart LR
  subgraph Ingestion["Catalog ingestion (run after catalog changes)"]
    SHOP["Juice Shop<br/>GET /api/Products"] --> FETCH["ingest.py<br/>fetch and validate"]
    FETCH --> DOC["Product documents<br/>name, description, prices"]
    FETCH --> META["Validated product metadata<br/>product_json"]
    DOC --> EMBED["Gemini embeddings<br/>gemini-embedding-001"]
    EMBED --> STORE[("ChromaDB<br/>persistent Docker volume")]
    META --> STORE
  end

  subgraph Runtime["Assistant request"]
    CLIENT["Storefront widget or API client"] --> API["FastAPI<br/>POST /api/assistant"]
    API --> VALIDATE["Pydantic<br/>AssistantRequest"]
    VALIDATE --> QEMBED["Embed question<br/>RETRIEVAL_QUERY"]
    QEMBED --> GEMINIEMBED["Google Gemini API<br/>gemini-embedding-001"]
    GEMINIEMBED --> SEARCH["ChromaDB similarity search"]
    STORE --> SEARCH
    SEARCH --> FILTER["Top 5 candidates<br/>cosine distance ≤ 0.65"]
    FILTER -->|No relevant products| REFUSE["Fixed product-scope refusal"]
    FILTER -->|Relevant products| GENERATE["Draft grounded answer"]
    GENERATE --> GEMINIGEN["Google Gemini API<br/>gemini-3.5-flash-lite"]
    GEMINIGEN --> DRAFT["Pydantic<br/>AssistantDraft"]
    DRAFT --> GUARD["Validate product IDs<br/>against retrieved records"]
    GUARD --> RESPONSE["AssistantResponse<br/>answer + catalog products"]
    REFUSE --> RESPONSE
    RESPONSE --> CLIENT
  end
```

### Request and pricing controls

- The ingestion command reads Juice Shop's `GET /api/Products` response,
  validates each product, and stores both an embedding document and the
  validated product JSON as ChromaDB metadata.
- Embeddings use `gemini-embedding-001` with 768 dimensions. Retrieval returns
  at most five records and discards results whose cosine distance is greater
  than `0.65`.
- The answer model receives the question and retrieved product context. Its
  structured draft is validated, and any product ID it returns must belong to
  the retrieved set.
- The model is instructed not to provide numeric prices in its prose. The
  response's `price` and `deluxePrice` fields are copied from the indexed
  product metadata. They are a catalog snapshot: rerun ingestion after source
  prices or product details change.
- A query with no relevant records receives a fixed refusal without an answer
  generation call. This reduces unsupported answers; it is not a guarantee
  against every model error.

## 3. Key FDE Design Decisions

### Ground prices in source data

Pricing is returned in typed product fields from the indexed Juice Shop
records, rather than copied from generated text. The answer model is instructed
to leave numeric prices to those fields, and the API rejects product IDs that
were not retrieved. The index must be refreshed when the source catalog
changes.

### Make the integration contract explicit

Pydantic validates incoming questions, catalog records, the model's internal
draft, and the public response. This keeps the API contract inspectable in
FastAPI's OpenAPI documentation and gives downstream clients stable field
types.

### Keep the PoC modular

Catalog access, indexing and retrieval, request/response schemas, API routes,
and the Angular client are separated. A deployment can replace the catalog
adapter or add enterprise integrations without coupling them to the widget.

### Keep model scope narrow

The model is given retrieved product context rather than asked to answer from
general knowledge. Low-relevance queries are refused, and the internal
structured draft distinguishes out-of-scope questions from questions the
catalog cannot answer.

## 4. Project Structure

PoC-specific files and integration points are shown below; the rest of the
existing Juice Shop application source is omitted.

```text
.
├── .gitignore
├── README.md
├── package.json
├── package-lock.json
├── fde_assistant/
│   ├── README.md
│   ├── __init__.py
│   ├── catalog.py
│   ├── docker-compose.yml
│   ├── ingest.py
│   ├── main.py
│   ├── requirements.txt
│   ├── schemas.py
│   ├── test_api.py
│   └── vector_store.py
└── frontend/src/
    ├── app/
    │   ├── Services/
    │   │   ├── ai-assistant.service.spec.ts
    │   │   └── ai-assistant.service.ts
    │   ├── ai-assistant-widget/
    │   │   ├── ai-assistant-widget.component.html
    │   │   ├── ai-assistant-widget.component.scss
    │   │   ├── ai-assistant-widget.component.spec.ts
    │   │   └── ai-assistant-widget.component.ts
    │   ├── app.component.html
    │   └── app.component.ts
    └── environments/
        ├── environment.dev.ts
        ├── environment.prod.ts
        └── environment.ts
```

The root `.env.gemini` file is created locally and excluded by `.gitignore`;
it is not part of the tracked project tree.

## 5. Quickstart & Local Setup

### Prerequisites

- Git
- Node.js and npm versions supported by the Juice Shop `package.json`
- Python and pip
- Docker Engine with Docker Compose
- A Google Gemini API key with access to the configured embedding and
  generation models

### Clone and install

```powershell
git clone https://github.com/PiyushN-24/Juice-Shop-FDE-Demo.git
cd Juice-Shop-FDE-Demo
npm ci

py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r fde_assistant\requirements.txt
```

On macOS or Linux, create and activate the virtual environment with:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r fde_assistant/requirements.txt
```

### Configure Gemini and local services

Create `.env.gemini` in the repository root. `GEMINI_API_KEY` is preferred;
`API_KEY` is also accepted for existing local configurations.

```dotenv
GEMINI_API_KEY=replace_with_your_Gemini_API_key
JUICE_SHOP_API_URL=http://127.0.0.1:3000/api/Products
CHROMA_HOST=127.0.0.1
CHROMA_PORT=8001
```

Keep the real API key out of source control, screenshots, logs, and client-side
configuration. The root `.gitignore` already excludes `.env.gemini`. The
assistant loads it on the server; the Angular widget never receives the key.

Start the services in separate terminals, from the repository root:

**Terminal 1 — Juice Shop**

```powershell
npm start
```

The storefront and product API are served at `http://localhost:3000`.

**Terminal 2 — ChromaDB**

```powershell
docker compose -f fde_assistant\docker-compose.yml up -d
```

ChromaDB is bound to `127.0.0.1:8001`; its data is stored in the persistent
Docker volume `chroma_data`.

**Terminal 3 — Index the current catalog**

Run this after Juice Shop and ChromaDB are available, and again whenever the
source catalog changes:

```powershell
python -B -m fde_assistant.ingest
```

The command fetches the configured Juice Shop product endpoint, validates the
records, generates embeddings, and upserts the current products into ChromaDB.
It also removes stale product IDs from the collection.

**Terminal 4 — FastAPI**

```powershell
python -B -m uvicorn fde_assistant.main:app --host 127.0.0.1 --port 8000 --reload
```

The API is available at `http://127.0.0.1:8000`. Interactive OpenAPI docs are
at <http://127.0.0.1:8000/docs>. The included storefront widget is available
from Juice Shop and calls the assistant at `http://localhost:8000`.

The local CORS allowlist includes `localhost` and `127.0.0.1` on ports `3000`
and `4200`. The Angular environment files currently point to
`http://localhost:8000`; update the frontend API URL and the backend CORS
allowlist for any other deployment origin.

### Run the tests

The assistant tests mock external Gemini, ChromaDB, and Juice Shop calls:

```powershell
python -B -m unittest discover -s fde_assistant -p "test_*.py" -v
```

### Stop ChromaDB

```powershell
docker compose -f fde_assistant\docker-compose.yml down
```

This keeps the `chroma_data` volume. Use `down -v` only when intentionally
removing the persisted index.

## 6. API Usage & Examples

Base URL: `http://127.0.0.1:8000`. `curl.exe` is shown so the commands work in
Windows PowerShell without invoking its `curl` alias.

### `GET /health`

Checks that the FastAPI process responds. It does not check Gemini, ChromaDB,
or the Juice Shop dependency.

```powershell
curl.exe -sS http://127.0.0.1:8000/health
```

```json
{"status":"ok"}
```

### `GET /api/products`

Fetches the current catalog from `JUICE_SHOP_API_URL` rather than reading the
ChromaDB snapshot.

```powershell
curl.exe -sS http://127.0.0.1:8000/api/products
```

Example item from the returned product array:

```json
{
  "id": 1,
  "name": "Apple Juice (1000ml)",
  "description": "The all-time classic.",
  "price": "1.99",
  "deluxePrice": "0.99",
  "image": "apple_juice.jpg"
}
```

### `POST /api/assistant` — product inquiry

`AssistantRequest.question` is a trimmed string with a maximum length of 2,000
characters.

```powershell
curl.exe -sS -X POST http://127.0.0.1:8000/api/assistant -H "Content-Type: application/json" --data-raw '{"question":"Tell me about Apple Juice (1000ml)."}'
```

Example response:

```json
{
  "answer": "Apple Juice (1000ml) is described as \"The all-time classic.\"",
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

### `POST /api/assistant` — pricing inquiry

Numeric prices are returned in the `products` fields, not generated in the
answer text. Juice Shop's product schema does not specify a currency, so the
assistant does not infer or append one.

```powershell
curl.exe -sS -X POST http://127.0.0.1:8000/api/assistant -H "Content-Type: application/json" --data-raw '{"question":"What is the price of Apple Juice (1000ml)?"}'
```

Example response:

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

The answer text is model-generated and can vary; product fields and prices in
the examples reflect the catalog record. Decimal prices serialize as JSON
strings. `deluxePrice` is the JSON alias for the Pydantic `deluxe_price` field.

### Pydantic contracts

| Model | Fields and validation | Used for |
| --- | --- | --- |
| `Product` | `id: int`, `name: str`, `description: str`, `price: Decimal`, `deluxe_price: Decimal` (JSON alias `deluxePrice`), `image: str`. Both prices must be non-negative and have no more than two decimal places. | Validating source records and returning product data. |
| `AssistantRequest` | `question: str`, whitespace stripped, length 1–2,000. | Validating `POST /api/assistant`. |
| `AssistantDraft` | `answer: str`, `product_ids: list[int]`, `answerable: bool`, `in_scope: bool`. | Validating Gemini's internal structured output; not returned directly. |
| `AssistantResponse` | `answer: str`, `products: list[Product]`, `answerable: bool`. | Validating the public assistant response. |

### Endpoints and errors

| Endpoint | Behavior |
| --- | --- |
| `GET /health` | Returns `{"status":"ok"}` when the API process is responsive. |
| `GET /api/products` | Returns the current Juice Shop catalog. |
| `POST /api/assistant` | Retrieves relevant indexed products and returns a grounded response. |

Invalid request bodies return `422`. Missing Gemini configuration, unavailable
ChromaDB, or unavailable catalog data return `503`. Gemini service errors or
invalid model output return `502`. A question with no relevant product matches
returns `200` with the fixed product-scope refusal, an empty `products` array,
and `answerable: false`.

## 7. Production Readiness Roadmap

- **Connect authoritative enterprise systems:** Replace the demo Juice Shop
  source with approved product catalog, pricing, CRM, or ERP APIs, with clear
  ownership and field-level provenance.
- **Guarantee freshness:** Add scheduled or event-driven incremental indexing,
  versioned catalog snapshots, and explicit handling for price changes,
  deleted products, and stale records.
- **Harden deployment and access:** Add authentication and authorization,
  tenant isolation where applicable, managed secrets, TLS, private networking,
  deployment-specific frontend configuration, and a production CORS allowlist.
- **Protect service capacity and spend:** Add rate limits, request-size limits,
  quotas, timeouts, retry policies, and Gemini usage budgets.
- **Add observability:** Instrument structured logs, metrics, traces, request
  correlation IDs, retrieval scores, latency, and upstream dependency failures.
  Avoid logging secrets or unnecessary customer data.
- **Build automated quality gates:** Evaluate product retrieval, exact price
  field consistency, unsupported-question refusal, out-of-scope prompts, and
  prompt-injection resistance. Run these checks in CI against reviewed test
  catalogs and model-version changes.
- **Operationalize the service:** Package and deploy the API and ChromaDB with
  health/readiness checks, backups, retention policies, dependency pinning,
  capacity planning, and a documented rollback process.

Until these controls and an approved production data source are in place, use
this implementation only as a local or controlled PoC.
