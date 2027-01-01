'use client';

import {
  Briefcase,
  Landmark,
  MapPin,
  Shield,
  ShoppingBag,
  Sprout,
  Store,
  Truck,
  Warehouse,
} from 'lucide-react';

export function RoleIcon({
  role,
  size = 13,
  className = 'shrink-0',
}: {
  role: string;
  size?: number;
  className?: string;
}) {
  const iconProps = { size, className, 'aria-hidden': true as const };
  switch (role) {
    case 'buyer':
      return <ShoppingBag {...iconProps} />;
    case 'seller':
      return <Store {...iconProps} />;
    case 'driver':
    case 'vehicle_owner':
    case 'transport_requester':
      return <Truck {...iconProps} />;
    case 'warehouse_operator':
      return <Warehouse {...iconProps} />;
    case 'farmer':
      return <Sprout {...iconProps} />;
    case 'landowner':
      return <MapPin {...iconProps} />;
    case 'bank_officer':
    case 'financial_institution':
      return <Landmark {...iconProps} />;
    case 'super_admin':
    case 'department_admin':
    case 'regulatory_authority':
    case 'auditor':
    case 'agriculture_officer':
    case 'land_registry_officer':
    case 'environmental_officer':
    case 'consumer_affairs_officer':
      return <Shield {...iconProps} />;
    default:
      return <Briefcase {...iconProps} />;
  }
}
