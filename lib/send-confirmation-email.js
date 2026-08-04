import nodemailer from 'nodemailer';

/**
 * Server-side confirmation email sender.
 * Generates the same HTML template as the client-side sendConfirmationEmail
 * and dispatches it via nodemailer.
 *
 * @param {Object} booking — the full booking row from Supabase
 * @returns {Promise<{success: boolean, messageId?: string, error?: string}>}
 */
export async function sendServerConfirmationEmail(booking) {
  const emailUser = process.env.EMAIL_USER;
  const emailPass = process.env.EMAIL_PASS;

  if (!emailUser || !emailPass) {
    console.warn('[sendServerConfirmationEmail] EMAIL_USER or EMAIL_PASS not set — skipping');
    return { success: false, error: 'Email not configured' };
  }

  const customerEmail = booking.customer?.email;
  const customerName = booking.customer?.name || 'Guest';
  const experience = booking.experience || 'Active Games';

  if (!customerEmail) {
    console.warn('[sendServerConfirmationEmail] No customer email on booking', booking.id);
    return { success: false, error: 'No customer email' };
  }

  const baseUrl = 'https://activegamesevents.com';
  const dashboardUrl = `${baseUrl}/?view=client-dashboard&bookingId=${booking.id}`;

  const isPacman = experience === 'Pac-Man Live';
  const themeColor = isPacman ? '#FACC15' : '#00F3FF';
  const themeColorRgb = isPacman ? '250, 204, 21' : '0, 243, 255';
  const isChaosKarts = experience?.includes?.('Chaos Karts');
  const textGradientClass = isChaosKarts
    ? 'text-gradient-chaos'
    : isPacman
      ? 'text-gradient-pacman'
      : '';

  const escapeHtml = (str) =>
    String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const safeName = escapeHtml(customerName);
  const safeExperience = escapeHtml(experience);

  const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Booking Confirmed - ${safeExperience}</title>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600&display=swap" rel="stylesheet" type="text/css">
  <style>
    body, p, a, span, div, td {
      font-family: 'SF Pro Text', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif !important;
    }
    h1, h2, h3, h4, h5, h6 {
      font-family: 'SF Pro Display', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif !important;
    }
    @supports (-webkit-background-clip: text) {
      .text-gradient-chaos {
        background-image: linear-gradient(to right, #af3dc0, #595bd6, #68deeb) !important;
        -webkit-background-clip: text !important;
        -webkit-text-fill-color: transparent !important;
      }
      .text-gradient-pacman {
        background-image: linear-gradient(to right, #FFFF00, #FFA800, #FF0000) !important;
        -webkit-background-clip: text !important;
        -webkit-text-fill-color: transparent !important;
      }
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #000000; font-family: 'SF Pro Text', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;">
  <div style="max-width: 650px; margin: 40px auto; background-color: #12141D; overflow: hidden;">

    <!-- Banner -->
    <div style="background-color: #000;">
      <img src="${baseUrl}/assets/banner.jpg" alt="Active Games Banner" style="width: 100%; height: auto; display: block;" />
    </div>

    <!-- Content -->
    <div style="padding: 40px 30px;">
      <h1 style="text-align: center; color: #ffffff; margin-top: 0; font-size: 26px; font-weight: 900; text-transform: uppercase; letter-spacing: 2px;">Your Event is Set!</h1>
      <p style="text-align: center; color: #fff; margin-bottom: 25px; font-size: 15px; line-height: 1.6; font-weight: bold;">Hi <strong style="color: #fff;">${safeName}</strong>, get ready for an unforgettable <strong class="${textGradientClass}" style="color: ${themeColor};">${safeExperience}</strong> experience.</p>

      <!-- Next Steps card -->
      <table width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td align="center">
            <table width="80%" cellpadding="0" cellspacing="0" border="0" style="background-color: #1a1d27; border: 1px solid #2d3748; border-radius: 8px;">
              <tr>
                <td width="100%" style="padding: 25px; vertical-align: top; background-image: url('${baseUrl}/assets/ns2.png'); background-size: cover; background-position: center; background-repeat: no-repeat; border-radius: 8px;">
                   <h2 style="color: #ffffff; margin-top: 0; font-size: 14px; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 15px;">Next Steps</h2>
                   <table width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size: 13px; color: #fff; font-weight: bold; line-height: 1.8;">
                     <tr><td width="20" style="color: #ffffff;">✓</td><td>Invite your guests</td></tr>
                     <tr><td width="20" style="color: #ffffff;">✓</td><td>Sign required waivers</td></tr>
                     <tr><td width="20" style="color: #ffffff;">✓</td><td>Check pending balance</td></tr>
                     <tr><td width="20" style="color: #ffffff;">✓</td><td>Review food & add-ons</td></tr>
                   </table>
                   <div style="text-align: center; margin-top: 20px;">
                     <a href="${dashboardUrl}" style="display: inline-block; padding: 14px 24px; background-image: url('${baseUrl}/assets/sign.png'); background-size: 100% 100%; background-position: center; background-repeat: no-repeat; background-color: transparent; color: #fff; text-decoration: none; font-weight: bold; border-radius: 4px; text-transform: uppercase; letter-spacing: 1px; font-size: 13px; box-shadow: 0 4px 15px rgba(${themeColorRgb}, 0.3); border: none;">Dashboard</a>
                   </div>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>

      <p style="color: #fff; font-size: 12px; margin-top: 30px; text-align: center;">Active Games • Dubai, UAE</p>
    </div>
  </div>
</body>
</html>`;

  try {
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: emailUser, pass: emailPass },
    });

    const info = await transporter.sendMail({
      from: `"Events Team" <${emailUser}>`,
      to: customerEmail,
      subject: 'Booking Confirmed',
      html: htmlContent,
    });

    console.log(`[sendServerConfirmationEmail] ✅ Email sent to ${customerEmail}, messageId: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (err) {
    console.error(`[sendServerConfirmationEmail] ❌ Failed to send email to ${customerEmail}:`, err.message);
    return { success: false, error: err.message };
  }
}
