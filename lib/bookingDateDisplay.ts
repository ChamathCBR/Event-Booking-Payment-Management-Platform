import type { Booking } from '../types';

const DATE_ONLY_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
const DATE_PREFIX_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:T|$)/;

const dateOptions: Intl.DateTimeFormatOptions = {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
};

const dubaiDateOptions: Intl.DateTimeFormatOptions = {
    ...dateOptions,
    timeZone: 'Asia/Dubai',
};

const dubaiTimeOptions: Intl.DateTimeFormatOptions = {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Dubai',
};

const getYmdParts = (value: string) => {
    const match = value.trim().match(DATE_PREFIX_RE);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
    return { year, month, day };
};

const formatYmdAsDate = (value: string) => {
    const parts = getYmdParts(value);
    if (!parts) return null;
    const date = new Date(parts.year, parts.month - 1, parts.day);
    if (isNaN(date.getTime())) return null;
    return date.toLocaleDateString('en-GB', dateOptions);
};

export const isDateOnlyString = (value: unknown) => (
    typeof value === 'string' && DATE_ONLY_RE.test(value.trim())
);

export const hasTimeComponent = (value: unknown) => {
    if (typeof value === 'number') return Number.isFinite(value);
    if (typeof value !== 'string') return false;
    const trimmed = value.trim();
    if (!trimmed || isDateOnlyString(trimmed)) return false;
    return /T\d{1,2}:\d{2}/.test(trimmed) || /\b\d{1,2}:\d{2}/.test(trimmed);
};

const ymdInDubai = (value: string) => {
    const date = new Date(value);
    if (isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Dubai',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(date);
};

export const getBestReceivedDateValue = (booking: Pick<Booking, 'inquiryReceivedDate' | 'createdAt'>) => {
    const received = booking.inquiryReceivedDate?.trim();
    const createdAt = booking.createdAt?.trim();

    if (received && hasTimeComponent(received)) return received;

    if (received && isDateOnlyString(received) && createdAt && hasTimeComponent(createdAt)) {
        return ymdInDubai(createdAt) === received ? createdAt : received;
    }

    return received || createdAt || '';
};

export const getReceivedTimestampMs = (booking: Pick<Booking, 'inquiryReceivedDate' | 'createdAt' | 'date'>) => {
    const bestValue = getBestReceivedDateValue(booking);
    const value = bestValue || booking.date || '';
    if (!value) return 0;

    if (isDateOnlyString(value)) {
        const parts = getYmdParts(value);
        if (parts) return new Date(parts.year, parts.month - 1, parts.day).getTime();
    }

    const timestamp = new Date(value).getTime();
    return Number.isFinite(timestamp) ? timestamp : 0;
};

export const formatReceivedDateTime = (receivedValue?: string, createdAt?: string) => {
    const value = getBestReceivedDateValue({
        inquiryReceivedDate: receivedValue,
        createdAt,
    });

    if (!value) return 'Unknown';
    if (isDateOnlyString(value)) return formatYmdAsDate(value) || value;

    const date = new Date(value);
    if (isNaN(date.getTime())) return value;

    const formattedDate = date.toLocaleDateString('en-GB', dubaiDateOptions);
    const formattedTime = date.toLocaleTimeString('en-GB', dubaiTimeOptions).replace(/^24:/, '00:');
    return `${formattedDate}, ${formattedTime}`;
};

export const formatEventDate = (value?: string) => {
    const trimmed = value?.trim();
    if (!trimmed) return 'Date TBD';

    const dateOnly = formatYmdAsDate(trimmed);
    if (dateOnly) return dateOnly;

    const date = new Date(trimmed);
    if (isNaN(date.getTime())) return trimmed;
    return date.toLocaleDateString('en-GB', dateOptions);
};

export const formatEventDateTime = (booking: Pick<Booking, 'date' | 'time'>) => {
    const eventDate = formatEventDate(booking.date);
    const eventTime = booking.time?.trim();
    return eventTime ? `${eventDate} at ${eventTime}` : eventDate;
};
