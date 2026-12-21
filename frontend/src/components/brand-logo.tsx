import Image from 'next/image';

type BrandLogoProps = {
  className?: string;
};

export function BrandLogo({ className = 'brand-logo-image' }: BrandLogoProps) {
  return (
    <Image
      className={`brand-logo-image${className === 'brand-logo-image' ? '' : ` ${className}`}`}
      src="/assets/agritech-logo.png"
      alt=""
      aria-hidden="true"
      width={1058}
      height={324}
      loading="eager"
    />
  );
}
