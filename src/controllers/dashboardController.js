const pool = require('../db/pool');

// GET /api/dashboard/summary
// Top-level KPI cards
async function getSummary(req, res) {
  try {
    const { rows } = await pool.query(`
      WITH recent AS (
        SELECT * FROM pipeline_runs
        WHERE started_at >= NOW() - INTERVAL '24 hours'
      )
      SELECT
        (SELECT COUNT(*) FROM pipelines WHERE status = 'active')                AS active_pipelines,
        (SELECT COUNT(*) FROM recent)                                            AS runs_24h,
        (SELECT COUNT(*) FROM recent WHERE status = 'failed')                   AS failed_24h,
        (SELECT COUNT(*) FROM recent WHERE status = 'success')                  AS success_24h,
        (SELECT COUNT(*) FROM recent WHERE status = 'warning')                  AS warning_24h,
        (SELECT COUNT(*) FROM recent WHERE status = 'running')                  AS running_now,
        (SELECT ROUND(AVG(duration_ms)::numeric / 1000, 1)
           FROM recent WHERE status = 'success' AND duration_ms IS NOT NULL)    AS avg_duration_s,
        (SELECT COUNT(*) FROM alerts WHERE resolved = FALSE)                    AS open_alerts,
        (SELECT SUM(rows_processed) FROM recent WHERE status = 'success')       AS rows_processed_24h,
        (SELECT ROUND(
           (COUNT(*) FILTER (WHERE status = 'success') * 100.0) / NULLIF(COUNT(*),0), 1
         ) FROM recent WHERE status != 'running')                               AS success_rate
    `);
    res.json({ data: rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// GET /api/dashboard/trends?days=14
// Daily run counts by status for sparkline / bar chart
async function getTrends(req, res) {
  const days = Math.min(parseInt(req.query.days) || 14, 90);
  try {
    const { rows } = await pool.query(`
      SELECT
        DATE(started_at AT TIME ZONE 'UTC') AS date,
        COUNT(*)                             AS total,
        COUNT(*) FILTER (WHERE status = 'success') AS success,
        COUNT(*) FILTER (WHERE status = 'failed')  AS failed,
        COUNT(*) FILTER (WHERE status = 'warning') AS warning,
        ROUND(AVG(duration_ms)::numeric / 1000, 1) AS avg_duration_s,
        SUM(rows_processed)                         AS rows_processed
      FROM pipeline_runs
      WHERE started_at >= NOW() - ($1 || ' days')::INTERVAL
      GROUP BY DATE(started_at AT TIME ZONE 'UTC')
      ORDER BY date ASC
    `, [days]);
    res.json({ data: rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// GET /api/dashboard/source-health
// Per-source success rates
async function getSourceHealth(req, res) {
  try {
    const { rows } = await pool.query(`
      SELECT
        ds.id,
        ds.name,
        ds.type,
        ds.status AS source_status,
        COUNT(pr.id)                                          AS total_runs,
        COUNT(pr.id) FILTER (WHERE pr.status = 'success')    AS successful,
        COUNT(pr.id) FILTER (WHERE pr.status = 'failed')     AS failed,
        ROUND(
          COUNT(pr.id) FILTER (WHERE pr.status = 'success') * 100.0
          / NULLIF(COUNT(pr.id) FILTER (WHERE pr.status != 'running'), 0), 1
        )                                                     AS success_rate,
        MAX(pr.started_at)                                    AS last_run_at
      FROM data_sources ds
      LEFT JOIN pipelines p   ON p.source_id = ds.id
      LEFT JOIN pipeline_runs pr ON pr.pipeline_id = p.id
        AND pr.started_at >= NOW() - INTERVAL '7 days'
      GROUP BY ds.id
      ORDER BY ds.name
    `);
    res.json({ data: rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = { getSummary, getTrends, getSourceHealth };
