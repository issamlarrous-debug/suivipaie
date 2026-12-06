export type AbsenceMonthAllocation = { month: string; days: number };

/**
 * قاعدة المشروع: توزيع 30 يومًا لكل شهر، ثم وضع الباقي في الشهر الأخير.
 * لا تقوم هذه الدالة بحساب مبلغ الخصم؛ بل تنتج أيام الغياب فقط.
 */
export function allocateAbsenceDays(startMonth: string, totalDays: number): AbsenceMonthAllocation[] {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(startMonth)) throw new Error('صيغة الشهر يجب أن تكون YYYY-MM.');
  if (!Number.isInteger(totalDays) || totalDays <= 0) throw new Error('عدد أيام الغياب يجب أن يكون عددًا صحيحًا موجبًا.');
  const [yearText, monthText] = startMonth.split('-');
  let year = Number(yearText);
  let month = Number(monthText);
  const result: AbsenceMonthAllocation[] = [];
  let remaining = totalDays;
  while (remaining > 0) {
    const days = Math.min(30, remaining);
    result.push({ month: `${year}-${String(month).padStart(2, '0')}`, days });
    remaining -= days;
    month += 1;
    if (month === 13) { month = 1; year += 1; }
  }
  return result;
}
