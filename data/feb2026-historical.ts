import { Booking, Gender, EventType, ExperienceType, InquirySource } from '../types';
// Browser-compatible deterministic hash (replaces Node crypto.createHash)
const simpleHash = (str: string): string => {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0) * 0x100000000 + (h1 >>> 0)).toString(16).toUpperCase();
};

const shortenId = (oldId: string) => simpleHash(oldId).slice(0, 7);

const b = (id: string, name: string, eventType: EventType, date: string, age: number, gender: Gender, groupSize: number, experience: ExperienceType, totalPrice: number, companyName = ''): Booking => ({
  id: shortenId(`hist-feb26-${id}`),
  createdAt: date,
  customer: { name, email: '', telephone: '' },
  celebrantName: eventType === 'Birthday' ? name : '',
  celebrantAge: age,
  celebrantGender: gender,
  companyName: eventType === 'Corporate' ? (companyName || name) : '',
  date,
  time: '12:00',
  eventType,
  groupSize,
  experience,
  source: 'Website Form' as InquirySource,
  totalPrice,
  pricePerPerson: totalPrice / groupSize,
  deposit: totalPrice,
  remainingPayment: 0,
  status: 'confirmed',
  confirmedDate: date,
  timeline: [],
  transactions: [],
  activityLog: [],
  isHistorical: true,
});

export const feb2026Historical: Booking[] = [
  b('hugo', 'Hugo', 'Birthday', '2026-02-01', 9, 'Male', 16, 'Chaos Karts', 5120),
  b('zayed', 'Zayed', 'Birthday', '2026-02-01', 12, 'Male', 9, 'Chaos Karts', 2990),
  b('ayaan', 'Ayaan', 'Birthday', '2026-02-01', 7, 'Male', 16, 'Pac-Man Live', 5120),
  b('yousef-feb01', 'Yousef', 'Birthday', '2026-02-01', 11, 'Male', 14, 'Pac-Man Live', 3980),
  b('procter-gamble', 'Procter & Gamble', 'Corporate', '2026-02-04', 0, '' as Gender, 19, 'Chaos Karts', 6650),
  b('rajveer', 'Rajveer', 'Birthday', '2026-02-06', 11, 'Male', 16, 'Chaos Karts', 5120),
  b('kaiser', 'Kaiser', 'Birthday', '2026-02-07', 10, 'Male', 8, 'Chaos Karts', 2660),
  b('zaavian', 'Zaavian', 'Birthday', '2026-02-07', 9, 'Male', 10, 'Chaos Karts', 3320),
  b('sergio', 'Sergio', 'Birthday', '2026-02-07', 11, 'Male', 20, 'Chaos Karts', 6440),
  b('mia-sophia', 'Mia Sophia', 'Birthday', '2026-02-07', 8, 'Female', 10, 'Chaos Karts', 3320),
  b('noah', 'Noah', 'Birthday', '2026-02-07', 9, 'Male', 26, 'Chaos Karts', 5880),
  b('joeseph', 'Joeseph', 'Birthday', '2026-02-07', 11, 'Male', 13, 'Chaos Karts', 3800),
  b('ayansh', 'Ayansh', 'Birthday', '2026-02-08', 8, 'Male', 45, 'Both', 17000),
  b('yousef-feb08', 'Yousef', 'Birthday', '2026-02-08', 12, 'Male', 18, 'Chaos Karts', 5780),
  b('jeremy-feb08', 'Jeremy', 'Birthday', '2026-02-08', 13, 'Male', 8, 'Chaos Karts', 2660),
  b('du', 'Du', 'Corporate', '2026-02-10', 0, '' as Gender, 70, 'Pac-Man Live', 24500),
  b('rayyan', 'Rayyan', 'Birthday', '2026-02-10', 15, 'Male', 8, 'Chaos Karts', 3780),
  b('gulf-insurance', 'Gulf Insurance', 'Corporate', '2026-02-10', 0, '' as Gender, 26, 'Chaos Karts', 5720),
  b('samar', 'Samar', 'Birthday', '2026-02-11', 10, 'Male', 16, 'Chaos Karts', 5450),
  b('sig', 'SIG', 'Corporate', '2026-02-12', 0, '' as Gender, 9, 'Chaos Karts', 2250),
  b('hsp-valves', 'HSP Valves', 'Corporate', '2026-02-12', 0, '' as Gender, 20, 'Chaos Karts', 6000),
  b('forsite-creative', 'Forsite Creative', 'Corporate', '2026-02-12', 0, '' as Gender, 13, 'Chaos Karts', 2250),
  b('ghassan', 'Ghassan', 'Birthday', '2026-02-13', 12, 'Male', 16, 'Chaos Karts', 5120),
  b('yousef-feb13', 'Yousef', 'Birthday', '2026-02-13', 10, 'Male', 20, 'Chaos Karts', 6440),
  b('malek-ahmed', 'Malek and Ahmed', 'Birthday', '2026-02-13', 12, 'Male', 9, 'Chaos Karts', 2720),
  b('levels-av', 'Levels AV', 'Corporate', '2026-02-13', 0, '' as Gender, 35, 'Chaos Karts', 12250),
  b('haus-haus', 'Haus & Haus', 'Corporate', '2026-02-13', 0, '' as Gender, 10, 'Chaos Karts', 2500),
  b('lana', 'Lana', 'Birthday', '2026-02-14', 9, 'Female', 10, 'Chaos Karts', 2990),
  b('adam', 'Adam', 'Birthday', '2026-02-14', 11, 'Male', 10, 'Chaos Karts', 3320),
  b('kabir', 'Kabir', 'Birthday', '2026-02-14', 10, 'Male', 10, 'Chaos Karts', 3320),
  b('samiksha', 'Samiksha', 'Birthday', '2026-02-14', 13, 'Female', 10, 'Chaos Karts', 3320),
  b('karim', 'Karim', 'Birthday', '2026-02-14', 10, 'Male', 16, 'Chaos Karts', 5120),
  b('jeremy-feb14', 'Jeremy', 'Birthday', '2026-02-14', 10, 'Male', 9, 'Chaos Karts', 2990),
  b('kyra', 'Kyra', 'Birthday', '2026-02-14', 10, 'Female', 10, 'Chaos Karts', 3320),
  b('lily', 'Lily', 'Birthday', '2026-02-14', 10, 'Female', 18, 'Chaos Karts', 5120),
  b('itamar', 'Itamar', 'Birthday', '2026-02-15', 11, 'Male', 30, 'Chaos Karts', 9000),
  b('amir', 'Amir', 'Birthday', '2026-02-15', 12, 'Male', 8, 'Both', 5120),
  b('larissa', 'Larissa', 'Birthday', '2026-02-15', 10, 'Female', 8, 'Chaos Karts', 2660),
  b('aisha', 'Aisha', 'Birthday', '2026-02-15', 0, 'Female', 12, 'Chaos Karts', 4170),
  b('michael', 'Michael', 'Birthday', '2026-02-15', 9, 'Male', 8, 'Chaos Karts', 3320),
  b('amir-sultan', 'Amir and Sultan', 'Birthday', '2026-02-15', 7, 'Male', 16, 'Chaos Karts', 5120),
  b('nora', 'Nora', 'Birthday', '2026-02-15', 9, 'Female', 19, 'Chaos Karts', 6110),
  b('hsbc', 'HSBC', 'Corporate', '2026-02-16', 0, '' as Gender, 7, 'Pac-Man Live', 2450),
  b('uos', 'UOS', 'Corporate', '2026-02-17', 0, '' as Gender, 17, 'Chaos Karts', 4250),
  b('ahaan', 'Ahaan', 'Birthday', '2026-02-20', 14, 'Male', 8, 'Chaos Karts', 2660),
  b('maanvik', 'Maanvik', 'Birthday', '2026-02-20', 12, 'Male', 8, 'Chaos Karts', 2660),
  b('porter', 'Porter', 'Birthday', '2026-02-21', 8, 'Male', 12, 'Chaos Karts', 2310),
  b('thomas', 'Thomas', 'Birthday', '2026-02-21', 17, 'Male', 8, 'Pac-Man Live', 2660),
  b('elena', 'Elena', 'Corporate', '2026-02-22', 0, '' as Gender, 11, 'Chaos Karts', 3110),
  b('cigna', 'Cigna', 'Corporate', '2026-02-26', 0, '' as Gender, 11, 'Chaos Karts', 3150),
  b('raoul', 'Raoul', 'Birthday', '2026-02-27', 11, 'Male', 8, 'Chaos Karts', 2660),
  b('matt', 'Matt', 'Birthday', '2026-02-28', 9, 'Male', 8, 'Chaos Karts', 2660),
  b('eric', 'Eric', 'Birthday', '2026-02-28', 9, 'Male', 18, 'Chaos Karts', 5780),
];
