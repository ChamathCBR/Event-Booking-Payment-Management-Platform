
export interface Customer {
  name: string;
  email: string;
  telephone: string;
}

export type ExperienceType = 'Chaos Karts' | 'Pac-Man Live' | 'Hyper Tag' | 'Both' | 'Venue Bookout';
export type InquirySource = 'Walk-in' | 'Instagram' | 'Facebook' | 'Website Form' | 'Email' | 'Phone' | 'WhatsApp' | 'Google Search' | 'Friends / Word of Mouth' | 'Outbound Reach' | 'Google Sheet';
export type Gender = 'Male' | 'Female' | 'Both' | '';
export type AppView = 'dashboard' | 'proposal' | 'clients' | 'timeline' | 'bookings-list' | 'billing' | 'event-flow' | 'kitchen-display' | 'history-forecast' | 'client-settings' | 'inclusions' | 'client-portal' | 'client-proposal' | 'waivers' | 'client-waiver' | 'client-dashboard' | 'staff' | 'activity-log' | 'analytics';
export type BookingFilter = 'daily' | 'inquiries' | 'booked' | 'declined' | 'all' | 'payments' | 'pipeline';
export type EventType = 'Birthday' | 'Corporate' | 'Venue Book Out' | 'School';
export type CorporatePackage = 'Full' | 'Games Only';
export type PriceSelection = '350' | '250' | '140' | '120' | 'Custom';
export type VenueBookingType = 'Birthday' | 'Corporate' | 'School';
export type PaymentMethod = 'Payment Link' | 'Card' | 'Cash' | 'Bank Transfer';

export interface PaymentTransaction {
  id: string;
  type: 'payment' | 'refund' | 'discount' | 'tip';
  amount: number;
  method?: PaymentMethod;
  date: string;
  note?: string;
  stripePaymentIntentId?: string;
  stripeSessionId?: string;     // Stripe checkout session ID (fallback reference)
  cardLast4?: string;       // e.g. "4242"
  cardExpMonth?: number;    // e.g. 12
  cardExpYear?: number;     // e.g. 2028
  cardBrand?: string;       // e.g. "visa", "mastercard"
}

export interface Waiver {
  id: string;
  bookingId?: string; // Links this waiver explicitly to the booking
  firstName: string;
  lastName: string;
  age: number | '';
  heightConfirmed: boolean;
  guardianFirstName?: string;
  guardianLastName?: string;
  guardianPhoneNumber?: string;
  /**
   * @deprecated Legacy inline base64 PNG.  New waivers use `signaturePath`.
   * Still written when a Storage upload fails at signing time, and still
   * present on rows the backfill has not yet processed.
   * Always read signatures via `resolveSignatureSrc()` in lib/waiverSignature.ts.
   */
  signatureDataUrl?: string;
  /** Object path within the `waiver-signatures` Storage bucket. */
  signaturePath?: string;
  signedAt: string; // ISO date string
  status: 'Signed';
  isDeleted?: boolean;
  attended?: boolean;
}

export type DateFilterType = 'all' | 'today' | 'tomorrow' | 'yesterday' | 'on' | 'between' | 'next_days' | 'last_days';

export interface DashboardFilter {
  type: DateFilterType;
  startDate?: string;
  endDate?: string;
  days?: number;
  label: string;
}



export interface TimelineItem {
  id: string;
  title: string;
  durationMinutes: number;
  type: 'activity' | 'food' | 'arrival' | 'other';
  description?: string;
  resourceId?: string; // e.g., 'party-room-1', 'party-room-2'
  isConcurrent?: boolean; // If true, this item happens at the same time as the previous timeline item
}

export interface ProposalData {
  addons: { extraRace: number; goodieBags: number; photographer: number; pizzaPlatter?: number; nachosPlatter?: number; wingsPlatter?: number; themedDecoration?: string | number; hyperTagSession?: number; extraMeal?: number; vrAndFood?: number; extraRacePrice?: number; };
  finalPrice: number;
  checkoutUrl: string;
  excludedInclusions?: string[];
}

export interface ActivityLog {
  id: string;
  date: string;
  user: string;
  action: string;
  details?: string;
}

export interface Booking {
  id: string;
  createdAt?: string; // Date the inquiry was received YYYY-MM-DD
  inquiryReceivedDate?: string; // User-entered date the inquiry was received YYYY-MM-DD
  customer: Customer;

  // Celebrant Details
  celebrantName: string;
  celebrantAge: number | '';
  celebrantGender: Gender;

  // Corporate Details
  companyName?: string;
  companyAddress?: string;
  trnNumber?: string;
  corporateNotes?: string;
  corporatePackage?: CorporatePackage;
  priceSelection?: PriceSelection;
  pricePerPerson?: number;
  hasCustomBirthdayPrice?: boolean;

  // Venue Book Out Details
  venueBookingName?: string;
  venueBookingType?: VenueBookingType;
  bookedHours?: number;
  pricePerHour?: number;

  date: string; // YYYY-MM-DD
  time: string;
  eventType: EventType;
  groupSize: number;
  experience: ExperienceType;
  source: InquirySource;
  totalPrice: number;
  status: 'inquiry' | 'proposal sent' | 'confirmed' | 'declined' | 'cancelled';
  declineReason?: string;
  declineFeedback?: string;
  declinedDate?: string; // Date when the booking was declined (YYYY-MM-DD)
  confirmedDate?: string; // Date when the booking was confirmed (YYYY-MM-DD)

  // Payment Details
  deposit?: number;
  paymentMethod?: PaymentMethod;
  paymentDate?: string; // Date payment was received YYYY-MM-DD
  remainingPayment?: number;
  transactions?: PaymentTransaction[];

  // Schedule
  timeline: TimelineItem[];

  // Saved Proposal Data
  proposalData?: ProposalData;

  // Special Notes
  specialNotes?: string;

  // Waivers
  waivers?: Waiver[];

  // Activity Log
  activityLog?: ActivityLog[];

  // Historical-only flag: if true, this booking only appears in History & Forecast
  isHistorical?: boolean;

  // Add-ons selected at Booking stage
  addons?: { extraRace: number; goodieBags: number; photographer: number; pizzaPlatter?: number; nachosPlatter?: number; wingsPlatter?: number; themedDecoration?: string | number; hyperTagSession?: number; extraMeal?: number; vrAndFood?: number; extraRacePrice?: number; };
  pendingAddons?: { extraRace: number; goodieBags: number; photographer: number; pizzaPlatter?: number; nachosPlatter?: number; wingsPlatter?: number; themedDecoration?: string | number; hyperTagSession?: number; extraMeal?: number; vrAndFood?: number; extraRacePrice?: number; } | null;

  // Customised package inclusions
}

export interface BookingFormData {
  name: string;
  email: string;
  telephone: string;
  source: InquirySource;
  inquiryReceivedDate: string;

  // Celebrant Details
  celebrantName: string;
  celebrantAge: number | '';
  celebrantGender: Gender;

  // Corporate Details
  companyName: string;
  companyAddress?: string;
  trnNumber?: string;
  corporateNotes?: string;
  corporatePackage: CorporatePackage;
  priceSelection: PriceSelection;
  customPrice: number | '';
  hasCustomBirthdayPrice?: boolean;

  // Venue Book Out Details
  venueBookingName: string;
  venueBookingType: VenueBookingType;
  bookedHours: number | '';
  pricePerHour: number | '';

  date: string;
  time: string;
  eventType: EventType;
  groupSize: number;
  experience: ExperienceType;
  specialNotes?: string;
  addons?: { extraRace: number; goodieBags: number; photographer: number; pizzaPlatter?: number; nachosPlatter?: number; wingsPlatter?: number; themedDecoration?: string | number; hyperTagSession?: number; extraMeal?: number; vrAndFood?: number; extraRacePrice?: number; };
  excludedInclusions?: string[];
}
