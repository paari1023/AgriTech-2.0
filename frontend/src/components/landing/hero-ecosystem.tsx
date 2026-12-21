import Image from 'next/image';

export function HeroEcosystem() {
  return (
    <div className="hero-ecosystem">
      <Image
        className="hero-ecosystem-image"
        src="/assets/floating-farm-marketplace.png"
        alt="Sri Lankan farmers, sellers, buyers and transporters working together across floating farms"
        width={1000}
        height={768}
        sizes="(max-width: 900px) 90vw, 66vw"
        priority
      />
    </div>
  );
}
