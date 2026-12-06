export type PayrollInput = {
  baseCentime: number;
  allowancesCentime?: number;
  bonusesCentime?: number;
  absenceDays?: number;
  cnasRateBps?: number;
  irgCentime?: number;
  deductionsCentime?: number;
  familyAllowanceCentime?: number;
  deductionCapCentime?: number;
};

export type PayrollResult = {
  grossCentime: number;
  absenceDeductionCentime: number;
  cnasCentime: number;
  irgCentime: number;
  deductionsCentime: number;
  familyAllowanceCentime: number;
  netCentime: number;
  deductionCapCentime: number | null;
  capExceeded: boolean;
  trace: Record<string, string | number>;
};

const nonNegative = (value = 0) => Math.max(0, Math.round(value));

export function calculatePayroll(input: PayrollInput): PayrollResult {
  const base = nonNegative(input.baseCentime);
  const allowances = nonNegative(input.allowancesCentime);
  const bonuses = nonNegative(input.bonusesCentime);
  const gross = base + allowances + bonuses;
  const cnasRateBps = nonNegative(input.cnasRateBps);
  const cnas = Math.round(gross * cnasRateBps / 10000);
  const irg = nonNegative(input.irgCentime);
  const deductions = nonNegative(input.deductionsCentime);
  const family = nonNegative(input.familyAllowanceCentime);
  const netBeforeAbsence = gross - cnas - irg;
  const absenceDays = Math.min(30, nonNegative(input.absenceDays));
  const absence = Math.min(Math.max(0, netBeforeAbsence), Math.round(Math.max(0, netBeforeAbsence) / 30 * absenceDays));
  const net = netBeforeAbsence - absence - deductions + family;
  const cap = input.deductionCapCentime === undefined ? null : nonNegative(input.deductionCapCentime);
  return {
    grossCentime: gross,
    absenceDeductionCentime: absence,
    cnasCentime: cnas,
    irgCentime: irg,
    deductionsCentime: deductions,
    familyAllowanceCentime: family,
    netCentime: net,
    deductionCapCentime: cap,
    capExceeded: cap !== null && deductions > cap,
    trace: { base, allowances, bonuses, gross, cnasRateBps, cnas, irg, netBeforeAbsence, absenceDays, absence, deductions, family, net }
  };
}
