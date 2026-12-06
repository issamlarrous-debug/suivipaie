import { app } from 'electron';
import path from 'node:path';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import { migrate } from '../db/migrations';
import { calculatePayroll, PayrollInput } from './payroll-engine';

export class PayrollDatabase {
  readonly db: Database.Database;
  constructor() {
    const file = path.join(app.getPath('userData'), 'suivie-paie.sqlite3');
    this.db = new Database(file);
    migrate(this.db);
    this.ensureAdmin();
  }
  private ensureAdmin() {
    const count = (this.db.prepare('SELECT COUNT(*) as c FROM users').get() as {c:number}).c;
    if (count === 0) {
      const hash = bcrypt.hashSync('admin1234', 12);
      this.db.prepare('INSERT INTO users(username, role, password_hash) VALUES (?, ?, ?)').run('admin', 'manager', hash);
      this.db.prepare('INSERT OR IGNORE INTO settings(key,value) VALUES (?,?)').run('legal_tables_status', 'pending_official_validation');
    }
  }
  authenticate(username: string, password: string) {
    const user = this.db.prepare('SELECT user_id, username, role, password_hash FROM users WHERE username = ? AND active = 1').get(username) as {user_id:number; username:string; role:string; password_hash:string} | undefined;
    if (!user || !bcrypt.compareSync(password, user.password_hash)) return null;
    this.audit(user.user_id, 'login', 'users', String(user.user_id), 'تسجيل دخول ناجح');
    return { userId: user.user_id, username: user.username, role: user.role };
  }
  audit(userId: number | null, action: string, entity?: string, entityId?: string, details?: string) {
    this.db.prepare('INSERT INTO audit_log(user_id, action, entity, entity_id, details) VALUES (?,?,?,?,?)').run(userId, action, entity ?? null, entityId ?? null, details ?? null);
  }
  listUsers() {
    return this.db.prepare('SELECT user_id, username, role, active, created_at FROM users ORDER BY username').all();
  }
  createUser(input: {username: string; password: string; role: 'manager'|'clerk'|'reader'}) {
    if (!/^[a-zA-Z0-9_.-]{3,50}$/.test(input.username.trim())) throw new Error('اسم المستخدم يجب أن يحتوي على 3 أحرف على الأقل دون مسافات.');
    if (input.password.length < 8) throw new Error('كلمة المرور يجب أن تحتوي على 8 أحرف على الأقل.');
    const hash = bcrypt.hashSync(input.password, 12);
    const result = this.db.prepare('INSERT INTO users(username,role,password_hash) VALUES (?,?,?)').run(input.username.trim(), input.role, hash);
    return Number(result.lastInsertRowid);
  }
  setUserActive(userId: number, active: boolean) {
    this.db.prepare('UPDATE users SET active=? WHERE user_id=?').run(active ? 1 : 0, userId);
  }
  changeUserPassword(userId: number, password: string) {
    if (password.length < 8) throw new Error('كلمة المرور يجب أن تحتوي على 8 أحرف على الأقل.');
    this.db.prepare('UPDATE users SET password_hash=? WHERE user_id=?').run(bcrypt.hashSync(password, 12), userId);
  }
  listWorkerTypes() {
    return this.db.prepare('SELECT code, label_ar, label_fr, description, active, sort_order FROM worker_types ORDER BY sort_order, label_ar').all();
  }
  createWorkerType(code: string, labelAr: string, labelFr = '', description = '') {
    const normalizedCode = code.trim().toLowerCase().replace(/\s+/g, '_');
    if (!/^[a-z][a-z0-9_]*$/.test(normalizedCode)) throw new Error('رمز الفئة يجب أن يبدأ بحرف لاتيني ويحتوي على حروف أو أرقام أو _ فقط.');
    this.db.prepare('INSERT INTO worker_types(code, label_ar, label_fr, description, sort_order) VALUES (?, ?, ?, ?, COALESCE((SELECT MAX(sort_order) + 10 FROM worker_types), 10))').run(normalizedCode, labelAr.trim(), labelFr.trim() || null, description.trim() || null);
    return normalizedCode;
  }
  updateWorkerType(code: string, labelAr: string, labelFr = '', description = '', active = 1) {
    this.db.prepare('UPDATE worker_types SET label_ar=?, label_fr=?, description=?, active=?, updated_at=CURRENT_TIMESTAMP WHERE code=?').run(labelAr.trim(), labelFr.trim() || null, description.trim() || null, active ? 1 : 0, code);
  }
  listWorkers() {
    return this.db.prepare(`SELECT w.*, t.label_ar AS worker_type_label FROM workers w JOIN worker_types t ON t.code = w.worker_type ORDER BY w.surname_ar, w.first_name_ar`).all();
  }
  createWorker(input: {staffNo?: string; surnameAr: string; firstNameAr: string; surnameLat?: string; firstNameLat?: string; birthDate?: string; socialSecurityNo?: string; workerType: string; bankAccount?: string; accountType?: string}) {
    const type = this.db.prepare('SELECT code FROM worker_types WHERE code=? AND active=1').get(input.workerType);
    if (!type) throw new Error('فئة العامل غير موجودة أو غير مفعلة.');
    const result = this.db.prepare(`INSERT INTO workers(staff_no,surname_ar,first_name_ar,surname_lat,first_name_lat,birth_date,social_security_no,worker_type,bank_account,account_type) VALUES (?,?,?,?,?,?,?,?,?,?)`).run(input.staffNo?.trim() || null, input.surnameAr.trim(), input.firstNameAr.trim(), input.surnameLat?.trim() || null, input.firstNameLat?.trim() || null, input.birthDate || null, input.socialSecurityNo?.trim() || null, input.workerType, input.bankAccount?.trim() || null, input.accountType?.trim() || null);
    return Number(result.lastInsertRowid);
  }
  updateWorker(workerId: number, input: {staffNo?: string; surnameAr: string; firstNameAr: string; surnameLat?: string; firstNameLat?: string; birthDate?: string; socialSecurityNo?: string; workerType: string; bankAccount?: string; accountType?: string}) {
    this.db.prepare(`UPDATE workers SET staff_no=?,surname_ar=?,first_name_ar=?,surname_lat=?,first_name_lat=?,birth_date=?,social_security_no=?,worker_type=?,bank_account=?,account_type=?,updated_at=CURRENT_TIMESTAMP WHERE worker_id=?`).run(input.staffNo?.trim() || null, input.surnameAr.trim(), input.firstNameAr.trim(), input.surnameLat?.trim() || null, input.firstNameLat?.trim() || null, input.birthDate || null, input.socialSecurityNo?.trim() || null, input.workerType, input.bankAccount?.trim() || null, input.accountType?.trim() || null, workerId);
  }
  setWorkerActive(workerId: number, active: boolean) { this.db.prepare("UPDATE workers SET status=?,updated_at=CURRENT_TIMESTAMP WHERE worker_id=?").run(active ? 'active' : 'inactive', workerId); }
  listGrades(categoryCode?: string) {
    return categoryCode ? this.db.prepare('SELECT * FROM grade_index WHERE category_code=? ORDER BY rank_label_ar, grade_number').all(categoryCode) : this.db.prepare('SELECT * FROM grade_index ORDER BY category_code, rank_label_ar, grade_number').all();
  }
  createGrade(input: {gradeCode: string; categoryCode: string; rankLabelAr: string; rankLabelFr?: string; gradeNumber?: number; indexValue?: number; effectiveFrom?: string; sourceReference?: string}) {
    const result = this.db.prepare('INSERT INTO grade_index(grade_code,category_code,rank_label_ar,rank_label_fr,grade_number,index_value,effective_from,source_reference) VALUES (?,?,?,?,?,?,?,?)').run(input.gradeCode.trim(), input.categoryCode, input.rankLabelAr.trim(), input.rankLabelFr?.trim() || null, input.gradeNumber ?? null, input.indexValue ?? null, input.effectiveFrom || null, input.sourceReference?.trim() || null);
    return String(result.lastInsertRowid);
  }
  setGradeActive(gradeCode: string, active: boolean) { this.db.prepare('UPDATE grade_index SET active=?,updated_at=CURRENT_TIMESTAMP WHERE grade_code=?').run(active ? 1 : 0, gradeCode); }
  listDeductions() {
    return this.db.prepare(`SELECT d.*, w.surname_ar || ' ' || w.first_name_ar AS worker_name FROM deductions d JOIN workers w ON w.worker_id=d.worker_id ORDER BY d.created_at DESC`).all();
  }
  createDeduction(input: {workerId: number; recordType: 'loan'|'other'; loanType?: string; deductionType: string; totalCentime?: number; monthlyCentime?: number; months?: number; startMonth: string; amountMode: 'total_based'|'fixed_monthly'}) {
    if ((input.totalCentime ?? 0) < 0 || (input.monthlyCentime ?? 0) < 0) throw new Error('مبالغ الاقتطاع لا يمكن أن تكون سالبة.');
    const result = this.db.prepare(`INSERT INTO deductions(worker_id,record_type,loan_type,deduction_type,total_centime,monthly_centime,months,start_month,amount_mode) VALUES (?,?,?,?,?,?,?,?,?)`).run(input.workerId, input.recordType, input.loanType?.trim() || null, input.deductionType.trim(), input.totalCentime ?? 0, input.monthlyCentime ?? 0, input.months ?? 0, input.startMonth, input.amountMode);
    return Number(result.lastInsertRowid);
  }
  registerPayment(input: {deductionId: number; month: string; amountCentime: number}) {
    if (!Number.isInteger(input.amountCentime) || input.amountCentime < 0) throw new Error('قيمة القسط يجب أن تكون عددًا صحيحًا موجبًا بالسنتيم.');
    const deduction = this.db.prepare('SELECT total_centime, opening_paid_centime FROM deductions WHERE deduction_id=?').get(input.deductionId) as {total_centime:number;opening_paid_centime:number}|undefined;
    if (!deduction) throw new Error('الاقتطاع غير موجود.');
    const paid = (this.db.prepare('SELECT COALESCE(SUM(amount_centime),0) AS total FROM deduction_payments WHERE deduction_id=?').get(input.deductionId) as {total:number}).total;
    const remaining = Math.max(0, deduction.total_centime - deduction.opening_paid_centime - paid);
    if (input.amountCentime > remaining) throw new Error(`القسط يتجاوز الرصيد المتبقي (${remaining} سنتيم).`);
    this.db.prepare('INSERT INTO deduction_payments(deduction_id,month,amount_centime) VALUES (?,?,?)').run(input.deductionId, input.month, input.amountCentime);
  }
  listPayments() { return this.db.prepare(`SELECT p.*, d.deduction_type, w.surname_ar || ' ' || w.first_name_ar AS worker_name FROM deduction_payments p JOIN deductions d ON d.deduction_id=p.deduction_id JOIN workers w ON w.worker_id=d.worker_id ORDER BY p.month DESC`).all(); }
  loanBalance(deductionId: number) { const d=this.db.prepare('SELECT total_centime,opening_paid_centime FROM deductions WHERE deduction_id=?').get(deductionId) as {total_centime:number;opening_paid_centime:number}|undefined; if(!d) throw new Error('الاقتطاع غير موجود.'); const paid=(this.db.prepare('SELECT COALESCE(SUM(amount_centime),0) total FROM deduction_payments WHERE deduction_id=?').get(deductionId) as {total:number}).total; return {totalCentime:d.total_centime, paidCentime:d.opening_paid_centime+paid, remainingCentime:Math.max(0,d.total_centime-d.opening_paid_centime-paid)}; }
  listAbsences() {
    return this.db.prepare(`SELECT a.*, w.surname_ar || ' ' || w.first_name_ar AS worker_name, COALESCE(SUM(am.days),0) AS allocated_days FROM absences a JOIN workers w ON w.worker_id=a.worker_id LEFT JOIN absence_months am ON am.absence_id=a.absence_id GROUP BY a.absence_id ORDER BY a.start_date DESC`).all();
  }
  createAbsence(input: {workerId: number; startDate: string; endDate: string; days: number; reason?: string; deductionMonth: string; months: Array<{month: string; days: number}>}) {
    if (!Number.isInteger(input.days) || input.days <= 0) throw new Error('عدد أيام الغياب يجب أن يكون عددًا صحيحًا موجبًا.');
    const insertAbsence = this.db.prepare('INSERT INTO absences(worker_id,start_date,end_date,days,reason,deduction_month) VALUES (?,?,?,?,?,?)');
    const insertMonth = this.db.prepare('INSERT INTO absence_months(absence_id,month,days) VALUES (?,?,?)');
    const result = this.db.transaction(() => { const r = insertAbsence.run(input.workerId, input.startDate, input.endDate, input.days, input.reason?.trim() || null, input.deductionMonth); for (const item of input.months) insertMonth.run(r.lastInsertRowid, item.month, item.days); return r; })();
    return Number(result.lastInsertRowid);
  }
  calculatePayroll(input: PayrollInput) { return calculatePayroll(input); }
  savePayroll(workerId: number, period: string, input: PayrollInput, calculationVersion = 'engine-v1') {
    const result = calculatePayroll(input);
    const existingPeriod=this.db.prepare('SELECT status FROM payroll_periods WHERE period=?').get(period) as {status:string}|undefined;
    if(existingPeriod?.status==='closed') throw new Error('الفترة مغلقة ولا يمكن تعديل بطاقة الأجر.');
    this.db.prepare("INSERT OR IGNORE INTO payroll_periods(period,status) VALUES (?, 'open')").run(period);
    this.db.prepare(`INSERT INTO payroll_runs(worker_id,period,calculation_version,gross_centime,absence_days,absence_deduction_centime,cnas_centime,irg_centime,deductions_centime,family_allowance_centime,net_centime,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,'draft') ON CONFLICT(worker_id,period) DO UPDATE SET calculation_version=excluded.calculation_version,gross_centime=excluded.gross_centime,absence_days=excluded.absence_days,absence_deduction_centime=excluded.absence_deduction_centime,cnas_centime=excluded.cnas_centime,irg_centime=excluded.irg_centime,deductions_centime=excluded.deductions_centime,family_allowance_centime=excluded.family_allowance_centime,net_centime=excluded.net_centime`).run(workerId,period,calculationVersion,result.grossCentime,input.absenceDays??0,result.absenceDeductionCentime,result.cnasCentime,result.irgCentime,result.deductionsCentime,result.familyAllowanceCentime,result.netCentime);
    const row = this.db.prepare('SELECT payroll_run_id FROM payroll_runs WHERE worker_id=? AND period=?').get(workerId,period) as {payroll_run_id:number};
    this.db.prepare('DELETE FROM payroll_lines WHERE payroll_run_id=?').run(row.payroll_run_id);
    const line = this.db.prepare('INSERT INTO payroll_lines(payroll_run_id,code,label_ar,amount_centime,calculation_trace) VALUES (?,?,?,?,?)');
    for (const [code,label,amount] of [['GROSS','الإجمالي',result.grossCentime],['ABSENCE','خصم الغياب',-result.absenceDeductionCentime],['CNAS','CNAS',-result.cnasCentime],['IRG','IRG',-result.irgCentime],['DEDUCTIONS','الاقتطاعات',-result.deductionsCentime],['FAMILY','منحة الأسرة',result.familyAllowanceCentime],['NET','الصافي',result.netCentime]] as [string,string,number][]) line.run(row.payroll_run_id,code,label,amount,JSON.stringify(result.trace));
    return {runId:row.payroll_run_id,result};
  }
  payrollCard(workerId:number, period:string) { return this.db.prepare(`SELECT r.*, w.surname_ar,w.first_name_ar,w.staff_no,w.worker_type, t.label_ar worker_type_label FROM payroll_runs r JOIN workers w ON w.worker_id=r.worker_id JOIN worker_types t ON t.code=w.worker_type WHERE r.worker_id=? AND r.period=?`).get(workerId,period); }
  monthlyReport(period:string) { return this.db.prepare(`SELECT r.*,w.staff_no,w.surname_ar,w.first_name_ar,t.label_ar worker_type_label FROM payroll_runs r JOIN workers w ON w.worker_id=r.worker_id JOIN worker_types t ON t.code=w.worker_type WHERE r.period=? ORDER BY w.surname_ar,w.first_name_ar`).all(period); }
  approvePayroll(runId:number) {
    const run=this.db.prepare('SELECT status FROM payroll_runs WHERE payroll_run_id=?').get(runId) as {status:string}|undefined;
    if(!run) throw new Error('بطاقة الأجر غير موجودة.');
    if(run.status==='closed') throw new Error('البطاقة مغلقة ولا يمكن تعديلها.');
    this.db.prepare("UPDATE payroll_runs SET status='approved' WHERE payroll_run_id=?").run(runId);
  }
  closePeriod(period:string) {
    const p=this.db.prepare('SELECT status FROM payroll_periods WHERE period=?').get(period) as {status:string}|undefined;
    if(!p) throw new Error('الفترة غير موجودة.');
    if(p.status==='closed') return;
    const total=(this.db.prepare('SELECT COUNT(*) c FROM payroll_runs WHERE period=?').get(period) as {c:number}).c;
    const drafts=(this.db.prepare("SELECT COUNT(*) c FROM payroll_runs WHERE period=? AND status!='approved'").get(period) as {c:number}).c;
    if(total===0) throw new Error('لا توجد بطاقات أجور في هذه الفترة.');
    if(drafts>0) throw new Error(`لا يمكن الإغلاق: توجد ${drafts} بطاقة غير معتمدة.`);
    const tx=this.db.transaction(()=>{this.db.prepare("UPDATE payroll_runs SET status='closed' WHERE period=?").run(period);this.db.prepare("UPDATE payroll_periods SET status='closed',closed_at=CURRENT_TIMESTAMP WHERE period=?").run(period);}); tx();
  }
  dashboard() {
    const workers = (this.db.prepare("SELECT COUNT(*) as c FROM workers WHERE status='active'").get() as {c:number}).c;
    const periods = (this.db.prepare("SELECT COUNT(*) as c FROM payroll_periods WHERE status='open'").get() as {c:number}).c;
    return { workers, openPeriods: periods, legalTablesStatus: this.db.prepare("SELECT value FROM settings WHERE key='legal_tables_status'").get() as {value:string} };
  }
  close() { this.db.close(); }
}
