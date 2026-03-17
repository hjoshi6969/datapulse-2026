const express = require('express');
const router  = express.Router();

const dashboard = require('../controllers/dashboardController');
const pipelines = require('../controllers/pipelinesController');
const runs      = require('../controllers/runsController');
const quality   = require('../controllers/qualityController');
const alerts    = require('../controllers/alertsController');

// Dashboard
router.get('/dashboard/summary',      dashboard.getSummary);
router.get('/dashboard/trends',       dashboard.getTrends);
router.get('/dashboard/source-health',dashboard.getSourceHealth);

// Pipelines
router.get('/pipelines',              pipelines.getPipelines);
router.get('/pipelines/:id',          pipelines.getPipelineById);
router.get('/pipelines/:id/runs',     pipelines.getPipelineRuns);

// Runs
router.get('/runs',                   runs.getRuns);
router.get('/runs/:id',               runs.getRunById);

// Quality
router.get('/quality',                quality.getQualityChecks);
router.get('/quality/summary',        quality.getQualitySummary);

// Alerts
router.get('/alerts',                 alerts.getAlerts);
router.patch('/alerts/:id/resolve',   alerts.resolveAlert);
router.patch('/alerts/resolve-all',   alerts.resolveAll);

module.exports = router;
