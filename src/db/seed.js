const pool = require('./pool');

// ─── helpers ────────────────────────────────────────────────────────────────
const rand    = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const pick    = (arr) => arr[Math.floor(Math.random() * arr.length)];
const ago     = (hours) => new Date(Date.now() - hours * 3_600_000);
const randMs  = (min, max) => rand(min * 1000, max * 1000);

async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // ── 1. Data sources ──────────────────────────────────────────────────────
    const sourceRows = await client.query(`
      INSERT INTO data_sources (name, type, connection, status) VALUES
        ('Production MySQL',    'database', 'mysql://prod-db:3306/app',          'active'),
        ('Salesforce CRM',      'api',      'https://salesforce.com/api/v55',    'active'),
        ('S3 Data Lake',        'file',     's3://datapulse-lake/raw/',           'active'),
        ('Kafka Events Stream', 'stream',   'kafka://events-broker:9092',        'active'),
        ('Legacy Oracle DB',    'database', 'oracle://legacy-db:1521/orcl',      'error'),
        ('Google Analytics',    'api',      'https://analyticsdata.googleapis.com','inactive')
      RETURNING id, name
    `);
    const sources = sourceRows.rows; // [{id, name}]

    // ── 2. Pipelines ─────────────────────────────────────────────────────────
    const pipelineDefs = [
      { name: 'User Events Ingestion',      desc: 'Ingests raw click/view events from Kafka into the data warehouse',         schedule: '*/5 * * * *',  status: 'active',     src: 'Kafka Events Stream' },
      { name: 'CRM Contact Sync',           desc: 'Syncs Salesforce contacts to internal PostgreSQL every hour',               schedule: '0 * * * *',    status: 'active',     src: 'Salesforce CRM' },
      { name: 'Nightly Sales Rollup',       desc: 'Aggregates daily sales transactions from Production MySQL',                 schedule: '0 2 * * *',    status: 'active',     src: 'Production MySQL' },
      { name: 'S3 Log Archiver',            desc: 'Compresses and archives application logs from S3 raw zone to cold storage', schedule: '0 3 * * 0',    status: 'active',     src: 'S3 Data Lake' },
      { name: 'Legacy Order Migration',     desc: 'One-time migration of historical orders from Oracle to PostgreSQL',         schedule: null,           status: 'paused',     src: 'Legacy Oracle DB' },
      { name: 'GA Traffic Enrichment',      desc: 'Enriches session data with Google Analytics dimensions',                   schedule: '0 6 * * *',    status: 'deprecated', src: 'Google Analytics' },
      { name: 'Product Catalog Sync',       desc: 'Keeps product catalog in sync with the primary MySQL source of truth',     schedule: '*/15 * * * *', status: 'active',     src: 'Production MySQL' },
      { name: 'Revenue Forecast Pipeline',  desc: 'Runs ML feature prep and loads forecast inputs into the model store',      schedule: '0 1 * * *',    status: 'active',     src: 'S3 Data Lake' },
    ];

    const pipelineIds = [];
    for (const p of pipelineDefs) {
      const src = sources.find(s => s.name === p.src);
      const res = await client.query(
        `INSERT INTO pipelines (name, description, source_id, schedule, status)
         VALUES ($1,$2,$3,$4,$5) RETURNING id`,
        [p.name, p.desc, src?.id ?? null, p.schedule, p.status]
      );
      pipelineIds.push(res.rows[0].id);
    }

    // ── 3. Pipeline runs (last 30 days, multiple per pipeline) ───────────────
    const runStatusWeights = [
      ...Array(70).fill('success'),
      ...Array(15).fill('warning'),
      ...Array(12).fill('failed'),
      ...Array(3).fill('running'),
    ];

    const allRuns = [];
    for (const pid of pipelineIds) {
      const numRuns = rand(18, 35);
      for (let i = 0; i < numRuns; i++) {
        const status     = pick(runStatusWeights);
        const startedAt  = ago(rand(1, 720));          // within last 30 days
        const durationMs = status === 'running' ? null : randMs(8, 480);
        const finishedAt = durationMs ? new Date(startedAt.getTime() + durationMs) : null;
        const rowsProcessed = status === 'failed' ? rand(0, 5000) : rand(1000, 500000);
        const rowsFailed    = status === 'success' ? 0 : rand(1, Math.floor(rowsProcessed * 0.05));
        const errMsg        = status === 'failed'
          ? pick([
              'Connection timeout after 30s',
              'Constraint violation: duplicate key value',
              'Out of memory: heap allocation failed',
              'Source schema mismatch: column `user_id` not found',
              'SSL certificate expired on source connection',
            ])
          : null;

        const res = await client.query(
          `INSERT INTO pipeline_runs
             (pipeline_id, status, started_at, finished_at, duration_ms,
              rows_processed, rows_failed, error_message, triggered_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
          [pid, status, startedAt, finishedAt, durationMs,
           rowsProcessed, rowsFailed, errMsg, pick(['schedule','manual','api'])]
        );
        allRuns.push({ id: res.rows[0].id, pipeline_id: pid, status });
      }
    }

    // ── 4. Quality checks ────────────────────────────────────────────────────
    const checkTemplates = [
      { name: 'Null check on user_id',          type: 'null_check' },
      { name: 'Email format validation',         type: 'format' },
      { name: 'Revenue range check (0–1M)',      type: 'range' },
      { name: 'Unique order_id constraint',      type: 'uniqueness' },
      { name: 'Foreign key: product_id exists',  type: 'referential' },
      { name: 'Timestamp not in future',         type: 'range' },
      { name: 'Status enum validation',          type: 'format' },
    ];

    for (const run of allRuns.filter(r => r.status !== 'running')) {
      const numChecks = rand(2, 5);
      for (let i = 0; i < numChecks; i++) {
        const tmpl        = pick(checkTemplates);
        const rowsChecked = rand(500, 100000);
        const checkStatus = run.status === 'failed'
          ? pick(['failed', 'failed', 'warning'])
          : pick(['passed', 'passed', 'passed', 'warning']);
        const rowsFailed  = checkStatus === 'passed' ? 0 : rand(1, Math.floor(rowsChecked * 0.08));
        const failureRate = parseFloat(((rowsFailed / rowsChecked) * 100).toFixed(2));

        await client.query(
          `INSERT INTO quality_checks
             (run_id, pipeline_id, check_name, check_type, status,
              rows_checked, rows_failed, failure_rate, details)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [run.id, run.pipeline_id, tmpl.name, tmpl.type, checkStatus,
           rowsChecked, rowsFailed, failureRate,
           checkStatus !== 'passed' ? `${rowsFailed} rows failed ${tmpl.name}` : null]
        );
      }
    }

    // ── 5. Alerts ────────────────────────────────────────────────────────────
    const failedRuns = allRuns.filter(r => r.status === 'failed');
    for (const run of failedRuns) {
      const resolved   = Math.random() > 0.35;
      await client.query(
        `INSERT INTO alerts (pipeline_id, run_id, severity, type, title, message, resolved, resolved_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          run.pipeline_id, run.id,
          pick(['critical', 'warning']),
          'run_failure',
          'Pipeline run failed',
          'One or more steps in this pipeline run terminated with errors.',
          resolved,
          resolved ? ago(rand(1, 24)) : null,
        ]
      );
    }

    // A few SLA breach alerts
    for (let i = 0; i < 5; i++) {
      const pid      = pick(pipelineIds);
      const resolved = Math.random() > 0.5;
      await client.query(
        `INSERT INTO alerts (pipeline_id, severity, type, title, message, resolved, resolved_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [pid, 'warning', 'sla_breach',
         'SLA breach: pipeline exceeded expected duration',
         'Pipeline took longer than the configured SLA threshold.',
         resolved, resolved ? ago(rand(1, 48)) : null]
      );
    }

    await client.query('COMMIT');
    console.log('✅ Seed complete');
    console.log(`   ${sources.length} sources | ${pipelineIds.length} pipelines | ${allRuns.length} runs`);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Seed failed:', err.message);
  } finally {
    client.release();
    await pool.end();
  }
}

seed();
