import type { ActivityLog } from "../types";

export type LeadCommunicationTone =
  | "customer"
  | "system"
  | "draft"
  | "quality"
  | "failure";

export interface LeadCommunicationField {
  label: string;
  value: string;
}

export interface LeadCommunicationSummary {
  title: string;
  subtitle?: string;
  customerMessage?: string;
  details: LeadCommunicationField[];
  metadata: LeadCommunicationField[];
  fallbackText?: string;
  rawPayload?: string;
  tone: LeadCommunicationTone;
}

type UnknownRecord = Record<string, unknown>;

const CUSTOMER_NAME_KEYS = [
  "contact_person",
  "contactPerson",
  "parent_name",
  "Parent Name",
  "parentName",
  "name",
  "full_name",
  "contact.name",
  "customer.name",
  "profile_name",
  "instagram.name",
];

const EMAIL_KEYS = [
  "email",
  "Email",
  "email_address",
  "contact.email",
  "customer.email",
];

const PHONE_KEYS = [
  "phone_number",
  "Phone",
  "phone",
  "mobile",
  "telephone",
  "contact.phone",
  "customer.phone",
  "customer.telephone",
];

const EVENT_DATE_KEYS = [
  "date",
  "eventDate",
  "event_date",
  "preferredDate",
  "Preferred Date",
  "bookingDate",
];

const TIME_KEYS = [
  "time",
  "eventTime",
  "event_time",
  "preferredTime",
  "Preferred Time",
  "bookingTime",
];

const GUEST_COUNT_KEYS = [
  "number_people",
  "numberOfPeople",
  "groupSize",
  "guests",
  "kids",
  "attendees",
  "pax",
];

const EXPERIENCE_KEYS = [
  "experience",
  "Experience",
  "activity",
  "game",
  "package",
];

const EVENT_TYPE_KEYS = [
  "eventType",
  "event_type",
  "purpose",
  "occasion",
  "leadType",
];

const MESSAGE_KEYS = [
  "textarea",
  "message.text",
  "message.body",
  "message",
  "last_message",
  "lastMessage",
  "latestMessage",
  "conversation.text",
  "conversation.last_message",
  "comment",
  "body",
  "notes",
  "specialNotes",
  "inquiry",
  "enquiry",
];

const SOURCE_KEYS = [
  "source",
  "inquirySource",
  "utm_source",
  "utmSource",
  "lead_source",
];

const SUBMITTED_KEYS = [
  "_date",
  "submittedAt",
  "submitted_at",
  "createdAt",
  "created_at",
  "timestamp",
];

const CAMPAIGN_KEYS = ["utm_campaign", "utmCampaign", "campaign"];
const MEDIUM_KEYS = ["utm_medium", "utmMedium", "medium"];
const COMPANY_KEYS = ["company", "companyName", "company_name", "contact.company"];
const CITY_KEYS = ["city", "City", "location"];
const CELEBRANT_KEYS = ["celebrantName", "celebrant_name", "birthdayName", "child_name"];
const AGE_KEYS = ["celebrantAge", "celebrant_age", "age"];
const INSTAGRAM_KEYS = [
  "instagram",
  "instagramHandle",
  "instagram_handle",
  "handle",
  "username",
  "contact.instagram",
];
const CONVERSATION_KEYS = ["conversation.id", "thread.id", "conversationId", "threadId"];

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const hasContent = (value: unknown): boolean => {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim().length > 0;
  return true;
};

const normalizeText = (value: unknown, preserveLines = false): string => {
  if (!hasContent(value)) return "";
  const raw = typeof value === "string" ? value : String(value);
  const withLineBreaks = raw
    .replace(/\\r\\n/g, "\n")
    .replace(/\\n/g, "\n")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");

  if (preserveLines) {
    return withLineBreaks
      .split("\n")
      .map((line) => line.trim())
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  return withLineBreaks.replace(/\s+/g, " ").trim();
};

const getByPath = (record: UnknownRecord, path: string): unknown => {
  const parts = path.split(".");
  let cursor: unknown = record;
  for (const part of parts) {
    if (!isRecord(cursor) || !(part in cursor)) return undefined;
    cursor = cursor[part];
  }
  return cursor;
};

const findDeepValue = (value: unknown, key: string): unknown => {
  if (!isRecord(value)) return undefined;
  if (key in value) return value[key];

  for (const child of Object.values(value)) {
    if (!isRecord(child) && !Array.isArray(child)) continue;
    if (Array.isArray(child)) {
      for (const item of child) {
        const nested = findDeepValue(item, key);
        if (hasContent(nested)) return nested;
      }
      continue;
    }

    const nested = findDeepValue(child, key);
    if (hasContent(nested)) return nested;
  }

  return undefined;
};

const findValue = (payload: UnknownRecord | null, keys: string[]): unknown => {
  if (!payload) return undefined;

  for (const key of keys) {
    const direct = findDeepValue(payload, key);
    if (hasContent(direct)) return direct;

    if (key.includes(".")) {
      const nested = getByPath(payload, key);
      if (hasContent(nested)) return nested;
    }
  }

  return undefined;
};

const parseEscapedJsonString = (value: string): string => {
  try {
    return JSON.parse(`"${value.replace(/"/g, '\\"')}"`);
  } catch {
    return value;
  }
};

const findPartialValue = (rawPayload: string | undefined, keys: string[]): unknown => {
  if (!rawPayload) return undefined;

  for (const key of keys) {
    const escapedKey = escapeRegExp(key);
    const stringMatch = rawPayload.match(
      new RegExp(`"${escapedKey}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`, "i"),
    );
    if (stringMatch?.[1] !== undefined) {
      const parsed = parseEscapedJsonString(stringMatch[1]);
      if (hasContent(parsed)) return parsed;
      continue;
    }

    const bareMatch = rawPayload.match(
      new RegExp(`"${escapedKey}"\\s*:\\s*([^,}\\]]+)`, "i"),
    );
    if (bareMatch?.[1] !== undefined) {
      const value = bareMatch[1].trim().replace(/^"|"$/g, "");
      if (hasContent(value)) return value;
    }
  }

  return undefined;
};

const extractPayloadText = (details = ""): string | undefined => {
  const marker = details.match(/payload:\s*/i);
  if (!marker || marker.index === undefined) return undefined;
  const start = marker.index + marker[0].length;
  return details.slice(start).trim();
};

const parsePayload = (rawPayload: string | undefined): UnknownRecord | null => {
  if (!rawPayload) return null;
  const firstBrace = rawPayload.indexOf("{");
  const lastBrace = rawPayload.lastIndexOf("}");
  if (firstBrace < 0 || lastBrace <= firstBrace) return null;

  try {
    const parsed = JSON.parse(rawPayload.slice(firstBrace, lastBrace + 1));
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

const valueFor = (
  payload: UnknownRecord | null,
  rawPayload: string | undefined,
  keys: string[],
): unknown => {
  const parsed = findValue(payload, keys);
  if (hasContent(parsed)) return parsed;
  return findPartialValue(rawPayload, keys);
};

const formatDate = (value: unknown): string => {
  const text = normalizeText(value);
  if (!text) return "";

  const dateOnly = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const date = dateOnly
    ? new Date(Date.UTC(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3])))
    : new Date(text);

  if (Number.isNaN(date.getTime())) return text;

  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
};

const formatDateTime = (value: unknown): string => {
  const text = normalizeText(value);
  if (!text) return "";
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return text;
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const formatGuestCount = (value: unknown): string => {
  const text = normalizeText(value);
  if (!text) return "";
  return /^\d+$/.test(text) ? `${text} guests` : text;
};

const formatPhone = (value: unknown): string => {
  const text = normalizeText(value);
  if (!text) return "";
  const digits = text.replace(/\D/g, "");

  if (/^9715\d{8}$/.test(digits)) {
    return `+971 ${digits.slice(3, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  }

  if (/^05\d{8}$/.test(digits)) {
    return `+971 ${digits.slice(1, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  }

  if (/^5\d{8}$/.test(digits)) {
    return `+971 ${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`;
  }

  return text;
};

const sourceFromTitle = (title: string): string => {
  const match = title.match(/\bvia\s+(.+?)(?:\.|$)/i);
  return normalizeText(match?.[1]);
};

const eventTypeFromTitle = (title: string): string => {
  const match = title.match(/^new\s+(.+?)\s+inquiry\b/i);
  return normalizeText(match?.[1]);
};

const titleFromDetails = (action: string, details = ""): string => {
  const payloadIndex = details.search(/payload:\s*/i);
  if (payloadIndex > 0) {
    const prefix = normalizeText(details.slice(0, payloadIndex).replace(/[.\s]+$/, ""));
    if (/^new\s+/i.test(prefix)) return prefix;
    if (/imported from revio/i.test(prefix) && /instagram/i.test(action)) {
      return "Instagram lead from Revio";
    }
    if (prefix && !action) return prefix;
  }

  if (/inbound|customer message/i.test(action)) return "Customer message";
  if (/first response/i.test(action)) return "Suggested first response";
  if (/quality check/i.test(action)) return "Reply quality check";
  if (/failure|error/i.test(action)) return "Safe failure";

  return action || "Lead activity";
};

const toneForLog = (action: string): LeadCommunicationTone => {
  if (/failure|error/i.test(action)) return "failure";
  if (/first response|draft/i.test(action)) return "draft";
  if (/quality check/i.test(action)) return "quality";
  if (/inquiry|message|instagram|whatsapp|email/i.test(action)) return "customer";
  return "system";
};

const addField = (
  fields: LeadCommunicationField[],
  label: string,
  value: string,
) => {
  if (!value || fields.some((field) => field.label === label && field.value === value)) return;
  fields.push({ label, value });
};

const extractTags = (details = ""): string => {
  const match = details.match(/\btags:\s*(.+?)(?:\.|$)/i);
  return normalizeText(match?.[1]);
};

export const summarizeLeadActivityLog = (log: ActivityLog): LeadCommunicationSummary => {
  const action = log.action || "Lead activity";
  const details = log.details || "";
  const rawPayload = extractPayloadText(details);
  const payload = parsePayload(rawPayload);
  const title = titleFromDetails(action, details);
  const tone = toneForLog(action);

  const isInboundMessage = /inbound|customer message/i.test(action);
  const isPayloadLog = Boolean(rawPayload);
  const detailsFields: LeadCommunicationField[] = [];
  const metadataFields: LeadCommunicationField[] = [];

  const message = isInboundMessage && !/no message body captured/i.test(details)
    ? normalizeText(details, true)
    : normalizeText(valueFor(payload, rawPayload, MESSAGE_KEYS), true);

  addField(detailsFields, "Contact", normalizeText(valueFor(payload, rawPayload, CUSTOMER_NAME_KEYS)));
  addField(detailsFields, "Phone", formatPhone(valueFor(payload, rawPayload, PHONE_KEYS)));
  addField(detailsFields, "Email", normalizeText(valueFor(payload, rawPayload, EMAIL_KEYS)));
  addField(detailsFields, "Event date", formatDate(valueFor(payload, rawPayload, EVENT_DATE_KEYS)));
  addField(detailsFields, "Time", normalizeText(valueFor(payload, rawPayload, TIME_KEYS)));
  addField(detailsFields, "Guests", formatGuestCount(valueFor(payload, rawPayload, GUEST_COUNT_KEYS)));
  addField(detailsFields, "Experience", normalizeText(valueFor(payload, rawPayload, EXPERIENCE_KEYS)));
  addField(
    detailsFields,
    "Event type",
    normalizeText(valueFor(payload, rawPayload, EVENT_TYPE_KEYS)) || eventTypeFromTitle(title),
  );
  addField(detailsFields, "Celebrant", normalizeText(valueFor(payload, rawPayload, CELEBRANT_KEYS)));
  addField(detailsFields, "Age", normalizeText(valueFor(payload, rawPayload, AGE_KEYS)));
  addField(detailsFields, "Company", normalizeText(valueFor(payload, rawPayload, COMPANY_KEYS)));
  addField(detailsFields, "City", normalizeText(valueFor(payload, rawPayload, CITY_KEYS)));

  const source =
    normalizeText(valueFor(payload, rawPayload, SOURCE_KEYS)) ||
    sourceFromTitle(title) ||
    (/instagram/i.test(action) ? "Instagram" : "");
  addField(metadataFields, "Source", source);
  addField(metadataFields, "Submitted", formatDateTime(valueFor(payload, rawPayload, SUBMITTED_KEYS)));
  addField(metadataFields, "Campaign", normalizeText(valueFor(payload, rawPayload, CAMPAIGN_KEYS)));
  addField(metadataFields, "Medium", normalizeText(valueFor(payload, rawPayload, MEDIUM_KEYS)));
  addField(metadataFields, "Instagram", normalizeText(valueFor(payload, rawPayload, INSTAGRAM_KEYS)));
  addField(metadataFields, "Conversation", normalizeText(valueFor(payload, rawPayload, CONVERSATION_KEYS)));
  addField(metadataFields, "Tags", extractTags(details));

  const fallbackText = !message
    ? normalizeText(
        isPayloadLog
          ? details.slice(0, details.search(/payload:\s*/i)).replace(/[.\s]+$/, "")
          : details,
        true,
      )
    : undefined;

  return {
    title,
    subtitle: action === title ? undefined : action,
    customerMessage: message || undefined,
    details: detailsFields,
    metadata: metadataFields,
    fallbackText,
    rawPayload,
    tone,
  };
};
