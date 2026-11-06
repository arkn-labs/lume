import { z } from 'zod';
import { honorarioAgreementBase, honorarioDetailBase } from '@k5/contracts/honorarios';
import { feePricing } from './pricing';

export {
  cancelHonorarioInput, cents, civilDate, createHonorarioInput, getHonorarioInput, honorarioInstallmentDto, honorarioReceiptDto,
  honorariosListDto, honorariosOptionsDto, honorariosOptionsInput, listHonorariosInput, paymentMethod, receiveHonorarioInput, reverseHonorarioInput,
  type HonorarioInstallment, type HonorarioReceipt, type HonorariosList, type HonorariosOptions,
} from '@k5/contracts/honorarios';

export const honorarioAgreementDto = honorarioAgreementBase.extend({ pricing: feePricing.nullable().default(null) });
export const honorarioDetailDto = honorarioDetailBase.extend({ agreement: honorarioAgreementDto });
export type HonorarioAgreement = z.output<typeof honorarioAgreementDto>;
export type HonorarioDetail = z.output<typeof honorarioDetailDto>;
