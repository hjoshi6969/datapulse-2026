const pool = require('../db/pool');

// GET /api/alerts?resolved=false&severity=&pipeline_id=
async function getAlerts(req, res) {
  const { resolved, severity, pipeline_id, limit = 50, offset = 0 } = req.query;
  const conditions = [];
  const params = [];

  if (resolved !== undefined) {
    params.push(resolved === 'true');
    conditions.push(`a.resolved = $${params.length}`);
  }
  if (severity)    { params.push(severity);    conditions.push(`a.severity = $${params.length}`); }
  if (pipeline_id) { params.push(pipeline_id); conditions.push(`a.pipeline_id = $${params.length}`); }

  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';

  try {
    const { rows } = await pool.query(`
      SELECT a.*, p.name AS pipeline_name
      FROM alerts a
      LEFT JOIN pipelines p ON p.id = a.pipeline_id
      ${where}
      ORDER BY a.created_at DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `, [...params, limit, offset]);

    const { rows: countRows } = await pool.query(
      `SELECT COUNT(*) FROM alerts a ${where}`, params
    );

    res.json({ data: rows, total: parseInt(countRows[0].count) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// PATCH /api/alerts/:id/resolve
async function resolveAlert(req, res) {
  try {
    const { rows } = await pool.query(`
      UPDATE alerts
      SET resolved = TRUE, resolved_at = NOW()
      WHERE id = $1
      RETURNING *
    `, [req.params.id]);

    if (!rows.length) return res.status(404).json({ error: 'Alert not found' });
    res.json({ data: rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// PATCH /api/alerts/resolve-all
async function resolveAll(req, res) {
  try {
    const { rowCount } = await pool.query(`
      UPDATE alerts SET resolved = TRUE, resolved_at = NOW()
      WHERE resolved = FALSE
    `);
    res.json({ message: `${rowCount} alerts resolved` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = { getAlerts, resolveAlert, resolveAll };
