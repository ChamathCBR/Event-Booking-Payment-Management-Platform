/// <reference types="vite/client" />

import { Booking, TimelineItem } from '../types';
import { authFetch } from '../lib/authFetch';

export type Content = { role: string; parts: { text: string }[] };

// Helper for retry logic with exponential backoff
async function withRetry<T>(fn: () => Promise<T>, retries = 2, delay = 1000): Promise<T> {
  try {
    return await fn();
  } catch (error: any) {
    const isRateLimit = error?.status === 429 || error?.code === 429 || error?.message?.includes('429');
    if (retries > 0 && isRateLimit) {
      await new Promise(resolve => setTimeout(resolve, delay));
      return withRetry(fn, retries - 1, delay * 2);
    }
    throw error;
  }
}


// --- Shared Logic for processing bookings ---
const addMinutes = (timeStr: string, minutes: number): string => {
  const [h, m] = timeStr.split(':').map(Number);
  const totalMinutes = h * 60 + m + minutes;
  const newH = Math.floor(totalMinutes / 60) % 24;
  const newM = totalMinutes % 60;
  return `${String(newH).padStart(2, '0')}:${String(newM).padStart(2, '0')}`;
};

const processBookingForAI = (b: Booking) => {
  let currentStart = b.time;
  let lastItemStart = b.time;

  // Fallback for legacy bookings without explicit timelines
  let bTimeline = b.timeline && b.timeline.length > 0 ? b.timeline : [
    {
      id: `fallback-${b.id}`,
      title: `${b.experience || 'Experience'} Session`,
      durationMinutes: 120,
      type: 'activity',
      resourceId: b.experience === 'Chaos Karts' || b.experience === 'Pac-Man Live' ? 'track' : 'arena-1'
    } as TimelineItem
  ];

  // Sanitize generic/old resource IDs
  if (b.experience?.toLowerCase().includes('hyper tag') || bTimeline.some((i: any) => i.title.toLowerCase().includes('hyper tag'))) {
    bTimeline = bTimeline.map((t: any) => {
        if (t.resourceId === 'vr-arena') return { ...t, resourceId: 'arena-2' };
        if (t.resourceId === 'arena') return { ...t, resourceId: 'arena-1' };
        return t;
    });
  }

  const detailedTimeline = bTimeline.map(item => {
    let start, end;
    if (item.isConcurrent) {
      start = lastItemStart;
      end = addMinutes(start, item.durationMinutes);
    } else {
      start = currentStart;
      end = addMinutes(start, item.durationMinutes);
      lastItemStart = start;
      currentStart = end; // Advance start time for next item
    }

    // Default legacy bookings (type 'food') to 'party-room-1' if undefined
    let resourceId = item.resourceId;
    if (item.type === 'food' && !resourceId) {
      resourceId = 'party-room-1';
    }
    // Infer resource for items without explicit IDs (backward compatibility)
    if (!resourceId) {
      if (item.title.toLowerCase().includes('karts')) resourceId = 'track';
      else if (item.title.toLowerCase().includes('hyper tag') || item.title.toLowerCase().includes('pac-man')) resourceId = 'arena-1';
    }

    return {
      id: item.id,
      title: item.title,
      type: item.type,
      durationMinutes: item.durationMinutes,
      resourceId: resourceId,
      start,
      end,
      isConcurrent: item.isConcurrent || false
    };
  });

  return {
    id: b.id,
    experience: b.experience,
    time: b.time,
    timeline: detailedTimeline
  };
};

export const checkSchedulingConflicts = async (
  currentBooking: Booking,
  allBookings: Booking[]
): Promise<{ hasConflict: boolean; message: string }> => {
  // Filter for confirmed bookings on the same date, excluding current
  const relevantBookings = allBookings.filter(b =>
    b.date === currentBooking.date &&
    b.id !== currentBooking.id &&
    (b.status === 'confirmed' || b.status === 'proposal sent')
  );

  const payload = {
    proposedBooking: processBookingForAI(currentBooking),
    existingBookings: relevantBookings.map(processBookingForAI)
  };

  const systemInstruction = `
    You are a sophisticated scheduling conflict detection engine for 'Active Games' entertainment venue.
    
    RESOURCES & CONSTRAINTS:
    1. "Party Rooms": 'party-room-1' (Max 1 group), 'party-room-2' (Max 1 group). 'party-room-full' takes up both Party Room 1 and Party Room 2 (Meaning if party-room-full is booked, party-room-1 and party-room-2 cannot be booked, and vice versa).
    2. "Chaos Karts Track" ('track'): Max 1 group (Capacity 11). Bookings > 11 people must be split into multiple sessions.
    3. "Titanic Arena" ('arena-1'): Max 1 group.
    4. "VR Arena" ('arena-2'): Max 1 group.
    
    ANALYSIS RULES:
    - Check for time overlaps on specific resources.
    - If a proposed item uses 'party-room-1' and it overlaps with an existing booking using 'party-room-1', it is a conflict.
    - 'arena-1' and 'arena-2' each allow Max 1 group. Conflict if > 1 existing group uses it.

    OUTPUT:
    Return JSON: { hasConflict: boolean, message: string }
  `;

  // Create the API call promise
  const apiCall = async () => {
    try {
      const response = await withRetry(() => authFetch('/api/gemini/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'gemini-1.5-flash', // Use Flash for speed
            contents: JSON.stringify(payload),
            config: {
                systemInstruction: systemInstruction,
                thinkingConfig: { thinkingBudget: 0 }, // Disable thinking to minimize latency
                responseMimeType: "application/json",
                responseSchema: {
                  type: "OBJECT",
                  properties: {
                    hasConflict: { type: "BOOLEAN" },
                    message: { type: "STRING" },
                  },
                },
            }
          })
      }).then(async res => {
          if (!res.ok) throw new Error(`API Error: ${res.statusText}`);
          return res.json();
      }));

      const result = JSON.parse(response.text || '{}');
      return {
        hasConflict: result.hasConflict ?? false,
        message: result.message || "Analysis complete."
      };
    } catch (error: any) {
      if (error?.status === 429 || error?.code === 429 || error?.message?.includes('429')) {
        return { hasConflict: false, message: "Could not verify — scheduling check unavailable. Please review manually." };
      }
      console.error("AI Check Failed:", error);
      return { hasConflict: false, message: "Could not verify — scheduling check unavailable. Please review manually." };
    }
  };

  // Create a timeout promise (4.5s to be safe under the 5s UI target)
  const timeoutPromise = new Promise<{ hasConflict: boolean; message: string }>((resolve) => {
    setTimeout(() => {
      resolve({ hasConflict: false, message: "Could not verify — scheduling check unavailable. Please review manually." });
    }, 4500);
  });

  return Promise.race([apiCall(), timeoutPromise]);
};

export const resolveSchedulingConflicts = async (
  currentBooking: Booking,
  allBookings: Booking[]
): Promise<TimelineItem[] | null> => {
  const relevantBookings = allBookings.filter(b =>
    b.date === currentBooking.date &&
    b.id !== currentBooking.id &&
    (b.status === 'confirmed' || b.status === 'proposal sent')
  );

  const payload = {
    currentSchedule: processBookingForAI(currentBooking),
    otherBookings: relevantBookings.map(processBookingForAI)
  };

  const systemInstruction = `
    You are an expert Scheduling Algorithm for 'Active Games'.
    
    YOUR GOAL:
    Reorder the 'currentSchedule.timeline' items AND/OR change their 'resourceId' to eliminate overlaps with 'otherBookings'.
    
    CONSTRAINTS:
    1. You CANNOT change the duration of items.
    2. You CANNOT remove items.
    3. You CAN change the order of items, EXCEPT for 'food' / 'Party Room' items. 'food' / 'Party Room' items MUST always be the absolute final activity in the timeline for birthday events.
    4. You CAN swap 'party-room-1' <-> 'party-room-2', but NOT with 'party-room-full'. 'party-room-full' blocks both.
    5. 'track' capacity is 1. 'arena-1' capacity is 1. 'arena-2' capacity is 1.
    6. 'Registration & Briefing' or 'Arrival' items MUST always be the absolute first activity in the timeline. You cannot move these from the start.
    7. Bookings of a group size of over 11 people will have 2 sessions of chaos karts and hyper tag with the group divided in half (maintained as separate items).
    
    OUTPUT:
    Return ONLY the modified 'timeline' array in JSON format. 
    The order of the array determines the sequence of events starting at the booking time.
    VERY IMPORTANT: If you need to make items happen at the same time, set 'isConcurrent: true' for the SECOND item. 
    Concurrent items share the same start time as the item PRECEDING them.
  `;

  // Define the schema for the TimelineItem array
  const timelineItemSchema = {
    type: "ARRAY",
    items: {
      type: "OBJECT",
      properties: {
        id: { type: "STRING" },
        title: { type: "STRING" },
        durationMinutes: { type: "INTEGER" },
        type: { type: "STRING", enum: ['activity', 'food', 'arrival', 'other'] },
        description: { type: "STRING", nullable: true },
        resourceId: { type: "STRING", nullable: true },
        isConcurrent: { type: "BOOLEAN", nullable: true }
      },
      required: ['id', 'title', 'durationMinutes', 'type']
    }
  };

  const apiCall = async () => {
    try {
      console.log("Auto-resolve API call starting with payload:", JSON.stringify(payload));
      const response = await withRetry(() => authFetch('/api/gemini/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'gemini-1.5-flash',
            contents: JSON.stringify(payload),
            config: {
                systemInstruction: systemInstruction,
                thinkingConfig: { thinkingBudget: 0 },
                responseMimeType: "application/json",
                responseSchema: timelineItemSchema
            }
          })
      }).then(async res => {
          if (!res.ok) throw new Error(`API Error: ${res.statusText}`);
          return res.json();
      }));

      if (!response.text) {
        console.error("Auto-resolve: Empty response from AI");
        return null;
      }

      console.log("Auto-resolve: Raw AI response:", response.text);
      const result = JSON.parse(response.text);
      if (Array.isArray(result)) {
        return result;
      } else if (result && typeof result === 'object' && Array.isArray(result.timeline)) {
        return result.timeline;
      }

      return null;

    } catch (error) {
      console.error("Auto-resolve API failed:", error);
      return null;
    }
  };

  // 10 second timeout constraint
  const timeoutPromise = new Promise<TimelineItem[] | null>((resolve) => {
    setTimeout(() => {
      resolve(null);
    }, 10000);
  });

  return Promise.race([apiCall(), timeoutPromise]);
};

export const chatWithBookingData = async (
  message: string,
  bookings: Booking[],
  history: Content[]
): Promise<string> => {
  // Minify booking data to essential fields to save context if needed, 
  // though gemini-3-pro has 2M context so full object is fine. 
  // We'll strip timeline details slightly to be cleaner.
  const dataContext = bookings.map(b => ({
    id: b.id,
    customerName: b.customer.name,
    date: b.date,
    time: b.time,
    status: b.status,
    experience: b.experience,
    groupSize: b.groupSize,
    totalPrice: b.totalPrice,
    eventType: b.eventType,
    paid: Number(b.deposit) || 0,
    remaining: b.remainingPayment || 0
  }));

  const systemInstruction = `
    You are 'Chip-E', the intelligent analytics assistant for the Active Games booking dashboard.
    
    OBJECTIVE:
    Answer user questions based *strictly* on the provided booking data. Provide insights, summaries, and lookups.

    DATA ACCESS:
    You have access to the following live bookings:
    ${JSON.stringify(dataContext, null, 2)}

    CAPABILITIES:
    1. **Lookup**: Find booking details by name, ID, or date.
    2. **Aggregations**: Calculate total revenue (sum of totalPrice), count bookings by status/type, sum group sizes.
    3. **Analytics**: Identify busiest days, average group size, revenue trends.
    4. **Filtering**: "Show me all confirmed corporate events".

    RULES:
    - Respond in a helpful, concise, and professional tone.
    - If the user asks about data not present (e.g. "what is the weather"), politely decline.
    - Use Markdown for formatting tables or lists.
    - Status 'confirmed' means the booking is active. 'inquiry' means it is pending. 'declined' is cancelled.
    - Revenue is 'totalPrice'.
    - Bookings of a group size of over 11 people will have 2 sessions of chaos karts and hyper tag with the group divided in half.
  `;

  try {
    const contents: Content[] = [
      ...history,
      { role: 'user', parts: [{ text: message }] }
    ];

    const response = await withRetry(() => authFetch('/api/gemini/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            model: 'gemini-1.5-pro',
            contents: contents,
            config: {
                systemInstruction: systemInstruction,
            }
        })
    }).then(async res => {
        if (!res.ok) throw new Error(`API Error: ${res.statusText}`);
        return res.json();
    }));

    return response.text || "I didn't get a response.";
  } catch (error: any) {
    console.error("Chat Error:", error);
    return "I'm having trouble analyzing the data right now. Please try again.";
  }
};
