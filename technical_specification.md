# Active Games Booking - Technical Specification

This document provides a complete technical specification of the Active Games Booking application (activegamesevents.com) to facilitate third-party integrations.

## 1. Stack and Hosting

*   **Frontend Framework:** React 19.2.4 (Vite)
*   **Backend Framework:** Node.js / Express (used for local dev server and certain custom routes), alongside Vercel Serverless Functions (files in the `/api` directory).
*   **Database:** Supabase PostgreSQL.
*   **Hosting Provider:** Vercel.
*   **Deployment Pipeline:** Vercel Automatic Deployments (triggered via Git pushes).

### Third-Party SDKs and Libraries
From `package.json` and system inspection:
*   **Core UI / Framework:** `react`, `react-dom`, `framer-motion`, `motion`, `tailwindcss`, `tailwind-merge`, `clsx`, `lucide-react`, `@tabler/icons-react`
*   **State Management:** `zustand`
*   **Backend / Serverless:** `express`, `express-rate-limit`, `cors`, `dotenv`
*   **Database / Auth:** `supabase` (Client SDK), `@supabase/supabase-js` (Server/Admin SDK)
*   **Payments:** `stripe`
*   **Communications:** `nodemailer`
*   **Utilities / Features:** `html2pdf.js` (PDF generation), `react-signature-canvas` (Waiver signatures), `@google/genai` (Google Gemini AI), `three` (3D rendering)

### Environment Variables

The project requires the following environment variables. In development, these are stored in `.env.local` and `server/.env`. In production, they are configured in Vercel.

**Client (Vite `.env.local`):**
*   `VITE_SUPABASE_URL`
*   `VITE_SUPABASE_ANON_KEY`

**Server (Vercel / `server/.env`):**
*   `SUPABASE_URL`
*   `SUPABASE_SERVICE_ROLE_KEY` (Server-side admin credential)
*   `STRIPE_SECRET_KEY`
*   `STRIPE_WEBHOOK_SECRET`
*   `CHATBASE_SECRET`
*   `WEBHOOK_SECRET`
*   `FEVER_USERNAME`
*   `FEVER_PASSWORD`
*   `VERCEL_OIDC_TOKEN` (Automatically managed by Vercel)

---

## 2. Data Model

The application uses a highly denormalized NoSQL data model. The core entity is a `Booking` document stored in the `bookings` collection. All related entities (Customers, Quotes, Waivers, Transactions) are embedded directly within the Booking document. 

*Separate collections/tables for Customers, Quotes, and Waivers are **not implemented**.*

### Schema: `bookings` Collection
Below is the full schema of a `Booking` document based on `types.ts`.

#### Core Fields
*   `id` (String, required): Unique identifier for the booking.
*   `customer` (Object, required):
    *   `name` (String, required)
    *   `email` (String, required)
    *   `telephone` (String, required)
*   `date` (String, required): Event date (`YYYY-MM-DD`).
*   `time` (String, required): Event time (e.g., `14:00`).
*   `eventType` (String, required): Enum (`Birthday` | `Corporate` | `Venue Book Out`).
*   `groupSize` (Number, required): Number of attendees.
*   `experience` (String, required): Enum (`Chaos Karts` | `Pac-Man Live` | `Hyper Tag` | `Both`).
*   `source` (String, required): Enum (`Walk-in` | `Instagram` | `Facebook` | `Website Form` | `Email` | `Phone` | `WhatsApp` | `Google Search` | `Friends / Word of Mouth` | `Outbound Reach`).
*   `totalPrice` (Number, required): Total calculated price (AED).
*   `status` (String, required): Current status. Enum (`inquiry` | `proposal sent` | `confirmed` | `declined` | `cancelled`).
*   `isHistorical` (Boolean, optional): If true, only appears in History & Forecast views.

#### Sub-Entities (Embedded Arrays/Objects)
*   `proposalData` (Object, optional): Represents the sent Quote/Proposal.
    *   `addons` (Object): Counts/prices of selected add-ons (e.g., `extraRace`, `vrAndFood`).
    *   `finalPrice` (Number): Proposed price.
    *   `checkoutUrl` (String): Stripe payment link.
*   `transactions` (Array of Objects, optional): Represents Payments.
    *   `id` (String): Transaction ID.
    *   `type` (String): Enum (`payment` | `refund` | `discount` | `tip`).
    *   `amount` (Number): Value in AED.
    *   `method` (String): Enum (`Payment Link` | `Card` | `Cash` | `Bank Transfer`).
    *   `date` (String): `YYYY-MM-DD`.
    *   `stripePaymentIntentId`, `cardLast4`, `cardBrand` (Strings, optional): Stripe details.
*   `waivers` (Array of Objects, optional): Represents Signed Waivers.
    *   `id` (String): Unique waiver ID.
    *   `firstName`, `lastName` (Strings).
    *   `age` (Number | String).
    *   `signatureDataUrl` (String): Base64 encoded image.
    *   `status` (String): Enum (`Signed`).
*   `timeline` (Array of Objects, optional): Event Flow schedule.
    *   `id`, `title`, `durationMinutes`, `type` (`activity` | `food` | `arrival` | `other`), `resourceId`.
*   `activityLog` (Array of Objects, optional): Audit trail of actions on the booking.

#### Optional / Event-Specific Fields
*   **Birthday:** `celebrantName` (String), `celebrantAge` (Number), `celebrantGender` (String).
*   **Corporate:** `companyName` (String), `corporatePackage` (String), `priceSelection` (String).
*   **Venue Book Out:** `venueBookingName` (String), `venueBookingType` (String), `bookedHours` (Number), `pricePerHour` (Number).
*   **Financials:** `deposit` (Number), `remainingPayment` (Number).
*   **Notes:** `specialNotes` (String), `declineReason` (String), `declineFeedback` (String).
*   **Addons:** `addons` (Object - selected at booking), `pendingAddons` (Object - selected in proposal but not yet paid).

### Relationships Between Entities
As described, relationships are strictly parent-child through embedding:
*   **Enquiry -> Quote -> Booking**: These are all the exact same `Booking` document transitioning through different `status` values (`inquiry` -> `proposal sent` -> `confirmed`).
*   **Booking -> Customer**: The `customer` is an embedded object within the booking. (Cross-booking customer tracking by ID is **not implemented**; uniqueness is loosely based on email/phone).
*   **Booking -> Transactions/Waivers**: Embedded arrays inside the booking.

### Status Transitions
*   **Enum Values:** `inquiry`, `proposal sent`, `confirmed`, `declined`, `cancelled`.
*   **Allowed Transitions:** Handled primarily by UI logic and webhook events.
    *   `inquiry` → `proposal sent` (When a staff member sends a proposal).
    *   `inquiry` / `proposal sent` → `confirmed` (Triggered manually or via Stripe webhook upon successful payment).
    *   `inquiry` / `proposal sent` → `declined` (When a client rejects the proposal or staff marks it lost).
    *   `confirmed` → `cancelled` (When a confirmed booking is cancelled).
    *   *Note: The system does not strictly enforce transition blocks at the database level; transitions can theoretically jump (e.g., `inquiry` → `confirmed`).*

### Timestamps
Timestamps are predominantly stored as `YYYY-MM-DD` date strings rather than Unix epochs or ISO 8601 Date objects.
*   `createdAt`: Date the inquiry was received (`YYYY-MM-DD`).
*   `inquiryReceivedDate`: User-editable date the inquiry was received (`YYYY-MM-DD`).
*   `declinedDate`: Date the booking was declined (`YYYY-MM-DD`).
*   `confirmedDate`: Date the booking was paid/confirmed (`YYYY-MM-DD`).
*   `paymentDate` (on booking level): Legacy field (`YYYY-MM-DD`).
*   `date` (Transaction level): Date of the specific payment (`YYYY-MM-DD`).
*   `signedAt` (Waiver level): ISO date string (`YYYY-MM-DDTHH:mm:ss.sssZ`).
*   `timestamp` (ActivityLog level): ISO date string.
*   `updated_at`, `status_changed_at`: **Not implemented** at the document root level (audit trails rely on the embedded `activityLog`).

---

## 3. Current Inbound Channels

There are two primary inbound webhook channels utilized by the system, configured as Vercel Serverless Functions under the `/api` directory.

### A. Chaos Karts Website Enquiries (Chatbase)
*   **Endpoint:** `POST /api/webhook-inquiry`
*   **Purpose:** Receives chatbot interactions (e.g., from Chatbase) and converts them into `inquiry` bookings.
*   **Authentication:** 
    *   Expects header `chatbase_secret` OR `x-webhook-secret` to exactly match the `CHATBASE_SECRET` or `WEBHOOK_SECRET` environment variables.
*   **Payload Shape:** 
    *   Highly flexible. The script attempts to parse nested payloads (e.g., inside `data`, `message`, `payload` objects).
    *   It expects and cleans string interpolation templates like `{{variable_name}}`.
    *   **Required Fields:** At a minimum, a customer name (`firstName`/`lastName` or `name`) or `email` must be provided.
    *   **Standard Fields Expected:** `eventType`, `groupSize` (or `guests`, `pax`), `experience`, `date`, `time`, `telephone`.
    *   **Logic:** Calculates `totalPrice` based on the payload provided or defaults to internal pricing rules (AED 330 for standard karts, etc.). Creates a document in the `bookings` collection with `status: 'inquiry'`.

### B. Stripe Payment Webhook
*   **Endpoint:** `POST /api/stripe-webhook`
*   **Purpose:** Listens for completed checkout sessions to mark proposals as `confirmed` and record payment transactions.
*   **Authentication:** 
    *   Standard Stripe signature verification using the `stripe-signature` header against the `STRIPE_WEBHOOK_SECRET`.
*   **Payload Shape:** 
    *   Standard Stripe Event Object.
    *   Specifically listens for `checkout.session.completed`.
    *   Expects the Stripe Session `metadata` to contain `bookingId` to map the payment back to the correct Supabase record.
*   **Logic:** 
    *   Retrieves the booking via `bookingId`.
    *   Records a new `PaymentTransaction` object using the session `payment_intent` and `amount_total`.
    *   Updates the booking `status` to `confirmed`, sets `confirmedDate`, and adjusts the `remainingPayment` balance.
