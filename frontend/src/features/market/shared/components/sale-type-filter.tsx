'use client';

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
  const { id, name, ariaLabel, disabled, required, className } = props;

  if (props.mode === 'listing') {
    return (
      <select
        id={id}
        name={name}
        aria-label={ariaLabel}
        disabled={disabled}
        required={required}
        className={className}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value as SaleType)}
      >
        {LISTING_SALE_TYPE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  }

  return (
    <select
      id={id}
      name={name}
      aria-label={ariaLabel}
      disabled={disabled}
      required={required}
      className={className}
      value={props.value}
      onChange={(event) => props.onChange(event.target.value as SaleTypeFilterValue)}
    >
      {SALE_TYPE_OPTIONS.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
