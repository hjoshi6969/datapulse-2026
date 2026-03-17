const pool = require('../db/pool');

// GET /api/pipelines
async function getPipelines(req, res) {
  const { status, source_id, search } = req.query;
  const conditions = [];
  const params = [];

  if (status)    { params.push(status);    conditions.push(`p.status = $${params.length}`); }
  if (source_id) { params.push(source_id); conditions.push(`p.source_id = $${params.length}`); }
  if (search)    { params.push(`%${search}%`); conditions.push(`p.name ILIKE $${params.length}`); }

  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';

  try {
    const { rows } = await pool.query(`
      SELECT
        p.*,
        ds.name  AS source_name,
        ds.type  AS source_type,
        -- last run info
        lr.status        AS last_run_status,
        lr.started_at    AS last_run_at,
        lr.duration_ms   AS last_run_duration_ms,
        lr.rows_processed AS last_run_rows,
        -- 7-day stats
        stats.total_runs,
        stats.success_runs,
        ROUND(stats.success_runs * 100.0 / NULLIF(stats.total_runs,0), 1) AS success_rate_7d
      FROM pipelines p
      LEFT JOIN data_sources ds ON ds.id = p.source_id
      LEFT JOIN LATERAL (
        SELECT status, started_at, duration_ms, rows_processed
        FROM pipeline_runs
        WHERE pipeline_id = p.id
        ORDER BY started_at DESC LIMIT 1
      ) lr ON TRUE
      LEFT JOIN LATERAL (
        SELECT
          COUNT(*) AS total_runs,
          COUNT(*) FILTER (WHERE status = 'success') AS success_runs
        FROM pipeline_runs
        WHERE pipeline_id = p.id
          AND started_at >= NOW() - INTERVAL '7 days'
      ) stats ON TRUE
      ${where}
      ORDER BY p.name
    `, params);
    res.json({ data: rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// GET /api/pipelines/:id
async function getPipelineById(req, res) {
  try {
    const { rows } = await pool.query(`
      SELECT p.*, ds.name AS source_name, ds.type AS source_type
      FROM pipelines p
      LEFT JOIN data_sources ds ON ds.id = p.source_id
      WHERE p.id = $1
    `, [req.params.id]);

    if (!rows.length) return res.status(404).json({ error: 'Pipeline not found' });
    res.json({ data: rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// GET /api/pipelines/:id/runs?limit=20&offset=0
async function getPipelineRuns(req, res) {
  const { limit = 20, offset = 0, status } = req.query;
  const conditions = ['pipeline_id = $1'];
  const params = [req.params.id];

  if (status) { params.push(status); conditions.push(`status = $${params.length}`); }

  try {
    const { rows } = await pool.query(`
      SELECT * FROM pipeline_runs
      WHERE ${conditions.join(' AND ')}
      ORDER BY started_at DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `, [...params, limit, offset]);

    const { rows: countRows } = await pool.query(
      `SELECT COUNT(*) FROM pipeline_runs WHERE ${conditions.join(' AND ')}`,
      params
    );

    res.json({ data: rows, total: parseInt(countRows[0].count) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = { getPipelines, getPipelineById, getPipelineRuns };
