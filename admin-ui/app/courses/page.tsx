'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '../../lib/api';
import DataTable from '../../components/DataTable';
import Modal from '../../components/Modal';
import ConfirmDialog from '../../components/ConfirmDialog';
import Skeleton from '../../components/Skeleton';
import { useToast } from '../../components/Toast';
import ExportButton from '../../components/ExportButton';
import CourseForm, {
  CourseFormValues,
  EMPTY_COURSE_FORM,
  courseToFormValues,
} from '../../components/CourseForm';

export default function CoursesPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [courses, setCourses] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [instructors, setInstructors] = useState<{ id: number; name: string; email: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [addModal, setAddModal] = useState(false);
  const [addForm, setAddForm] = useState<CourseFormValues>({ ...EMPTY_COURSE_FORM });

  const [editModal, setEditModal] = useState(false);
  const [editForm, setEditForm] = useState<CourseFormValues>({ ...EMPTY_COURSE_FORM });
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const [confirmToggle, setConfirmToggle] = useState<any>(null);
  const [confirmDelete, setConfirmDelete] = useState<any>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const c = await api('/api/courses');
      setCourses(c);
    } catch {
      setError('فشل تحميل الكورسات');
      setLoading(false);
      return;
    }
    try {
      const cats = await api('/api/categories');
      setCategories(cats);
    } catch { /* categories optional */ }
    try {
      const insts = await api('/api/groups/instructor-accounts');
      if (Array.isArray(insts)) setInstructors(insts);
    } catch { /* instructors optional */ }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const addCourse = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await api('/api/courses', {
        method: 'POST',
        body: JSON.stringify({
          ...addForm,
          category_id: addForm.category_id ? Number(addForm.category_id) : null,
          materials_url: addForm.materials_url.trim() || null,
        }),
      });
      setAddModal(false);
      setAddForm({ ...EMPTY_COURSE_FORM });
      toast('تم إضافة الكورس', 'success');
      load();
    } catch {
      toast('فشل إضافة الكورس', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openDetail = (course: any) => {
    router.push(`/courses/${course.id}`);
  };

  const startEdit = async (course: any) => {
    setEditingId(course.id);
    setSaving(true);
    try {
      const c = await api(`/api/courses/${course.id}`);
      setEditForm(courseToFormValues(c));
      setEditModal(true);
    } catch {
      toast('فشل تحميل بيانات الكورس', 'error');
    }
    setSaving(false);
  };

  const saveEdit = async () => {
    if (!editingId || saving) return;
    setSaving(true);
    try {
      await api(`/api/courses/${editingId}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...editForm,
          category_id: editForm.category_id ? Number(editForm.category_id) : null,
          materials_url: editForm.materials_url.trim() || null,
        }),
      });
      setEditModal(false);
      setEditingId(null);
      toast('تم حفظ التعديلات', 'success');
      load();
    } catch {
      toast('فشل حفظ التعديلات', 'error');
    }
    setSaving(false);
  };

  const toggleActive = async () => {
    if (!confirmToggle) return;
    try {
      await api(`/api/courses/${confirmToggle.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: Number(confirmToggle.is_active) ? 0 : 1 }),
      });
      toast(Number(confirmToggle.is_active) ? 'تم تعطيل الكورس' : 'تم تفعيل الكورس', 'success');
      setConfirmToggle(null);
      load();
    } catch {
      toast('فشل تحديث حالة الكورس', 'error');
    }
  };

  const deleteCourse = async () => {
    if (!confirmDelete) return;
    try {
      await api(`/api/courses/${confirmDelete.id}`, { method: 'DELETE' });
      toast('تم حذف الكورس نهائياً', 'success');
      setConfirmDelete(null);
      load();
    } catch {
      toast('فشل حذف الكورس', 'error');
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold" style={{ color: 'var(--md-sys-color-on-surface)' }}>الكورسات</h1>
        <div className="p-4" style={{ backgroundColor: 'var(--md-sys-color-surface-container-low)', borderRadius: 'var(--md-sys-shape-corner-medium)' }}>
          <Skeleton rows={6} cols={7} />
        </div>
      </div>
    );
  }
  if (error) {
    return (
      <div
        className="p-6 rounded-[var(--md-sys-shape-corner-medium)] flex flex-col items-center gap-3 text-center"
        style={{ backgroundColor: 'var(--md-sys-color-error-container)', color: 'var(--md-sys-color-on-error-container)' }}
      >
        <span className="material-symbols-outlined text-[28px]" aria-hidden>error</span>
        <p className="text-sm">{error}</p>
        <button onClick={load} className="md3-btn md3-btn--filled text-sm">إعادة المحاولة</button>
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: 'var(--md-sys-color-on-surface)' }}>الكورسات</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>إدارة الكورسات وتفاصيلها</p>
        </div>
        <div className="flex gap-2">
          <ExportButton dataset="courses" title="تصدير الكورسات" variant="soft" />
          <button onClick={() => setAddModal(true)} className="md3-btn md3-btn--filled">
            <span className="material-symbols-outlined text-[18px]" aria-hidden>add</span>
            إضافة كورس
          </button>
        </div>
      </div>

      <section className="p-4" style={{ backgroundColor: 'var(--md-sys-color-surface-container-low)', borderRadius: 'var(--md-sys-shape-corner-medium)' }}>
        <DataTable
          columns={[
            { key: 'id', label: '#', align: 'center', nowrap: true },
            {
              key: 'title_ar',
              label: 'الكورس',
              render: (v: string, row: any) => (
                <div className="min-w-0 max-w-[240px]">
                  <p className="font-medium truncate" title={v}>{v}</p>
                  {row.title_en && (
                    <p className="text-xs truncate" dir="ltr" style={{ color: 'var(--md-sys-color-on-surface-variant)' }} title={row.title_en}>
                      {row.title_en}
                    </p>
                  )}
                </div>
              ),
            },
            { key: 'category_name_ar', label: 'التصنيف', render: (v: string) => v || '—' },
            { key: 'price', label: 'السعر', align: 'center', nowrap: true, render: (v: number) => `${v} ج.م` },
            { key: 'course_mode', label: 'النوع', align: 'center', nowrap: true, render: (v: string) => (
              <span className="inline-flex items-center gap-1.5 text-sm">
                <span className="material-symbols-outlined text-[16px]" aria-hidden>
                  {v === 'offline' ? 'school' : 'laptop_mac'}
                </span>
                {v === 'offline' ? 'حضوري' : 'أونلاين'}
              </span>
            ) },
            { key: 'is_active', label: 'الحالة', align: 'center', nowrap: true, render: (v: any) => (
              <span className="inline-flex items-center gap-1.5 text-sm">
                <span className="material-symbols-outlined text-[16px]" aria-hidden
                  style={{ color: Number(v) ? 'var(--md-sys-color-success)' : 'var(--md-sys-color-error)' }}>
                  {Number(v) ? 'check_circle' : 'cancel'}
                </span>
                {Number(v) ? 'نشط' : 'غير نشط'}
              </span>
            ) },
            { key: 'actions', label: 'الإجراءات', align: 'center', nowrap: true,
              render: (_: any, row: any) => (
                <div className="flex flex-nowrap justify-center gap-1" onClick={e => e.stopPropagation()}>
                  <button onClick={() => router.push(`/courses/${row.id}`)}
                    className="md3-btn md3-btn--text text-xs" style={{ minHeight: 32, padding: '0 8px' }}>عرض</button>
                  <button onClick={() => startEdit(row)}
                    className="md3-btn md3-btn--text text-xs" style={{ minHeight: 32, padding: '0 8px' }}>تعديل</button>
                  <button onClick={() => setConfirmToggle(row)}
                    className="md3-btn md3-btn--text text-xs"
                    style={{ minHeight: 32, padding: '0 8px' }}>
                    {Number(row.is_active) ? 'تعطيل' : 'تفعيل'}
                  </button>
                  <button onClick={() => setConfirmDelete(row)}
                    className="md3-btn md3-btn--text text-xs"
                    style={{ minHeight: 32, padding: '0 8px', color: 'var(--md-sys-color-error)' }}>حذف</button>
                </div>
              )
            },
          ]}
          data={courses}
          onRowClick={openDetail}
        />
      </section>

      <Modal open={addModal} onClose={() => setAddModal(false)} title="إضافة كورس جديد" size="lg">
        <CourseForm
          value={addForm}
          onChange={setAddForm}
          categories={categories}
          instructors={instructors}
          saving={saving}
          submitLabel="إضافة الكورس"
          onSubmit={addCourse}
        />
      </Modal>

      <Modal open={editModal} onClose={() => setEditModal(false)} title={`تعديل: ${editForm.title_ar || ''}`} size="lg">
        <CourseForm
          value={editForm}
          onChange={setEditForm}
          categories={categories}
          instructors={instructors}
          saving={saving}
          submitLabel="حفظ التعديلات"
          onSubmit={saveEdit}
        />
      </Modal>

      <ConfirmDialog
        open={!!confirmToggle}
        title={Number(confirmToggle?.is_active) ? 'تعطيل الكورس' : 'تفعيل الكورس'}
        message={Number(confirmToggle?.is_active) ? `تعطيل "${confirmToggle?.title_ar}"؟ سيختفي من واجهة المستخدمين.` : `تفعيل "${confirmToggle?.title_ar}"؟`}
        confirmLabel={Number(confirmToggle?.is_active) ? 'تعطيل' : 'تفعيل'}
        variant={Number(confirmToggle?.is_active) ? 'warning' : 'info'}
        onConfirm={toggleActive}
        onCancel={() => setConfirmToggle(null)}
      />

      <ConfirmDialog
        open={!!confirmDelete}
        title="حذف الكورس"
        message={`حذف "${confirmDelete?.title_ar}" نهائياً؟ سيتم حذف جميع المجموعات والطلبات والشهادات المرتبطة به.`}
        confirmLabel="حذف"
        variant="danger"
        onConfirm={deleteCourse}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}