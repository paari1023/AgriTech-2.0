'use client';

import Image from 'next/image';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import type { PublicRegistrationRole } from '@/features/identity/constants';

export type FloatingIslandConfig = {
  code: PublicRegistrationRole;
  number: string;
  name: string;
  description: string;
  image: string;
  alt: string;
  left: string;
  top: string;
  width: string;
  zIndex: number;
  floatDuration: string;
  floatDelay: string;
  cloudSide: 'left' | 'right';
  cloud: 'cloud-1' | 'cloud-2';
  cloudDuration: string;
  cloudDelay: string;
  tooltip: 'above' | 'below';
};

export function FloatingIsland({ island }: { island: FloatingIslandConfig }) {
  const tooltipId = `island-tooltip-${island.code}`;

  const style = {
    '--island-left': island.left,
    '--island-top': island.top,
    '--island-width': island.width,
    '--island-z': island.zIndex,
    '--island-float-duration': island.floatDuration,
    '--island-float-delay': island.floatDelay,
    '--island-cloud-dir': island.cloudSide === 'left' ? '-1' : '1',
    '--island-cloud-duration': island.cloudDuration,
    '--island-cloud-delay': island.cloudDelay,
  } as CSSProperties;

  return (
    <div
      className="island-slot"
      style={style}
      data-cloud={island.cloudSide}
      data-tooltip={island.tooltip}
    >
      <span className="island-cloud-float" aria-hidden="true">
        <Image
          className="island-cloud-proximity"
          src={`/assets/islands/${island.cloud}.webp`}
          alt=""
          width={860}
          height={360}
          sizes="(max-width: 900px) 42vw, 20vw"
        />
      </span>
      <div className="island-float">
        <Link
          className="island-lift"
          href={`/register?roles=${island.code}`}
          aria-label={`Join as ${island.name}`}
          aria-describedby={tooltipId}
        >
          <span className="island-shadow" aria-hidden="true" />
          <Image
            className="island-photo"
            src={island.image}
            alt={island.alt}
            width={1000}
            height={700}
            sizes="(max-width: 600px) 34vw, (max-width: 900px) 32vw, (max-width: 1200px) 24vw, 19vw"
            unoptimized
            priority={island.code === 'farmer'}
          />
          <span className="island-tooltip" id={tooltipId} role="tooltip">
            <span className="island-tooltip-index">{island.number}</span>
            <span className="island-tooltip-name">{island.name}</span>
            <span className="island-tooltip-copy">{island.description}</span>
          </span>
        </Link>
      </div>
    </div>
  );
}
