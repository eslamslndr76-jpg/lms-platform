import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { sql } from '../db/helpers';
import { generateToken, authMiddleware, getJwtSecret } from '../middleware/auth';
import { sendNotification } from '../services/externalNotificationService';
import { normalizePhone } from '../db/helpers';
import { mergePermissions, parsePermissions, STUDENT } from '../middleware/rbac';
import { parseUniversityCode } from '../utils/universityCode';

const router = Router();

// The institute every student account belongs to. The student no longer types
// it: `is_enrolled` is always 1 and the name is fixed.
const INSTITUTE_NAME = 'المعهد العالي للعلوم الإدارية بالقطامية';

router.post('/check-phone', async (req: Request, res: Response) => {
  try {
    const { phone } = req.body;
    if (!phone) return res.status(400).json({ error: 'رقم الهاتف مطلوب' });
    const cleanedPhone = phone.replace(/\s/g, '');
    if (!/^01[0-9]{9}$/.test(cleanedPhone)) {
      return res.status(400).json({ error: 'رقم الهاتف غير صحيح' });
    }
    const existing = await sql('SELECT id FROM users WHERE phone=?', cleanedPhone);
    res.json({ exists: existing.rows.length > 0 });
  } catch {
    res.status(500).json({ error: 'Failed to check phone' });
  }
});

router.post('/register', async (req: Request, res: Response) => {
  try {
    const { name, password, phone, nationalId, birthDate, gender, governorate, universityCode } = req.body;
    if (!name || !password) {
      return res.status(400).json({ error: 'الاسم وكلمة المرور مطلوبة' });
    }
    if (!phone) {
      return res.status(400).json({ error: 'رقم الهاتف مطلوب' });
    }
    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) {
      return res.status(400).json({ error: 'رقم الهاتف يجب أن يكون 11 رقم ويبدأ بـ 01' });
    }
    if (!nationalId) {
      return res.status(400).json({ error: 'الرقم القومى مطلوب' });
    }
    if (!/^\d{14}$/.test(nationalId.replace(/\s/g, ''))) {
      return res.status(400).json({ error: 'الرقم القومى يجب أن يكون 14 رقماً' });
    }
    // The student code is mandatory and drives both the section and the
    // account email (e.g. 2240481 → ba2240481@hims.edu.eg).
    const codeInfo = parseUniversityCode(universityCode);
    if (!codeInfo.valid) {
      return res.status(400).json({ error: codeInfo.error || 'الكود الجامعي غير صالح' });
    }
    const email = codeInfo.email;
    const existing = await sql('SELECT id FROM users WHERE email=?', email);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'البريد الإلكتروني مسجل بالفعل' });
    }
    const phoneCheck = await sql('SELECT id FROM users WHERE phone=?', normalizedPhone);
    if (phoneCheck.rows.length > 0) {
      return res.status(409).json({ error: 'الرقم مسجل من قبل، جرب تسجيل الدخول' });
    }
    const idCheck = await sql('SELECT id FROM users WHERE national_id=? AND role_id=?', nationalId, STUDENT);
    if (idCheck.rows.length > 0) {
      return res.status(409).json({ error: 'الرقم القومى مستخدم بالفعل' });
    }
    const sectionCheck = await sql('SELECT id FROM users WHERE university_code=?', codeInfo.code);
    if (sectionCheck.rows.length > 0) {
      return res.status(409).json({ error: 'الكود الجامعي مسجل بالفعل' });
    }
    const hashed = await bcrypt.hash(password, 10);
    const result = await sql(
      `INSERT INTO users (name, email, password, phone, role_id, national_id, birth_date, gender, governorate, is_enrolled, university_name, university_code, section, email_notifications, telegram_notifications)
       VALUES (?,?,?,?,3,?,?,?,?,?,?,?,?,1,1)`,
       name, email, hashed, normalizedPhone,
      nationalId || null, birthDate || null, gender || null, governorate || null,
      1, INSTITUTE_NAME, codeInfo.code, codeInfo.section,
    );
    const userId = Number(result.lastInsertRowid);
    const token = generateToken({ userId, roleId: 3, role: 'student' });

    // External notification (email + telegram)
    await sendNotification(userId, 'account_created', { name }).catch(e => console.error('[Notify] account_created failed:', e.message));

    res.status(201).json({ token, user: { id: userId, name, email, role: 'student' } });
  } catch (error) {
    res.status(500).json({ error: 'Registration failed' });
  }
});

router.post('/login', async (req: Request, res: Response) => {
  try {
    const rawIdentifier = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!rawIdentifier || !password) {
      return res.status(400).json({ error: 'أدخل البريد الإلكتروني أو رقم الهاتف وكلمة المرور' });
    }

    // Same identifier may be an email (case/space insensitive) or an Egyptian
    // phone written in any form (+2010…, 1010…, 010…).
    const emailLookup = rawIdentifier.toLowerCase();
    const phoneLookup = normalizePhone(rawIdentifier) || rawIdentifier;
    const result = await sql(
      `SELECT u.id, u.name, u.email, u.phone, u.avatar, u.password, u.role_id, u.is_active,
              r.name as role_name,
              r.permissions as role_permissions, u.permissions as user_permissions
       FROM users u JOIN roles r ON u.role_id = r.id
       WHERE LOWER(u.email)=? OR u.phone=?`,
      emailLookup, phoneLookup,
    );
    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'لا يوجد حساب بهذا البريد الإلكتروني أو رقم الهاتف' });
    }
    const user = result.rows[0];
    if (Number(user.is_active) !== 1) {
      return res.status(403).json({ error: 'هذا الحساب موقوف. تواصل مع الإدارة لتفعيله.' });
    }
    const valid = await bcrypt.compare(password, user.password as string);
    if (!valid) {
      return res.status(401).json({ error: 'كلمة المرور غير صحيحة' });
    }
    await sql('UPDATE users SET last_login=CURRENT_TIMESTAMP WHERE id=?', user.id).catch(() => undefined);
    const token = generateToken({
      userId: user.id as number,
      roleId: user.role_id as number,
      role: user.role_name as string,
    });
    const permissions = mergePermissions(user.role_permissions, user.user_permissions);
    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        avatar: user.avatar,
        role: user.role_name,
        role_id: Number(user.role_id),
        permissions,
      },
    });
  } catch (error: any) {
    console.error('Login error:', error?.message, error?.stack);
    res.status(500).json({ error: error?.message || 'Login failed' });
  }
});

router.get('/me', authMiddleware, async (req: Request, res: Response) => {
  try {
    const result = await sql(
      `SELECT u.id, u.name, u.email, u.phone, u.avatar, u.role_id, r.name as role_name,
              r.permissions as role_permissions, u.permissions as user_permissions, u.last_login,
              u.birth_date, u.gender, u.governorate, u.university_name, u.university_code, u.section
       FROM users u JOIN roles r ON u.role_id = r.id WHERE u.id=?`,
      req.user!.userId,
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'User not found' });
    const row: any = result.rows[0];
    res.json({
      ...row,
      role_id: Number(row.role_id),
      role_permissions: parsePermissions(row.role_permissions),
      user_permissions: parsePermissions(row.user_permissions),
      permissions: mergePermissions(row.role_permissions, row.user_permissions),
    });
  } catch {
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

router.put('/change-password', authMiddleware, async (req: Request, res: Response) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current and new password required' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters' });
    }
    const user = await sql('SELECT password FROM users WHERE id=?', req.user!.userId);
    if (user.rows.length === 0) return res.status(404).json({ error: 'User not found' });
    const valid = await bcrypt.compare(currentPassword, user.rows[0].password as string);
    if (!valid) return res.status(401).json({ error: 'Current password is incorrect' });
    const hashed = await bcrypt.hash(newPassword, 10);
    await sql('UPDATE users SET password=? WHERE id=?', hashed, req.user!.userId);
    res.json({ message: 'Password updated' });
  } catch {
    res.status(500).json({ error: 'Failed to change password' });
  }
});

router.put('/profile', authMiddleware, async (req: Request, res: Response) => {
  try {
    const { name, phone, avatar, birthDate, gender, governorate, universityName, universityCode, nationalId, isEnrolled } = req.body;
    // The national id belongs to students only. Staff accounts (admin /
    // employee / instructor) can never set or link one, at registration or
    // afterwards.
    const isStudent = Number(req.user!.roleId) === STUDENT;
    if (nationalId !== undefined && nationalId !== null && nationalId !== '') {
      if (!isStudent) {
        return res.status(403).json({ error: 'الرقم القومي مخصص لحسابات الطلاب فقط' });
      }
      if (!/^\d{14}$/.test(String(nationalId).replace(/\s/g, ''))) {
        return res.status(400).json({ error: 'الرقم القومى يجب أن يكون 14 رقماً' });
      }
    }

    // A student's code is the source of truth for the section and the
    // institutional email, so changing it re-derives both.
    let derivedEmail: string | null = null;
    let derivedSection: string | null = null;
    let derivedCode: string | null = null;
    if (isStudent && universityCode !== undefined && universityCode !== null && universityCode !== '') {
      const codeInfo = parseUniversityCode(universityCode);
      if (!codeInfo.valid) {
        return res.status(400).json({ error: codeInfo.error || 'الكود الجامعي غير صالح' });
      }
      const dupCode = await sql('SELECT id FROM users WHERE university_code=? AND id<>?', codeInfo.code, req.user!.userId);
      if (dupCode.rows.length > 0) return res.status(409).json({ error: 'الكود الجامعي مسجل بالفعل' });
      const dupEmail = await sql('SELECT id FROM users WHERE email=? AND id<>?', codeInfo.email, req.user!.userId);
      if (dupEmail.rows.length > 0) return res.status(409).json({ error: 'البريد الإلكتروني مسجل بالفعل' });
      derivedEmail = codeInfo.email;
      derivedSection = codeInfo.section;
      derivedCode = codeInfo.code;
    }

    const normalizedPhone = phone !== undefined ? normalizePhone(phone) : null;
    await sql(
      `UPDATE users SET
        name=COALESCE(?,name),
        phone=COALESCE(?,phone),
        avatar=COALESCE(?,avatar),
        birth_date=COALESCE(?,birth_date),
        gender=COALESCE(?,gender),
        governorate=COALESCE(?,governorate),
        university_name=COALESCE(?,university_name),
        university_code=COALESCE(?,university_code),
        email=COALESCE(?,email),
        section=COALESCE(?,section)
       WHERE id=?`,
      name || null, normalizedPhone, avatar || null,
      birthDate || null, gender || null, governorate || null,
      isStudent ? INSTITUTE_NAME : null,
      derivedCode || (isStudent ? (universityCode || null) : null),
      derivedEmail,
      derivedSection,
      req.user!.userId,
    );
    if (isStudent && nationalId !== undefined && nationalId !== null && nationalId !== '') {
      await sql(
        'UPDATE users SET national_id=?, is_enrolled=1 WHERE id=?',
        String(nationalId).replace(/\s/g, ''),
        req.user!.userId,
      );
    }
    const updated = await sql(
      `SELECT id, name, email, phone, avatar, role_id,
              birth_date, gender, governorate, university_name, university_code, national_id, is_enrolled, section
       FROM users WHERE id=?`,
      req.user!.userId,
    );
    res.json(updated.rows[0]);
  } catch {
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// POST /refresh — issue a fresh 7-day token without re-entering the password.
// Accepts a valid token, or one expired by at most 30 days (grace window),
// and always re-checks that the account is still active. The JWT payload shape
// stays { userId, roleId, role }.
router.post('/refresh', async (req: Request, res: Response) => {
  try {
    const header = req.headers.authorization;
    const raw =
      (header && header.startsWith('Bearer ') ? header.slice(7) : '') ||
      (typeof req.body?.token === 'string' ? req.body.token : '');
    if (!raw) return res.status(400).json({ error: 'التوكن مطلوب' });

    let payload: any;
    try {
      payload = jwt.verify(raw, getJwtSecret(), { ignoreExpiration: true });
    } catch {
      return res.status(401).json({ error: 'توكن غير صالح' });
    }

    const graceMs = 30 * 24 * 60 * 60 * 1000;
    if (payload?.exp && Date.now() > payload.exp * 1000 + graceMs) {
      return res.status(401).json({ error: 'انتهت صلاحية الجلسة، سجّل الدخول من جديد' });
    }

    const user = await sql(
      `SELECT u.id, u.role_id, u.is_active, r.name as role_name
       FROM users u JOIN roles r ON u.role_id = r.id WHERE u.id=?`,
      payload.userId,
    );
    if (user.rows.length === 0 || !Number(user.rows[0].is_active)) {
      return res.status(401).json({ error: 'الحساب غير نشط' });
    }

    const row = user.rows[0] as any;
    const token = generateToken({
      userId: Number(row.id),
      roleId: Number(row.role_id),
      role: row.role_name as string,
    });
    res.json({ token, expires_in: 7 * 24 * 60 * 60 });
  } catch {
    res.status(500).json({ error: 'Failed to refresh token' });
  }
});

export default router;
