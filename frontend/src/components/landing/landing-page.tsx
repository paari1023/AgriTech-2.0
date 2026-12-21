'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Boxes,
  CircleHelp,
  Handshake,
  LandPlot,
  Menu,
  PackageCheck,
  Sprout,
  Truck,
  Warehouse,
  X,
  type LucideIcon,
} from 'lucide-react';
import { BrandLogo } from '@/components/brand-logo';
import {
  publicRegistrationRoleOptions,
  type PublicRegistrationRole,
} from '@/features/identity/constants';
import { HeroEcosystem } from './hero-ecosystem';
import { JourneyWheel } from './journey-wheel';

const roleIcons: Record<PublicRegistrationRole, LucideIcon> = {
  farmer: Sprout,
  landowner: LandPlot,
  seller: PackageCheck,
  buyer: Handshake,
  vehicle_owner: Truck,
  driver: Truck,
  warehouse_operator: Warehouse,
};

const roleDescriptions: Record<PublicRegistrationRole, string> = {
  farmer: 'Grow crops and connect with the people around your farm.',
  landowner: 'Make agricultural land available to cultivators.',
  seller: 'Bring agricultural products to the marketplace.',
  buyer: 'Find agricultural products and connect with sellers.',
  vehicle_owner: 'Support agricultural journeys with your vehicles.',
  driver: 'Connect your driving work with agricultural deliveries.',
  warehouse_operator: 'Offer storage capacity for agricultural products.',
};

const faqs = [
  [
    'What is AgriTech?',
    'AgriTech is a shared platform being built to connect people and services across Sri Lanka’s agricultural value chain.',
  ],
  [
    'Who can create an account?',
    'Public registration is open to farmers, landowners, sellers, buyers, vehicle owners, drivers and warehouse operators.',
  ],
  [
    'Can I choose more than one role?',
    'Yes. Select every role that fits you during registration, then switch between your assigned workspaces.',
  ],
  [
    'Can I browse the marketplace without signing in?',
    'Yes. The marketplace is public. Listings and ordering will be available when the Market module is ready.',
  ],
  [
    'How do I get started?',
    'Create an account with your Sri Lankan mobile number, verify it by SMS and choose your public roles.',
  ],
  [
    'How can I contact AgriTech?',
    'Contact details have not been published yet. Verified contact options will be added here when they are available.',
  ],
] as const;

export function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [selectedRoles, setSelectedRoles] = useState<PublicRegistrationRole[]>([]);
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const registrationHref = selectedRoles.length
    ? `/register?roles=${encodeURIComponent(selectedRoles.join(','))}`
    : '/register';
  const year = new Date().getFullYear();

  const toggleRole = (role: PublicRegistrationRole) => {
    setSelectedRoles((current) =>
      current.includes(role) ? current.filter((value) => value !== role) : [...current, role],
    );
  };

  const closeMenu = () => setMenuOpen(false);

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header home-header">
        <div className="nav-wrap container">
          <Link href="/" className="brand" aria-label="AgriTech home">
            <BrandLogo />
          </Link>
          <button
            className="menu-toggle"
            type="button"
            aria-expanded={menuOpen}
            aria-controls="navigation"
            aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X /> : <Menu />}
          </button>
          <nav
            id="navigation"
            className={menuOpen ? 'is-open' : ''}
            aria-label="Main navigation"
            onClick={(event) => {
              if ((event.target as HTMLElement).closest('a')) closeMenu();
            }}
          >
            <a href="#about">Our approach</a>
            <a href="#journey">The journey</a>
            <a href="#roles">Who it&apos;s for</a>
            <Link href="/marketplace">Marketplace</Link>
            <div className="nav-actions">
              <Link className="text-link" href="/login">
                Log in
              </Link>
              <Link className="button button-small" href={registrationHref}>
                Create account <ArrowUpRight aria-hidden="true" />
              </Link>
            </div>
          </nav>
        </div>
      </header>

      <main id="main">
        <section className="hero" id="home">
          <div className="hero-backdrop" aria-hidden="true">
            <svg
              className="hero-curves"
              viewBox="0 0 1600 900"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d="M0 0h690c-88 108-214 166-370 184C180 204 72 246 0 320V0Z"
                fill="#f2e8d6"
                opacity="0.72"
              />
              <path
                d="M1600 0h-430c58 86 164 138 304 154 54 6 96 24 126 54V0Z"
                fill="#f2e8d6"
                opacity="0.55"
              />
              <path
                d="M0 900V640c120-28 238-20 352 24 134 52 270 60 408 24 148-38 278-32 390 18 122 54 272 68 450 42v152H0Z"
                fill="#f2e8d6"
                opacity="0.64"
              />
              <path
                d="M0 900V786c152-46 292-44 420 6 118 46 246 54 384 24 158-34 288-22 390 36 112 62 248 76 406 48v0H0Z"
                fill="#fffdf5"
                opacity="0.7"
              />
            </svg>
            <span className="hero-haze" />
            <span className="hero-foliage" />
          </div>

          <div className="hero-layout">
            <div className="hero-copy">
              <p className="hero-eyebrow">
                <span className="hero-eyebrow-line" aria-hidden="true" />
                Growing together in Sri Lanka
              </p>
              <h1 aria-label="From the land to the market.">
                <span>From the land</span> <span>to the market.</span>
              </h1>
              <p className="hero-description">
                Bringing the people, places and possibilities of agriculture closer together across
                the agricultural value chain.
              </p>
              <div className="button-row hero-actions">
                <Link className="button hero-primary" href={registrationHref}>
                  Create account <ArrowRight aria-hidden="true" />
                </Link>
                <Link className="button secondary hero-secondary" href="/marketplace">
                  View marketplace <ArrowUpRight aria-hidden="true" />
                </Link>
              </div>
            </div>
            <HeroEcosystem />
          </div>
        </section>

        <JourneyWheel />

        <section className="roles-section section" id="roles">
          <div className="roles-layout container">
            <div className="roles-intro">
              <p className="eyebrow">Who can use AgriTech?</p>
              <h2>
                There&apos;s room
                <br />
                for <span className="roles-highlight">your role.</span>
              </h2>
              <p>
                Choose one or more roles that reflect how you work in agriculture. You can switch
                between your assigned workspaces.
              </p>
              <p className="roles-note" aria-live="polite">
                {selectedRoles.length > 0 && (
                  <span className="roles-note-check" aria-hidden="true">
                    ✓
                  </span>
                )}
                {selectedRoles.length
                  ? `${selectedRoles.length} role${selectedRoles.length === 1 ? '' : 's'} selected`
                  : 'Select a role to preselect it during registration.'}
              </p>
              <Link className="button roles-cta" href={registrationHref}>
                Continue to registration <ArrowRight aria-hidden="true" />
              </Link>
              {selectedRoles.length > 0 && (
                <button
                  className="clear-selection"
                  type="button"
                  onClick={() => setSelectedRoles([])}
                >
                  Clear selection
                </button>
              )}
            </div>
            <div className="role-list">
              {publicRegistrationRoleOptions.map(({ code, label }, index) => {
                const Icon = roleIcons[code];
                const selected = selectedRoles.includes(code);
                return (
                  <button
                    className={selected ? 'role-card selected' : 'role-card'}
                    type="button"
                    key={code}
                    aria-pressed={selected}
                    onClick={() => toggleRole(code)}
                  >
                    <span className="role-number">0{index + 1}</span>
                    <Icon aria-hidden="true" />
                    <span className="role-name">{label}</span>
                    <span className="role-description">{roleDescriptions[code]}</span>
                    <span className="role-indicator" aria-hidden="true">
                      {selected ? '✓' : '+'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <section className="platform-section section" id="platform">
          <div className="container">
            <div className="platform-panel">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className="platform-photo"
                src="/assets/terraces.jpg"
                width="1200"
                height="760"
                loading="lazy"
                alt="Terraced fields stretching across a green Sri Lankan landscape"
              />
              <div className="platform-shade" />
              <div className="platform-copy">
                <p className="eyebrow light">One platform for all</p>
                <h2>
                  Different roles.
                  <br />
                  One shared future.
                </h2>
                <p>
                  Farmers, landowners, buyers, sellers, drivers and warehouse operators each have
                  their own place in AgriTech. A single account brings your roles together, so the
                  whole journey can move forward as one.
                </p>
                <Link className="button button-light" href={registrationHref}>
                  Find your place <ArrowRight aria-hidden="true" />
                </Link>
              </div>
              <div className="platform-stamp" aria-hidden="true">
                <Boxes />
                <span>
                  Connected
                  <br />
                  by design
                </span>
              </div>
            </div>
          </div>
        </section>

        <section className="faq-section section" id="faq">
          <div className="faq-layout container">
            <header className="section-heading">
              <p className="eyebrow">A few things to know</p>
              <h2>
                Good questions.
                <br />
                Honest answers.
              </h2>
              <CircleHelp aria-hidden="true" />
            </header>
            <div className="faq-list">
              {faqs.map(([question, answer], index) => {
                const open = openFaq === index;
                return (
                  <article className="faq-item" key={question}>
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setOpenFaq(open ? null : index)}
                    >
                      <span>{question}</span>
                      <b aria-hidden="true">{open ? '−' : '+'}</b>
                    </button>
                    <div className="faq-answer" hidden={!open}>
                      <p>{answer}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section className="contact-section" id="contact">
          <div className="contact-layout container">
            <div>
              <p className="eyebrow light">Let&apos;s grow together</p>
              <h2>
                Every good thing
                <br />
                starts with a conversation.
              </h2>
            </div>
            <div className="contact-note">
              <p>
                We&apos;re preparing verified ways to get in touch. Contact details will be shared
                here as soon as they&apos;re available.
              </p>
              <Link className="contact-link" href="/marketplace">
                Explore the marketplace <ArrowUpRight aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="footer-main container">
          <Link href="/" className="brand footer-brand brand-on-dark" aria-label="AgriTech home">
            <BrandLogo />
          </Link>
          <p>From the land to the market.</p>
          <nav aria-label="Footer navigation">
            <Link href="/marketplace">Marketplace</Link>
            <Link href="/login">Log in</Link>
            <Link href={registrationHref}>Create account</Link>
            <a href="#faq">FAQs</a>
          </nav>
        </div>
        <div className="footer-bottom container">
          <span>© {year} AgriTech</span>
          <span>Made for the people who grow.</span>
        </div>
      </footer>
    </>
  );
}
