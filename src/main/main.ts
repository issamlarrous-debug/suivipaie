import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import * as XLSX from 'xlsx';
import { PayrollDatabase } from './database';

let db: PayrollDatabase;
app.commandLine.appendSwitch('disable-gpu');
function createWindow() {
  const win = new BrowserWindow({ width: 1280, height: 820, minWidth: 1024, minHeight: 680, webPreferences: { preload: path.join(__dirname, '../preload/preload.js'), contextIsolation: true, nodeIntegration: false } });
  win.loadFile(path.join(__dirname, '../renderer/index.html'));
}
app.whenReady().then(() => {
  db = new PayrollDatabase();
  ipcMain.handle('auth:login', (_event, username: string, password: string) => db.authenticate(username, password));
  ipcMain.handle('users:list', () => db.listUsers());
  ipcMain.handle('users:create', (_event, input) => db.createUser(input));
  ipcMain.handle('users:active', (_event, userId: number, active: boolean) => db.setUserActive(userId, active));
  ipcMain.handle('users:password', (_event, userId: number, password: string) => db.changeUserPassword(userId, password));
  ipcMain.handle('dashboard:get', () => db.dashboard());
  ipcMain.handle('worker-types:list', () => db.listWorkerTypes());
  ipcMain.handle('worker-types:create', (_event, code: string, labelAr: string, labelFr?: string, description?: string) => db.createWorkerType(code, labelAr, labelFr, description));
  ipcMain.handle('worker-types:update', (_event, code: string, labelAr: string, labelFr?: string, description?: string, active?: number) => db.updateWorkerType(code, labelAr, labelFr, description, active));
  ipcMain.handle('workers:list', () => db.listWorkers());
  ipcMain.handle('workers:create', (_event, input) => db.createWorker(input));
  ipcMain.handle('workers:update', (_event, id: number, input) => db.updateWorker(id, input));
  ipcMain.handle('workers:active', (_event, id: number, active: boolean) => db.setWorkerActive(id, active));
  ipcMain.handle('grades:list', (_event, categoryCode?: string) => db.listGrades(categoryCode));
  ipcMain.handle('grades:create', (_event, input) => db.createGrade(input));
  ipcMain.handle('grades:active', (_event, code: string, active: boolean) => db.setGradeActive(code, active));
  ipcMain.handle('deductions:list', () => db.listDeductions());
  ipcMain.handle('deductions:create', (_event, input) => db.createDeduction(input));
  ipcMain.handle('payments:list', () => db.listPayments());
  ipcMain.handle('payments:create', (_event, input) => db.registerPayment(input));
  ipcMain.handle('payments:balance', (_event, id: number) => db.loanBalance(id));
  ipcMain.handle('absences:list', () => db.listAbsences());
  ipcMain.handle('absences:create', (_event, input) => db.createAbsence(input));
  ipcMain.handle('payroll:calculate', (_event, input) => db.calculatePayroll(input));
  ipcMain.handle('payroll:save', (_event, workerId: number, period: string, input, version?: string) => db.savePayroll(workerId, period, input, version));
  ipcMain.handle('payroll:card', (_event, workerId: number, period: string) => db.payrollCard(workerId, period));
  ipcMain.handle('payroll:report', (_event, period: string) => db.monthlyReport(period));
  ipcMain.handle('payroll:approve', (_event, runId: number) => db.approvePayroll(runId));
  ipcMain.handle('payroll:close-period', (_event, period: string) => db.closePeriod(period));
  ipcMain.handle('export:report-xlsx', async (_event, period: string) => {
    const rows:any[]=db.monthlyReport(period);
    const choice=await dialog.showSaveDialog({title:'تصدير كشف الدفع Excel',defaultPath:`كشف-الدفع-${period}.xlsx`,filters:[{name:'Excel',extensions:['xlsx']}]});
    if(choice.canceled || !choice.filePath) return null;
    const sheet=XLSX.utils.json_to_sheet(rows.map(r=>({'الرقم الوظيفي':r.staff_no||'', 'العامل':`${r.surname_ar} ${r.first_name_ar}`, 'الفئة':r.worker_type_label, 'الفترة':r.period, 'الإجمالي بالسنتيم':r.gross_centime, 'CNAS بالسنتيم':r.cnas_centime, 'IRG بالسنتيم':r.irg_centime, 'الاقتطاعات بالسنتيم':r.deductions_centime, 'الصافي بالسنتيم':r.net_centime, 'الحالة':r.status})));
    const book=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book,sheet,'كشف الدفع'); XLSX.writeFile(book,choice.filePath); return choice.filePath;
  });
  ipcMain.handle('export:card-pdf', async (_event, workerId: number, period: string) => {
    const card:any=db.payrollCard(workerId,period); if(!card) throw new Error('بطاقة الأجر غير موجودة.');
    const choice=await dialog.showSaveDialog({title:'تصدير بطاقة الأجر PDF',defaultPath:`بطاقة-الأجر-${card.staff_no||workerId}-${period}.pdf`,filters:[{name:'PDF',extensions:['pdf']}]});
    if(choice.canceled || !choice.filePath) return null;
    const money=(n:number)=>new Intl.NumberFormat('ar-DZ').format(n);
    const html=`<!doctype html><html dir="rtl"><meta charset="utf-8"><style>body{font-family:Arial;padding:35px;color:#14283b}h1{text-align:center;color:#0c5362}.meta{display:grid;grid-template-columns:1fr 1fr;border:1px solid #bbb;padding:14px;margin:20px 0}table{width:100%;border-collapse:collapse}td,th{border:1px solid #aaa;padding:10px;text-align:right}th{background:#e7f1f2}.net{font-size:20px;font-weight:bold;background:#d9f2e8}</style><h1>بطاقة الأجر</h1><div class="meta"><div>العامل: <b>${card.surname_ar} ${card.first_name_ar}</b></div><div>الرقم الوظيفي: <b>${card.staff_no||''}</b></div><div>الفئة: ${card.worker_type_label}</div><div>الفترة: ${card.period}</div></div><table><tr><th>البيان</th><th>المبلغ بالسنتيم</th></tr><tr><td>الإجمالي</td><td>${money(card.gross_centime)}</td></tr><tr><td>خصم الغياب (${card.absence_days} يوم)</td><td>-${money(card.absence_deduction_centime)}</td></tr><tr><td>CNAS</td><td>-${money(card.cnas_centime)}</td></tr><tr><td>IRG</td><td>-${money(card.irg_centime)}</td></tr><tr><td>الاقتطاعات</td><td>-${money(card.deductions_centime)}</td></tr><tr><td>منحة الأسرة</td><td>${money(card.family_allowance_centime)}</td></tr><tr class="net"><td>الصافي</td><td>${money(card.net_centime)}</td></tr></table><p>نسخة مولدة من التطبيق — حالة البطاقة: ${card.status}</p></html>`;
    const win=new BrowserWindow({show:false,webPreferences:{sandbox:true}}); await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`); const pdf=await win.webContents.printToPDF({printBackground:true,pageSize:'A4'}); await fs.writeFile(choice.filePath,pdf); win.destroy(); return choice.filePath;
  });
  ipcMain.handle('backup:database', async () => {
    const source = path.join(app.getPath('userData'), 'suivie-paie.sqlite3');
    const choice = await dialog.showSaveDialog({ title: 'حفظ نسخة احتياطية', defaultPath: `suivie-paie-backup-${new Date().toISOString().slice(0,10)}.sqlite3`, filters: [{ name: 'SQLite backup', extensions: ['sqlite3'] }] });
    if (choice.canceled || !choice.filePath) return null;
    await db.db.backup(choice.filePath);
    return choice.filePath;
  });
  ipcMain.handle('app:info', () => ({ name: 'تسيير الرواتب', version: app.getVersion(), database: 'SQLite محلية' }));
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { db?.close(); if (process.platform !== 'darwin') app.quit(); });
