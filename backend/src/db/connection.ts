import { execute, executeMultiple } from './turso-http';
import { SCHEMA_SQL } from './schema';
import { seed } from './seed';

// Bump this whenever SCHEMA_SQL, migrations, or seed() changes so existing
// production databases run the initialization/migration pass once and skip ~80
// sequential HTTP round-trips on subsequent serverless cold starts.
const SCHEMA_VERSION = '2026-12-05-cert-course-detach-v1';

export async function initializeDatabase() {
  try {
    const ver = await execute("SELECT value FROM system_settings WHERE key='dbSchemaVersion'");
    if (ver.rows[0]?.value === SCHEMA_VERSION) {
      return;
    }
  } catch {
    // Fresh database or system_settings not created yet — run full initialization
  }

  await executeMultiple(SCHEMA_SQL);

  const migrations = [
    "ALTER TABLE users ADD COLUMN avatar TEXT",
    "ALTER TABLE courses ADD COLUMN image_url TEXT",
    "ALTER TABLE courses ADD COLUMN lecture_count INTEGER DEFAULT 0",
    "ALTER TABLE courses ADD COLUMN lecture_duration REAL DEFAULT 0",
    "ALTER TABLE courses ADD COLUMN instructor TEXT DEFAULT ''",
    "ALTER TABLE courses ADD COLUMN course_mode TEXT DEFAULT 'online'",
    "ALTER TABLE courses ADD COLUMN objectives TEXT DEFAULT '[]'",
    "ALTER TABLE courses ADD COLUMN daily_content TEXT DEFAULT '[]'",
    "ALTER TABLE courses ADD COLUMN introduction TEXT DEFAULT ''",
    "ALTER TABLE courses ADD COLUMN target_audience TEXT DEFAULT ''",
    "ALTER TABLE courses ADD COLUMN proposal_id INTEGER",
    "ALTER TABLE courses ADD COLUMN announcement_sent_at DATETIME",
    "ALTER TABLE orders ADD COLUMN payment_method TEXT DEFAULT 'cash'",
    "ALTER TABLE orders ADD COLUMN notes_student TEXT",
    "ALTER TABLE orders ADD COLUMN notes_team TEXT",
    "ALTER TABLE orders ADD COLUMN verified_by INTEGER",
    "ALTER TABLE orders ADD COLUMN verified_at DATETIME",
    "ALTER TABLE groups ADD COLUMN is_complete INTEGER DEFAULT 0",
    "ALTER TABLE groups ADD COLUMN max_students INTEGER",
    "ALTER TABLE groups ADD COLUMN instructor_name TEXT DEFAULT ''",
    "ALTER TABLE groups ADD COLUMN instructor_user_id INTEGER",
    "ALTER TABLE groups ADD COLUMN instructor_eval_opened_at DATETIME",
    "ALTER TABLE groups ADD COLUMN activity_type TEXT DEFAULT ''",
    "ALTER TABLE groups ADD COLUMN report_notes TEXT DEFAULT ''",
    "ALTER TABLE groups ADD COLUMN report_recommendations TEXT DEFAULT ''",
    "ALTER TABLE groups ADD COLUMN location TEXT DEFAULT ''",
    "CREATE TABLE IF NOT EXISTS places (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL, capacity INTEGER NOT NULL DEFAULT 0, is_active INTEGER NOT NULL DEFAULT 1, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)",
    "ALTER TABLE groups ADD COLUMN place_id INTEGER",
    "ALTER TABLE courses ADD COLUMN featured INTEGER DEFAULT 0",
    "ALTER TABLE courses ADD COLUMN enable_direct_purchase INTEGER DEFAULT 1",
    "ALTER TABLE users ADD COLUMN national_id TEXT",
    "ALTER TABLE users ADD COLUMN birth_date TEXT",
    "ALTER TABLE users ADD COLUMN gender TEXT DEFAULT ''",
    "ALTER TABLE users ADD COLUMN governorate TEXT DEFAULT ''",
    "ALTER TABLE users ADD COLUMN is_enrolled INTEGER DEFAULT 0",
    "ALTER TABLE users ADD COLUMN university_name TEXT",
    "ALTER TABLE users ADD COLUMN university_code TEXT",
    // Student section derived from the university code (1 → نظم ومعلومات الأعمال, 2 → إدارة الأعمال)
    "ALTER TABLE users ADD COLUMN section TEXT",
    // The national id belongs to students only. Clear any value mistakenly
    // linked to a staff account (admin / employee / instructor).
    "UPDATE users SET national_id=NULL WHERE national_id IS NOT NULL AND role_id<>3",
    // Backfill the section for existing students from their university code.
    "UPDATE users SET section = CASE SUBSTR(university_code,1,1) WHEN '1' THEN 'نظم ومعلومات الأعمال' WHEN '2' THEN 'إدارة الأعمال' ELSE section END WHERE university_code IS NOT NULL AND LENGTH(university_code)=7 AND SUBSTR(university_code,1,1) IN ('1','2')",
    "ALTER TABLE orders ADD COLUMN sender_phone TEXT",
    "ALTER TABLE orders ADD COLUMN cancel_reason TEXT",
    "ALTER TABLE courses ADD COLUMN auto_assign INTEGER DEFAULT 1",
    "UPDATE courses SET auto_assign=1 WHERE auto_assign IS NULL OR auto_assign=0",
    "ALTER TABLE courses ADD COLUMN prevent_overlap INTEGER DEFAULT 1",
    "ALTER TABLE groups ADD COLUMN status TEXT DEFAULT 'pending'",
    "ALTER TABLE lectures ADD COLUMN zoom_link TEXT DEFAULT ''",
    "ALTER TABLE lectures ADD COLUMN location TEXT DEFAULT ''",
    "ALTER TABLE lectures ADD COLUMN attendance_active INTEGER DEFAULT 0",
    "ALTER TABLE lectures ADD COLUMN attendance_seed TEXT",
    "ALTER TABLE lectures ADD COLUMN attendance_started_at DATETIME",
    "ALTER TABLE lectures ADD COLUMN attendance_expires_at DATETIME",
    "CREATE TABLE IF NOT EXISTS lecture_attendance (id INTEGER PRIMARY KEY AUTOINCREMENT, lecture_id INTEGER NOT NULL, user_id INTEGER NOT NULL, attended INTEGER NOT NULL DEFAULT 0, attended_at DATETIME, FOREIGN KEY (lecture_id) REFERENCES lectures(id) ON DELETE CASCADE, FOREIGN KEY (user_id) REFERENCES users(id), UNIQUE(lecture_id, user_id))",
    "CREATE TABLE IF NOT EXISTS group_student_history (id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL, user_id INTEGER NOT NULL, action TEXT NOT NULL, moved_by INTEGER, notes TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE)",
    "ALTER TABLE lecture_attendance ADD COLUMN verification_method TEXT DEFAULT 'qr'",
    "ALTER TABLE lecture_attendance ADD COLUMN code_used TEXT",
    "ALTER TABLE lecture_attendance ADD COLUMN ip_address TEXT",
    "CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, title TEXT NOT NULL, message TEXT, type TEXT NOT NULL DEFAULT 'info', link TEXT, is_read INTEGER NOT NULL DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)",
    "ALTER TABLE courses ADD COLUMN enable_mobile_sticky_cta INTEGER DEFAULT 1",
    "ALTER TABLE users ADD COLUMN phone_verified INTEGER DEFAULT 0",
    "ALTER TABLE users ADD COLUMN otp TEXT",
    "ALTER TABLE users ADD COLUMN otp_expires DATETIME",
    // Legacy whatsapp_logs table (kept for data migration)
    "CREATE TABLE IF NOT EXISTS whatsapp_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, phone TEXT NOT NULL, type TEXT NOT NULL, message TEXT, status TEXT NOT NULL DEFAULT 'sent', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)",
    // OTP codes table
    "CREATE TABLE IF NOT EXISTS otp_codes (id INTEGER PRIMARY KEY AUTOINCREMENT, identifier TEXT NOT NULL, code TEXT NOT NULL, purpose TEXT, expires_at DATETIME NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)",
    // Telegram + Email notification columns
    // Per-user permission overrides (NULL = inherit the role) + login audit
    "ALTER TABLE users ADD COLUMN permissions TEXT",
    "ALTER TABLE users ADD COLUMN last_login DATETIME",
    "ALTER TABLE users ADD COLUMN telegram_chat_id TEXT",
    "ALTER TABLE users ADD COLUMN email_notifications INTEGER DEFAULT 1",
    "ALTER TABLE users ADD COLUMN telegram_notifications INTEGER DEFAULT 1",
    // Notification logs (replaces whatsapp_logs)
    "CREATE TABLE IF NOT EXISTS notification_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, channel TEXT NOT NULL, type TEXT NOT NULL, message TEXT, status TEXT NOT NULL DEFAULT 'sent', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)",
    // Certificate status (active/revoked)
    "ALTER TABLE certificates ADD COLUMN status TEXT DEFAULT 'active'",
    "ALTER TABLE certificates ADD COLUMN revoked_at DATETIME",
    "ALTER TABLE certificates ADD COLUMN revoke_reason TEXT",
    // Fix phones missing leading 0: 10 digits starting with 1 → prepend 0
    "UPDATE users SET phone = '0' || phone WHERE phone NOT LIKE '0%' AND phone NOT LIKE '20%' AND LENGTH(REPLACE(REPLACE(REPLACE(phone, ' ', ''), '-', ''), '(', '')) = 10 AND REPLACE(REPLACE(REPLACE(phone, ' ', ''), '-', ''), '(', '') LIKE '1%'",
    // Fix phones with +20 prefix: +201XXXXXXXXX → 01XXXXXXXXX
    "UPDATE users SET phone = '0' || SUBSTR(phone, 4) WHERE phone LIKE '+201%'",
    // Fix phones with 20 prefix (no +): 201XXXXXXXXX → 01XXXXXXXXX
    "UPDATE users SET phone = '0' || SUBSTR(phone, 3) WHERE phone LIKE '201%' AND phone NOT LIKE '0%'",
    // Ensure all users have notification preferences enabled by default
    "UPDATE users SET email_notifications = 1 WHERE email_notifications IS NULL OR email_notifications = 0",
    "UPDATE users SET telegram_notifications = 1 WHERE telegram_notifications IS NULL OR telegram_notifications = 0",
    // Fast lookup for the in-app notification bell (user feed ordered by date)
    "CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at DESC)",
    // In-app notifications are retained for 30 days only
    "DELETE FROM notifications WHERE created_at < datetime('now','-30 days')",
    // Official manual group completion (edit-plan.md §4.2). Completion is no
    // longer derived from the lectures; it is an explicit admin action.
    "ALTER TABLE groups ADD COLUMN completed_at DATETIME",
    "ALTER TABLE groups ADD COLUMN completed_by INTEGER",
    "CREATE INDEX IF NOT EXISTS idx_groups_status ON groups(status)",
    // Backfill groups that were auto-completed before this change so their
    // completion timestamp reflects the last completed lecture.
    "UPDATE groups SET completed_at = COALESCE((SELECT MAX(l.completed_at) FROM lectures l WHERE l.group_id = groups.id), CURRENT_TIMESTAMP) WHERE is_complete = 1 AND completed_at IS NULL",
    // Post-course student survey (edit-plan.md §4.4)
    "ALTER TABLE groups ADD COLUMN survey_closes_at DATETIME",
    "ALTER TABLE groups ADD COLUMN survey_reminder1_at DATETIME",
    "ALTER TABLE groups ADD COLUMN survey_reminder2_at DATETIME",
    "CREATE TABLE IF NOT EXISTS group_surveys (id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL, user_id INTEGER NOT NULL, is_anonymous INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'draft', answers TEXT NOT NULL DEFAULT '{}', current_step INTEGER NOT NULL DEFAULT 0, started_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP, submitted_at DATETIME, UNIQUE(group_id, user_id), FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE, FOREIGN KEY (user_id) REFERENCES users(id))",
    "CREATE INDEX IF NOT EXISTS idx_group_surveys_group ON group_surveys(group_id)",
    "CREATE INDEX IF NOT EXISTS idx_group_surveys_user ON group_surveys(user_id)",
    // Give groups completed before the survey existed a 30-day window.
    "UPDATE groups SET survey_closes_at = datetime(COALESCE(completed_at, CURRENT_TIMESTAMP), '+30 days') WHERE status = 'completed' AND survey_closes_at IS NULL",
    // FCM push notification token for Flutter mobile app
    "ALTER TABLE users ADD COLUMN fcm_token TEXT",
    // Course material link supplied by the instructor (Drive/PDF > 20MB).
    "ALTER TABLE course_proposals ADD COLUMN materials_url TEXT",
    // Payment methods are managed from the admin dashboard (phase 1).
    "CREATE TABLE IF NOT EXISTS payment_methods (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT UNIQUE NOT NULL, label TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'digital', account_number TEXT DEFAULT '', account_name TEXT DEFAULT '', instructions TEXT DEFAULT '', is_active INTEGER NOT NULL DEFAULT 1, sort_order INTEGER NOT NULL DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)",
    // Multi-item orders (phase 2). `order_items` is the source of truth; the
    // legacy `orders.course_id` is still written for the installed app.
    "CREATE TABLE IF NOT EXISTS order_items (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL, course_id INTEGER NOT NULL, price REAL NOT NULL DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)",
    "CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id)",
    "CREATE INDEX IF NOT EXISTS idx_order_items_course ON order_items(course_id)",
    // Convert every legacy order (one course) into a one-item order. Idempotent:
    // orders that already have items are skipped.
    "INSERT INTO order_items (order_id, course_id, price, created_at) SELECT o.id, o.course_id, o.amount, o.created_at FROM orders o WHERE o.course_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id)",
    // Move legacy inline receipts into the `receipts` table (one row per order).
    "INSERT INTO receipts (order_id, file_url, payment_method, verified_by, verified_at, created_at) SELECT o.id, o.receipt_url, COALESCE(o.payment_method,'cash'), o.verified_by, o.verified_at, o.created_at FROM orders o WHERE o.receipt_url IS NOT NULL AND TRIM(o.receipt_url) <> '' AND NOT EXISTS (SELECT 1 FROM receipts r WHERE r.order_id = o.id)",
    // Performance indexes for hot queries
    "CREATE INDEX IF NOT EXISTS idx_courses_active_created ON courses(is_active, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_orders_user_status ON orders(user_id, status)",
    "CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders(status, created_at)",
    "CREATE INDEX IF NOT EXISTS idx_groups_course_status ON groups(course_id, status)",
    "CREATE INDEX IF NOT EXISTS idx_group_students_group ON group_students(group_id)",
    "CREATE INDEX IF NOT EXISTS idx_group_students_user ON group_students(user_id)",
    "CREATE INDEX IF NOT EXISTS idx_lectures_group ON lectures(group_id)",
    "CREATE INDEX IF NOT EXISTS idx_lecture_attendance_user ON lecture_attendance(user_id)",
    "CREATE INDEX IF NOT EXISTS idx_receipts_order ON receipts(order_id)",
    "CREATE INDEX IF NOT EXISTS idx_cart_items_user ON cart_items(user_id)",
    "CREATE INDEX IF NOT EXISTS idx_certificates_user ON certificates(user_id)",
  ];
  for (const m of migrations) {
    try { await execute(m); } catch { /* column may already exist */ }
  }

  await detachCertificatesFromCourses();

  await seed();
  await execute(
    `INSERT INTO system_settings (key, value) VALUES ('dbSchemaVersion', '${SCHEMA_VERSION}') ON CONFLICT(key) DO UPDATE SET value='${SCHEMA_VERSION}', updated_at=CURRENT_TIMESTAMP`,
  );
  console.log('Database initialized');
}

/**
 * Certificates must survive a course deletion. SQLite cannot drop a foreign key
 * in place and the FK is enforced on Turso, so the table is rebuilt once with
 * the `courses` FK removed and course snapshot columns added. The snapshot is
 * backfilled from the course row for certificates issued before this change, so
 * old certificates keep rendering after their course is gone.
 *
 * Safe on every crash point: the original table is only dropped once the copy
 * exists and holds at least as many rows, and a rerun resumes correctly whether
 * it died before the drop, between the drop and the rename, or after the rename.
 */
async function detachCertificatesFromCourses() {
  const hasSnapshotColumns = async (): Promise<boolean> => {
    try {
      await execute('SELECT course_title_ar FROM certificates LIMIT 1');
      return true;
    } catch {
      return false;
    }
  };
  const tableExists = async (name: string): Promise<boolean> => {
    try {
      await execute(`SELECT 1 FROM ${name} LIMIT 1`);
      return true;
    } catch {
      return false;
    }
  };
  const countRows = async (table: string): Promise<number> => {
    const r = await execute(`SELECT COUNT(*) as n FROM ${table}`);
    return Number((r.rows[0] as any)?.n || 0);
  };

  if (await hasSnapshotColumns()) return; // already migrated

  try {
    const originalExists = await tableExists('certificates');
    const copyExists = await tableExists('certificates_new');

    // Crashed after the drop but before the rename: finish by renaming the copy.
    if (!originalExists && copyExists) {
      await execute('ALTER TABLE certificates_new RENAME TO certificates');
      await execute('CREATE INDEX IF NOT EXISTS idx_certificates_user ON certificates(user_id)');
      console.log('[DB] Certificates rebuild completed (resumed after interrupted swap)');
      return;
    }

    if (!originalExists) return; // no table at all — SCHEMA_SQL handles a fresh DB

    // Discard any leftover copy from a crashed run — it may be partial, and the
    // original is still intact, so rebuild from it.
    if (copyExists) {
      await execute('DROP TABLE certificates_new');
    }

    await execute(
      `CREATE TABLE certificates_new (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         user_id INTEGER NOT NULL,
         course_id INTEGER NOT NULL,
         serial_id TEXT UNIQUE NOT NULL,
         status TEXT NOT NULL DEFAULT 'active',
         revoked_at DATETIME,
         revoke_reason TEXT,
         issued_at DATETIME DEFAULT CURRENT_TIMESTAMP,
         course_title_ar TEXT DEFAULT '',
         course_title_en TEXT DEFAULT '',
         course_lecture_count INTEGER DEFAULT 0,
         course_lecture_duration REAL DEFAULT 0,
         FOREIGN KEY (user_id) REFERENCES users(id)
       )`,
    );
    await execute(
      `INSERT INTO certificates_new
         (id, user_id, course_id, serial_id, status, revoked_at, revoke_reason, issued_at,
          course_title_ar, course_title_en, course_lecture_count, course_lecture_duration)
       SELECT c.id, c.user_id, c.course_id, c.serial_id, COALESCE(c.status,'active'), c.revoked_at,
              c.revoke_reason, c.issued_at, COALESCE(crs.title_ar,''), COALESCE(crs.title_en,''),
              COALESCE(crs.lecture_count,0), COALESCE(crs.lecture_duration,0)
       FROM certificates c LEFT JOIN courses crs ON crs.id=c.course_id`,
    );

    // Only swap once the copy is confirmed complete — never lose a certificate.
    const [oldCount, newCount] = [await countRows('certificates'), await countRows('certificates_new')];
    if (newCount < oldCount) {
      await execute('DROP TABLE certificates_new').catch(() => {});
      throw new Error(`copy incomplete (${newCount} of ${oldCount}) — aborted, original kept`);
    }

    await execute('DROP TABLE certificates');
    await execute('ALTER TABLE certificates_new RENAME TO certificates');
    await execute('CREATE INDEX IF NOT EXISTS idx_certificates_user ON certificates(user_id)');
    console.log(`[DB] Certificates detached from courses (${newCount} rows, course snapshot backfilled)`);
  } catch (err: any) {
    console.error('[DB] Certificate table rebuild failed; will retry on next boot:', err?.message || err);
  }
}

export { execute, executeMultiple };
