"use strict";
var __spreadArray = (this && this.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildExtendedTimeline = buildExtendedTimeline;
exports.calculateTimelineDuration = calculateTimelineDuration;
exports.calculateEventEndTime = calculateEventEndTime;
exports.getOccupiedTrackSlots = getOccupiedTrackSlots;
exports.findOptimalExtraRaceSlot = findOptimalExtraRaceSlot;
/**
 * Builds an extended timeline that includes addon items (extra races, photographer)
 * merged into the base timeline in the correct positions.
 */
function buildExtendedTimeline(baseTimeline, addons, experience, groupSize) {
    var _a, _b;
    if (groupSize === void 0) { groupSize = 1; }
    if (!baseTimeline || baseTimeline.length === 0)
        return [];
    var extendedTimeline = __spreadArray([], baseTimeline, true);
    var safeAddons = addons || {};
    // Photographer spans concurrently at the start
    if ((safeAddons.photographer || 0) > 0) {
        extendedTimeline.unshift({
            id: 'photographer-addon',
            title: 'Photographer',
            description: "".concat(safeAddons.photographer, " Hour(s) coverage"),
            durationMinutes: safeAddons.photographer * 60,
            resourceId: 'arrival',
            isConcurrent: true,
            type: 'activity'
        });
    }
    // Extra Karting Races / Pac-Man Games added sequentially before food
    // Skip if the timeline already has addon blocks from syncAddonTimelineItems
    var alreadyHasExtraRaceAddons = extendedTimeline.some(function (item) { return item.id.startsWith('addon-extrarace-'); });
    if ((safeAddons.extraRace || 0) > 0 && !alreadyHasExtraRaceAddons) {
        var desiredExtraRaces = safeAddons.extraRace;
        var isPacMan = experience === 'Pac-Man Live';
        var CAPACITY = isPacMan ? 16 : 11;
        var titleBase_1 = isPacMan ? 'Extra Pac-Man Group Session' : 'Extra Group Race';
        var squadCount_1 = groupSize > 0 ? Math.ceil(groupSize / CAPACITY) : 1;
        var squads = [];
        var remaining = groupSize || 1;
        for (var i = 0; i < squadCount_1; i++) {
            var size = Math.ceil(remaining / (squadCount_1 - i));
            remaining -= size;
            squads.push({ id: i + 1, size: size });
        }
        var extraRaces_1 = [];
        var duration_1 = isPacMan ? 30 : 20;
        var _loop_1 = function (round) {
            squads.forEach(function (squad) {
                var desc = squadCount_1 > 1
                    ? "Squad ".concat(squad.id, " on Track (").concat(squad.size, " pax)")
                    : "Additional session (".concat(squad.size, " pax)");
                var itemTitle = squadCount_1 > 1 ? "Squad ".concat(squad.id, ": ").concat(titleBase_1) : titleBase_1;
                extraRaces_1.push({
                    id: "extra-race-".concat(round, "-").concat(squad.id),
                    title: itemTitle,
                    description: desc,
                    durationMinutes: duration_1,
                    resourceId: 'track',
                    isConcurrent: false,
                    type: 'activity'
                });
            });
        };
        for (var round = 1; round <= desiredExtraRaces; round++) {
            _loop_1(round);
        }
        var foodIndex = extendedTimeline.findIndex(function (item) { return item.type === 'food'; });
        var insertionIndex = foodIndex !== -1 ? foodIndex : extendedTimeline.length;
        extendedTimeline.splice.apply(extendedTimeline, __spreadArray([insertionIndex, 0], extraRaces_1, false));
    }
    // Extra Hyper Tag Sessions — skip if timeline already has addon blocks from syncAddonTimelineItems
    var alreadyHasHyperTagAddons = extendedTimeline.some(function (item) { return item.id.startsWith('addon-hypertag-') || item.id.startsWith('extra-hyper-tag-'); });
    if ((safeAddons.hyperTagSession || 0) > 0 && !alreadyHasHyperTagAddons) {
        var sessions = safeAddons.hyperTagSession;
        var extraHTs = [{
                id: "addon-hypertag-0",
                title: 'Extra Group Hyper Tag Session',
                description: "Additional Hyper Tag arena session (20 min)",
                durationMinutes: 20,
                resourceId: 'VR Arena',
                isConcurrent: false,
                type: 'activity'
            }];
        var baseHyperTagIdx = extendedTimeline.findIndex(function (item) { return item.title === 'Hyper Tag VR'; });
        if (baseHyperTagIdx !== -1) {
            var insertIdx = baseHyperTagIdx + 1;
            while (insertIdx < extendedTimeline.length &&
                (extendedTimeline[insertIdx].type === 'other' ||
                    ((_a = extendedTimeline[insertIdx].title) === null || _a === void 0 ? void 0 : _a.toLowerCase().includes('buffer')) ||
                    ((_b = extendedTimeline[insertIdx].title) === null || _b === void 0 ? void 0 : _b.toLowerCase().includes('reset')))) {
                insertIdx++;
            }
            extendedTimeline.splice.apply(extendedTimeline, __spreadArray([insertIdx, 0], extraHTs, false));
        }
        else {
            var foodIndex = extendedTimeline.findIndex(function (item) { return item.type === 'food'; });
            var insertionIndex = foodIndex !== -1 ? foodIndex : extendedTimeline.length;
            extendedTimeline.splice.apply(extendedTimeline, __spreadArray([insertionIndex, 0], extraHTs, false));
        }
    }
    return extendedTimeline;
}
/**
 * Calculates the total duration in minutes from a timeline, accounting for concurrent items.
 */
function calculateTimelineDuration(timeline) {
    if (!timeline || timeline.length === 0)
        return 0;
    var currentTime = 0;
    var lastStartTime = 0;
    timeline.forEach(function (item, index) {
        var isConc = item.isConcurrent;
        if (index === 0) {
            isConc = false;
        }
        else {
            if (timeline[index - 1].type !== 'activity') {
                isConc = false;
            }
        }
        var startTime = currentTime;
        if (isConc) {
            startTime = lastStartTime;
        }
        else {
            lastStartTime = currentTime;
        }
        if (!isConc) {
            currentTime += item.durationMinutes;
        }
        else {
            currentTime = Math.max(currentTime, startTime + item.durationMinutes);
        }
    });
    return currentTime;
}
/**
 * Calculates the event end time string (HH:MM in 24h format) from a base timeline,
 * addons, start time, and experience type.
 *
 * This is the single source of truth for end time display across the entire app.
 */
function calculateEventEndTime(baseTimeline, startTime, addons, experience, groupSize) {
    if (groupSize === void 0) { groupSize = 1; }
    if (!baseTimeline || baseTimeline.length === 0)
        return '';
    var extendedTimeline = buildExtendedTimeline(baseTimeline, addons, experience, groupSize);
    var totalMinutes = calculateTimelineDuration(extendedTimeline);
    var timeStr = startTime || '10:00';
    var parts = timeStr.split(':');
    if (parts.length < 2)
        return '';
    var date = new Date();
    date.setHours(Number(parts[0]), Number(parts[1]), 0, 0);
    date.setMinutes(date.getMinutes() + totalMinutes);
    return date.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' });
}
/**
 * Returns an array of occupied blocks (start and end times in minutes from midnight)
 * for the 'track' resource on a specific date, excluding the current booking.
 */
function getOccupiedTrackSlots(bookings, date, excludeBookingId) {
    var occupiedSlots = [];
    var relevantBookings = bookings.filter(function (b) {
        return b.date === date &&
            b.id !== excludeBookingId &&
            (b.status === 'confirmed' || b.status === 'proposal sent');
    });
    var getMinutes = function (timeStr) {
        var _a = timeStr.split(':').map(Number), h = _a[0], m = _a[1];
        return h * 60 + m;
    };
    relevantBookings.forEach(function (b) {
        var currentStart = getMinutes(b.time);
        if (!b.timeline || b.timeline.length === 0) {
            // Estimate track usage for confirmed bookings without explicitly generated timelines
            var estStart = currentStart + 20; // 20 min meet & greet
            var MAX_KARTS = 11;
            var MAX_PACMAN = 16;
            var sessions = 0;
            var sessionDuration = 20;
            if (b.experience === 'Chaos Karts') {
                sessions = Math.ceil(b.groupSize / MAX_KARTS);
                sessionDuration = 20;
            }
            else if (b.experience === 'Pac-Man Live') {
                sessions = Math.ceil(b.groupSize / MAX_PACMAN);
                sessionDuration = 30;
            }
            else if (b.experience === 'Both') {
                sessions = Math.ceil(b.groupSize / MAX_KARTS);
                sessionDuration = 20;
            }
            for (var i = 0; i < sessions; i++) {
                occupiedSlots.push({ start: estStart, end: estStart + sessionDuration });
                estStart += sessionDuration + 5; // adding 5min buffer
            }
            return;
        }
        var lastItemStart = currentStart;
        b.timeline.forEach(function (item) {
            var start, end;
            if (item.isConcurrent) {
                start = lastItemStart;
                end = start + item.durationMinutes;
            }
            else {
                start = currentStart;
                end = start + item.durationMinutes;
                lastItemStart = start;
                currentStart = end;
            }
            var isTrack = item.resourceId === 'track' ||
                item.title.toLowerCase().includes('karts') ||
                item.title.toLowerCase().includes('pac-man') ||
                item.title.toLowerCase().includes('race');
            if (isTrack) {
                occupiedSlots.push({ start: start, end: end });
            }
        });
    });
    return occupiedSlots;
}
/**
 * Finds the nearest available slot of `durationMinutes` starting from `defaultStartMinutes`.
 * Returns the delay required in minutes.
 */
function findOptimalExtraRaceSlot(defaultStartMinutes, durationMinutes, occupiedSlots) {
    var proposedStart = defaultStartMinutes;
    var MAX_DELAY = 180; // Try up to 3 hours later
    // Sort slots by start time to make stepping smarter
    var sortedSlots = __spreadArray([], occupiedSlots, true).sort(function (a, b) { return a.start - b.start; });
    var _loop_2 = function () {
        var proposedEnd = proposedStart + durationMinutes;
        var conflictingSlot = sortedSlots.find(function (slot) {
            return proposedStart < slot.end && proposedEnd > slot.start;
        });
        if (!conflictingSlot) {
            return { value: {
                    start: proposedStart,
                    delayMinutes: proposedStart - defaultStartMinutes
                } };
        }
        // Jump to the end of the conflicting slot
        proposedStart = conflictingSlot.end;
    };
    while (proposedStart < defaultStartMinutes + MAX_DELAY) {
        var state_1 = _loop_2();
        if (typeof state_1 === "object")
            return state_1.value;
    }
    // Fallback to default if no slot found after max delay (meaning it overlaps, but we proceed best-effort)
    return { start: defaultStartMinutes, delayMinutes: 0 };
}
