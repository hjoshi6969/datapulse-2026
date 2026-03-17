# DataPulse — Backend

Node.js + Express + PostgreSQL REST API for monitoring ETL pipeline health and data quality.

## Setup

```bash
cd backend
npm install
cp .env.example .env   # fill in your DB credentials
```

Create the database:
```bash
psql -U postgres -c "CREATE DATABASE datapulse;"
```

Run migrations then seed:
```bash
npm run migrate
npm run seed
```

Start the server:
```bash
npm run dev     # development (nodemon)
npm start       # production
```

---

## API Reference

### Dashboard

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/dashboard/summary` | KPI cards — active pipelines, run counts, success rate, open alerts |
| GET | `/api/dashboard/trends?days=14` | Daily run counts & durations for trend charts |
| GET | `/api/dashboard/source-health` | Per-source success rates |

### Pipelines

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/pipelines` | List all pipelines (filter: `status`, `source_id`, `search`) |
| GET | `/api/pipelines/:id` | Single pipeline detail |
| GET | `/api/pipelines/:id/runs` | Paginated runs for a pipeline |

### Runs

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/runs` | All runs, paginated (filter: `status`, `pipeline_id`) |
| GET | `/api/runs/:id` | Single run with quality checks attached |

### Quality Checks

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/quality` | All quality checks (filter: `pipeline_id`, `status`, `check_type`) |
| GET | `/api/quality/summary` | Aggregated quality metrics by check type |

### Alerts

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/alerts` | All alerts (filter: `resolved`, `severity`, `pipeline_id`) |
| PATCH | `/api/alerts/:id/resolve` | Resolve a single alert |
| PATCH | `/api/alerts/resolve-all` | Resolve all open alerts |

---

## Project Structure

```
backend/
├── src/
│   ├── index.js                  # Express app entry point
│   ├── routes/
│   │   └── index.js              # All route definitions
│   ├── controllers/
│   │   ├── dashboardController.js
│   │   ├── pipelinesController.js
│   │   ├── runsController.js
│   │   ├── qualityController.js
│   │   └── alertsController.js
│   ├── middleware/
│   │   └── errorHandler.js
│   └── db/
│       ├── pool.js               # PostgreSQL connection pool
│       ├── schema.sql            # Table definitions & indexes
│       ├── migrate.js            # Migration runner
│       └── seed.js               # Realistic seed data
├── .env.example
└── package.json
```
