import crypto from 'crypto';
import { sql } from '../db/helpers';
import { execute } from '../db/turso-http';
import { sendNotification } from './externalNotificationService';

/**
 * Single issuance path for every certificate the system produces: manual from
 * the admin panel, auto on group completion, the AI tool, and auto after a
 * survey submission. One lazy status-column migration, one duplicate rule, one
 * serial format and one notification everywhere. Nothing here links a
 * certificate to a survey response, so anonymous surveys stay anonymous.
 */

export interface IssuedCertificate {
  id: number;
  serial_id: string;
}

export interface IssueCertificateResult {
  issued: boolean;
  /** Present only when issued === true. */
  certificate?: IssuedCertificate;
  /** Why nothing was issued: 'duplicate' or a failure message. */
  reason?: string;
}

// Lazy migration: ensure certificate status columns exist before any write.
let certColumnsEnsured = false;
export async function ensureCertColumns() {
  if (certColumnsEnsured) return;
  const cols = [
    "ALTER TABLE certificates ADD COLUMN status TEXT DEFAULT 'active'",
    'ALTER TABLE certificates ADD COLUMN revoked_at DATETIME',
    'ALTER TABLE certificates ADD COLUMN revoke_reason TEXT',
    // Course snapshot: the certificate keeps its own copy of the course data so
    // it stays renderable after the course row is deleted. The `courses` FK is
    // dropped by the boot migration; these columns are also added lazily here in
    // case a database has not run that migration yet.
    "ALTER TABLE certificates ADD COLUMN course_title_ar TEXT DEFAULT ''",
    "ALTER TABLE certificates ADD COLUMN course_title_en TEXT DEFAULT ''",
    'ALTER TABLE certificates ADD COLUMN course_lecture_count INTEGER DEFAULT 0',
    'ALTER TABLE certificates ADD COLUMN course_lecture_duration REAL DEFAULT 0',
  ];
  for (const stmt of cols) {
    try { await execute(stmt); } catch { /* column may already exist */ }
  }
  certColumnsEnsured = true;
}

export async function certHasStatusColumn(): Promise<boolean> {
  try {
    const r = await sql('SELECT status FROM certificates LIMIT 1');
    return !!r;
  } catch {
    return false;
  }
}

/**
 * Issue a certificate for (student, course) unless one is already active.
 * Never throws: failures are logged with the student/course and returned as
 * issued=false, so callers (survey submission, group completion) can never be
 * broken by issuance problems.
 */
export async function issueCertificate(
  userId: number,
  courseId: number,
  options: { notify?: boolean } = {},
): Promise<IssueCertificateResult> {
  const { notify = true } = options;
  try {
    await ensureCertColumns();
    const hasCol = await certHasStatusColumn();

    let existing;
    if (hasCol) {
      existing = await sql(
        "SELECT id FROM certificates WHERE user_id=? AND course_id=? AND status='active'",
        userId, courseId,
      );
    } else {
      existing = await sql('SELECT id FROM certificates WHERE user_id=? AND course_id=?', userId, courseId);
    }
    if (existing.rows.length > 0) {
      return { issued: false, reason: 'duplicate' };
    }

    // Snapshot the course data now: the certificate must keep rendering after
    // the course is deleted, so it never depends on the `courses` row again.
    const courseData = await sql(
      'SELECT title_ar, title_en, lecture_count, lecture_duration FROM courses WHERE id=?',
      courseId,
    );
    const course = (courseData.rows[0] as any) || {};
    const courseTitle = course.title_ar || '';

    const serialId = crypto.randomBytes(8).toString('hex').toUpperCase();
    const result = await sql(
      `INSERT INTO certificates
         (user_id, course_id, serial_id, status, course_title_ar, course_title_en,
          course_lecture_count, course_lecture_duration)
       VALUES (?,?,?,?,?,?,?,?)`,
      userId, courseId, serialId, 'active',
      course.title_ar || '', course.title_en || '',
      Number(course.lecture_count) || 0, Number(course.lecture_duration) || 0,
    );
    const certificate: IssuedCertificate = { id: Number(result.lastInsertRowid), serial_id: serialId };

    if (notify) {
      await sendNotification(userId, 'certificate_issued', { courseTitle, serialId })
        .catch((e: any) => console.error('[Notify] certificate_issued failed:', e?.message || e));
    }

    console.log(`[Certificate] Issued ${serialId} for student ${userId} in course ${courseId}`);
    return { issued: true, certificate };
  } catch (err: any) {
    console.error(`[Certificate] Issue failed (user=${userId}, course=${courseId}):`, err?.message || err);
    return { issued: false, reason: err?.message || 'issue failed' };
  }
}

/**
 * How many of the student's completed groups in this course still have no
 * submitted survey. Certificates are gated on filling the survey, and the gate
 * covers *every* completed group the student belongs to in that course — one
 * answered group does not unlock the certificate while another is unanswered.
 */
export async function countPendingCourseSurveys(
  userId: number,
  courseId: number,
): Promise<number> {
  const result = await sql(
    `SELECT COUNT(*) as pending
     FROM group_students gs
     JOIN groups g ON gs.group_id = g.id
     LEFT JOIN group_surveys s
       ON s.group_id = g.id AND s.user_id = gs.user_id AND s.status = 'submitted'
     WHERE gs.user_id = ? AND g.course_id = ? AND g.status = 'completed' AND s.id IS NULL`,
    userId, courseId,
  );
  return Number((result.rows[0] as any)?.pending || 0);
}

/**
 * Auto-issuance after a survey submission: only when the student has a paid
 * order for the course AND has no completed group in that course left without
 * a submitted survey — no attendance minimum. The manual admin/AI issuance
 * stays available to staff and is not gated on surveys. Returns the issued
 * certificate, or null when nothing was issued (gate/duplicate/failure, all
 * logged).
 */
export async function issueCertificateIfPaid(
  userId: number,
  courseId: number,
): Promise<IssuedCertificate | null> {
  try {
    const paidOrder = await sql(
      `SELECT o.id FROM orders o
       JOIN order_items oi ON oi.order_id = o.id AND oi.course_id = ?
       WHERE o.user_id = ? AND o.status = 'paid'
       LIMIT 1`,
      courseId, userId,
    );
    if (paidOrder.rows.length === 0) {
      console.log(`[Certificate] Auto-issue skipped for student ${userId} in course ${courseId}: no paid order`);
      return null;
    }

    const pendingSurveys = await countPendingCourseSurveys(userId, courseId);
    if (pendingSurveys > 0) {
      console.log(`[Certificate] Auto-issue skipped for student ${userId} in course ${courseId}: ${pendingSurveys} survey(s) not submitted`);
      return null;
    }

    const result = await issueCertificate(userId, courseId);
    return result.issued ? result.certificate! : null;
  } catch (err: any) {
    console.error(`[Certificate] Auto-issue failed (user=${userId}, course=${courseId}):`, err?.message || err);
    return null;
  }
}
