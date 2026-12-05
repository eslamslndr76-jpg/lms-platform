import { Router, Request, Response } from 'express';
import { sql } from '../db/helpers';
import { authMiddleware, optionalAuth } from '../middleware/auth';
import { requireRole, requirePermission, ADMIN, EMPLOYEE } from '../middleware/rbac';
import * as announcementService from '../services/announcementService';
import { getRunningInstructorsByCourseIds } from '../services/groupService';

const router = Router();

router.get('/', optionalAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const isAdmin = user && (user.roleId === 1 || user.roleId === '1');
    const conditions: string[] = [];
    const params: any[] = [];
    if (!isAdmin) conditions.push('c.is_active=1');
    if (req.query.featured === '1') conditions.push('c.featured=1');
    if (req.query.category) { conditions.push('c.category_id=?'); params.push(req.query.category); }
    if (req.query.search) { conditions.push('(c.title_ar LIKE ? OR c.title_en LIKE ?)'); params.push(`%${req.query.search}%`, `%${req.query.search}%`); }
    const where = conditions.length > 0 ? ' WHERE ' + conditions.join(' AND ') : '';
    const result = await sql(
      `SELECT c.*, cat.name_ar as category_name_ar, cat.name_en as category_name_en
       FROM courses c LEFT JOIN categories cat ON c.category_id = cat.id${where} ORDER BY c.created_at DESC`,
      ...params,
    );
    let rows: any[] = result.rows.map((r: any) => ({ ...r, is_active: Number(r.is_active), featured: Number(r.featured || 0), enable_direct_purchase: Number(r.enable_direct_purchase ?? 1), enable_mobile_sticky_cta: Number(r.enable_mobile_sticky_cta ?? 1), auto_assign: Number(r.auto_assign ?? 1), prevent_overlap: Number(r.prevent_overlap ?? 1) }));

    // Group fill info for all courses (student listing)
    if (!isAdmin && rows.length > 0) {
      const ids = rows.map((r: any) => r.id);
      const fillResult = await sql(
      `SELECT g.course_id, g.max_students as group_max, COUNT(gs.id) as group_current
       FROM groups g LEFT JOIN group_students gs ON gs.group_id=g.id
       WHERE g.status IN ('active','pending') AND g.course_id IN (${ids.map(() => '?').join(',')})
       GROUP BY g.course_id, g.id`,
        ...ids,
      );
      const fillMap: Record<number, { group_max: number; group_current: number }> = {};
      for (const f of fillResult.rows) {
        const cid = Number((f as any).course_id);
        if (!fillMap[cid]) fillMap[cid] = { group_max: Number((f as any).group_max), group_current: Number((f as any).group_current) };
      }
      rows = rows.map((r: any) => ({ ...r, ...fillMap[r.id] }));
    }

    // Expose the active/pending group's instructor as `course.instructor` across all clients.
    const instructorMap = await getRunningInstructorsByCourseIds(rows.map((r: any) => Number(r.id)));
    rows = rows.map((r: any) => ({ ...r, instructor: instructorMap.get(Number(r.id)) || '' }));

    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to fetch courses' });
  }
});

router.get('/:id', optionalAuth, async (req: Request, res: Response) => {
  try {
    const result = await sql(
      `SELECT c.*, cat.name_ar as category_name_ar, cat.name_en as category_name_en
       FROM courses c LEFT JOIN categories cat ON c.category_id = cat.id
       WHERE c.id=?`,
      req.params.id,
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Course not found' });
    // Convert every boolean flag like the list endpoint above — libSQL may
    // return them as strings and clients compare with strict equality.
    const course = {
      ...result.rows[0],
      is_active: Number(result.rows[0].is_active),
      featured: Number(result.rows[0].featured || 0),
      enable_direct_purchase: Number(result.rows[0].enable_direct_purchase ?? 1),
      enable_mobile_sticky_cta: Number(result.rows[0].enable_mobile_sticky_cta ?? 1),
      auto_assign: Number(result.rows[0].auto_assign ?? 1),
      prevent_overlap: Number(result.rows[0].prevent_overlap ?? 1),
    };

    // Active group fill info for student UI
    const groupFill = await sql(
      `SELECT g.max_students as group_max, COUNT(gs.id) as group_current
       FROM groups g LEFT JOIN group_students gs ON gs.group_id=g.id
       WHERE g.course_id=? AND g.status IN ('active','pending')
       GROUP BY g.id LIMIT 1`,
      req.params.id,
    );
    if (groupFill.rows.length > 0) {
      (course as any).group_max = Number(groupFill.rows[0].group_max);
      (course as any).group_current = Number(groupFill.rows[0].group_current);
    }

    const instructorMap = await getRunningInstructorsByCourseIds([Number(req.params.id)]);
    (course as any).instructor = instructorMap.get(Number(req.params.id)) || '';

    res.json(course);
  } catch {
    res.status(500).json({ error: 'Failed to fetch course' });
  }
});

// ──────────────────────────────────────────────
// New-course announcements (edit-plan.md §7)
// ──────────────────────────────────────────────

// GET /api/courses/:id/announcement — preview text + whether it was sent before
router.get('/:id/announcement', authMiddleware, requireRole(ADMIN, EMPLOYEE), requirePermission('courses', 'read'), async (req: Request, res: Response) => {
  try {
    res.json(await announcementService.getAnnouncementPreview(Number(req.params.id)));
  } catch (err: any) {
    res.status(err?.status || 500).json({ error: err?.message || 'Failed to build announcement' });
  }
});

// POST /api/courses/:id/announce — manual send (staff-reviewed text)
router.post('/:id/announce', authMiddleware, requireRole(ADMIN, EMPLOYEE), requirePermission('courses', 'write'), async (req: Request, res: Response) => {
  try {
    const result = await announcementService.sendCourseAnnouncement(Number(req.params.id), {
      title: req.body?.title,
      body: req.body?.body,
      force: Boolean(req.body?.force),
    });
    res.json({ message: 'Announcement sent', ...result });
  } catch (err: any) {
    res.status(err?.status || 500).json({ error: err?.message || 'Failed to send announcement' });
  }
});

router.post('/', authMiddleware, requireRole(ADMIN, EMPLOYEE), requirePermission('courses', 'write'), async (req: Request, res: Response) => {
  try {
    const {
      title_ar, title_en, description, price, category_id, image_url,
      max_students, lecture_count, lecture_duration, instructor, materials_url,
      course_mode, featured, enable_direct_purchase, auto_assign,
      enable_mobile_sticky_cta, prevent_overlap, introduction, target_audience,
    } = req.body;
    if (!title_ar || !title_en) return res.status(400).json({ error: 'Arabic and English titles required' });
    const result = await sql(
      `INSERT INTO courses (title_ar, title_en, description, price, category_id, image_url, max_students, lecture_count, lecture_duration, instructor, materials_url, course_mode, featured, enable_direct_purchase, auto_assign, enable_mobile_sticky_cta, prevent_overlap, introduction, target_audience)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      title_ar, title_en, description || '', price || 0, category_id || null, image_url || null,
      max_students || 30, lecture_count || 0, lecture_duration || 0, instructor || '',
      materials_url || null, course_mode || 'online', featured ? 1 : 0,
      enable_direct_purchase !== undefined ? (enable_direct_purchase ? 1 : 0) : 1,
      auto_assign !== undefined ? (auto_assign ? 1 : 0) : 1,
      enable_mobile_sticky_cta !== undefined ? (enable_mobile_sticky_cta ? 1 : 0) : 1,
      prevent_overlap !== undefined ? (prevent_overlap ? 1 : 0) : 1,
      introduction || '',
      target_audience || '',
    );
    const courseId = Number(result.lastInsertRowid);
    // A course created as published (is_active defaults to 1) triggers the
    // automatic announcement when the option is enabled.
    if (req.body?.is_active !== 0) {
      void announcementService.maybeAutoAnnounceCourse(courseId);
    }
    res.status(201).json({ id: courseId });
  } catch {
    res.status(500).json({ error: 'Failed to create course' });
  }
});

router.put('/:id', authMiddleware, requireRole(ADMIN, EMPLOYEE), requirePermission('courses', 'write'), async (req: Request, res: Response) => {
  try {
    const allowed = [
      'title_ar', 'title_en', 'description', 'price', 'category_id', 'image_url',
      'max_students', 'lecture_count', 'lecture_duration', 'instructor', 'materials_url',
      'course_mode', 'is_active', 'featured', 'enable_direct_purchase',
      'enable_mobile_sticky_cta', 'auto_assign', 'prevent_overlap',
      'introduction', 'target_audience',
    ];
    const sets: string[] = [];
    const params: any[] = [];
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        sets.push(`${key}=?`);
        params.push(req.body[key]);
      }
    }
    if (sets.length === 0) return res.status(400).json({ error: 'No fields to update' });
    const before = await sql('SELECT is_active FROM courses WHERE id=?', req.params.id);
    const wasActive = Number((before.rows[0] as any)?.is_active || 0);
    params.push(req.params.id);
    await sql(`UPDATE courses SET ${sets.join(', ')} WHERE id=?`, ...params);
    if (req.body?.is_active !== undefined && !wasActive && Number(req.body.is_active) === 1) {
      void announcementService.maybeAutoAnnounceCourse(Number(req.params.id));
    }
    res.json({ message: 'Course updated' });
  } catch {
    res.status(500).json({ error: 'Failed to update course' });
  }
});

router.delete('/:id', authMiddleware, requireRole(ADMIN), async (req: Request, res: Response) => {
  try {
    const id = req.params.id;

    // A course inside a paid or under-review order must never be deleted.
    const blocking = await sql(
      `SELECT COUNT(*) as cnt FROM order_items oi
       JOIN orders o ON oi.order_id=o.id
       WHERE oi.course_id=? AND o.status IN ('paid','review')`,
      id,
    );
    if (Number((blocking.rows[0] as any)?.cnt || 0) > 0) {
      return res.status(409).json({ error: 'لا يمكن حذف الكورس لارتباطه بطلبات مدفوعة أو قيد المراجعة. أوقفه بدلاً من حذفه.' });
    }

    await sql('DELETE FROM cart_items WHERE course_id=?', id);
    await sql('DELETE FROM group_students WHERE group_id IN (SELECT id FROM groups WHERE course_id=?)', id);
    await sql('DELETE FROM lectures WHERE group_id IN (SELECT id FROM groups WHERE course_id=?)', id);
    await sql('DELETE FROM groups WHERE course_id=?', id);
    // Certificates are intentionally NOT deleted: each one snapshots its course
    // data at issue time and stays valid for the student for life. The
    // `certificates` table keeps course_id as a plain number (no FK), so removing
    // the course row never touches them.

    // Drop the course from pending/cancelled orders, then remove orders that
    // ended up with no items at all (and their receipts).
    await sql(
      `DELETE FROM order_items WHERE course_id=? AND order_id IN (SELECT id FROM orders WHERE status IN ('pending','cancelled'))`,
      id,
    );
    await sql(
      `DELETE FROM receipts WHERE order_id IN (SELECT o.id FROM orders o WHERE NOT EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id=o.id))`,
    );
    await sql(
      `DELETE FROM orders WHERE NOT EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id=orders.id)`,
    );

    await sql('DELETE FROM courses WHERE id=?', id);
    res.json({ message: 'Course deleted permanently' });
  } catch (err: any) {
    console.error('Course delete error:', err?.message || err);
    res.status(500).json({ error: 'Failed to delete course' });
  }
});

export default router;
