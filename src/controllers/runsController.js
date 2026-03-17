const pool = require('../db/pool');

// GET /api/runs?status=&pipeline_id=&limit=&offset=
async function getRuns(req, res) {
  const { status, pipeline_id, limit = 50, offset = 0 } = req.query;
  const conditions = [];
  const params = [];

  if (status)      { params.push(status);      conditions.push(`pr.status = $${params.length}`); }
  if (pipeline_id) { params.push(pipeline_id); conditions.push(`pr.pipeline_id = $${params.length}`); }

  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';

  try {
    const { rows } = await pool.query(`
      SELECT
        pr.*,
        p.name AS pipeline_name,
        ds.name AS source_name
      FROM pipeline_runs pr
      JOIN pipelines p ON p.id = pr.pipeline_id
      LEFT JOIN data_sources ds ON ds.id = p.source_id
      ${where}
      ORDER BY pr.started_at DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `, [...params, limit, offset]);

    const { rows: countRows } = await pool.query(
      `SELECT COUNT(*) FROM pipeline_runs pr ${where}`, params
    );

    res.json({ data: rows, total: parseInt(countRows[0].count) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// GET /api/runs/:id
async function getRunById(req, res) {
  try {
    const { rows } = await pool.query(`
      SELECT pr.*, p.name AS pipeline_name, ds.name AS source_name
      FROM pipeline_runs pr
      JOIN pipelines p ON p.id = pr.pipeline_id
      LEFT JOIN data_sources ds ON ds.id = p.source_id
      WHERE pr.id = $1
    `, [req.params.id]);

    if (!rows.length) return res.status(404).json({ error: 'Run not found' });

    // Also attach quality checks for this run
    const { rows: checks } = await pool.query(
      `SELECT * FROM quality_checks WHERE run_id = $1 ORDER BY checked_at`,
      [req.params.id]
    );

    res.json({ data: { ...rows[0], quality_checks: checks } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = { getRuns, getRunById };
