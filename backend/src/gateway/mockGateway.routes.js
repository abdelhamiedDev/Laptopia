// The SIMULATED payment provider's own API (it plays the "external system"
// from the Use Case diagram). The page /mock-gateway.html calls these.
// A real provider would host this on its own servers.
const { Router } = require('express');
const gateway = require('./paymentGateway');

const router = Router();

router.get('/sessions/:ref', (req, res) => {
  const s = gateway.getSession(req.params.ref);
  if (!s) return res.status(404).json({ error: 'Payment session not found or expired' });
  res.json({ reference: s.reference, orderId: s.orderId, amount: s.amount, status: s.status });
});

// { outcome: 'success' | 'decline' }
router.post('/sessions/:ref/complete', async (req, res) => {
  const s = gateway.getSession(req.params.ref);
  if (!s) return res.status(404).json({ error: 'Payment session not found or expired' });
  if (s.status !== 'PENDING') return res.status(409).json({ error: `This payment is already ${s.status}` });
  await gateway.completeSession(s.reference, req.body?.outcome === 'success');
  res.json({ status: s.status, returnUrl: `/order.html?id=${s.orderId}&placed=1` });
});

module.exports = router;
