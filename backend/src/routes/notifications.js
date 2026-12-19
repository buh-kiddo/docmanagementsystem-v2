const express = require('express');
const { get, all, run } = require('../db');
const { authenticate } = require('../middleware/auth');
const { asyncHandler } = require('../lib/http');
const { toIso } = require('../lib/values');

const router = express.Router();
router.use(authenticate);

router.get('/', asyncHandler(async (req, res) => {
  const rows = await all(
    'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 50',
    [req.user.id]
  );
  const { unread } = await get('SELECT COUNT(*) AS unread FROM notifications WHERE user_id = ? AND read_at IS NULL', [req.user.id]);
  res.json({
    unread,
    items: rows.map((n) => ({
      id: n.id,
      type: n.type,
      message: n.message,
      documentId: n.document_id,
      taskId: n.task_id,
      read: Boolean(n.read_at),
      createdAt: toIso(n.created_at)
    }))
  });
}));

router.post('/read-all', asyncHandler(async (req, res) => {
  await run('UPDATE notifications SET read_at = CURRENT_TIMESTAMP WHERE user_id = ? AND read_at IS NULL', [req.user.id]);
  res.json({ unread: 0 });
}));

router.post('/:id/read', asyncHandler(async (req, res) => {
  await run('UPDATE notifications SET read_at = COALESCE(read_at, CURRENT_TIMESTAMP) WHERE id = ? AND user_id = ?',
    [req.params.id, req.user.id]);
  res.json({ ok: true });
}));

module.exports = router;
