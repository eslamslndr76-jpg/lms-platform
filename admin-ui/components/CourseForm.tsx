'use client';

import { useRef, useState } from 'react';
import { compressAndEncode } from '../lib/imageUtils';

export interface CourseFormValues {
  title_ar: string;
  title_en: string;
  description: string;
  price: number;
  category_id: string;
  image_url: string;
  max_students: number;
  lecture_count: number;
  lecture_duration: number;
  instructor: string;
  materials_url: string;
  course_mode: string;
  featured: boolean;
  enable_direct_purchase: boolean;
  enable_mobile_sticky_cta: boolean;
  auto_assign: boolean;
  prevent_overlap: boolean;
  introduction: string;
  target_audience: string;
}

export const EMPTY_COURSE_FORM: CourseFormValues = {
  title_ar: '',
  title_en: '',
  description: '',
  price: 0,
  category_id: '',
  image_url: '',
  max_students: 30,
  lecture_count: 0,
  lecture_duration: 0,
  instructor: '',
  materials_url: '',
  course_mode: 'online',
  featured: false,
  enable_direct_purchase: true,
  enable_mobile_sticky_cta: true,
  auto_assign: true,
  prevent_overlap: true,
  introduction: '',
  target_audience: '',
};

/** Maps a course API object to editable form state with normalized booleans. */
export function courseToFormValues(c: any): CourseFormValues {
  return {
    title_ar: c?.title_ar || '',
    title_en: c?.title_en || '',
    description: c?.description || '',
    price: Number(c?.price || 0),
    category_id: c?.category_id != null ? String(c.category_id) : '',
    image_url: c?.image_url || '',
    max_students: Number(c?.max_students || 30),
    lecture_count: Number(c?.lecture_count || 0),
    lecture_duration: Number(c?.lecture_duration || 0),
    instructor: c?.instructor || '',
    materials_url: c?.materials_url || '',
    course_mode: c?.course_mode || 'online',
    featured: Boolean(Number(c?.featured)),
    enable_direct_purchase: c?.enable_direct_purchase !== 0,
    enable_mobile_sticky_cta: c?.enable_mobile_sticky_cta !== 0,
    auto_assign: c?.auto_assign !== undefined ? Boolean(Number(c.auto_assign)) : true,
    prevent_overlap: c?.prevent_overlap !== undefined ? Boolean(Number(c.prevent_overlap)) : true,
    introduction: c?.introduction || '',
    target_audience: c?.target_audience || '',
  };
}

/** Validates course form fields and returns an Arabic error message or null. */
export function validateCourseForm(v: CourseFormValues): string | null {
  if (!v.title_ar.trim()) return 'اسم الكورس بالعربية مطلوب';
  if (!v.title_en.trim()) return 'اسم الكورس بالإنجليزية مطلوب';
  if (!Number.isFinite(v.price) || v.price < 0) return 'السعر يجب أن يكون 0 أو أكبر';
  if (!Number.isFinite(v.max_students) || v.max_students < 1) return 'الحد الأقصى للطلاب يجب أن يكون 1 على الأقل';
  if (!Number.isFinite(v.lecture_count) || v.lecture_count < 0) return 'عدد المحاضرات لا يمكن أن يكون سالباً';
  if (!Number.isFinite(v.lecture_duration) || v.lecture_duration < 0) return 'مدة المحاضرة لا يمكن أن تكون سالبة';
  const mat = v.materials_url.trim();
  if (mat) {
    try {
      const u = new URL(mat);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') {
        return 'رابط المادة العلمية يجب أن يبدأ بـ http أو https';
      }
    } catch {
      return 'رابط المادة العلمية غير صالح';
    }
  }
  return null;
}

interface CourseFormProps {
  value: CourseFormValues;
  onChange: (next: CourseFormValues) => void;
  categories: any[];
  /** Active instructor accounts from /api/groups/instructor-accounts */
  instructors?: { id: number; name: string; email: string }[];
  saving: boolean;
  submitLabel: string;
  onSubmit: () => void;
}

/** Shared Create/Edit course form organized into Material 3 sections with validation. */
export default function CourseForm({
  value,
  onChange,
  categories,
  instructors = [],
  saving,
  submitLabel,
  onSubmit,
}: CourseFormProps) {
  const [validationError, setValidationError] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(
    Boolean(value.introduction || value.target_audience),
  );
  const fileRef = useRef<HTMLInputElement>(null);

  const patch = (fields: Partial<CourseFormValues>) => {
    if (validationError) setValidationError('');
    onChange({ ...value, ...fields });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateCourseForm(value);
    if (err) {
      setValidationError(err);
      return;
    }
    onSubmit();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {validationError && (
        <div
          role="alert"
          className="p-3 rounded-[var(--md-sys-shape-corner-small)] text-sm flex items-center gap-2"
          style={{
            backgroundColor: 'var(--md-sys-color-error-container)',
            color: 'var(--md-sys-color-on-error-container)',
          }}
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden>error</span>
          <span>{validationError}</span>
        </div>
      )}

      {/* ── Section 1: Basic Info ── */}
      <section className="space-y-3 p-4 rounded-[var(--md-sys-shape-corner-medium)]" style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}>
        <h4 className="text-sm font-bold flex items-center gap-1.5" style={{ color: 'var(--md-sys-color-on-surface)' }}>
          <span className="material-symbols-outlined text-[18px]" aria-hidden>menu_book</span>
          البيانات الأساسية
        </h4>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium mb-1" style={{ color: 'var(--md-sys-color-on-surface)' }}>
              اسم الكورس بالعربية <span style={{ color: 'var(--md-sys-color-error)' }}>*</span>
            </label>
            <input
              required
              placeholder="مثال: أساسيات البرمجة"
              value={value.title_ar}
              onChange={e => patch({ title_ar: e.target.value })}
              className="md3-field"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1" style={{ color: 'var(--md-sys-color-on-surface)' }}>
              Course name in English <span style={{ color: 'var(--md-sys-color-error)' }}>*</span>
            </label>
            <input
              required
              dir="ltr"
              placeholder="e.g. Programming Basics"
              value={value.title_en}
              onChange={e => patch({ title_en: e.target.value })}
              className="md3-field text-left"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1" style={{ color: 'var(--md-sys-color-on-surface)' }}>التصنيف</label>
            <select
              value={value.category_id}
              onChange={e => patch({ category_id: e.target.value })}
              className="md3-field"
            >
              <option value="">بدون تصنيف (اختياري)</option>
              {categories.map((c: any) => (
                <option key={c.id} value={c.id}>{c.name_ar}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1" style={{ color: 'var(--md-sys-color-on-surface)' }}>نوع الانعقاد</label>
            <select
              value={value.course_mode}
              onChange={e => patch({ course_mode: e.target.value })}
              className="md3-field"
            >
              <option value="online">💻 أونلاين</option>
              <option value="offline">🏫 أوفلاين (حضوري)</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1" style={{ color: 'var(--md-sys-color-on-surface)' }}>وصف الكورس</label>
          <textarea
            placeholder="ماذا سيتعلم الطالب في هذا الكورس؟ المحتوى الرئيسي والأهداف"
            value={value.description}
            onChange={e => patch({ description: e.target.value })}
            rows={3}
            className="md3-field"
          />
        </div>

        {/* Cover Image */}
        <div>
          <label className="block text-sm font-medium mb-1" style={{ color: 'var(--md-sys-color-on-surface)' }}>صورة الكورس (اختياري)</label>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async e => {
              const file = e.target.files?.[0];
              if (file) {
                const dataUrl = await compressAndEncode(file);
                patch({ image_url: dataUrl });
              }
              if (fileRef.current) fileRef.current.value = '';
            }}
          />
          <div className="flex items-center gap-3 flex-wrap">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="md3-btn md3-btn--outlined text-sm"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden>upload</span>
              {value.image_url ? 'تغيير الصورة' : 'اختيار صورة'}
            </button>
            {value.image_url && (
              <div className="relative inline-block">
                <img src={value.image_url} alt="معاينة صورة الكورس" className="h-16 rounded-xl object-cover border" style={{ borderColor: 'var(--md-sys-color-outline-variant)' }} />
                <button
                  type="button"
                  onClick={() => patch({ image_url: '' })}
                  aria-label="إزالة الصورة"
                  className="absolute -top-2 -left-2 w-6 h-6 rounded-full flex items-center justify-center"
                  style={{ backgroundColor: 'var(--md-sys-color-error)', color: 'var(--md-sys-color-on-error)' }}
                >
                  <span className="material-symbols-outlined text-[14px]" aria-hidden>close</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ── Section 2: Training & Content Details ── */}
      <section className="space-y-3 p-4 rounded-[var(--md-sys-shape-corner-medium)]" style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}>
        <h4 className="text-sm font-bold flex items-center gap-1.5" style={{ color: 'var(--md-sys-color-on-surface)' }}>
          <span className="material-symbols-outlined text-[18px]" aria-hidden>school</span>
          تفاصيل التدريب والمحتوى
        </h4>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium mb-1" style={{ color: 'var(--md-sys-color-on-surface)' }}>المحاضر</label>
            <select
              value={value.instructor}
              onChange={e => patch({ instructor: e.target.value })}
              className="md3-field"
            >
              <option value="">— اختر المحاضر —</option>
              {value.instructor && !instructors.some((inst) => inst.name === value.instructor) && (
                <option value={value.instructor}>
                  {value.instructor} (غير مرتبط بحساب نشط)
                </option>
              )}
              {instructors.map((inst) => (
                <option key={inst.id} value={inst.name}>
                  {inst.name} ({inst.email})
                </option>
              ))}
            </select>
            {instructors.length === 0 && (
              <p className="text-xs mt-1" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                لا توجد حسابات محاضرين نشطة — أضف حساباً بدور محاضر من إدارة المستخدمين.
              </p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium mb-1" style={{ color: 'var(--md-sys-color-on-surface)' }}>
              الحد الأقصى للطلاب <span style={{ color: 'var(--md-sys-color-error)' }}>*</span>
            </label>
            <input
              type="number"
              min={1}
              value={value.max_students}
              onChange={e => patch({ max_students: Number(e.target.value) })}
              className="md3-field"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1" style={{ color: 'var(--md-sys-color-on-surface)' }}>عدد المحاضرات</label>
            <input
              type="number"
              min={0}
              placeholder="مثال: 12"
              value={value.lecture_count}
              onChange={e => patch({ lecture_count: Number(e.target.value) })}
              className="md3-field"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1" style={{ color: 'var(--md-sys-color-on-surface)' }}>مدة المحاضرة (ساعة)</label>
            <input
              type="number"
              min={0}
              step="0.5"
              placeholder="مثال: 2"
              value={value.lecture_duration}
              onChange={e => patch({ lecture_duration: Number(e.target.value) })}
              className="md3-field"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1" style={{ color: 'var(--md-sys-color-on-surface)' }}>رابط المادة العلمية (Google Drive / PDF)</label>
          <input
            type="url"
            dir="ltr"
            placeholder="https://drive.google.com/file/d/..."
            value={value.materials_url}
            onChange={e => patch({ materials_url: e.target.value })}
            maxLength={500}
            className="md3-field text-left"
          />
          <p className="text-xs mt-1" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
            يظهر الرابط للطلاب المسجلين والمحاضرين فقط.
          </p>
        </div>
      </section>

      {/* ── Section 3: Pricing, Assignment & Visibility ── */}
      <section className="space-y-3 p-4 rounded-[var(--md-sys-shape-corner-medium)]" style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}>
        <h4 className="text-sm font-bold flex items-center gap-1.5" style={{ color: 'var(--md-sys-color-on-surface)' }}>
          <span className="material-symbols-outlined text-[18px]" aria-hidden>tune</span>
          التسعير والتسكين والعرض
        </h4>

        <div>
          <label className="block text-sm font-medium mb-1" style={{ color: 'var(--md-sys-color-on-surface)' }}>سعر الكورس (ج.م — 0 للمجاني)</label>
          <input
            type="number"
            min={0}
            placeholder="مثال: 500"
            value={value.price}
            onChange={e => patch({ price: Number(e.target.value) })}
            className="md3-field"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1.5" style={{ color: 'var(--md-sys-color-on-surface)' }}>نوع التسكين في المجموعات</label>
          <div className="flex rounded-xl overflow-hidden border" style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}>
            <button
              type="button"
              onClick={() => patch({ auto_assign: false })}
              className="flex-1 py-2.5 text-sm font-medium transition-all"
              style={{
                backgroundColor: !value.auto_assign ? 'var(--md-sys-color-primary)' : 'transparent',
                color: !value.auto_assign ? 'var(--md-sys-color-on-primary)' : 'var(--md-sys-color-on-surface)',
              }}
            >
              👤 تسكين يدوي
            </button>
            <button
              type="button"
              onClick={() => patch({ auto_assign: true })}
              className="flex-1 py-2.5 text-sm font-medium transition-all"
              style={{
                backgroundColor: value.auto_assign ? 'var(--md-sys-color-primary)' : 'transparent',
                color: value.auto_assign ? 'var(--md-sys-color-on-primary)' : 'var(--md-sys-color-on-surface)',
              }}
            >
              🤖 تسكين تلقائي
            </button>
          </div>
          <p className="text-xs mt-1" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
            {value.auto_assign
              ? 'عند تأكيد الدفع، يُسكن الطالب تلقائياً في أول مجموعة متاحة.'
              : 'يظهر الطلاب في «غير مسكنين» ويحتاجون تسكيناً يدوياً من المشرف.'}
          </p>
        </div>

        <div className="space-y-2 pt-1">
          <label className="flex items-center gap-2.5 cursor-pointer text-sm" style={{ color: 'var(--md-sys-color-on-surface)' }}>
            <input
              type="checkbox"
              checked={value.prevent_overlap}
              onChange={e => patch({ prevent_overlap: e.target.checked })}
              className="w-4 h-4 accent-[var(--md-sys-color-primary)]"
            />
            <span>🔒 منع تداخل المجموعات النشطة (مجموعة نشطة واحدة في نفس الوقت)</span>
          </label>

          <label className="flex items-center gap-2.5 cursor-pointer text-sm" style={{ color: 'var(--md-sys-color-on-surface)' }}>
            <input
              type="checkbox"
              checked={value.featured}
              onChange={e => patch({ featured: e.target.checked })}
              className="w-4 h-4 accent-[var(--md-sys-color-primary)]"
            />
            <span>⭐ كورس مميز (يظهر في الصفحة الرئيسية)</span>
          </label>

          <label className="flex items-center gap-2.5 cursor-pointer text-sm" style={{ color: 'var(--md-sys-color-on-surface)' }}>
            <input
              type="checkbox"
              checked={value.enable_direct_purchase}
              onChange={e => patch({ enable_direct_purchase: e.target.checked })}
              className="w-4 h-4 accent-[var(--md-sys-color-primary)]"
            />
            <span>💳 تفعيل الشراء المباشر (زر &apos;اشترِ الآن&apos; في صفحة الكورس)</span>
          </label>

          <label className="flex items-center gap-2.5 cursor-pointer text-sm" style={{ color: 'var(--md-sys-color-on-surface)' }}>
            <input
              type="checkbox"
              checked={value.enable_mobile_sticky_cta}
              onChange={e => patch({ enable_mobile_sticky_cta: e.target.checked })}
              className="w-4 h-4 accent-[var(--md-sys-color-primary)]"
            />
            <span>📱 إظهار شريط الشراء السفلي في الموبايل (ثابت أسفل صفحة الكورس)</span>
          </label>
        </div>
      </section>

      {/* ── Section 4: Optional Report Content ── */}
      <div className="rounded-[var(--md-sys-shape-corner-medium)] border" style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}>
        <button
          type="button"
          onClick={() => setShowAdvanced(prev => !prev)}
          className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium"
          style={{ color: 'var(--md-sys-color-on-surface)' }}
        >
          <span>📄 بيانات التقرير الاختيارية (المقدمة والفئة المستهدفة)</span>
          <span className="material-symbols-outlined text-[18px]" aria-hidden>
            {showAdvanced ? 'expand_less' : 'expand_more'}
          </span>
        </button>
        {showAdvanced && (
          <div className="px-4 pb-4 space-y-3 border-t pt-3" style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}>
            <div>
              <label className="block text-sm font-medium mb-1" style={{ color: 'var(--md-sys-color-on-surface)' }}>مقدمة الكورس (تظهر في تقرير المجموعة)</label>
              <textarea
                rows={3}
                placeholder="مقدمة تفصيلية للكورس تُستخدم في تقارير Word..."
                value={value.introduction}
                onChange={e => patch({ introduction: e.target.value })}
                className="md3-field"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1" style={{ color: 'var(--md-sys-color-on-surface)' }}>الفئة المستهدفة بالمشاركة</label>
              <textarea
                rows={2}
                placeholder="مثال: طلاب وخريجو كليات التجارة وإدارة الأعمال"
                value={value.target_audience}
                onChange={e => patch({ target_audience: e.target.value })}
                className="md3-field"
              />
            </div>
          </div>
        )}
      </div>

      <button
        type="submit"
        disabled={saving}
        className="md3-btn md3-btn--filled w-full font-medium"
      >
        {saving ? 'جاري الحفظ...' : submitLabel}
      </button>
    </form>
  );
}
