import { contextBridge, ipcRenderer } from 'electron';
contextBridge.exposeInMainWorld('payroll', {
  login: (username: string, password: string) => ipcRenderer.invoke('auth:login', username, password),
  dashboard: () => ipcRenderer.invoke('dashboard:get'),
  workerTypes: { list: () => ipcRenderer.invoke('worker-types:list'), create: (code: string, labelAr: string, labelFr?: string, description?: string) => ipcRenderer.invoke('worker-types:create', code, labelAr, labelFr, description), update: (code: string, labelAr: string, labelFr?: string, description?: string, active?: number) => ipcRenderer.invoke('worker-types:update', code, labelAr, labelFr, description, active) },
  workers: { list: () => ipcRenderer.invoke('workers:list'), create: (input: unknown) => ipcRenderer.invoke('workers:create', input), update: (id: number, input: unknown) => ipcRenderer.invoke('workers:update', id, input), active: (id: number, active: boolean) => ipcRenderer.invoke('workers:active', id, active) },
  grades: { list: (categoryCode?: string) => ipcRenderer.invoke('grades:list', categoryCode), active: (code: string, active: boolean) => ipcRenderer.invoke('grades:active', code, active) },
  gradeAdmin: { create: (input: unknown) => ipcRenderer.invoke('grades:create', input) },
  deductions: { list: () => ipcRenderer.invoke('deductions:list'), create: (input: unknown) => ipcRenderer.invoke('deductions:create', input) },
  absences: { list: () => ipcRenderer.invoke('absences:list'), create: (input: unknown) => ipcRenderer.invoke('absences:create', input) },
  payments: { list: () => ipcRenderer.invoke('payments:list'), create: (input: unknown) => ipcRenderer.invoke('payments:create', input), balance: (id: number) => ipcRenderer.invoke('payments:balance', id) },
  payroll: { calculate: (input: unknown) => ipcRenderer.invoke('payroll:calculate', input), save: (workerId: number, period: string, input: unknown, version?: string) => ipcRenderer.invoke('payroll:save', workerId, period, input, version), card: (workerId: number, period: string) => ipcRenderer.invoke('payroll:card', workerId, period), report: (period: string) => ipcRenderer.invoke('payroll:report', period) },
  payrollAdmin: { approve: (runId: number) => ipcRenderer.invoke('payroll:approve', runId), closePeriod: (period: string) => ipcRenderer.invoke('payroll:close-period', period) },
  exports: { reportXlsx: (period: string) => ipcRenderer.invoke('export:report-xlsx', period), cardPdf: (workerId: number, period: string) => ipcRenderer.invoke('export:card-pdf', workerId, period) },
  users: { list: () => ipcRenderer.invoke('users:list'), create: (input: unknown) => ipcRenderer.invoke('users:create', input), active: (id: number, active: boolean) => ipcRenderer.invoke('users:active', id, active), password: (id: number, password: string) => ipcRenderer.invoke('users:password', id, password) },
  backup: () => ipcRenderer.invoke('backup:database'),
  appInfo: () => ipcRenderer.invoke('app:info')
});
