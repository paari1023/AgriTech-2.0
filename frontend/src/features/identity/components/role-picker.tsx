'use client';

import { publicRegistrationRoleOptions } from '@/features/identity/constants';

type RolePickerProps = {
  selected: string[];
  onChange: (roles: string[]) => void;
  disabled?: boolean;
};

function toggle(selected: string[], code: string, checked: boolean) {
  if (checked) return [...selected, code];
  return selected.filter((value) => value !== code);
}

export function RolePicker({ selected, onChange, disabled = false }: RolePickerProps) {
  return (
    <div>
      <div className="role-selection">
        <section className="role-group" aria-labelledby="public-role-heading">
          <h3 id="public-role-heading">Choose your roles</h3>
          <div className="role-options">
            {publicRegistrationRoleOptions.map((role) => (
              <label className="role-option" key={role.code}>
                <input
                  type="checkbox"
                  name="roles"
                  value={role.code}
                  id={`role-${role.code}`}
                  checked={selected.includes(role.code)}
                  disabled={disabled}
                  onChange={(event) => onChange(toggle(selected, role.code, event.target.checked))}
                />
                <span>{role.label}</span>
              </label>
            ))}
          </div>
        </section>
      </div>
      <p className="selected-role-count">
        <span>{selected.length}</span> of {publicRegistrationRoleOptions.length} roles selected
      </p>
      <p className="field-help">
        Choose one or more roles. You can change your selection before creating your account.
      </p>
    </div>
  );
}
