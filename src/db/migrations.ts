import Database from 'better-sqlite3';

export function migrate(db: Database.Database): void {
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
  `);
  const applied = new Set((db.prepare('SELECT version FROM schema_migrations').all() as {version:number}[]).map(x => x.version));
  const migrations: Array<[number, string]> = [
    [1, `
      CREATE TABLE users (
        user_id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        role TEXT NOT NULL CHECK(role IN ('manager','clerk','reader')),
        password_hash TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE workers (
        worker_id INTEGER PRIMARY KEY AUTOINCREMENT,
        staff_no TEXT UNIQUE,
        surname_ar TEXT NOT NULL,
        first_name_ar TEXT NOT NULL,
        surname_lat TEXT,
        first_name_lat TEXT,
        birth_date TEXT,
        social_security_no TEXT,
        worker_type TEXT NOT NULL CHECK(worker_type IN ('employee','teacher','contractual')),
        bank_account TEXT,
        account_type TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        legacy_paie_id TEXT,
        legacy_credit_id TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE audit_log (log_id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, action TEXT NOT NULL, entity TEXT, entity_id TEXT, details TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(user_id) REFERENCES users(user_id));
      CREATE TABLE formula_versions (formula_id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, label TEXT NOT NULL, expression TEXT NOT NULL, version INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 0, source_reference TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE payroll_periods (period TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'open', closed_at TEXT);
      CREATE TABLE import_batches (batch_id INTEGER PRIMARY KEY AUTOINCREMENT, source_type TEXT NOT NULL, source_file TEXT, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    `],
    [2, `
      CREATE TABLE worker_types (
        code TEXT PRIMARY KEY,
        label_ar TEXT NOT NULL UNIQUE,
        label_fr TEXT,
        description TEXT,
        active INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO worker_types(code, label_ar, label_fr, sort_order) VALUES
        ('employee', 'موظف', 'Employé', 10),
        ('teacher', 'أستاذ', 'Enseignant', 20),
        ('contractual', 'متعاقد', 'Contractuel', 30);

      CREATE TABLE workers_v2 (
        worker_id INTEGER PRIMARY KEY AUTOINCREMENT,
        staff_no TEXT UNIQUE,
        surname_ar TEXT NOT NULL,
        first_name_ar TEXT NOT NULL,
        surname_lat TEXT,
        first_name_lat TEXT,
        birth_date TEXT,
        social_security_no TEXT,
        worker_type TEXT NOT NULL REFERENCES worker_types(code),
        bank_account TEXT,
        account_type TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        legacy_paie_id TEXT,
        legacy_credit_id TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO workers_v2(worker_id, staff_no, surname_ar, first_name_ar, surname_lat, first_name_lat, birth_date, social_security_no, worker_type, bank_account, account_type, status, legacy_paie_id, legacy_credit_id, created_at, updated_at)
        SELECT worker_id, staff_no, surname_ar, first_name_ar, surname_lat, first_name_lat, birth_date, social_security_no, worker_type, bank_account, account_type, status, legacy_paie_id, legacy_credit_id, created_at, updated_at FROM workers;
      DROP TABLE workers;
      ALTER TABLE workers_v2 RENAME TO workers;
      CREATE INDEX idx_workers_worker_type ON workers(worker_type);
    `],
    [3, `
      CREATE TABLE grade_index (
        grade_code TEXT PRIMARY KEY,
        category_code TEXT NOT NULL REFERENCES worker_types(code),
        rank_label_ar TEXT NOT NULL,
        rank_label_fr TEXT,
        grade_number INTEGER,
        index_value INTEGER,
        effective_from TEXT,
        effective_to TEXT,
        source_reference TEXT,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE worker_assignments (
        assignment_id INTEGER PRIMARY KEY AUTOINCREMENT,
        worker_id INTEGER NOT NULL REFERENCES workers(worker_id),
        grade_code TEXT REFERENCES grade_index(grade_code),
        rank_label_ar TEXT,
        grade_number INTEGER,
        step_number INTEGER,
        index_value INTEGER,
        effective_from TEXT NOT NULL,
        effective_to TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE deductions (
        deduction_id INTEGER PRIMARY KEY AUTOINCREMENT,
        worker_id INTEGER NOT NULL REFERENCES workers(worker_id),
        record_type TEXT NOT NULL CHECK(record_type IN ('loan','other')),
        loan_type TEXT,
        deduction_type TEXT NOT NULL,
        total_centime INTEGER NOT NULL DEFAULT 0 CHECK(total_centime >= 0),
        monthly_centime INTEGER NOT NULL DEFAULT 0 CHECK(monthly_centime >= 0),
        months INTEGER NOT NULL DEFAULT 0 CHECK(months >= 0),
        start_month TEXT NOT NULL,
        opening_paid_centime INTEGER NOT NULL DEFAULT 0 CHECK(opening_paid_centime >= 0),
        opening_months_left INTEGER NOT NULL DEFAULT 0 CHECK(opening_months_left >= 0),
        amount_mode TEXT NOT NULL CHECK(amount_mode IN ('total_based','fixed_monthly')),
        record_status TEXT NOT NULL DEFAULT 'active' CHECK(record_status IN ('active','closed','suspended')),
        source_key TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE deduction_payments (
        payment_id INTEGER PRIMARY KEY AUTOINCREMENT,
        deduction_id INTEGER NOT NULL REFERENCES deductions(deduction_id),
        month TEXT NOT NULL,
        amount_centime INTEGER NOT NULL CHECK(amount_centime >= 0),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(deduction_id, month)
      );
      CREATE TABLE absences (
        absence_id INTEGER PRIMARY KEY AUTOINCREMENT,
        worker_id INTEGER NOT NULL REFERENCES workers(worker_id),
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        days INTEGER NOT NULL CHECK(days > 0),
        reason TEXT,
        deduction_month TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE absence_months (
        absence_month_id INTEGER PRIMARY KEY AUTOINCREMENT,
        absence_id INTEGER NOT NULL REFERENCES absences(absence_id),
        month TEXT NOT NULL,
        days INTEGER NOT NULL CHECK(days > 0 AND days <= 30),
        deduction_amount_centime INTEGER NOT NULL DEFAULT 0 CHECK(deduction_amount_centime >= 0),
        registered INTEGER NOT NULL DEFAULT 0,
        frozen INTEGER NOT NULL DEFAULT 0,
        UNIQUE(absence_id, month)
      );
      CREATE TABLE frozen_months (
        month TEXT PRIMARY KEY,
        frozen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        frozen_by INTEGER REFERENCES users(user_id),
        reason TEXT
      );
      CREATE TABLE employee_frozen_months (
        worker_id INTEGER NOT NULL REFERENCES workers(worker_id),
        month TEXT NOT NULL,
        frozen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        frozen_by INTEGER REFERENCES users(user_id),
        reason TEXT,
        PRIMARY KEY(worker_id, month)
      );
      CREATE INDEX idx_assignments_worker_dates ON worker_assignments(worker_id, effective_from, effective_to);
      CREATE INDEX idx_deductions_worker_status ON deductions(worker_id, record_status);
      CREATE INDEX idx_absences_worker_month ON absences(worker_id, deduction_month);
      CREATE INDEX idx_absence_months_month ON absence_months(month);
    `],
    [4, `
      CREATE TABLE payroll_runs (
        payroll_run_id INTEGER PRIMARY KEY AUTOINCREMENT,
        worker_id INTEGER NOT NULL REFERENCES workers(worker_id),
        period TEXT NOT NULL REFERENCES payroll_periods(period),
        calculation_version TEXT NOT NULL,
        gross_centime INTEGER NOT NULL DEFAULT 0,
        absence_days INTEGER NOT NULL DEFAULT 0,
        absence_deduction_centime INTEGER NOT NULL DEFAULT 0,
        cnas_centime INTEGER NOT NULL DEFAULT 0,
        irg_centime INTEGER NOT NULL DEFAULT 0,
        deductions_centime INTEGER NOT NULL DEFAULT 0,
        family_allowance_centime INTEGER NOT NULL DEFAULT 0,
        net_centime INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','approved','closed')),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(worker_id, period)
      );
      CREATE TABLE payroll_lines (
        line_id INTEGER PRIMARY KEY AUTOINCREMENT,
        payroll_run_id INTEGER NOT NULL REFERENCES payroll_runs(payroll_run_id),
        code TEXT NOT NULL,
        label_ar TEXT NOT NULL,
        amount_centime INTEGER NOT NULL,
        calculation_trace TEXT
      );
      CREATE INDEX idx_payroll_runs_period ON payroll_runs(period);
      CREATE INDEX idx_payroll_lines_run ON payroll_lines(payroll_run_id);
    `]
  ];
  const insert = db.prepare('INSERT INTO schema_migrations(version, applied_at) VALUES (?, CURRENT_TIMESTAMP)');
  for (const [version, sql] of migrations) {
    if (!applied.has(version)) db.transaction(() => { db.exec(sql); insert.run(version); })();
  }
}
