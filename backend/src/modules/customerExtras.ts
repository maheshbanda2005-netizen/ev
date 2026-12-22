import { Router } from 'express';
import { z } from 'zod';
import { all, get, run } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { notFound } from '../utils/errors.js';
import { newId, nowIso, recordAudit } from '../utils/helpers.js';

const router = Router();

// ================================================================ SAVED CENTERS
router.get('/customer/saved-centers', requireAuth, requireRole('customer'), (req, res) => {
  const centers = all(
    `SELECT sc.*, o.name AS org_name, saved.created_at AS saved_at
     FROM saved_centers saved
     JOIN service_centers sc ON sc.id = saved.center_id
     JOIN organizations o ON o.id = sc.organization_id
     WHERE saved.customer_id = ? AND o.status = 'APPROVED'
     ORDER BY saved.created_at DESC`,
    req.user!.id,
  );
  res.json({ centers });
});

router.post('/customer/saved-centers', requireAuth, requireRole('customer'), (req, res) => {
  const body = z.object({ center_id: z.string().min(1) }).parse(req.body);
  const center = get<{ id: string }>(
    `SELECT sc.id FROM service_centers sc JOIN organizations o ON o.id = sc.organization_id WHERE sc.id = ? AND o.status = 'APPROVED'`,
    body.center_id,
  );
  if (!center) throw notFound('Service center not found');
  run(
    `INSERT OR IGNORE INTO saved_centers (id, customer_id, center_id, created_at) VALUES (?, ?, ?, ?)`,
    newId(),
    req.user!.id,
    body.center_id,
    nowIso(),
  );
  res.status(201).json({ saved: true, center_id: body.center_id });
});

router.delete('/customer/saved-centers/:centerId', requireAuth, requireRole('customer'), (req, res) => {
  run('DELETE FROM saved_centers WHERE customer_id = ? AND center_id = ?', req.user!.id, String(req.params.centerId));
  res.json({ saved: false, center_id: String(req.params.centerId) });
});

// ================================================================ SAVED ADDRESSES
const addressSchema = z.object({
  label: z.string().trim().min(1, 'Add a label such as Home or Office').max(60),
  address: z.string().trim().min(5, 'Enter a street address').max(300),
  city: z.string().trim().max(80).optional().nullable(),
  state: z.string().trim().max(80).optional().nullable(),
  pincode: z.string().trim().max(12).optional().nullable(),
  is_default: z.coerce.boolean().optional(),
});

router.get('/customer/saved-addresses', requireAuth, requireRole('customer'), (req, res) => {
  const addresses = all(
    'SELECT * FROM saved_addresses WHERE customer_id = ? ORDER BY is_default DESC, created_at DESC',
    req.user!.id,
  );
  res.json({ addresses });
});

router.post('/customer/saved-addresses', requireAuth, requireRole('customer'), (req, res) => {
  const body = addressSchema.parse(req.body);
  const id = newId();
  if (body.is_default) {
    run('UPDATE saved_addresses SET is_default = 0 WHERE customer_id = ?', req.user!.id);
  }
  run(
    `INSERT INTO saved_addresses (id, customer_id, label, address, city, state, pincode, is_default, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    req.user!.id,
    body.label,
    body.address,
    body.city || null,
    body.state || null,
    body.pincode || null,
    body.is_default ? 1 : 0,
    nowIso(),
  );
  res.status(201).json(get('SELECT * FROM saved_addresses WHERE id = ?', id));
});

router.delete('/customer/saved-addresses/:id', requireAuth, requireRole('customer'), (req, res) => {
  const existing = get<{ id: string }>('SELECT id FROM saved_addresses WHERE id = ? AND customer_id = ?', String(req.params.id), req.user!.id);
  if (!existing) throw notFound('Address not found');
  run('DELETE FROM saved_addresses WHERE id = ?', existing.id);
  res.json({ success: true });
});

// ================================================================ CURATED AI SAFETY & CARE ASSISTANT
const HAZARD_PATTERNS = /\b(smoke|fire|burn|burning|flame|swell|swollen|bulg|hiss|pop|sparks|overheat|hot|65\s*c|thermal runaway|smell|fumes)\b/i;

const ASSISTANT_KB: Array<{ match: RegExp; title: string; answer: string; links: Array<{ label: string; to: string }> }> = [
  {
    match: /\b(soh|state of health|degrad|battery health|health score|imbalance|cell)\b/i,
    title: 'Understanding Battery State of Health (SOH) & Cell Balance',
    answer:
      'SOH compares your battery’s current capacity against when it was new. Above 85% is generally healthy; 70–84% suggests scheduling a preventive check; below 70% or a cell voltage spread above 100 mV warrants workshop inspection. Simulated readings are clearly tagged SIMULATED and are decision support, not a certified safety inspection.',
    links: [
      { label: 'My EVs & batteries', to: '/customer/vehicles' },
      { label: 'How AI works', to: '/how-it-works' },
    ],
  },
  {
    match: /\b(book|reschedul|service|appointment|pickup|roadside|walk-?in|quote|quotation)\b/i,
    title: 'Booking, Quotations & Rescheduling',
    answer:
      'You can book at a service center, home service, pickup & drop, roadside assistance, or walk-in. While a request is Pending or Confirmed, you can reschedule the date/time slot directly from the booking page. Once a technician completes diagnosis, you review and approve any repair quotation before repair begins.',
    links: [
      { label: 'Book a service', to: '/customer/book' },
      { label: 'My bookings', to: '/customer/bookings' },
    ],
  },
  {
    match: /\b(charg|ccs2|type\s*2|chademo|kwh|session|station|connector)\b/i,
    title: 'Charging Discovery & Simulated Sessions',
    answer:
      'Filter approved stations by city, connector type (CCS2, Type 2, CHAdeMO, GB/T), and minimum kW power. In this demonstration build, charging sessions are simulated using charger power, duration, and battery headroom (capped around 90% SOC) and billed at the charger’s per-kWh tariff plus illustrative 18% tax.',
    links: [
      { label: 'Find charging', to: '/customer/charging' },
      { label: 'Charging history', to: '/customer/charging-history' },
    ],
  },
  {
    match: /\b(warrant|invoice|pay|receipt|refund|bill|gst)\b/i,
    title: 'Invoices, Simulated Payments & Warranties',
    answer:
      'Service and charging invoices include an illustrative 18% tax and are paid through the simulated gateway (UPI, Card, Net Banking, Wallet) — no real money moves. Paid transactions generate a downloadable PDF receipt. Battery warranties are visible inside each vehicle’s detail page.',
    links: [
      { label: 'Invoices & payments', to: '/customer/payments' },
      { label: 'My EVs & warranties', to: '/customer/vehicles' },
    ],
  },
];

router.post('/assistant/ask', requireAuth, (req, res) => {
  const body = z.object({ question: z.string().trim().min(2).max(800) }).parse(req.body);
  const q = body.question;
  const isHazard = HAZARD_PATTERNS.test(q);

  let answer = '';
  let title = 'EV Care & Charge Assistant';
  let links: Array<{ label: string; to: string }> = [
    { label: 'Find service centers', to: '/service-centers' },
    { label: 'Safety guide', to: '/safety' },
  ];

  if (isHazard) {
    title = 'Urgent Battery Safety Guidance';
    answer =
      'If an EV battery pack is overheating, swollen, smoking, hissing, or emitting a chemical/burning smell: (1) Stop charging immediately and disconnect if safe. (2) Do NOT drive the vehicle or open the pack. (3) Move people away to a ventilated area away from buildings. (4) Call emergency services (112 in India) if there is smoke, fire, or visible swelling. Once safe, arrange towing to a qualified high-voltage service center.';
    links = [
      { label: 'Full safety guide', to: '/safety' },
      { label: 'Book roadside / inspection', to: '/customer/book' },
    ];
  } else {
    const matched = ASSISTANT_KB.find((item) => item.match.test(q));
    if (matched) {
      title = matched.title;
      answer = matched.answer;
      links = matched.links;
    } else {
      answer =
        'I can help explain battery SOH & cell balance, booking or rescheduling a service, repair quotations, simulated charging sessions, invoices, and battery safety precautions. Ask about any of those topics or jump straight to your workspace tools below.';
    }
  }

  // Add non-sensitive personal summary if customer asks about their own EVs/bookings
  let contextNote: string | null = null;
  if (req.user!.role === 'customer' && /\b(my|ev|vehicle|car|booking|status|battery)\b/i.test(q)) {
    const vCount = get<{ n: number }>('SELECT COUNT(*) AS n FROM vehicles WHERE owner_id = ?', req.user!.id)?.n ?? 0;
    const activeBooking = get<{ reference: string; status: string }>(
      `SELECT reference, status FROM service_requests WHERE customer_id = ? AND status NOT IN ('COMPLETED','CANCELLED','REJECTED') ORDER BY created_at DESC LIMIT 1`,
      req.user!.id,
    );
    contextNote = `On your account: ${vCount} registered EV(s)${activeBooking ? ` · active booking ${activeBooking.reference} (${activeBooking.status.replace(/_/g, ' ')})` : ' · no active service booking'}.`;
  }

  recordAudit(req, 'ASSISTANT_QUERY', 'assistant', null, { hazard: isHazard });
  res.json({
    title,
    answer,
    context_note: contextNote,
    safety_alert: isHazard,
    links,
    disclaimer: 'Demo rule-based assistant for guidance only — not a certified battery safety diagnosis.',
  });
});

export default router;
