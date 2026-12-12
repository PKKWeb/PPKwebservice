import React, { useId } from 'react';

interface BrandLogoProps {
  variant?: 'full' | 'compact';
  className?: string;
  alt?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'full',
  className = 'w-10 h-10',
  alt = 'Логотип «Пивна Кают Компанія»',
}) => {
  const uid = useId().replace(/:/g, '');
  const topArcId = `pkk-top-arc-${uid}`;
  const bottomArcId = `pkk-bot-arc-${uid}`;
  const buoyClipId = `pkk-buoy-clip-${uid}`;

  if (variant === 'compact') {
    return (
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label={alt}
        className={className}
      >
        <defs>
          <clipPath id={buoyClipId}>
            <circle cx="32" cy="34" r="19" />
          </clipPath>
        </defs>

        {/* Crisp white emblem disc + red outer ring + beer-gold inner rim */}
        <circle cx="32" cy="32" r="30.5" fill="#FFFFFF" stroke="#D93829" strokeWidth="2.2" />
        <circle cx="32" cy="32" r="28" fill="none" stroke="#E5A924" strokeWidth="1.2" opacity="0.85" />

        {/* Sailor boots peeking below lifebuoy */}
        <path
          d="M17 50.5C13.5 50.5 11.5 48.2 12.2 46C12.8 44.2 15.5 44.2 17.8 45.8L23 48.5L26 52.8L20.2 53.6C18.5 53.8 17.5 52 17 50.5Z"
          fill="#004B9B"
        />
        <path
          d="M47 50.5C50.5 50.5 52.5 48.2 51.8 46C51.2 44.2 48.5 44.2 46.2 45.8L41 48.5L38 52.8L43.8 53.6C45.5 53.8 46.5 52 47 50.5Z"
          fill="#004B9B"
        />

        {/* Lifebuoy base: white top half, sea-cyan bottom half */}
        <circle cx="32" cy="34" r="19" fill="#FFFFFF" />
        <g clipPath={`url(#${buoyClipId})`}>
          <rect x="10" y="34" width="44" height="24" fill="#1FA4DC" />
          {/* Crimson rescue straps on top & sides */}
          <rect x="12" y="29.5" width="7.5" height="4.5" fill="#D93829" />
          <rect x="44.5" y="29.5" width="7.5" height="4.5" fill="#D93829" />
          {/* Beer-amber center ring badge on bottom of buoy */}
          <rect x="29.2" y="45.5" width="5.6" height="8" rx="1.5" fill="#E5A924" />
        </g>
        <circle cx="32" cy="34" r="19" fill="none" stroke="#004B9B" strokeWidth="2.4" />

        {/* Inner lifebuoy opening */}
        <circle cx="32" cy="34" r="12.5" fill="#FFFFFF" stroke="#004B9B" strokeWidth="2" />

        {/* Sailor navy pants inside bottom of buoy */}
        <path
          d="M21.5 38.5H42.5C41.2 43.2 37 46.2 32 46.2C27 46.2 22.8 43.2 21.5 38.5Z"
          fill="#004B9B"
        />

        {/* Telnyashka striped shirt torso */}
        <path
          d="M20.5 34C20.5 29.8 25.4 28 32 28C38.6 28 43.5 29.8 43.5 34V38.5H20.5V34Z"
          fill="#FFFFFF"
          stroke="#004B9B"
          strokeWidth="1.6"
        />
        <path d="M22 31.2H42M21 33.8H43M21 36.4H43" stroke="#004B9B" strokeWidth="1.6" />

        {/* Sailor arms gripping inside rim */}
        <ellipse cx="25.5" cy="35" rx="3.4" ry="4.8" fill="#FFFFFF" stroke="#004B9B" strokeWidth="1.5" />
        <ellipse cx="38.5" cy="35" rx="3.4" ry="4.8" fill="#FFFFFF" stroke="#004B9B" strokeWidth="1.5" />

        {/* Warm hands gripping outside of lifebuoy */}
        <path
          d="M11.5 29.2C11.5 27.6 13.8 27 15.2 27.8L16.2 33.4C14.5 34.4 11.5 33.5 11.5 29.2Z"
          fill="#FAD8B8"
          stroke="#004B9B"
          strokeWidth="1.6"
        />
        <path
          d="M52.5 29.2C52.5 27.6 50.2 27 48.8 27.8L47.8 33.4C49.5 34.4 52.5 33.5 52.5 29.2Z"
          fill="#FAD8B8"
          stroke="#004B9B"
          strokeWidth="1.6"
        />

        {/* Head & ears */}
        <circle cx="23.2" cy="23.5" r="2.3" fill="#FAD8B8" stroke="#004B9B" strokeWidth="1.4" />
        <circle cx="40.8" cy="23.5" r="2.3" fill="#FAD8B8" stroke="#004B9B" strokeWidth="1.4" />
        <ellipse cx="32" cy="23.5" rx="8.2" ry="7.4" fill="#FAD8B8" stroke="#004B9B" strokeWidth="1.7" />

        {/* Cheeks, eyes, smile & red tongue */}
        <circle cx="27.2" cy="25" r="1.4" fill="#F29385" opacity="0.7" />
        <circle cx="36.8" cy="25" r="1.4" fill="#F29385" opacity="0.7" />
        <ellipse cx="29.4" cy="22.1" rx="1.4" ry="1.8" fill="#FFFFFF" stroke="#004B9B" strokeWidth="1" />
        <ellipse cx="34.6" cy="22.1" rx="1.4" ry="1.8" fill="#FFFFFF" stroke="#004B9B" strokeWidth="1" />
        <circle cx="29.6" cy="22.4" r="0.8" fill="#004B9B" />
        <circle cx="34.4" cy="22.4" r="0.8" fill="#004B9B" />
        <path d="M30.5 24.4C31.5 25.1 32.8 24.9 33.2 24.2" stroke="#004B9B" strokeWidth="1.2" strokeLinecap="round" />
        <path d="M27.6 26.6C29.8 28.6 34.2 28.6 36.4 26.6" stroke="#004B9B" strokeWidth="1.4" strokeLinecap="round" />
        <path d="M30.5 27.6C30.8 29.2 33.2 29.2 33.5 27.6Z" fill="#D93829" stroke="#004B9B" strokeWidth="0.9" />

        {/* Tilted Sailor Cap */}
        <path
          d="M24.2 15.8C24.8 10.6 31.8 8.2 38.6 9.8C42.2 10.7 43.2 13.6 40.4 15.6Z"
          fill="#FFFFFF"
          stroke="#004B9B"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M25.2 17.5C25.2 15.2 28.5 13.8 32.5 13.8C36.6 13.8 39.2 15.2 39.2 17.5Z"
          fill="#004B9B"
        />
        <circle cx="32" cy="12" r="1.4" fill="#E5A924" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 240 240"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={alt}
      className={className}
    >
      <defs>
        {/* Top arch path from left-mid up over top to right-mid */}
        <path id={topArcId} d="M 42,114 A 79,79 0 0,1 198,114" />
        {/* Bottom arch path from left-mid around bottom to right-mid */}
        <path id={bottomArcId} d="M 28,128 A 93,93 0 0,0 212,128" />
        <clipPath id={buoyClipId}>
          <circle cx="120" cy="132" r="50" />
        </clipPath>
      </defs>

      {/* Outer emblem white badge + crisp crimson border + subtle golden beer-amber accent ring */}
      <circle cx="120" cy="120" r="115" fill="#FFFFFF" stroke="#D93829" strokeWidth="3.5" />
      <circle cx="120" cy="120" r="110.5" fill="none" stroke="#E5A924" strokeWidth="1.5" opacity="0.7" />
      <circle cx="120" cy="120" r="108" fill="none" stroke="#004B9B" strokeWidth="0.9" opacity="0.22" />

      {/* Arched top title: ПИВНА */}
      <text
        fill="#004B9B"
        fontSize="33"
        fontWeight="900"
        fontFamily="Georgia, 'Times New Roman', serif"
        letterSpacing="2.5"
      >
        <textPath href={`#${topArcId}`} startOffset="50%" textAnchor="middle">
          ПИВНА
        </textPath>
      </text>

      {/* Arched bottom title: КАЮТ-КОМПАНІЯ */}
      <text
        fill="#004B9B"
        fontSize="21.5"
        fontWeight="900"
        fontFamily="Georgia, 'Times New Roman', serif"
        letterSpacing="1.1"
      >
        <textPath href={`#${bottomArcId}`} startOffset="50%" textAnchor="middle">
          КАЮТ-КОМПАНІЯ
        </textPath>
      </text>

      {/* Left & Right wavy nautical ropes */}
      <path
        d="M 41,70 C 31,79 44,88 34,97 C 24,106 38,116 28,126 C 23,131 28,136 32,135"
        stroke="#004B9B"
        strokeWidth="7"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M 41,70 C 31,79 44,88 34,97 C 24,106 38,116 28,126"
        stroke="#1FA4DC"
        strokeWidth="1.6"
        strokeDasharray="4 5"
        strokeLinecap="round"
        fill="none"
        opacity="0.7"
      />
      <circle cx="42" cy="69" r="3" fill="#E5A924" stroke="#004B9B" strokeWidth="1.3" />

      <path
        d="M 199,70 C 209,79 196,88 206,97 C 216,106 202,116 212,126 C 217,131 212,136 208,135"
        stroke="#004B9B"
        strokeWidth="7"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M 199,70 C 209,79 196,88 206,97 C 216,106 202,116 212,126"
        stroke="#1FA4DC"
        strokeWidth="1.6"
        strokeDasharray="4 5"
        strokeLinecap="round"
        fill="none"
        opacity="0.7"
      />
      <circle cx="198" cy="69" r="3" fill="#E5A924" stroke="#004B9B" strokeWidth="1.3" />

      {/* Sailor splayed navy legs & boots at bottom */}
      <path
        d="M 88,164 L 68,170 C 60,164 56,170 60,176 C 64,182 78,184 85,187 L 99,180 L 106,168 Z"
        fill="#004B9B"
      />
      <path
        d="M 152,164 L 172,170 C 180,164 184,170 180,176 C 176,182 162,184 155,187 L 141,180 L 134,168 Z"
        fill="#004B9B"
      />

      {/* Lifebuoy outer ring (white upper half, cyan lower half) */}
      <circle cx="120" cy="132" r="50" fill="#FFFFFF" />
      <g clipPath={`url(#${buoyClipId})`}>
        <rect x="65" y="132" width="110" height="58" fill="#1FA4DC" />
        {/* Red lifebuoy rescue straps (left, right, top-left, top-right) */}
        <rect x="68" y="121" width="18" height="11" fill="#D93829" />
        <rect x="154" y="121" width="18" height="11" fill="#D93829" />
        {/* Beer-amber badge stripe at bottom center of lifebuoy */}
        <rect x="113" y="166" width="14" height="18" rx="2" fill="#E5A924" />
      </g>
      <circle cx="120" cy="132" r="50" fill="none" stroke="#004B9B" strokeWidth="4" />

      {/* Lifebuoy inner well */}
      <circle cx="120" cy="132" r="34" fill="#FFFFFF" stroke="#004B9B" strokeWidth="3.5" />

      {/* Sailor navy pants filling lower inner well */}
      <path
        d="M 88,141 H 152 C 148,156 135,165 120,165 C 105,165 92,156 88,141 Z"
        fill="#004B9B"
      />

      {/* Sailor Telnyashka Striped Shirt */}
      <path
        d="M 90,127 C 90,116 102,111 120,111 C 138,111 150,116 150,127 V 141 H 90 Z"
        fill="#FFFFFF"
        stroke="#004B9B"
        strokeWidth="2.8"
      />
      <path
        d="M 95,118 H 145 M 92,124 H 148 M 91,130 H 149 M 91,136 H 149"
        stroke="#004B9B"
        strokeWidth="2.6"
      />

      {/* Sailor Sleeves / Forearms */}
      <ellipse cx="101" cy="133" rx="10" ry="13.5" fill="#FFFFFF" stroke="#004B9B" strokeWidth="2.6" />
      <ellipse cx="139" cy="133" rx="10" ry="13.5" fill="#FFFFFF" stroke="#004B9B" strokeWidth="2.6" />

      {/* Warm Skin-Tone Fingers Gripping Outer Sides of Lifebuoy */}
      <g fill="#FAD8B8" stroke="#004B9B" strokeWidth="2.2">
        <rect x="63.5" y="110" width="12" height="5.2" rx="2.6" transform="rotate(-12 63.5 110)" />
        <rect x="62" y="116" width="12.5" height="5.2" rx="2.6" transform="rotate(-6 62 116)" />
        <rect x="62.5" y="122" width="12" height="5.2" rx="2.6" />
        <rect x="65" y="127.8" width="10.5" height="5" rx="2.5" transform="rotate(8 65 127.8)" />

        <rect x="164.5" y="108" width="12" height="5.2" rx="2.6" transform="rotate(12 164.5 108)" />
        <rect x="165.5" y="115" width="12.5" height="5.2" rx="2.6" transform="rotate(6 165.5 115)" />
        <rect x="165.5" y="122" width="12" height="5.2" rx="2.6" />
        <rect x="164.5" y="129" width="10.5" height="5" rx="2.5" transform="rotate(-8 164.5 129)" />
      </g>

      {/* Sailor Ears & Face */}
      <circle cx="96" cy="99" r="6" fill="#FAD8B8" stroke="#004B9B" strokeWidth="2.4" />
      <path d="M 94.5,97.5 Q 96,99 94.5,100.5" stroke="#004B9B" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="144" cy="99" r="6" fill="#FAD8B8" stroke="#004B9B" strokeWidth="2.4" />
      <path d="M 145.5,97.5 Q 144,99 145.5,100.5" stroke="#004B9B" strokeWidth="1.5" strokeLinecap="round" />

      <ellipse cx="120" cy="100" rx="21.5" ry="18.5" fill="#FAD8B8" stroke="#004B9B" strokeWidth="2.8" />

      {/* Eyebrows, Eyes, Nose, Rosy Cheeks & Happy Grin */}
      <path d="M 109,90 Q 112.5,87.8 115.5,90" stroke="#004B9B" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M 124.5,90 Q 127.5,87.8 131,90" stroke="#004B9B" strokeWidth="1.8" strokeLinecap="round" />

      <ellipse cx="113" cy="95" rx="3.4" ry="4.4" fill="#FFFFFF" stroke="#004B9B" strokeWidth="1.8" />
      <ellipse cx="127" cy="95" rx="3.4" ry="4.4" fill="#FFFFFF" stroke="#004B9B" strokeWidth="1.8" />
      <circle cx="113.5" cy="95.6" r="1.9" fill="#004B9B" />
      <circle cx="126.5" cy="95.6" r="1.9" fill="#004B9B" />
      <circle cx="114.2" cy="94.6" r="0.7" fill="#FFFFFF" />
      <circle cx="127.2" cy="94.6" r="0.7" fill="#FFFFFF" />

      {/* Nose */}
      <path
        d="M 118,98.5 C 122.5,98.5 123,103.5 117.5,103.5"
        stroke="#004B9B"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />

      {/* Rosy Cheeks */}
      <ellipse cx="106.5" cy="103.5" rx="3.5" ry="2.2" fill="#F28B7E" opacity="0.72" />
      <ellipse cx="133.5" cy="103.5" rx="3.5" ry="2.2" fill="#F28B7E" opacity="0.72" />

      {/* Smile + Red Tongue */}
      <path
        d="M 107.5,106.5 C 113,112 127,112 132.5,106.5"
        stroke="#004B9B"
        strokeWidth="2.4"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M 116,109.5 C 116.5,114.5 123.5,114.5 124,109.5 Z"
        fill="#D93829"
        stroke="#004B9B"
        strokeWidth="1.6"
      />

      {/* Tilted Sailor Cap (white crown + navy band + golden cockade trim) */}
      <path
        d="M 98,81 C 99,64 123,58 144,65 C 152,68 153,75 144,81 Z"
        fill="#FFFFFF"
        stroke="#004B9B"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      <path
        d="M 101,85.5 C 101,79.5 109.5,75.5 120.5,75.5 C 131.5,75.5 139.5,79.5 139.5,85.5 Z"
        fill="#004B9B"
      />
      <circle cx="121" cy="70.5" r="3" fill="#E5A924" stroke="#004B9B" strokeWidth="1.3" />
    </svg>
  );
};
