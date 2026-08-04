import { describe, expect, it } from "vitest";
import { summarizeLeadActivityLog } from "../lib/leadCommunication";
import type { ActivityLog } from "../types";

const baseLog: ActivityLog = {
  id: "log-1",
  date: "2026-05-22T15:57:12.000Z",
  user: "System",
  action: "Inquiry Created",
};

describe("summarizeLeadActivityLog", () => {
  it("turns a truncated website payload into a call-ready inquiry summary", () => {
    const summary = summarizeLeadActivityLog({
      ...baseLog,
      details:
        'New Birthday inquiry via Google Search. Payload: {"_date":"2026-05-22T15:57:12.000Z","ad_id":"","city":"","company":"","contact_person":"Jane Example","date":"2026-06-06T00:00:00.000Z","email":"jane.example@example.com","experience":"Chaos Karts UAE","fbclid":"","gclid":"","message":"","number_people":10,"phone_number":501234567,"purpose":"","textarea":"Hi \\r\\nI would like to enquire about birthday celebrations for my daughter who will be turning 10.\\r\\nAlso what are the availabilities for June 6th please.","time":"","utm_campaign":"","utm_cont',
    });

    expect(summary.title).toBe("New Birthday inquiry via Google Search");
    expect(summary.customerMessage).toBe(
      "Hi\nI would like to enquire about birthday celebrations for my daughter who will be turning 10.\nAlso what are the availabilities for June 6th please.",
    );
    expect(summary.details).toEqual(
      expect.arrayContaining([
        { label: "Contact", value: "Jane Example" },
        { label: "Phone", value: "+971 50 123 4567" },
        { label: "Email", value: "jane.example@example.com" },
        { label: "Event date", value: "Jun 6, 2026" },
        { label: "Guests", value: "10 guests" },
        { label: "Experience", value: "Chaos Karts UAE" },
        { label: "Event type", value: "Birthday" },
      ]),
    );
    expect(summary.metadata).toEqual(
      expect.arrayContaining([
        { label: "Source", value: "Google Search" },
      ]),
    );
  });

  it("keeps inbound customer messages readable without showing system noise", () => {
    const summary = summarizeLeadActivityLog({
      ...baseLog,
      action: "Inbound Customer Message",
      details: "Can you do June 6 at 4pm?\nIs food included?",
    });

    expect(summary.title).toBe("Customer message");
    expect(summary.customerMessage).toBe("Can you do June 6 at 4pm?\nIs food included?");
    expect(summary.fallbackText).toBeUndefined();
  });

  it("extracts Instagram context from Revio payload logs", () => {
    const summary = summarizeLeadActivityLog({
      ...baseLog,
      action: "Instagram Lead Created",
      details:
        'Imported from Revio. Tags: Qualified, Birthday. Payload: {"contact":{"name":"Reem","phone":"+971 50 111 2222","instagram":"reem.uae"},"conversation":{"id":"conv_123"},"message":{"text":"Birthday for 12 kids at Pac-Man tomorrow"}}',
    });

    expect(summary.title).toBe("Instagram lead from Revio");
    expect(summary.customerMessage).toBe("Birthday for 12 kids at Pac-Man tomorrow");
    expect(summary.details).toEqual(
      expect.arrayContaining([
        { label: "Contact", value: "Reem" },
        { label: "Phone", value: "+971 50 111 2222" },
      ]),
    );
    expect(summary.metadata).toEqual(
      expect.arrayContaining([
        { label: "Source", value: "Instagram" },
        { label: "Instagram", value: "reem.uae" },
        { label: "Conversation", value: "conv_123" },
        { label: "Tags", value: "Qualified, Birthday" },
      ]),
    );
  });
});
