import { Booking, TimelineItem } from '../types';
import { isCorporateEvent, isSchoolEvent } from '../store/shared';
export const generateTimelineItems = (booking: Booking, allBookings: Booking[] = []): TimelineItem[] => {
  const items: TimelineItem[] = [];
  const MAX_KARTS = 11;
  const MAX_PACMAN = 16;
  let idCounter = 1;

  let alternateOrder = false;
  let alternateRoom = false;

  if (allBookings && allBookings.length > 0) {
    const overlapping = allBookings.filter(b => 
      b.id !== booking.id && 
      b.date === booking.date && 
      b.time === booking.time &&
      b.timeline && b.timeline.length > 0 &&
      (b.status === 'confirmed' || b.status === 'proposal sent')
    );

    if (overlapping.length > 0) {
      const hasTrackFirst = overlapping.some(b => {
        const firstActivity = b.timeline?.find(t => t.type === 'activity');
        return firstActivity && firstActivity.resourceId === 'track';
      });

      if (hasTrackFirst) {
        alternateOrder = true;
      }

      const usedRooms = overlapping.flatMap(b => 
        b.timeline?.filter(t => t.type === 'food').map(t => t.resourceId) || []
      );
      if (usedRooms.includes('party-room-1') && !usedRooms.includes('party-room-2')) {
        alternateRoom = true;
      }
    }
  }

  const addBuffer = (resourceId: string, isConcurrent = false) => {
    items.push({
      id: `buffer-${idCounter++}`,
      title: 'Reset / Buffer',
      durationMinutes: 5,
      type: 'other',
      resourceId: resourceId,
      isConcurrent: isConcurrent,
      description: 'Sanitization & Reset'
    });
  };

  items.push({
    id: `item-${idCounter++}`,
    title: 'Registration & Briefing',
    durationMinutes: booking.experience === 'Pac-Man Live' ? 30 : 20,
    type: 'arrival',
    description: 'Check-in, waiver signing, and briefing'
  });

  if (booking.experience === 'Venue Bookout') {
    items.push({
      id: `item-${idCounter++}`,
      title: 'Exclusive Venue Bookout',
      durationMinutes: (booking.bookedHours || 2) * 60,
      type: 'activity',
      description: 'Exclusive access to all venue facilities',
      resourceId: 'all'
    });
  } else if (booking.experience === 'Chaos Karts') {
    if (booking.groupSize <= MAX_KARTS) {
      if (alternateOrder) {
        items.push({
          id: `item-${idCounter++}`,
          title: 'Hyper Tag VR',
          durationMinutes: 40,
          type: 'activity',
          description: 'Full group interactive gaming arena',
          resourceId: 'arena-1'
        });

        addBuffer('arena-1');

        items.push({
          id: `item-${idCounter++}`,
          title: 'Chaos Karts',
          durationMinutes: 20,
          type: 'activity',
          resourceId: 'track'
        });
      } else {
        items.push({
          id: `item-${idCounter++}`,
          title: 'Chaos Karts',
          durationMinutes: 20,
          type: 'activity',
          resourceId: 'track'
        });

        addBuffer('track');

        items.push({
          id: `item-${idCounter++}`,
          title: 'Hyper Tag VR',
          durationMinutes: 40,
          type: 'activity',
          description: 'Full group interactive gaming arena',
          resourceId: 'arena-1'
        });
      }
    } else {
      const squadCount = Math.ceil(booking.groupSize / MAX_KARTS);

      const squads: { id: number; size: number }[] = [];
      let remaining = booking.groupSize;
      for (let i = 0; i < squadCount; i++) {
        const size = Math.ceil(remaining / (squadCount - i));
        remaining -= size;
        squads.push({ id: i + 1, size });
      }

      if (squadCount === 2) {
        items.push({
          id: `item-${idCounter++}`,
          title: `Squad 1: Chaos Karts`,
          durationMinutes: 20,
          type: 'activity',
          description: `Squad 1 on Track (${squads[0].size} pax)`,
          resourceId: 'track'
        });

        items.push({
          id: `item-${idCounter++}`,
          title: `Squad 2: Hyper Tag Session 1`,
          durationMinutes: 20,
          type: 'activity',
          description: `Squad 2 in Arena (${squads[1].size} pax)`,
          resourceId: 'arena-1',
          isConcurrent: true
        });

        addBuffer('track');

        items.push({
          id: `item-${idCounter++}`,
          title: `Squad 2: Chaos Karts`,
          durationMinutes: 20,
          type: 'activity',
          description: `Squad 2 on Track (${squads[1].size} pax)`,
          resourceId: 'track'
        });

        items.push({
          id: `item-${idCounter++}`,
          title: `Squad 1: Hyper Tag Session 1`,
          durationMinutes: 20,
          type: 'activity',
          description: `Squad 1 in Arena (${squads[0].size} pax)`,
          resourceId: 'arena-1',
          isConcurrent: true
        });

        addBuffer('track');

        items.push({
          id: `item-${idCounter++}`,
          title: 'Hyper Tag Session 2 (Everyone)',
          durationMinutes: 20,
          type: 'activity',
          description: 'Final gaming session for all squads',
          resourceId: 'arena-1'
        });

      } else {
        squads.forEach((squad, index) => {
          const htSquadIndex = (index + 1) % squadCount;
          const htSquad = squads[htSquadIndex];

          let secondHtSquad = null;

          if (squadCount > 2) {
            const secondHtIndex = (index + 2) % squadCount;
            if (secondHtIndex !== index) {
              secondHtSquad = squads[secondHtIndex];
            }
          }

          let breakDesc = '';
          const activeIndices = [index, htSquadIndex];
          if (secondHtSquad) activeIndices.push((index + 2) % squadCount);

          let idleSquads = squads.filter((_, idx) => !activeIndices.includes(idx));

          let vrSquad = null;
          let vrPax = 0;
          let titanicPax = htSquad.size + (secondHtSquad ? secondHtSquad.size : 0);

          if (booking.groupSize >= 40) {
            if (idleSquads.length > 0) {
              vrSquad = idleSquads[0];
              vrPax = Math.min(10, vrSquad.size);
              titanicPax += (vrSquad.size - vrPax);
              idleSquads = idleSquads.slice(1);
            } else if (secondHtSquad) {
              vrSquad = secondHtSquad;
              vrPax = Math.min(10, vrSquad.size);
              titanicPax = htSquad.size + (vrSquad.size - vrPax);
            }
          }

          if (idleSquads.length > 0) {
            breakDesc = ` (Squad ${idleSquads.map(s => s.id).join(' & ')} on Break)`;
          }

          items.push({
            id: `item-${idCounter++}`,
            title: `Squad ${squad.id}: Chaos Karts`,
            durationMinutes: 20,
            type: 'activity',
            description: `Squad ${squad.id} on Track (${squad.size} pax)${breakDesc}`,
            resourceId: 'track'
          });

          if (secondHtSquad || (vrSquad && titanicPax > htSquad.size)) {
            const extraSquadId = secondHtSquad ? secondHtSquad.id : vrSquad!.id;
            items.push({
              id: `item-${idCounter++}`,
              title: `Squads ${Math.min(htSquad.id, extraSquadId)} & ${Math.max(htSquad.id, extraSquadId)}: Hyper Tag Session`,
              durationMinutes: 20,
              type: 'activity',
              description: `Squads ${Math.min(htSquad.id, extraSquadId)} & ${Math.max(htSquad.id, extraSquadId)} in Titanic Arena (${titanicPax} pax)`,
              resourceId: 'arena-1',
              isConcurrent: true
            });
          } else {
            items.push({
              id: `item-${idCounter++}`,
              title: `Squad ${htSquad.id}: Hyper Tag Session`,
              durationMinutes: 20,
              type: 'activity',
              description: `Squad ${htSquad.id} in Titanic Arena (${titanicPax} pax)`,
              resourceId: 'arena-1',
              isConcurrent: true
            });
          }

          if (vrSquad) {
            items.push({
              id: `item-${idCounter++}`,
              title: `Squad ${vrSquad.id}: VR Arena Session`,
              durationMinutes: 20,
              type: 'activity',
              description: `Squad ${vrSquad.id} in VR Room 2 (${vrPax} pax)`,
              resourceId: 'arena-2',
              isConcurrent: true
            });
          }
          
          if (index < squads.length - 1) {
            addBuffer('track');
          }
        });
      }
    }
  } else if (booking.experience === 'Pac-Man Live') {
    if (booking.groupSize <= MAX_PACMAN) {
      if (alternateOrder) {
        items.push({
          id: `item-${idCounter++}`,
          title: 'Hyper Tag VR',
          durationMinutes: 40,
          type: 'activity',
          description: 'Full group interactive gaming arena',
          resourceId: 'arena-1'
        });

        addBuffer('arena-1');

        items.push({
          id: `item-${idCounter++}`,
          title: 'Pac-Man Live Experience',
          durationMinutes: 30,
          type: 'activity',
          resourceId: 'track'
        });
      } else {
        items.push({
          id: `item-${idCounter++}`,
          title: 'Pac-Man Live Experience',
          durationMinutes: 30,
          type: 'activity',
          resourceId: 'track'
        });

        addBuffer('track');

        items.push({
          id: `item-${idCounter++}`,
          title: 'Hyper Tag VR',
          durationMinutes: 40,
          type: 'activity',
          description: 'Full group interactive gaming',
          resourceId: 'arena-1'
        });
      }
    } else {
      const squadCount = Math.ceil(booking.groupSize / MAX_PACMAN);
      const squads: { id: number; size: number }[] = [];
      let remaining = booking.groupSize;
      for (let i = 0; i < squadCount; i++) {
        const size = Math.ceil(remaining / (squadCount - i));
        remaining -= size;
        squads.push({ id: i + 1, size });
      }

      if (squadCount === 2) {
        items.push({
          id: `item-${idCounter++}`,
          title: `Squad 1: Pac-Man Live`,
          durationMinutes: 30,
          type: 'activity',
          description: `Squad 1 on Gaming Arena (${squads[0].size} pax)`,
          resourceId: 'track'
        });
        items.push({
          id: `item-${idCounter++}`,
          title: `Squad 2: Hyper Tag`,
          durationMinutes: 30,
          type: 'activity',
          description: `Squad 2 in Titanic Arena (${squads[1].size} pax)`,
          resourceId: 'arena-1',
          isConcurrent: true
        });

        addBuffer('track');

        items.push({
          id: `item-${idCounter++}`,
          title: `Squad 2: Pac-Man Live`,
          durationMinutes: 30,
          type: 'activity',
          description: `Squad 2 on Gaming Arena (${squads[1].size} pax)`,
          resourceId: 'track'
        });
        items.push({
          id: `item-${idCounter++}`,
          title: `Squad 1: Hyper Tag`,
          durationMinutes: 30,
          type: 'activity',
          description: `Squad 1 in Titanic Arena (${squads[0].size} pax)`,
          resourceId: 'arena-1',
          isConcurrent: true
        });

      } else {
        squads.forEach((squad, index) => {
          const htSquadIndex = (index + 1) % squadCount;
          const htSquad = squads[htSquadIndex];

          let secondHtSquad = null;
          if (squadCount > 2) {
            const secondHtIndex = (index + 2) % squadCount;
            if (secondHtIndex !== index) {
              secondHtSquad = squads[secondHtIndex];
            }
          }

          let breakDesc = '';
          const activeIndices = [index, htSquadIndex];
          if (secondHtSquad) activeIndices.push((index + 2) % squadCount);

          let idleSquads = squads.filter((_, idx) => !activeIndices.includes(idx));

          let vrSquad = null;
          let vrPax = 0;
          let titanicPax = htSquad.size + (secondHtSquad ? secondHtSquad.size : 0);

          if (booking.groupSize >= 40) {
            if (idleSquads.length > 0) {
              vrSquad = idleSquads[0];
              vrPax = Math.min(10, vrSquad.size);
              titanicPax += (vrSquad.size - vrPax);
              idleSquads = idleSquads.slice(1);
            } else if (secondHtSquad) {
              vrSquad = secondHtSquad;
              vrPax = Math.min(10, vrSquad.size);
              titanicPax = htSquad.size + (vrSquad.size - vrPax);
            }
          }

          if (idleSquads.length > 0) {
            breakDesc = ` (Squad ${idleSquads.map(s => s.id).join(' & ')} on Break)`;
          }

          items.push({
            id: `item-${idCounter++}`,
            title: `Squad ${squad.id}: Pac-Man Live`,
            durationMinutes: 30,
            type: 'activity',
            description: `Squad ${squad.id} on Gaming Arena (${squad.size} pax)${breakDesc}`,
            resourceId: 'track'
          });

          if (secondHtSquad || (vrSquad && titanicPax > htSquad.size)) {
            const extraSquadId = secondHtSquad ? secondHtSquad.id : vrSquad!.id;
            items.push({
              id: `item-${idCounter++}`,
              title: `Squads ${Math.min(htSquad.id, extraSquadId)} & ${Math.max(htSquad.id, extraSquadId)}: Hyper Tag Session`,
              durationMinutes: 30,
              type: 'activity',
              description: `Squads ${Math.min(htSquad.id, extraSquadId)} & ${Math.max(htSquad.id, extraSquadId)} in Titanic Arena (${titanicPax} pax)`,
              resourceId: 'arena-1',
              isConcurrent: true
            });
          } else {
            items.push({
              id: `item-${idCounter++}`,
              title: `Squad ${htSquad.id}: Hyper Tag Session`,
              durationMinutes: 30,
              type: 'activity',
              description: `Squad ${htSquad.id} in Titanic Arena (${titanicPax} pax)`,
              resourceId: 'arena-1',
              isConcurrent: true
            });
          }

          if (vrSquad) {
            items.push({
              id: `item-${idCounter++}`,
              title: `Squad ${vrSquad.id}: VR Arena Session`,
              durationMinutes: 30,
              type: 'activity',
              description: `Squad ${vrSquad.id} in VR Room 2 (${vrPax} pax)`,
              resourceId: 'arena-2',
              isConcurrent: true
            });
          }

          if (index < squads.length - 1) {
            addBuffer('track');
          }
        });
      }
    }
  } else if (booking.experience === 'Hyper Tag') {
    if (booking.groupSize > 20) {
      const size2 = Math.min(10, Math.floor(booking.groupSize / 2));
      const size1 = booking.groupSize - size2;
      items.push({
        id: `item-${idCounter++}`,
        title: 'Hyper Tag VR (Titanic Arena)',
        durationMinutes: 40,
        type: 'activity',
        description: `Group 1 in Titanic Arena (${size1} pax)`,
        resourceId: 'arena-1',
        isConcurrent: true
      });
      items.push({
        id: `item-${idCounter++}`,
        title: 'Hyper Tag VR (VR Arena)',
        durationMinutes: 40,
        type: 'activity',
        description: `Group 2 in VR Arena (${size2} pax)`,
        resourceId: 'arena-2',
        isConcurrent: true
      });
    } else {
      items.push({
        id: `item-${idCounter++}`,
        title: 'Hyper Tag VR',
        durationMinutes: 40,
        type: 'activity',
        description: 'Full group interactive gaming arena',
        resourceId: 'arena-1'
      });
    }
  } else if (booking.experience === 'Both') {
    if (booking.groupSize <= MAX_KARTS) {
      if (alternateOrder) {
        items.push({
          id: `item-${idCounter++}`,
          title: 'Hyper Tag VR',
          durationMinutes: 40,
          type: 'activity',
          description: 'Full group interactive gaming arena',
          resourceId: 'arena-1'
        });

        addBuffer('arena-1');

        items.push({
          id: `item-${idCounter++}`,
          title: 'Chaos Karts',
          durationMinutes: 20,
          type: 'activity',
          resourceId: 'track'
        });

        addBuffer('track');

        items.push({
          id: `item-${idCounter++}`,
          title: 'Pac-Man Live Experience',
          durationMinutes: 30,
          type: 'activity',
          resourceId: 'track'
        });
      } else {
        items.push({
          id: `item-${idCounter++}`,
          title: 'Chaos Karts',
          durationMinutes: 20,
          type: 'activity',
          resourceId: 'track'
        });

        addBuffer('track');

        items.push({
          id: `item-${idCounter++}`,
          title: 'Pac-Man Live Experience',
          durationMinutes: 30,
          type: 'activity',
          resourceId: 'track'
        });

        addBuffer('track');

        items.push({
          id: `item-${idCounter++}`,
          title: 'Hyper Tag VR',
          durationMinutes: 40,
          type: 'activity',
          description: 'Full group interactive gaming arena',
          resourceId: 'arena-1'
        });
      }
    } else {
      // Create squads based on max karts and sequence them
      const squadCount = Math.ceil(booking.groupSize / MAX_KARTS);
      const squads: { id: number; size: number }[] = [];
      let remaining = booking.groupSize;
      for (let i = 0; i < squadCount; i++) {
        const size = Math.ceil(remaining / (squadCount - i));
        remaining -= size;
        squads.push({ id: i + 1, size });
      }

      squads.forEach((squad, index) => {
        const htSquadIndex = (index + 1) % squadCount;
        const htSquad = squads[htSquadIndex];

        let secondHtSquad = null;
        if (squadCount > 2) {
          const secondHtIndex = (index + 2) % squadCount;
          if (secondHtIndex !== index) {
            secondHtSquad = squads[secondHtIndex];
          }
        }

        let breakDesc = '';
        const activeIndices = [index, htSquadIndex];
        if (secondHtSquad) activeIndices.push((index + 2) % squadCount);

        let idleSquads = squads.filter((_, idx) => !activeIndices.includes(idx));

        let vrSquad = null;
        let vrPax = 0;
        let titanicPax = htSquad.size + (secondHtSquad ? secondHtSquad.size : 0);

        if (booking.groupSize >= 40) {
          if (idleSquads.length > 0) {
            vrSquad = idleSquads[0];
            vrPax = Math.min(10, vrSquad.size);
            titanicPax += (vrSquad.size - vrPax);
            idleSquads = idleSquads.slice(1);
          } else if (secondHtSquad) {
            vrSquad = secondHtSquad;
            vrPax = Math.min(10, vrSquad.size);
            titanicPax = htSquad.size + (vrSquad.size - vrPax);
          }
        }

        if (idleSquads.length > 0) {
          breakDesc = ` (Squad ${idleSquads.map(s => s.id).join(' & ')} on Break)`;
        }

        items.push({
          id: `item-${idCounter++}`,
          title: `Squad ${squad.id}: Chaos Karts`,
          durationMinutes: 20,
          type: 'activity',
          description: `Squad ${squad.id} on Track (${squad.size} pax)${breakDesc}`,
          resourceId: 'track'
        });

        if (secondHtSquad || (vrSquad && titanicPax > htSquad.size)) {
          const extraSquadId = secondHtSquad ? secondHtSquad.id : vrSquad!.id;
          items.push({
            id: `item-${idCounter++}`,
            title: `Squads ${Math.min(htSquad.id, extraSquadId)} & ${Math.max(htSquad.id, extraSquadId)}: Hyper Tag VR`,
            durationMinutes: 40,
            type: 'activity',
            description: `Squads ${Math.min(htSquad.id, extraSquadId)} & ${Math.max(htSquad.id, extraSquadId)} in Titanic Arena (${titanicPax} pax)`,
            resourceId: 'arena-1',
            isConcurrent: true
          });
        } else {
          items.push({
            id: `item-${idCounter++}`,
            title: `Squad ${htSquad.id}: Hyper Tag VR`,
            durationMinutes: 40,
            type: 'activity',
            description: `Squad ${htSquad.id} in Titanic Arena (${titanicPax} pax)`,
            resourceId: 'arena-1',
            isConcurrent: true
          });
        }

        if (vrSquad) {
          items.push({
            id: `item-${idCounter++}`,
            title: `Squad ${vrSquad.id}: VR Arena Session`,
            durationMinutes: 40,
            type: 'activity',
            description: `Squad ${vrSquad.id} in VR Room 2 (${vrPax} pax)`,
            resourceId: 'arena-2',
            isConcurrent: true
          });
        }

        addBuffer('track');

        items.push({
          id: `item-${idCounter++}`,
          title: `Squad ${squad.id}: Pac-Man Live Experience`,
          durationMinutes: 30,
          type: 'activity',
          description: `Squad ${squad.id} on Gaming Arena (${squad.size} pax)`,
          resourceId: 'track'
        });

        if (index < squads.length - 1) {
          addBuffer('track');
        }
      });
    }
  } else {
    if (alternateOrder) {
      items.push({
        id: `item-${idCounter++}`,
        title: 'Hyper Tag VR',
        durationMinutes: 40,
        type: 'activity',
        description: 'Full group interactive gaming',
        resourceId: 'arena-1'
      });

      addBuffer('arena-1');

      items.push({
        id: `item-${idCounter++}`,
        title: 'Pac-Man Live Experience',
        durationMinutes: 30,
        type: 'activity',
        resourceId: 'track'
      });
    } else {
      items.push({
        id: `item-${idCounter++}`,
        title: 'Pac-Man Live Experience',
        durationMinutes: 30,
        type: 'activity',
        resourceId: 'track'
      });

      addBuffer('track');

      items.push({
        id: `item-${idCounter++}`,
        title: 'Hyper Tag VR',
        durationMinutes: 40,
        type: 'activity',
        description: 'Full group interactive gaming',
        resourceId: 'arena-1'
      });
    }
  }

  const usedTime = items.reduce((acc, item) => {
    return item.isConcurrent ? acc : acc + item.durationMinutes;
  }, 0);

  const remainingTime = 40;

  const isCorporateGamesOnly = (isCorporateEvent(booking) || isSchoolEvent(booking)) && booking.corporatePackage === 'Games Only';

  if (remainingTime > 0 && !isCorporateGamesOnly) {
    const defaultRoom = alternateRoom ? 'party-room-2' : 'party-room-1';

    let title = (isCorporateEvent(booking) || isSchoolEvent(booking)) ? 'Meeting/Private Room' : 'Food & Celebrations';
    let description = (isCorporateEvent(booking) || isSchoolEvent(booking)) ? 'Corporate meeting or private room' : 'Private room celebration';

    if ((isCorporateEvent(booking) || isSchoolEvent(booking)) && booking.corporatePackage === 'Full') {
      title = 'Meeting / Private Room';
      description = 'Corporate hospitality';
    }

    addBuffer(defaultRoom);

    items.push({
      id: `item-${idCounter++}`,
      title: title,
      durationMinutes: remainingTime,
      type: 'food',
      description: description,
      resourceId: defaultRoom
    });
  }

  let filteredItems = items;
  if (booking.proposalData?.excludedInclusions && booking.proposalData?.excludedInclusions.length > 0) {
    if (booking.proposalData?.excludedInclusions.includes("Karting Sessions")) {
      filteredItems = filteredItems.filter(item => !(item.title.includes("Karts") || item.title.includes("Karting")));
    }
    if (booking.proposalData?.excludedInclusions.includes("Pac-Man Live Experience")) {
      filteredItems = filteredItems.filter(item => !item.title.includes("Pac-Man"));
    }
    if (booking.proposalData?.excludedInclusions.includes("Hyper Tag")) {
      filteredItems = filteredItems.filter(item => !item.title.includes("Hyper Tag") && item.resourceId !== "arena-1" && item.resourceId !== "arena-2");
    }

    const isBirthday = booking.eventType === "Birthday";
    const foodKey = isBirthday ? "Food Package" : "Food & Beverage Package";
    const roomKey = isBirthday ? "Private Room (40 minutes)" : "Corporate Room";
    
    let shouldRemoveRoomBlock = false;
    if (booking.eventType === "School") {
      shouldRemoveRoomBlock = booking.proposalData?.excludedInclusions.includes(foodKey);
    } else {
      shouldRemoveRoomBlock = booking.proposalData?.excludedInclusions.includes(foodKey) && booking.proposalData?.excludedInclusions.includes(roomKey);
    }

    if (shouldRemoveRoomBlock) {
      filteredItems = filteredItems.filter(item => item.type !== "food");
    }

    // Clean up unnecessary buffers (buffers that are now adjacent or at the end)
    filteredItems = filteredItems.filter((item, index, arr) => {
      if (item.title === 'Reset / Buffer') {
        // Remove if it's the last item
        if (index === arr.length - 1) return false;
        // Remove if the next item is also a buffer
        if (arr[index + 1].title === 'Reset / Buffer') return false;
      }
      return true;
    });
  }

  return syncAddonTimelineItems(filteredItems, booking.addons, booking.experience, booking.groupSize);
};

export const syncAddonTimelineItems = (timeline: TimelineItem[], addons?: { extraRace?: number; hyperTagSession?: number }, experience?: string, groupSize: number = 1): TimelineItem[] => {
  if (!timeline) return [];
  const currentTimeline = [...timeline];
  
  // Extra Races / Pac-Man Sessions
  const desiredExtraRaces = addons?.extraRace || 0;
  const existingExtraRaces = currentTimeline.filter(item => item.id.startsWith('addon-extrarace-'));
  
  // Remove all existing extra race blocks first
  for (const existing of existingExtraRaces) {
    const idx = currentTimeline.findIndex(t => t.id === existing.id);
    if (idx !== -1) currentTimeline.splice(idx, 1);
  }

  // Add the required number of extra races based on addon pax size
  if (desiredExtraRaces > 0) {
    const isPacMan = experience === 'Pac-Man Live';
    const CAPACITY = isPacMan ? 16 : 11;
    const sessionsNeeded = Math.ceil(desiredExtraRaces / CAPACITY);
    
    const squads: { id: number; size: number }[] = [];
    let remaining = desiredExtraRaces;
    for (let i = 0; i < sessionsNeeded; i++) {
      const size = Math.ceil(remaining / (sessionsNeeded - i));
      remaining -= size;
      squads.push({ id: i + 1, size });
    }

    const titleBase = isPacMan ? 'Extra Pac-Man Group Session' : 'Extra Group Race';
    const duration = isPacMan ? 30 : 20;

    for (let i = 0; i < sessionsNeeded; i++) {
      const squad = squads[i];
      const round = i + 1;

      const foodIdx = currentTimeline.findIndex(t => t.type === 'food');
      const desc = sessionsNeeded > 1 
        ? `Squad ${squad.id} on Track (${squad.size} pax)`
        : `Additional session (${squad.size} pax)`;
        
      const itemTitle = sessionsNeeded > 1 ? `Squad ${squad.id}: ${titleBase}` : titleBase;

      const item: TimelineItem = {
        id: `addon-extrarace-${Date.now()}-${round}-${squad.id}`,
        title: itemTitle,
        durationMinutes: duration,
        type: 'activity',
        description: desc,
        resourceId: 'track'
      };

      if (foodIdx !== -1) {
        currentTimeline.splice(foodIdx, 0, item);
      } else {
        currentTimeline.push(item);
      }
    }
  }

  // Hyper Tag Sessions — consolidated into a single block with total duration
  const desiredHyperTags = addons?.hyperTagSession || 0;
  const existingHyperTags = currentTimeline.filter(item => item.id.startsWith('extra-hyper-tag-') || item.id.startsWith('addon-hypertag-'));
  
  // Remove all existing hyper tag addon blocks first
  for (const existing of existingHyperTags) {
    const idx = currentTimeline.findIndex(t => t.id === existing.id);
    if (idx !== -1) currentTimeline.splice(idx, 1);
  }

  // If there are desired sessions, create a 20-minute block for each needed session
  if (desiredHyperTags > 0) {
    const hyperTagItems: TimelineItem[] = [];
    const CAPACITY = 26; // Hyper Tag capacity
    const sessionsNeeded = Math.ceil(desiredHyperTags / CAPACITY);
    
    const squads: { id: number; size: number }[] = [];
    let remaining = desiredHyperTags;
    for (let i = 0; i < sessionsNeeded; i++) {
      const size = Math.ceil(remaining / (sessionsNeeded - i));
      remaining -= size;
      squads.push({ id: i + 1, size });
    }
    
    for (let i = 0; i < sessionsNeeded; i++) {
      const squad = squads[i];
      const desc = sessionsNeeded > 1 
        ? `Squad ${squad.id} in VR Arena (${squad.size} pax)`
        : `Additional Hyper Tag arena session (${squad.size} pax, 20 min)`;

      hyperTagItems.push({
        id: `addon-hypertag-${i}`,
        title: sessionsNeeded > 1 ? `Extra Group Hyper Tag Session ${i + 1}` : 'Extra Group Hyper Tag Session',
        durationMinutes: 20,
        type: 'activity',
        description: desc,
        resourceId: 'arena-2'
      });
    }

    const baseHyperTagIdx = currentTimeline.findIndex(t => t.title === 'Hyper Tag VR');
    const foodIdx = currentTimeline.findIndex(t => t.type === 'food');

    if (baseHyperTagIdx !== -1) {
      let insertIdx = baseHyperTagIdx + 1;
      while (insertIdx < currentTimeline.length && 
             (currentTimeline[insertIdx].type === 'other' ||
              currentTimeline[insertIdx].title?.toLowerCase().includes('buffer') ||
              currentTimeline[insertIdx].title?.toLowerCase().includes('reset'))) {
        insertIdx++;
      }
      currentTimeline.splice(insertIdx, 0, ...hyperTagItems);
    } else if (foodIdx !== -1) {
      currentTimeline.splice(foodIdx, 0, ...hyperTagItems);
    } else {
      currentTimeline.push(...hyperTagItems);
    }
  }

  return currentTimeline;
};
