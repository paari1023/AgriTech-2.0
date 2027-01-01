'use client';

import { Dropdown } from '@/components/ui';
import {
  LISTING_SALE_TYPE_OPTIONS,
  SALE_TYPE_OPTIONS,
  type SaleType,
  type SaleTypeFilter as SaleTypeFilterValue,
} from '../types';

type BaseProps = {
  id?: string;
  name?: string;
  ariaLabel?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  fullWidth?: boolean;
};

type FilterModeProps = BaseProps & {
  mode?: 'filter';
  value: SaleTypeFilterValue;
  onChange: (value: SaleTypeFilterValue) => void;
};

type ListingModeProps = BaseProps & {
  mode: 'listing';
  value: SaleType;
  onChange: (value: SaleType) => void;
};

export type SaleTypeFilterProps = FilterModeProps | ListingModeProps;

export function SaleTypeFilter(props: SaleTypeFilterProps) {
  const { id, name, ariaLabel, disabled, className, fullWidth = true } = props;

  if (props.mode === 'listing') {
    return (
      <Dropdown
        id={id}
        name={name}
        aria-label={ariaLabel}
        disabled={disabled}
        fullWidth={fullWidth}
        className={className}
        value={props.value}
        onChange={(value) => props.onChange(value as SaleType)}
        options={LISTING_SALE_TYPE_OPTIONS}
      />
    );
  }

  return (
    <Dropdown
      id={id}
      name={name}
      aria-label={ariaLabel}
      disabled={disabled}
      fullWidth={fullWidth}
      className={className}
      value={props.value}
      onChange={(value) => props.onChange(value as SaleTypeFilterValue)}
      options={SALE_TYPE_OPTIONS}
    />
  );
}
