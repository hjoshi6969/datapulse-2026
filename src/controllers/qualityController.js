const pool = require('../db/pool');

// GET /api/quality?pipeline_id=&status=&type=
async function getQualityChecks(req, res) {
  const { pipeline_id, status, check_type, limit = 100, offset = 0 } = req.query;
  const conditions = [];
  const params = [];

  if (pipeline_id) { params.push(pipeline_id); conditions.push(`qc.pipeline_id = $${params.length}`); }
  if (status)      { params.push(status);       conditions.push(`qc.status = $${params.length}`); }
  if (check_type)  { params.push(check_type);   conditions.push(`qc.check_type = $${params.length}`); }

  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';

  try {
    const { rows } = await pool.query(`
      SELECT qc.*, p.name AS pipeline_name
      FROM quality_checks qc
      JOIN pipelines p ON p.id = qc.pipeline_id
      ${where}
      ORDER BY qc.checked_at DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `, [...params, limit, offset]);

    res.json({ data: rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// GET /api/quality/summary
// Aggregate quality metrics across all pipelines
async function getQualitySummary(req, res) {
  try {
    const { rows } = await pool.query(`
      SELECT
        check_type,
        COUNT(*)                                         AS total_checks,
        COUNT(*) FILTER (WHERE status = 'passed')        AS passed,
        COUNT(*) FILTER (WHERE status = 'failed')        AS failed,
        COUNT(*) FILTER (WHERE status = 'warning')       AS warnings,
        ROUND(AVG(failure_rate), 2)                      AS avg_failure_rate,
        SUM(rows_failed)                                 AS total_rows_failed
      FROM quality_checks
      WHERE checked_at >= NOW() - INTERVAL '7 days'
      GROUP BY check_type
      ORDER BY failed DESC
    `);
    res.json({ data: rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = { getQualityChecks, getQualitySummary };
