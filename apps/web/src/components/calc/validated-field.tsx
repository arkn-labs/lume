'use client';

import { cloneElement, createContext, isValidElement, useContext, type ReactNode } from 'react';
import { Field } from '@/components/honorarios/fields';

const Errors = createContext<Record<string, string>>({});
export function CalcValidation({ errors, children }: { errors: Record<string, string>; children: ReactNode }) { return <Errors.Provider value={errors}>{children}</Errors.Provider>; }
export function ValidatedField({ label, path, children }: { label: string; path?: string; children: (id: string) => ReactNode }) {
  const errors = useContext(Errors);
  return <Field label={label}>{id => {
    const control = children(id);
    if (!isValidElement<{ name?: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }>(control)) return control;
    const message = errors[path ?? control.props.name ?? ''];
    return <>{cloneElement(control, { 'aria-invalid': Boolean(message), 'aria-describedby': message ? `${id}-error` : undefined })}{message && <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{message}</p>}</>;
  }}</Field>;
}
