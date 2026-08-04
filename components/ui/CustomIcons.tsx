import React from 'react';

export const GoKartIcon = ({ size = 24, className = '', ...props }: React.SVGProps<SVGSVGElement> & { size?: number | string }) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      {/* Kart base/chassis */}
      <path d="M4 18h16" />
      {/* Front wheels */}
      <circle cx="5" cy="18" r="2" />
      {/* Rear wheels */}
      <circle cx="19" cy="18" r="2" />
      {/* Steering column */}
      <path d="M8 18v-4l2-2h3" />
      {/* Steering wheel */}
      <path d="M12 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" />
      {/* Seat */}
      <path d="M16 18v-5a2 2 0 0 0-2-2" />
      {/* Spoiler/rear wing */}
      <path d="M18 11h2v-2" />
    </svg>
  );
};

export const VRHeadsetIcon = ({ size = 24, className = '', ...props }: React.SVGProps<SVGSVGElement> & { size?: number | string }) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      {/* Head strap */}
      <path d="M4 12V8a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v4" />
      {/* Visor box */}
      <rect x="2" y="10" width="20" height="8" rx="2" />
      {/* Visor details / lenses indicator */}
      <path d="M12 10v8" />
      {/* Side strap adjustment wheel */}
      <path d="M22 12v4" />
      <path d="M2 12v4" />
    </svg>
  );
};
