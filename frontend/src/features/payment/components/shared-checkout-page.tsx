'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, MapPin, Package, Truck, Warehouse } from 'lucide-react';
import { BrandLogo } from '@/components/brand-logo';
import {
  GoogleAddressPicker,
  type SharedLocationValue,
} from '@/components/maps/google-address-picker';
import { getCurrentUser } from '@/features/identity/services/auth-api';
import { checkoutSchema } from '../schemas/checkout';
import type {
  CheckoutItemSummary,
  CheckoutMode,
  CheckoutSubmission,
  DeliveryMethod,
  StorageTypeOption,
} from '../types/checkout';

export type SharedCheckoutPageProps = {
  mode: CheckoutMode;
  referenceCode?: string;
  items?: CheckoutItemSummary[];
  pickupLocation?: string;
  initialBuyer?: {
    name?: string;
    phone?: string;
    email?: string;
  };
  onProceedToPayment?: (submission: CheckoutSubmission) => void;
};

const DELIVERY_OPTIONS: Array<{
  value: DeliveryMethod;
  title: string;
  description: string;
}> = [
  {
    value: 'self_pickup',
    title: 'Self Pickup',
    description: 'Collect your goods directly using your own transport.',
  },
  {
    value: 'delivery',
    title: 'Delivery',
    description: 'Have the order transported to your selected drop-off location.',
  },
  {
    value: 'vehicle_rental',
    title: 'Rent a Vehicle (Self-Drive)',
    description: 'Rent a vehicle and drive it yourself for pickup and drop-off.',
  },
];

export function SharedCheckoutPage({
  mode,
  referenceCode,
  items = [],
  pickupLocation: initialPickupLocation = '',
  initialBuyer,
  onProceedToPayment,
}: SharedCheckoutPageProps) {
  const isOrderMode = mode === 'order';

  const [buyerName, setBuyerName] = useState(initialBuyer?.name ?? '');
  const [buyerPhone, setBuyerPhone] = useState(initialBuyer?.phone ?? '');
  const [buyerEmail, setBuyerEmail] = useState(initialBuyer?.email ?? '');
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>('self_pickup');
  const [pickupLocation] = useState(initialPickupLocation);
  const [rentalStartDate, setRentalStartDate] = useState('');
  const [rentalDurationDays, setRentalDurationDays] = useState(1);
  const [storageDurationDays, setStorageDurationDays] = useState(7);

  // Auto-fill buyer/requester details from the signed-in user profile if blank
  useEffect(() => {
    const controller = new AbortController();
    void getCurrentUser(controller.signal)
      .then((me) => {
        const user = (
          me as {
            user?: {
              name?: string;
              fullName?: string;
              mobile?: string;
              phone?: string;
              phoneNumber?: string;
              email?: string;
            };
          }
        )?.user;
        const profile =
          user ??
          (me as {
            name?: string;
            fullName?: string;
            mobile?: string;
            phone?: string;
            phoneNumber?: string;
            email?: string;
          });
        const name = profile?.name || profile?.fullName || '';
        const phone = profile?.mobile || profile?.phone || profile?.phoneNumber || '';
        const email = profile?.email || '';
        if (name) setBuyerName((prev) => prev || name);
        if (phone) setBuyerPhone((prev) => prev || phone);
        if (email) setBuyerEmail((prev) => prev || email);
      })
      .catch(() => {
        // Ignore when unauthenticated or session unavailable
      });
    return () => controller.abort();
  }, []);
  const [dropLocation, setDropLocation] = useState<SharedLocationValue>({ address: '' });
  const [dropInputMode, setDropInputMode] = useState<'address' | 'map'>('address');
  const [addressLine1, setAddressLine1] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [addressCity, setAddressCity] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [landmarkNote, setLandmarkNote] = useState('');
  const [vehiclePreference, setVehiclePreference] = useState('');
  const [wantsStorage, setWantsStorage] = useState(false);
  const [storageType, setStorageType] = useState<StorageTypeOption>('ambient');
  const [storageNotes, setStorageNotes] = useState('');
  const [notes, setNotes] = useState('');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmed, setConfirmed] = useState<CheckoutSubmission | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const composedAddress = [addressLine1, addressLine2, addressCity, postalCode]
      .map((s) => s.trim())
      .filter(Boolean)
      .join(', ');
    const effectiveDropAddress =
      dropInputMode === 'address' ? composedAddress : dropLocation.address;

    const parsed = checkoutSchema.safeParse({
      buyerName,
      buyerPhone,
      buyerEmail,
      deliveryMethod,
      dropAddress: effectiveDropAddress,
      landmarkNote,
      vehiclePreference,
      rentalStartDate,
      rentalDurationDays,
      wantsStorage: isOrderMode ? wantsStorage : false,
      storageType: isOrderMode && wantsStorage ? storageType : undefined,
      storageDurationDays: isOrderMode && wantsStorage ? storageDurationDays : undefined,
      storageNotes: isOrderMode && wantsStorage ? storageNotes : undefined,
      notes,
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    const submission: CheckoutSubmission = {
      mode,
      buyerName: parsed.data.buyerName,
      buyerPhone: parsed.data.buyerPhone,
      buyerEmail: parsed.data.buyerEmail || undefined,
      deliveryMethod: parsed.data.deliveryMethod,
      pickupLocation:
        parsed.data.deliveryMethod === 'self_pickup' ? pickupLocation || undefined : undefined,
      dropLocation:
        parsed.data.deliveryMethod === 'delivery'
          ? { ...dropLocation, address: effectiveDropAddress }
          : undefined,
      landmarkNote:
        parsed.data.deliveryMethod === 'delivery'
          ? parsed.data.landmarkNote || undefined
          : undefined,
      vehiclePreference:
        parsed.data.deliveryMethod === 'vehicle_rental'
          ? parsed.data.vehiclePreference || undefined
          : undefined,
      rentalStartDate:
        parsed.data.deliveryMethod === 'vehicle_rental'
          ? parsed.data.rentalStartDate || undefined
          : undefined,
      rentalDurationDays:
        parsed.data.deliveryMethod === 'vehicle_rental'
          ? parsed.data.rentalDurationDays
          : undefined,
      wantsStorage: isOrderMode ? parsed.data.wantsStorage : false,
      storageType: isOrderMode && parsed.data.wantsStorage ? parsed.data.storageType : undefined,
      storageDurationDays:
        isOrderMode && parsed.data.wantsStorage ? parsed.data.storageDurationDays : undefined,
      storageNotes:
        isOrderMode && parsed.data.wantsStorage ? parsed.data.storageNotes || undefined : undefined,
      notes: parsed.data.notes || undefined,
    };

    setConfirmed(submission);
    onProceedToPayment?.(submission);
  }

  if (confirmed) {
    return (
      <main
        style={{
          maxWidth: 760,
          margin: '32px auto',
          padding: '24px',
          background: '#fff',
          borderRadius: 12,
          border: '1px solid #d7e3d8',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#2e7d32' }}>
          <CheckCircle2 size={24} aria-hidden="true" />
          <h1 style={{ margin: 0, fontSize: 22 }}>Checkout Details Saved</h1>
        </div>
        <p style={{ color: '#4d6552', marginTop: 8 }}>
          Payment integration is pending. Review your confirmed details below before proceeding.
        </p>

        <dl
          style={{
            display: 'grid',
            gridTemplateColumns: '160px 1fr',
            gap: '8px 16px',
            marginTop: 20,
            fontSize: 14,
          }}
        >
          <dt style={{ fontWeight: 600 }}>Checkout Type</dt>
          <dd style={{ margin: 0 }}>
            {confirmed.mode === 'order' ? 'Order Checkout' : 'Standalone Storage Checkout'}
          </dd>
          <dt style={{ fontWeight: 600 }}>Buyer</dt>
          <dd style={{ margin: 0 }}>
            {confirmed.buyerName} · {confirmed.buyerPhone}
          </dd>
          <dt style={{ fontWeight: 600 }}>Delivery Method</dt>
          <dd style={{ margin: 0 }}>
            {DELIVERY_OPTIONS.find((opt) => opt.value === confirmed.deliveryMethod)?.title}
          </dd>
          {confirmed.dropLocation?.address ? (
            <>
              <dt style={{ fontWeight: 600 }}>Drop-off Location</dt>
              <dd style={{ margin: 0 }}>{confirmed.dropLocation.address}</dd>
            </>
          ) : null}
          {confirmed.vehiclePreference ? (
            <>
              <dt style={{ fontWeight: 600 }}>Vehicle Preference</dt>
              <dd style={{ margin: 0 }}>{confirmed.vehiclePreference}</dd>
            </>
          ) : null}
          {isOrderMode ? (
            <>
              <dt style={{ fontWeight: 600 }}>Storage Add-On</dt>
              <dd style={{ margin: 0 }}>
                {confirmed.wantsStorage
                  ? `Requested (${confirmed.storageType ?? 'ambient'})`
                  : 'Not requested'}
              </dd>
            </>
          ) : null}
        </dl>

        <button
          type="button"
          onClick={() => setConfirmed(null)}
          style={{
            marginTop: 20,
            padding: '10px 18px',
            borderRadius: 8,
            border: '1px solid #2e7d32',
            background: '#fff',
            color: '#2e7d32',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Edit Details
        </button>
      </main>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: '#f8faf8' }}>
      <header
        style={{
          background: '#ffffff',
          padding: '12px 24px',
          borderBottom: '1px solid #e2e8e2',
        }}
      >
        <div
          style={{
            maxWidth: 820,
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <BrandLogo />
          <span
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: '#1f5c31',
              background: '#eef6ef',
              padding: '5px 12px',
              borderRadius: 999,
            }}
          >
            {isOrderMode ? 'Order Checkout' : 'Storage Checkout'}
          </span>
        </div>
      </header>

      <main style={{ maxWidth: 820, margin: '0 auto', padding: '24px 16px 40px' }}>
        <div style={{ marginBottom: 20 }}>
          <h1 style={{ margin: 0, fontSize: 26, color: '#1b3b22' }}>
            {isOrderMode ? 'Order Checkout' : 'Storage Request Checkout'}
          </h1>
          <p style={{ margin: '6px 0 0', color: '#4d6552', fontSize: 14 }}>
            {referenceCode ? `Reference: ${referenceCode} · ` : ''}
            Confirm your details and transport method before proceeding to payment.
          </p>
        </div>

        {items.length > 0 ? (
          <section
            aria-label="Checkout summary"
            style={{
              marginBottom: 16,
              padding: 16,
              borderRadius: 10,
              background: '#f4f8f4',
              border: '1px solid #d7e3d8',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <Package size={16} aria-hidden="true" />
              <strong>Summary</strong>
            </div>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14 }}>
              {items.map((item) => (
                <li key={item.id}>
                  {item.label}
                  {item.quantity ? ` — ${item.quantity}` : ''}
                  {typeof item.subtotalLkr === 'number'
                    ? ` (LKR ${item.subtotalLkr.toLocaleString()})`
                    : ''}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <form onSubmit={handleSubmit} noValidate style={{ display: 'grid', gap: 20 }}>
          {/* 1. Buyer Basic Details */}
          <section
            aria-label="Buyer details"
            style={{
              padding: 20,
              borderRadius: 12,
              background: '#fff',
              border: '1px solid #d7e3d8',
              display: 'grid',
              gap: 14,
            }}
          >
            <h2 style={{ margin: 0, fontSize: 17 }}>1. Buyer Details</h2>

            <div
              style={{
                display: 'grid',
                gap: 12,
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              }}
            >
              <div>
                <label
                  htmlFor="checkout-buyer-name"
                  style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}
                >
                  Full Name *
                </label>
                <input
                  id="checkout-buyer-name"
                  type="text"
                  required
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  placeholder="e.g. Nimal Perera"
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                  }}
                />
                {errors.buyerName ? (
                  <p role="alert" style={{ margin: '4px 0 0', fontSize: 12, color: '#b91c1c' }}>
                    {errors.buyerName}
                  </p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="checkout-buyer-phone"
                  style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}
                >
                  Phone Number *
                </label>
                <input
                  id="checkout-buyer-phone"
                  type="tel"
                  required
                  value={buyerPhone}
                  onChange={(e) => setBuyerPhone(e.target.value)}
                  placeholder="e.g. 0771234567"
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                  }}
                />
                {errors.buyerPhone ? (
                  <p role="alert" style={{ margin: '4px 0 0', fontSize: 12, color: '#b91c1c' }}>
                    {errors.buyerPhone}
                  </p>
                ) : null}
              </div>
            </div>

            <div>
              <label
                htmlFor="checkout-buyer-email"
                style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}
              >
                Email (optional)
              </label>
              <input
                id="checkout-buyer-email"
                type="email"
                value={buyerEmail}
                onChange={(e) => setBuyerEmail(e.target.value)}
                placeholder="e.g. nimal@example.com"
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                }}
              />
              {errors.buyerEmail ? (
                <p role="alert" style={{ margin: '4px 0 0', fontSize: 12, color: '#b91c1c' }}>
                  {errors.buyerEmail}
                </p>
              ) : null}
            </div>
          </section>

          {/* 2. Delivery Method */}
          <section
            aria-label="Delivery method"
            style={{
              padding: 20,
              borderRadius: 12,
              background: '#fff',
              border: '1px solid #d7e3d8',
              display: 'grid',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Truck size={18} aria-hidden="true" />
              <h2 style={{ margin: 0, fontSize: 17 }}>2. Delivery &amp; Transport Method</h2>
            </div>

            <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 10 }}>
              <legend className="sr-only">Choose delivery method</legend>
              {DELIVERY_OPTIONS.map((option) => {
                const selected = deliveryMethod === option.value;
                return (
                  <label
                    key={option.value}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      padding: 12,
                      borderRadius: 8,
                      cursor: 'pointer',
                      border: selected ? '2px solid #2e7d32' : '1px solid #cbd5e1',
                      background: selected ? '#f2f9f2' : '#fff',
                    }}
                  >
                    <input
                      type="radio"
                      name="deliveryMethod"
                      value={option.value}
                      checked={selected}
                      onChange={() => setDeliveryMethod(option.value)}
                      style={{ marginTop: 3 }}
                    />
                    <span>
                      <strong style={{ display: 'block', fontSize: 14 }}>{option.title}</strong>
                      <span style={{ fontSize: 12.5, color: '#5f6f62' }}>{option.description}</span>
                    </span>
                  </label>
                );
              })}
            </fieldset>

            {deliveryMethod === 'self_pickup' ? (
              <div
                style={{
                  padding: 12,
                  borderRadius: 8,
                  background: '#f4f8f4',
                  border: '1px solid #d7e3d8',
                  display: 'grid',
                  gap: 4,
                }}
              >
                <strong
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 13.5,
                    color: '#1b3b22',
                  }}
                >
                  <MapPin size={15} aria-hidden="true" />
                  Pickup Location
                </strong>
                <p style={{ margin: 0, fontSize: 13.5, color: '#46584b' }}>
                  {pickupLocation ||
                    'Pickup address will be provided by the seller/warehouse upon confirmation.'}
                </p>
              </div>
            ) : null}

            {deliveryMethod === 'delivery' ? (
              <div style={{ display: 'grid', gap: 12, paddingTop: 6 }}>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => setDropInputMode('address')}
                    style={{
                      flex: 1,
                      padding: '8px 12px',
                      borderRadius: 6,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                      border:
                        dropInputMode === 'address' ? '2px solid #2e7d32' : '1px solid #cbd5e1',
                      background: dropInputMode === 'address' ? '#f2f9f2' : '#fff',
                      color: dropInputMode === 'address' ? '#1f5c31' : '#46584b',
                    }}
                  >
                    Enter Address
                  </button>
                  <button
                    type="button"
                    onClick={() => setDropInputMode('map')}
                    style={{
                      flex: 1,
                      padding: '8px 12px',
                      borderRadius: 6,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                      border: dropInputMode === 'map' ? '2px solid #2e7d32' : '1px solid #cbd5e1',
                      background: dropInputMode === 'map' ? '#f2f9f2' : '#fff',
                      color: dropInputMode === 'map' ? '#1f5c31' : '#46584b',
                    }}
                  >
                    Select on Map
                  </button>
                </div>

                {dropInputMode === 'address' ? (
                  <>
                    <div>
                      <label
                        htmlFor="checkout-address-line1"
                        style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}
                      >
                        Street Address Line 1 *
                      </label>
                      <input
                        id="checkout-address-line1"
                        type="text"
                        value={addressLine1}
                        onChange={(e) => {
                          setAddressLine1(e.target.value);
                          if (errors.dropAddress) {
                            setErrors((prev) => ({ ...prev, dropAddress: '' }));
                          }
                        }}
                        placeholder="House / building number and street name"
                        style={{
                          width: '100%',
                          padding: '8px 10px',
                          borderRadius: 6,
                          border: '1px solid #cbd5e1',
                        }}
                      />
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gap: 12,
                        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                      }}
                    >
                      <div>
                        <label
                          htmlFor="checkout-address-line2"
                          style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}
                        >
                          Address Line 2 (optional)
                        </label>
                        <input
                          id="checkout-address-line2"
                          type="text"
                          value={addressLine2}
                          onChange={(e) => setAddressLine2(e.target.value)}
                          placeholder="Apartment, floor, village, etc."
                          style={{
                            width: '100%',
                            padding: '8px 10px',
                            borderRadius: 6,
                            border: '1px solid #cbd5e1',
                          }}
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="checkout-address-city"
                          style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}
                        >
                          City / Town
                        </label>
                        <input
                          id="checkout-address-city"
                          type="text"
                          value={addressCity}
                          onChange={(e) => {
                            setAddressCity(e.target.value);
                            if (errors.dropAddress) {
                              setErrors((prev) => ({ ...prev, dropAddress: '' }));
                            }
                          }}
                          placeholder="e.g. Colombo, Kandy, Dambulla"
                          style={{
                            width: '100%',
                            padding: '8px 10px',
                            borderRadius: 6,
                            border: '1px solid #cbd5e1',
                          }}
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="checkout-address-postal"
                          style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}
                        >
                          Postal Code (optional)
                        </label>
                        <input
                          id="checkout-address-postal"
                          type="text"
                          value={postalCode}
                          onChange={(e) => setPostalCode(e.target.value)}
                          placeholder="e.g. 00100"
                          style={{
                            width: '100%',
                            padding: '8px 10px',
                            borderRadius: 6,
                            border: '1px solid #cbd5e1',
                          }}
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <GoogleAddressPicker
                    id="checkout-drop-location"
                    label="Search Location on Map *"
                    value={dropLocation.address}
                    placeholder="Search drop-off address in Sri Lanka..."
                    showMapPin
                    onChange={(next) => {
                      setDropLocation(next);
                      if (errors.dropAddress) {
                        setErrors((prev) => ({ ...prev, dropAddress: '' }));
                      }
                    }}
                  />
                )}
                {errors.dropAddress ? (
                  <p role="alert" style={{ margin: 0, fontSize: 12, color: '#b91c1c' }}>
                    {errors.dropAddress}
                  </p>
                ) : null}

                <div>
                  <label
                    htmlFor="checkout-landmark-note"
                    style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}
                  >
                    Landmark / Access Note (optional)
                  </label>
                  <input
                    id="checkout-landmark-note"
                    type="text"
                    value={landmarkNote}
                    onChange={(e) => setLandmarkNote(e.target.value)}
                    placeholder="e.g. Opposite the cooperative store, gate code #4"
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 6,
                      border: '1px solid #cbd5e1',
                    }}
                  />
                </div>
              </div>
            ) : null}

            {deliveryMethod === 'vehicle_rental' ? (
              <div style={{ display: 'grid', gap: 12, paddingTop: 6 }}>
                <div>
                  <label
                    htmlFor="checkout-vehicle-pref"
                    style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}
                  >
                    Preferred Vehicle Type *
                  </label>
                  <select
                    id="checkout-vehicle-pref"
                    value={vehiclePreference}
                    onChange={(e) => setVehiclePreference(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 6,
                      border: '1px solid #cbd5e1',
                      background: '#fff',
                    }}
                  >
                    <option value="">Select a vehicle type</option>
                    <option value="Pickup Van">Pickup Van</option>
                    <option value="Small Lorry">Small Lorry</option>
                    <option value="Medium Lorry">Medium Lorry</option>
                    <option value="Refrigerated Truck">Refrigerated Truck</option>
                  </select>
                  {errors.vehiclePreference ? (
                    <p role="alert" style={{ margin: '4px 0 0', fontSize: 12, color: '#b91c1c' }}>
                      {errors.vehiclePreference}
                    </p>
                  ) : null}
                </div>

                <div
                  style={{
                    display: 'grid',
                    gap: 12,
                    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  }}
                >
                  <div>
                    <label
                      htmlFor="checkout-rental-start"
                      style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}
                    >
                      Rental Start Date *
                    </label>
                    <input
                      id="checkout-rental-start"
                      type="date"
                      value={rentalStartDate}
                      onChange={(e) => setRentalStartDate(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: 6,
                        border: '1px solid #cbd5e1',
                      }}
                    />
                    {errors.rentalStartDate ? (
                      <p role="alert" style={{ margin: '4px 0 0', fontSize: 12, color: '#b91c1c' }}>
                        {errors.rentalStartDate}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor="checkout-rental-days"
                      style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}
                    >
                      Duration (days) *
                    </label>
                    <input
                      id="checkout-rental-days"
                      type="number"
                      min={1}
                      max={365}
                      value={rentalDurationDays}
                      onChange={(e) => setRentalDurationDays(Number(e.target.value) || 1)}
                      style={{
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: 6,
                        border: '1px solid #cbd5e1',
                      }}
                    />
                  </div>
                </div>
              </div>
            ) : null}
          </section>

          {/* 3. Optional Storage Add-On (ORDER mode ONLY — hidden in standalone storage mode) */}
          {isOrderMode ? (
            <section
              aria-label="Optional storage"
              style={{
                padding: 20,
                borderRadius: 12,
                background: '#fff',
                border: '1px solid #d7e3d8',
                display: 'grid',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Warehouse size={18} aria-hidden="true" />
                <h2 style={{ margin: 0, fontSize: 17 }}>3. Storage (Optional)</h2>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={wantsStorage}
                  onChange={(e) => setWantsStorage(e.target.checked)}
                />
                <span style={{ fontSize: 14 }}>I also want to request storage for this order</span>
              </label>

              {wantsStorage ? (
                <div style={{ display: 'grid', gap: 12, paddingTop: 4 }}>
                  <div>
                    <label
                      htmlFor="checkout-storage-type"
                      style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}
                    >
                      Preferred Storage Type
                    </label>
                    <select
                      id="checkout-storage-type"
                      value={storageType}
                      onChange={(e) => setStorageType(e.target.value as StorageTypeOption)}
                      style={{
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: 6,
                        border: '1px solid #cbd5e1',
                      }}
                    >
                      <option value="ambient">Ambient / Standard</option>
                      <option value="cold">Cold Storage</option>
                      <option value="dry">Dry Storage</option>
                      <option value="controlled_atmosphere">Controlled Atmosphere</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="checkout-storage-duration"
                      style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}
                    >
                      Storage Duration (days)
                    </label>
                    <input
                      id="checkout-storage-duration"
                      type="number"
                      min={1}
                      max={365}
                      value={storageDurationDays}
                      onChange={(e) => setStorageDurationDays(Number(e.target.value) || 1)}
                      style={{
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: 6,
                        border: '1px solid #cbd5e1',
                      }}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="checkout-storage-notes"
                      style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}
                    >
                      Storage Notes (optional)
                    </label>
                    <textarea
                      id="checkout-storage-notes"
                      rows={2}
                      value={storageNotes}
                      onChange={(e) => setStorageNotes(e.target.value)}
                      placeholder="e.g. Prefer cold storage near Dambulla"
                      style={{
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: 6,
                        border: '1px solid #cbd5e1',
                      }}
                    />
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}

          {/* Additional Notes */}
          <section
            style={{
              padding: 20,
              borderRadius: 12,
              background: '#fff',
              border: '1px solid #d7e3d8',
            }}
          >
            <label
              htmlFor="checkout-notes"
              style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}
            >
              Additional Notes (optional)
            </label>
            <textarea
              id="checkout-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Any special handling or scheduling instructions..."
              style={{
                width: '100%',
                padding: '8px 10px',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
              }}
            />
          </section>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="submit"
              style={{
                padding: '12px 24px',
                borderRadius: 8,
                border: 'none',
                background: '#2e7d32',
                color: '#fff',
                fontWeight: 600,
                fontSize: 15,
                cursor: 'pointer',
              }}
            >
              Continue to Payment
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
