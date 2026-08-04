/**
 * Public booking endpoints — the ONLY server paths reachable with nothing but a
 * booking ID, which is the capability embedded in proposal / waiver / dashboard
 * links (`?bookingId=…`).
 *
 * These exist so that `public.bookings` can stop granting the `anon` role direct
 * access. Until the lockdown migration
 * (supabase/migrations/20260708000001_lockdown_bookings_anon_access.sql.staged)
 * is applied, anyone holding the anon key from the client bundle can `select('*')`
 * the whole customer database. Every customer-facing read must come through here
 * first so that migration can land.
 *
 * Three rules every handler in this module follows:
 *   1. The caller is an anonymous browser — validate input shape hard.
 *   2. Read with an explicit COLUMN ALLOWLIST, never `select('*')`. A new
 *      staff-only column must not become customer-visible by default.
 *   3. Trim nested objects too. The allowlist only controls top-level columns;
 *      staff-only keys live inside `waivers[]`, `transactions[]`, `timeline[]`
 *      and `addons` as well.
 */
import { supabaseAdmin } from '../lib/supabase-admin.js';
import { sendServerConfirmationEmail } from '../lib/send-confirmation-email.js';

/**
 * Top-level columns a customer may see. Everything absent here is staff-only:
 * priceSelection, pricePerPerson, hasCustomBirthdayPrice (margin/discount
 * signals), source (lead attribution), declineFeedback (lost-deal record),
 * specialNotes + corporateNotes (staff free-text), activityLog (staff audit
 * trail), isHistorical, createdAt / inquiryReceivedDate (internal pipeline
 * timestamps) and updatedAt.
 *
 * Verified 2026-08-02: none of the excluded columns is referenced by
 * ClientProposalLandingView, MobileClientProposalView, ClientWaiverView,
 * ClientDashboardView or ClientPortalView. specialNotes / corporateNotes ARE
 * read by PrintableProposal + services/invoice.ts, both truthiness-guarded, so
 * dropping them removes staff notes from the CUSTOMER pdf/invoice and renders
 * nothing in their place. That is intended — staff-side output is unaffected.
 */
export const PUBLIC_BOOKING_COLUMNS = [
  'id',
  'customer',
  'celebrantName', 'celebrantAge', 'celebrantGender',
  'companyName', 'companyAddress', 'trnNumber', 'corporatePackage',
  'venueBookingName', 'venueBookingType', 'bookedHours', 'pricePerHour',
  'date', 'time', 'eventType', 'groupSize', 'experience',
  'totalPrice', 'status',
  'declineReason', 'declinedDate', 'confirmedDate',
  'deposit', 'paymentMethod', 'paymentDate', 'remainingPayment',
  'transactions', 'timeline', 'proposalData', 'waivers',
  'addons', 'pendingAddons',
];

/** Staff-only keys nested inside the allowlisted JSON columns. */
export const WAIVER_INTERNAL_KEYS = ['isDeleted', 'attended'];
export const TRANSACTION_INTERNAL_KEYS = ['note', 'stripePaymentIntentId', 'stripeSessionId'];
export const TIMELINE_INTERNAL_KEYS = ['resourceId'];
/** Internal unit pricing that staff use to compute add-on cost. */
export const ADDON_INTERNAL_KEYS = ['extraRacePrice'];

/**
 * How stale an event may be and still be fetchable with only its booking ID.
 *
 * This is the main defence against ID enumeration. Booking IDs are NOT uniformly
 * strong: measured against production on 2026-08-02, 391 rows have sequential
 * ids (`nov24-01`, `sep25-50`) and 487 are <= 6 characters — 878 weak ids in
 * total, against the 268M space (16^7) of the sha256-derived ones. Refusing
 * events more than 30 days past cuts the publicly reachable set from 1,966 rows
 * to 221, and the weak-id subset from 878 to 18, because every sequential id
 * belongs to a 2024–2025 event. Nobody opens a proposal link for a past event.
 */
export const PUBLIC_BOOKING_MAX_AGE_DAYS = 30;

/**
 * The same guard, relaxed, for READS only.
 *
 * 30 days everywhere was blocking real customers: only ~152 of 1,972 rows were
 * publicly reachable, and the rest returned a 404 indistinguishable from an
 * attack probe. Customers legitimately re-open a link months later — corporate
 * finance chasing a receipt is the common case — and had no route back in
 * short of phoning staff.
 *
 * Reads get this longer window; writes keep the strict one, because a stale
 * link being *readable* is a different risk from it being *writable*.
 */
export const PUBLIC_BOOKING_READ_MAX_AGE_DAYS = 400;

/** Booking ids are staff- and webhook-generated; keep the shape check broad but bounded. */
export function isValidBookingId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{4,40}$/.test(id);
}

/**
 * Ids an attacker can walk rather than guess.
 *
 * The original guard used age as a PROXY for id strength — its own note says
 * the 30-day cut works "because every sequential id belongs to a 2024-2025
 * event". That coupling is why the window could not simply be widened: doing
 * it by date alone would re-expose all 391 `dec25-9`-style rows, which are
 * trivially enumerable, along with the PII on them.
 *
 * Making the real criterion explicit decouples the two. Measured against
 * production 2026-08-04:
 *   - 391 sequential (`dec25-9`, `nov24-01`) — walkable in one loop
 *   -   4 four-character ids — a ~1.6M space that the 30/min public read
 *       limiter exhausts in about a month of sustained effort
 *   - 1,417 random 5-7 char ids — not enumerable at that rate, and the ones
 *       customers actually hold links to
 * Only the first two groups are held to the strict window.
 */
export function isEnumerableBookingId(id) {
  if (typeof id !== 'string') return false;
  return /^[a-z]{3}[0-9]{2}-[0-9]+$/i.test(id) || id.length < 5;
}

/**
 * `date` is a YYYY-MM-DD string, but some rows carry a full ISO timestamp and
 * some (live inquiries not yet scheduled) carry '' or null.
 *
 * Undated bookings stay reachable on purpose: a brand-new inquiry legitimately
 * has no event date yet and still needs to receive a proposal link. Those rows
 * are also the newest, so they carry the strongest ids.
 */
export function isBookingPubliclyReachable(
  booking,
  now = new Date(),
  maxAgeDays = PUBLIC_BOOKING_MAX_AGE_DAYS,
) {
  const raw = booking?.date;
  if (raw === null || raw === undefined || raw === '') return true;

  const day = String(raw).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return true; // unparseable — don't lock out a live link

  // A guessable id never earns the extended read window, whatever the caller
  // asked for. Defaulting to the strict window keeps every existing call site
  // (all the write paths) behaving exactly as before this change.
  const effectiveDays = isEnumerableBookingId(booking?.id)
    ? PUBLIC_BOOKING_MAX_AGE_DAYS
    : maxAgeDays;

  const cutoff = new Date(now.getTime() - effectiveDays * 86400_000)
    .toISOString()
    .slice(0, 10);
  return day >= cutoff;
}

const omit = (obj, keys) => {
  if (!obj || typeof obj !== 'object') return obj;
  const out = { ...obj };
  keys.forEach((k) => delete out[k]);
  return out;
};

const omitEach = (arr, keys) => (Array.isArray(arr) ? arr.map((item) => omit(item, keys)) : arr);

/**
 * Strip staff-only keys nested inside the allowlisted JSON columns.
 * The column allowlist cannot reach these — they are inside jsonb values.
 */
export function trimNestedInternalFields(booking) {
  if (!booking || typeof booking !== 'object') return booking;
  const out = { ...booking };

  if (out.waivers) out.waivers = omitEach(out.waivers, WAIVER_INTERNAL_KEYS);
  if (out.transactions) out.transactions = omitEach(out.transactions, TRANSACTION_INTERNAL_KEYS);
  if (out.timeline) out.timeline = omitEach(out.timeline, TIMELINE_INTERNAL_KEYS);
  if (out.addons) out.addons = omit(out.addons, ADDON_INTERNAL_KEYS);
  if (out.proposalData?.addons) {
    out.proposalData = {
      ...out.proposalData,
      addons: omit(out.proposalData.addons, ADDON_INTERNAL_KEYS),
    };
  }

  return out;
}

/**
 * GET /api/public-booking?id=<bookingId>
 *
 * Note both the missing-row and the too-old cases answer 404. A distinct 403 for
 * "exists but too old" would confirm the id, handing an enumerator exactly the
 * oracle the recency guard exists to deny.
 */
export async function handleGetPublicBooking(req, res) {
  const id = req.query?.id;

  if (!isValidBookingId(id)) {
    return res.status(400).json({ error: 'Missing or invalid booking id' });
  }

  try {
    const { data, error } = await supabaseAdmin
      .from('bookings')
      .select(PUBLIC_BOOKING_COLUMNS.join(', '))
      .eq('id', id)
      .maybeSingle();

    if (error) {
      console.error('[public-booking] Lookup failed:', error.message);
      return res.status(500).json({ error: 'Could not load booking' });
    }

    // Reads get the longer window (writes, via loadWritableBooking, keep the
    // strict one). Still a 404 and never a 403 — a distinct status for "exists
    // but too old" would hand an enumerator the exact oracle this guard denies.
    if (!data || !isBookingPubliclyReachable(data, new Date(), PUBLIC_BOOKING_READ_MAX_AGE_DAYS)) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    return res.status(200).json({ booking: trimNestedInternalFields(data) });
  } catch (err) {
    console.error('[public-booking] Unexpected error:', err?.message);
    return res.status(500).json({ error: 'Could not load booking' });
  }
}

// ── Writes ───────────────────────────────────────────────────────────────────
// Every handler below performs a TARGETED read-modify-write: it reads only the
// columns it needs and updates only the columns that action owns. Never a
// full-row upsert — that is what made the old client-side sync path equivalent
// to handing an anonymous browser write access to every column.

/** Guests a booking may accumulate. Stops an anonymous caller inflating a row without bound. */
export const MAX_WAIVERS_PER_BOOKING = 200;
const MAX_NAME_LENGTH = 100;
const MAX_SIGNATURE_DATA_URL_LENGTH = 500_000; // ~375 KB decoded
const MAX_ADDON_COUNT = 500;

/** Counted add-ons a customer may request. Anything else (incl. pricing keys) is dropped. */
export const ADDON_COUNT_KEYS = [
  'extraRace', 'goodieBags', 'photographer', 'pizzaPlatter', 'nachosPlatter',
  'wingsPlatter', 'hyperTagSession', 'extraMeal', 'vrAndFood',
];

/** Booking dates are local Dubai dates; UTC would roll over four hours early. */
const dubaiToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());

const isBoundedString = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

/** Activity-log entry authored by a customer, not a staff member. */
export function makeCustomerLogEntry(action, details) {
  return {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
    date: new Date().toISOString(),
    user: 'Customer',
    action,
    ...(details ? { details } : {}),
  };
}

/**
 * Validate a customer-submitted waiver.
 *
 * The signature arrives one of two ways: `signaturePath`, uploaded to Storage by
 * the browser before submit, or a legacy inline `signatureDataUrl` when that
 * upload failed. The path MUST be checked against this booking — the bucket has
 * no read restriction, so an unchecked path would let a caller staple another
 * booking's signature image onto their own waiver.
 *
 * Server owns id / signedAt / status; client-supplied values are discarded.
 * (The waiver id embedded in an existing signaturePath is therefore cosmetic —
 * nothing reads it back out of the path.)
 */
export function validateWaiver(bookingId, waiver) {
  if (!waiver || typeof waiver !== 'object') return { ok: false, error: 'Missing waiver' };

  if (!isBoundedString(waiver.firstName, MAX_NAME_LENGTH)) return { ok: false, error: 'Invalid first name' };
  if (!isBoundedString(waiver.lastName, MAX_NAME_LENGTH)) return { ok: false, error: 'Invalid last name' };

  // '' is legitimate: corporate waivers do not collect age.
  const age = waiver.age;
  const ageOk = age === '' || (Number.isInteger(Number(age)) && Number(age) >= 0 && Number(age) <= 120);
  if (!ageOk) return { ok: false, error: 'Invalid age' };

  const hasPath = typeof waiver.signaturePath === 'string' && waiver.signaturePath.length > 0;
  const hasDataUrl = typeof waiver.signatureDataUrl === 'string' && waiver.signatureDataUrl.length > 0;
  if (!hasPath && !hasDataUrl) return { ok: false, error: 'Missing signature' };

  if (hasPath) {
    const expectedPrefix = `${bookingId}/`;
    if (!waiver.signaturePath.startsWith(expectedPrefix) || waiver.signaturePath.includes('..')) {
      return { ok: false, error: 'Invalid signature path' };
    }
  } else if (!waiver.signatureDataUrl.startsWith('data:image/')
             || waiver.signatureDataUrl.length > MAX_SIGNATURE_DATA_URL_LENGTH) {
    return { ok: false, error: 'Invalid signature' };
  }

  const clean = {
    id: `wv-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
    bookingId,
    firstName: waiver.firstName.trim(),
    lastName: waiver.lastName.trim(),
    age: age === '' ? '' : Number(age),
    heightConfirmed: waiver.heightConfirmed === true,
    signedAt: new Date().toISOString(),
    status: 'Signed',
    ...(hasPath ? { signaturePath: waiver.signaturePath } : { signatureDataUrl: waiver.signatureDataUrl }),
  };

  for (const key of ['guardianFirstName', 'guardianLastName', 'guardianPhoneNumber']) {
    if (isBoundedString(waiver[key], MAX_NAME_LENGTH)) clean[key] = waiver[key].trim();
  }

  return { ok: true, waiver: clean };
}

/** Keep only known counted add-ons. Unknown keys — including pricing fields like
 *  extraRacePrice — are dropped: prices are computed staff-side from booking.addons,
 *  never from customer input. */
export function validateAddons(pendingAddons) {
  if (!pendingAddons || typeof pendingAddons !== 'object' || Array.isArray(pendingAddons)) {
    return { ok: false, error: 'Invalid add-ons' };
  }
  const clean = {};
  for (const key of ADDON_COUNT_KEYS) {
    if (!(key in pendingAddons)) continue;
    const n = Number(pendingAddons[key]);
    if (!Number.isInteger(n) || n < 0 || n > MAX_ADDON_COUNT) {
      return { ok: false, error: `Invalid quantity for ${key}` };
    }
    clean[key] = n;
  }
  // themedDecoration is `string | number` (types.ts, store/types.ts) and
  // ThemeDropdown renders a numeric as "Custom/Legacy" — several views still
  // seed `themedDecoration: 0`, so numerics are a real chargeable value, not a
  // malformed one.
  //
  // This used to accept strings only and drop everything else with a 200, while
  // every counted key above 400s when malformed. That inconsistency was a
  // pricing bug: a customer re-POSTing a legacy numeric had it silently
  // discarded, and on staff acceptance addonsSlice copies pendingAddons
  // wholesale into addons and recomputes finalPrice — where shared.ts prices
  // decoration at `themedDecoration ? 500 : 0`. AED 500 left the booking with
  // nobody notified. Accept both shapes, and reject loudly rather than discard.
  if ('themedDecoration' in pendingAddons) {
    const decoration = pendingAddons.themedDecoration;
    const isUsableString = typeof decoration === 'string' && decoration.length <= 100;
    const isUsableNumber = typeof decoration === 'number' && Number.isFinite(decoration);
    if (!isUsableString && !isUsableNumber) {
      return { ok: false, error: 'Invalid themedDecoration' };
    }
    clean.themedDecoration = decoration;
  }
  return { ok: true, addons: clean };
}

/** Shared preamble: validate the id, load the row, apply the recency guard. */
async function loadWritableBooking(bookingId, columns) {
  const { data, error } = await supabaseAdmin
    .from('bookings')
    .select(columns.join(', '))
    .eq('id', bookingId)
    .maybeSingle();

  if (error) return { status: 500, error: 'Could not load booking' };
  if (!data || !isBookingPubliclyReachable(data)) return { status: 404, error: 'Booking not found' };
  return { booking: data };
}

/** Re-read through the public projection so the client gets the same trimmed shape as a GET. */
async function respondWithFreshBooking(res, bookingId) {
  const { data } = await supabaseAdmin
    .from('bookings')
    .select(PUBLIC_BOOKING_COLUMNS.join(', '))
    .eq('id', bookingId)
    .maybeSingle();
  return res.status(200).json({ booking: data ? trimNestedInternalFields(data) : null });
}

/** POST /api/submit-waiver — appends one waiver. Touches only waivers + activityLog. */
export async function handleSubmitWaiver(req, res) {
  const { bookingId, waiver } = req.body || {};
  if (!isValidBookingId(bookingId)) return res.status(400).json({ error: 'Missing or invalid booking id' });

  const validated = validateWaiver(bookingId, waiver);
  if (!validated.ok) return res.status(400).json({ error: validated.error });

  try {
    // Load only to validate + apply the recency guard. The array is deliberately
    // NOT read for the write: see below.
    const loaded = await loadWritableBooking(bookingId, ['id', 'date']);
    if (loaded.error) return res.status(loaded.status).json({ error: loaded.error });

    const log = makeCustomerLogEntry(
      'Waiver Added',
      `Waiver signed by ${validated.waiver.firstName} ${validated.waiver.lastName}`,
    );

    // Append inside the database, under a row lock, instead of writing back an
    // array this request built from its own earlier read.
    //
    // A whole party signing at check-in on separate phones is the normal case
    // here. With a read-modify-write, two simultaneous signers both read N
    // waivers and both wrote N+1 containing only their own — the later write
    // won and a SIGNED LIABILITY WAIVER disappeared behind a 200 and a success
    // screen. The cap check raced identically, so it is enforced in there too,
    // under the same lock, rather than against a value that may already be stale.
    const { data, error } = await supabaseAdmin.rpc('append_booking_waiver', {
      p_booking_id: bookingId,
      p_waiver: validated.waiver,
      p_log_entry: log,
      p_max_waivers: MAX_WAIVERS_PER_BOOKING,
    });

    if (error) {
      console.error('[public-booking] submit-waiver append failed:', error.message);
      return res.status(500).json({ error: 'Could not save waiver' });
    }

    const outcome = data?.[0];
    if (!outcome?.applied) {
      if (outcome?.reason === 'limit_reached') {
        return res.status(409).json({ error: 'This booking already has the maximum number of waivers.' });
      }
      // 'not_found' means the row went away between the guard and the append.
      // Anything else is unexpected; treat both as "not found" rather than
      // reporting a success we did not achieve.
      return res.status(404).json({ error: 'Booking not found' });
    }

    return respondWithFreshBooking(res, bookingId);
  } catch (err) {
    console.error('[public-booking] submit-waiver error:', err?.message);
    return res.status(500).json({ error: 'Could not save waiver' });
  }
}

/**
 * POST /api/proposal-response — customer confirms or declines.
 *
 * Only ever moves a booking forward. Confirming an already-confirmed booking is
 * an idempotent no-op (the customer refreshed); anything that would downgrade a
 * settled booking is a 409, so a link-holder cannot cancel a paid event.
 */
export async function handleProposalResponse(req, res) {
  const { bookingId, response, reason, feedback } = req.body || {};
  if (!isValidBookingId(bookingId)) return res.status(400).json({ error: 'Missing or invalid booking id' });
  if (response !== 'confirm' && response !== 'decline') {
    return res.status(400).json({ error: 'Invalid response' });
  }

  try {
    const loaded = await loadWritableBooking(
      bookingId,
      ['id', 'date', 'status', 'transactions', 'activityLog', 'customer'],
    );
    if (loaded.error) return res.status(loaded.status).json({ error: loaded.error });

    const booking = loaded.booking;
    const status = booking.status;

    if (response === 'confirm') {
      if (status === 'confirmed') return respondWithFreshBooking(res, bookingId); // idempotent
      if (status !== 'proposal sent' && status !== 'inquiry') {
        return res.status(409).json({ error: 'This booking can no longer be confirmed online — please contact us.' });
      }

      // Mirror the client: earliest payment date if one exists, else today.
      const paymentDates = (booking.transactions || [])
        .filter((t) => t?.type === 'payment' && t?.date)
        .map((t) => String(t.date).slice(0, 10))
        .sort();
      const confirmedDate = paymentDates[0] || dubaiToday();

      const { error } = await supabaseAdmin
        .from('bookings')
        .update({
          status: 'confirmed',
          confirmedDate,
          activityLog: [...(booking.activityLog || []), makeCustomerLogEntry('Booking Confirmed')],
        })
        .eq('id', bookingId);

      if (error) {
        console.error('[public-booking] confirm update failed:', error.message);
        return res.status(500).json({ error: 'Could not confirm booking' });
      }

      // Server-side so it still sends if the customer closes the tab. Non-fatal.
      try {
        await sendServerConfirmationEmail({ ...booking, status: 'confirmed', confirmedDate });
      } catch (mailErr) {
        console.error('[public-booking] confirmation email failed:', mailErr?.message);
      }

      return respondWithFreshBooking(res, bookingId);
    }

    if (status === 'confirmed') {
      return res.status(409).json({ error: 'A confirmed booking cannot be declined online — please contact us.' });
    }
    if (status === 'declined' || status === 'cancelled') {
      return respondWithFreshBooking(res, bookingId); // idempotent
    }

    const { error } = await supabaseAdmin
      .from('bookings')
      .update({
        status: 'declined',
        declineReason: isBoundedString(reason, 200) ? reason.trim() : 'Declined by customer',
        declineFeedback: isBoundedString(feedback, 2000) ? feedback.trim() : undefined,
        declinedDate: dubaiToday(),
        activityLog: [...(booking.activityLog || []), makeCustomerLogEntry('Booking Declined', reason)],
      })
      .eq('id', bookingId);

    if (error) {
      console.error('[public-booking] decline update failed:', error.message);
      return res.status(500).json({ error: 'Could not decline booking' });
    }

    return respondWithFreshBooking(res, bookingId);
  } catch (err) {
    console.error('[public-booking] proposal-response error:', err?.message);
    return res.status(500).json({ error: 'Could not record your response' });
  }
}

/**
 * POST /api/public-invoice-email — emails a customer their own invoice.
 *
 * Exists so `/api/send-proposal` can require staff auth. That endpoint takes a
 * client-supplied `to`, and the three customer views were calling it for the
 * "Email Invoice" button — which made an authenticated-only version impossible
 * and, until now, made it a one-recipient-at-a-time relay from the company
 * mailbox.
 *
 * Here the recipient is NOT client-supplied: it is read from the booking row,
 * and neither is the BODY — see buildInvoiceEmailHtml. The worst an anonymous
 * caller can do is mail a booking's own customer that booking's own invoice.
 */
export const SINGLE_EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

const escapeHtml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * The invoice email body, built server-side from the booking row.
 *
 * This endpoint is unauthenticated and sends from the real company mailbox,
 * which is SPF/DKIM-aligned — so passing a caller's markup into nodemailer's
 * `html` (as this used to) let anyone holding a booking id send arbitrary
 * content to that booking's real customer wearing the company's identity.
 * Pinning the recipient bounded WHO could be reached but not WHAT was sent.
 *
 * The legitimate body was only ever this fixed template with the customer name
 * interpolated (it mirrors services/invoice.ts), so the server can just build
 * it. That deletes the primitive instead of trying to sanitise around it.
 *
 * The name is still escaped: it comes from the booking row, which is
 * customer-supplied, so it is a stored-XSS vector independent of the caller.
 */
export function buildInvoiceEmailHtml(booking) {
  const name = escapeHtml(booking?.customer?.name) || 'Customer';
  const reference = escapeHtml(String(booking?.id ?? '').toUpperCase());
  return `
          <div style="font-family: Arial, sans-serif; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
            <p>Dear ${name},</p>
            <p>Please find your invoice for Booking <strong>#${reference}</strong> attached to this email.</p>
            <p>If you have any questions, feel free to reach out to us at <a href="mailto:events@activegames.ae">events@activegames.ae</a>.</p>
            <br/>
            <p>Best regards,<br/>Active Games Events Team</p>
          </div>
        `;
}

/**
 * Attachment filename: charset-sanitised AND extension-pinned.
 *
 * The previous sanitiser stripped everything outside [A-Za-z0-9._-], which
 * blocks path traversal and header injection but leaves the extension free —
 * `Invoice.pdf.exe` passed through. contentType is hard-pinned to
 * application/pdf, but plenty of mail clients dispatch on the extension
 * instead, so the name has to agree with the type.
 */
export function safeInvoiceFilename(name) {
  const cleaned = String(name ?? '').replace(/[^A-Za-z0-9._-]/g, '');
  const stem = cleaned.replace(/\.[A-Za-z0-9]*$/, '').replace(/\.+$/, '');
  return /[A-Za-z0-9]/.test(stem) ? `${stem}.pdf` : 'Invoice.pdf';
}

/**
 * Validate the request and resolve BOTH the recipient and the body from the
 * database. Returns `{ status, error }` to send verbatim, or `{ recipient, html }`
 * to proceed. Any `htmlContent` in the request is ignored — the deployed client
 * still sends one, and that is harmless, but nothing here reads it.
 * The route itself lives in server/app.js, where the nodemailer transporter is.
 */
export async function resolveInvoiceEmailRequest(body) {
  const { bookingId, pdfBase64 } = body || {};
  if (!isValidBookingId(bookingId)) return { status: 400, error: 'Missing or invalid booking id' };
  if (pdfBase64 != null && (typeof pdfBase64 !== 'string' || pdfBase64.length > 8_000_000)) {
    return { status: 400, error: 'Invalid or oversized attachment' };
  }

  const loaded = await loadWritableBooking(bookingId, ['id', 'date', 'customer']);
  if (loaded.error) return { status: loaded.status, error: loaded.error };

  const recipient = loaded.booking?.customer?.email;
  if (!recipient || !SINGLE_EMAIL_RE.test(String(recipient))) {
    return { status: 409, error: 'This booking has no valid email address on file.' };
  }

  return {
    recipient: String(recipient),
    html: buildInvoiceEmailHtml(loaded.booking),
  };
}

/** POST /api/request-addons — stages a request. Staff price and confirm it later. */
export async function handleRequestAddons(req, res) {
  const { bookingId, pendingAddons } = req.body || {};
  if (!isValidBookingId(bookingId)) return res.status(400).json({ error: 'Missing or invalid booking id' });

  const validated = validateAddons(pendingAddons);
  if (!validated.ok) return res.status(400).json({ error: validated.error });

  try {
    const loaded = await loadWritableBooking(bookingId, ['id', 'date', 'activityLog']);
    if (loaded.error) return res.status(loaded.status).json({ error: loaded.error });

    const { error } = await supabaseAdmin
      .from('bookings')
      .update({
        pendingAddons: validated.addons,
        activityLog: [...(loaded.booking.activityLog || []), makeCustomerLogEntry('Add-ons Requested')],
      })
      .eq('id', bookingId);

    if (error) {
      console.error('[public-booking] request-addons update failed:', error.message);
      return res.status(500).json({ error: 'Could not save your add-on request' });
    }

    return respondWithFreshBooking(res, bookingId);
  } catch (err) {
    console.error('[public-booking] request-addons error:', err?.message);
    return res.status(500).json({ error: 'Could not save your add-on request' });
  }
}
