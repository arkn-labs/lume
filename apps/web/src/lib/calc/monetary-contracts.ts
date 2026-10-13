import { z } from 'zod';
import { advanced } from './advanced-contracts';
import { date, index, installment, interest, payment, rate } from './primitives';

export const monetaryShape = { asOf: date, entries: z.array(installment).min(1).max(240), payments: z.array(payment).max(480).default([]), index, interest, penaltyPercent: rate, advanced: advanced.optional() };
