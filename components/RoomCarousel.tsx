import React from 'react';
import Carousel from "@/components/ui/carousel";

export function CarouselDemo() {
  const slideData = [
    {
      title: "Private Room",
      button: "Exclusive Space",
      src: "/assets/private-room/Generated%20Image%20April%2004,%202026%20-%204_28PM.jpg",
    },
    {
      title: "Custom Setup",
      button: "Decorations Included",
      src: "/assets/private-room/Generated%20Image%20April%2004,%202026%20-%204_32PM.jpg",
    },
    {
      title: "Celebrate",
      button: "Party Time",
      src: "/assets/private-room/Generated%20Image%20April%2004,%202026%20-%204_43PM.jpg",
    },
    {
      title: "Food & Cake",
      button: "Delicious Eats",
      src: "/assets/private-room/Generated%20Image%20April%2004,%202026%20-%205_06PM.jpg",
    },
    {
      title: "Memories",
      button: "Unforgettable",
      src: "/assets/private-room/Generated%20Image%20April%2004,%202026%20-%206_11PM.jpg",
    },
  ];

  return (
    <div className="relative w-full h-full py-2 md:py-6 flex items-center justify-center min-h-0">
      <Carousel slides={slideData} />
    </div>
  );
}
