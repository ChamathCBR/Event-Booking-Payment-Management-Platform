import { createClient } from '@supabase/supabase-js';

// Initialize Supabase client.
// Use the service-role key: this is a server-only feed that must keep working
// after anonymous SELECT is removed from the bookings table (RLS lockdown).
const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.warn('Missing Supabase URL or Key in environment variables');
}

const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

// Helper to format Date as iCal format (YYYYMMDDTHHMMSSZ)
function formatIcalDate(date) {
  return date.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
}

// Fold long lines in iCal format (max 75 octets)
function foldLine(line) {
  const maxLength = 73;
  let folded = '';
  let i = 0;
  while (i < line.length) {
    if (i > 0) {
      folded += '\r\n ';
    }
    folded += line.substring(i, i + maxLength);
    i += maxLength;
  }
  return folded;
}

// Escape iCal text
function escapeText(text) {
  if (!text) return '';
  return String(text)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

export default async function handler(req, res) {
  if (!supabase) {
    return res.status(500).send('Supabase configuration missing');
  }

  // Set standard CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // This feed exposes customer PII (names, emails, phones, payment status) for
  // every upcoming booking, so it must not be publicly enumerable. Require an
  // unguessable token supplied in the subscription URL (?token=...). Fail closed
  // if no token is configured — never serve the feed unprotected.
  const expectedToken = process.env.CALENDAR_FEED_TOKEN;
  if (!expectedToken) {
    console.error('[calendar-feed] CALENDAR_FEED_TOKEN is not configured — refusing to serve PII feed.');
    return res.status(500).send('Calendar feed is not configured.');
  }
  const providedToken = req.query?.token;
  if (typeof providedToken !== 'string' || providedToken !== expectedToken) {
    return res.status(401).send('Unauthorized');
  }

  try {
    // Fetch Scheduled and Confirmed bookings using pagination to bypass 1000 row limit
    let allBookings = [];
    let hasMore = true;
    let page = 0;
    const pageSize = 1000;
    
    // Google Calendar rejects feeds that are too large (typically > 1MB). 
    // We filter out old events (older than 30 days) to keep the feed size small and relevant.
    const dateLimit = new Date();
    dateLimit.setDate(dateLimit.getDate() - 30);
    const minDateStr = dateLimit.toISOString().split('T')[0];

    while (hasMore) {
      const { data: bookings, error } = await supabase
        .from('bookings')
        .select('*')
        .in('status', ['Scheduled', 'Confirmed', 'scheduled', 'confirmed'])
        .gte('date', minDateStr)
        .range(page * pageSize, (page + 1) * pageSize - 1);

      if (error) {
        throw error;
      }

      if (bookings && bookings.length > 0) {
        allBookings = allBookings.concat(bookings);
        if (bookings.length < pageSize) {
          hasMore = false;
        } else {
          page++;
        }
      } else {
        hasMore = false;
      }
    }

    // Generate iCal string
    let ical = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Active Games//Booking Calendar//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:Active Games Bookings',
      'X-WR-TIMEZONE:Asia/Dubai'
    ];

    for (const booking of allBookings) {
      if (!booking.date || !booking.time) continue;

      try {
        // Parse start date and time
        const startDateTime = new Date(`${booking.date}T${booking.time}:00+04:00`);
        
        if (isNaN(startDateTime.getTime())) continue;

        // Calculate end time based on timeline or default to 2 hours
        let durationMinutes = 120;
        if (Array.isArray(booking.timeline) && booking.timeline.length > 0) {
          // Sum up non-concurrent duration
          durationMinutes = booking.timeline.reduce((sum, item) => {
            return item.isConcurrent ? sum : sum + (item.durationMinutes || 0);
          }, 0);
        }
        
        // Cap or enforce minimum duration if needed
        if (durationMinutes <= 0) durationMinutes = 120;
        
        const endDateTime = new Date(startDateTime.getTime() + durationMinutes * 60000);

        // Calculate payment info
        const paidAmount = Array.isArray(booking.transactions) 
          ? booking.transactions
              .filter(t => t.type === 'payment')
              .reduce((sum, t) => sum + (t.amount || 0), 0)
          : (booking.deposit || 0);
          
        const totalPrice = booking.totalPrice || 0;
        const pendingPayment = Math.max(0, totalPrice - paidAmount);

        // Determine proper name for the summary/title based on event type
        let titleName = booking.customer?.name || booking.name || 'Unknown';
        if (booking.eventType === 'Birthday' && booking.celebrantName) {
          titleName = booking.celebrantName;
        } else if (booking.eventType === 'Corporate' && booking.companyName) {
          titleName = booking.companyName;
        } else if (booking.eventType === 'School' && booking.companyName) {
          // Sometimes school names are stored in companyName
          titleName = booking.companyName;
        }

        const summary = `${booking.eventType || 'Event'} - ${titleName}`;
        
        let description = `Event Type: ${escapeText(booking.eventType) || 'N/A'}\\n`;
        description += `Booker: ${escapeText(booking.customer?.name || booking.name) || 'Unknown'}\\n`;
        if (booking.eventType === 'Birthday' && booking.celebrantName) {
           description += `Celebrant: ${escapeText(booking.celebrantName)} (Age: ${escapeText(String(booking.celebrantAge ?? '')) || 'N/A'})\\n`;
        }
        if ((booking.eventType === 'Corporate' || booking.eventType === 'School') && booking.companyName) {
           description += `Organization: ${escapeText(booking.companyName)}\\n`;
        }
        description += `Phone: ${escapeText(booking.customer?.telephone || booking.telephone) || 'N/A'}\\n`;
        description += `Email: ${escapeText(booking.customer?.email || booking.email) || 'N/A'}\\n`;
        description += `Pax: ${escapeText(String(booking.groupSize ?? '')) || 'N/A'}\\n`;
        description += `Experience: ${escapeText(booking.experience) || 'N/A'}\\n`;
        description += `Deposit Paid: AED ${paidAmount}\\n`;
        description += `Pending Payment: AED ${pendingPayment}\\n`;
        
        if (booking.notes || booking.conversationSummary) {
          description += `\\nNotes: ${escapeText(booking.notes || booking.conversationSummary)}\\n`;
        }

        const uid = `${booking.id || startDateTime.getTime()}@activegames.com`;
        
        ical.push(
          'BEGIN:VEVENT',
          `UID:${uid}`,
          `DTSTAMP:${formatIcalDate(new Date())}`,
          `DTSTART:${formatIcalDate(startDateTime)}`,
          `DTEND:${formatIcalDate(endDateTime)}`,
          foldLine(`SUMMARY:${escapeText(summary)}`),
          foldLine(`DESCRIPTION:${description}`),
          'STATUS:CONFIRMED',
          'END:VEVENT'
        );
      } catch (err) {
        console.error(`Error processing booking ${booking.id}:`, err);
      }
    }

    ical.push('END:VCALENDAR');

    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="active-games-bookings.ics"');
    return res.status(200).send(ical.join('\r\n'));

  } catch (err) {
    console.error('Calendar feed error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
