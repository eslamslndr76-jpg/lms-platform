# خطة تنظيف النظام وتوحيد النماذج — المراحل والتنفيذ

> **الغرض:** حصر موثّق ومدقّق لكل الميزات والحقول والملفات الميتة أو غير المتزامنة مع آخر التعديلات على النظام، وخطة مرحلية لإزالتها وتوحيدها.
>
> **آخر تحديث:** 2026-11-28
>
> **الفرع:** `ui-excel-fixes`

---

## البروتوكول

- كل مرحلة مستقلة، مع مراعاة عدم كسر تطبيق Flutter (`api-contract.md` و`AGENTS.md`).
- بعد كل مرحلة: `npm run typecheck` (+ `lint` على الملفات المعدّلة عند الحاجة).
- **لا deploy / لا E2E / لا build كامل** إلا بأمر صاحب المشروع.
- **ملاحظات تحقق مهمّة (تصحيح أخطاء فحص سابق):**
  - مسار `/api/chat` وإعدادات الذكاء الاصطناعي `/api/ai-settings` **فعّالة وليست ميتة** (يستخدمها `AIAssistant.tsx` في `admin-ui/app/ClientLayout.tsx` و`user-ui/app/layout.tsx`).
  - حقل `enable_mobile_sticky_cta` **فعّال** (يستخدمه `user-ui/app/courses/[id]/page.tsx`).
  - حقول `courses.objectives` و`daily_content` و`introduction` و`target_audience` **فعّالة** (تستخدمها `proposalService.ts` و`reportService.ts` و`wordReportService.ts`).

---

## المرحلة 1 — إزالة الملفات والمجلدات والأكواد الميتة (100% آمنة)

**ما أُزيل/يُزال:**
1. **`user-ui/components/course-detail/`** (10 ملفات: `HeroBanner.tsx`, `StickyBookingBar.tsx`, `TrustBar.tsx`, `InfoCard.tsx`, `GroupProgress.tsx`, `InstructorCard.tsx`, `CurriculumAccordion.tsx`, `FAQAccordion.tsx`, `CourseDetailSkeleton.tsx`, `index.ts`) — غير مستوردة في أي مكان.
2. **`user-ui/components/ui/glare-card.tsx`** — غير مستورد في أي مكان.
3. **`backend/src/utils/gemini.ts`** — كود قديم تم استبداله بـ `aiClient.ts` + `aiAdapters.ts` (0 استيرادات).
4. **مفتاح `aiKeys` القديم** في `backend/src/db/schema.ts` و`backend/src/db/seed.ts` — تم استبداله بـ `aiProviders`.
5. **المجلدات الفارغة:** `admin-ui/app/settings/ai-keys/` و`admin-ui/app/settings/categories/`.
6. **تصنيف البلوتوث في التصدير:** `bluetooth: 'بلوتوث'` في `VERIFICATION_METHOD_LABELS` داخل `backend/src/services/exportDatasets.ts` (مع الإبقاء على عمود `verification_method` في قاعدة البيانات للسجلات التاريخية).
7. **صفحة تنزيل التطبيق `user-ui/app/download/page.tsx`:** إزالة `import Image from 'next/image'` المخالف لقواعد المشروع وغير المستخدم، ومزامنة رقم الإصدار المعروض مع `/api/settings/app-version`.

**Safety:** لا تأثير على API أو التطبيق.

---

## المرحلة 2 — توحيد وتزامن فورم الكورس (Add / Edit / Detail / Backend)

**المشكلة:**
- تكرار ~150 سطر فورم 3 مرات (`admin-ui/app/courses/page.tsx` إضافة + تعديل، و`admin-ui/app/courses/[id]/page.tsx` تعديل).
- حقول غير متزامنة: `max_students` ناقص من الإضافة، `prevent_overlap` ناقص من الإضافة والتعديل في قائمة الكورسات، و`POST /api/courses` لم يكن يقبل `prevent_overlap` أو `introduction` أو `target_audience`.
- عدم وجود validation قبل الإرسال أو حالة تحميل في زر الإضافة، وتمرير scroll مزدوج داخل `Modal`.
- تبويب معلومات الكورس في `courses/[id]` لم يكن يعرض `materials_url` و`introduction` و`target_audience`.

**الإجراء:**
1. **`backend/src/routes/courses.ts`**: تحديث `POST /api/courses` و`PUT /api/courses/:id` لدعم `prevent_overlap` و`introduction` و`target_audience` مع الإبقاء على كل القيم الافتراضية والتوافق الكامل.
2. **`admin-ui/components/CourseForm.tsx`**: مكوّن موحّد مقسّم إلى 4 أقسام Material 3 واضحة:
   - البيانات الأساسية (إلزامي `*`: الاسم عربي/إنجليزي، اختياري: التصنيف، نوع الانعقاد، الوصف، الصورة).
   - تفاصيل التدريب والمحتوى (المدرب، الحد الأقصى للطلاب `*`، عدد المحاضرات، مدة المحاضرة، رابط المادة العلمية).
   - التسعير والتسكين والعرض (السعر، نوع التسكين، منع تداخل المجموعات، كورس مميز، الشراء المباشر، شريط الموبايل).
   - بيانات التقرير الاختيارية (قسم قابل للطي: المقدمة، الفئة المستهدفة).
   - مع client-side validation + loading state.
3. **`admin-ui/app/courses/page.tsx`** و**`admin-ui/app/courses/[id]/page.tsx`**: استخدام `CourseForm` وعرض الحقول الكاملة في تبويب معلومات الكورس.

**Safety:** إضافي بالكامل (additive) — لا كسر للتطبيق.

---

## المرحلة 3 — مزامنة مسار الدفع الموحّد (كاش في الخزنة فقط) وتنظيف الطلبات

**المشكلة:**
- النظام الآن يعمل بمسار دفع واحد فقط (الدفع النقدي في خزنة المعهد ورفع الإيصال لاحقاً)، لكن واجهة الإعدادات والطلبات ما زالت تعرض بقايا التحويل الرقمي و`sender_phone` ("رقم المحوِّل").
- `seed.ts` ما زال يزرع `wallet` و`instapay`، و`admin/paymentMethods.ts` يضع `'digital'` كقيمة افتراضية.

**الإجراء:**
1. **`backend/src/db/seed.ts`**: زرع طريقة `cash` فقط لقواعد البيانات الجديدة.
2. **`backend/src/routes/admin/paymentMethods.ts`**: جعل `kind` الافتراضي `'cash'`.
3. **`admin-ui/app/settings/page.tsx` (تبويب طرق الدفع)**: تبسيط النموذج والبطاقات لتتوافق مع الدفع في الخزنة (إخفاء حقول `account_number` / `account_name` واختيار النوع الرقمي عند الإضافة/التعديل، مع إظهار تنبيه للقراءة فقط للطرق الرقمية التاريخية إن وجدت).
4. **`admin-ui/app/orders/page.tsx`**: إزالة عمود وحقل `sender_phone` من الجدول ونماذج الإضافة والتعديل (مع بقائه للعرض فقط في تفاصيل الطلبات القديمة التي تحمله فعلاً).
5. **`user-ui/app/(dashboard)/orders/page.tsx`**: ترجمة `payment_method` للعربية (`نقدي (خزنة المعهد)` إلخ) بدل عرض كلمة `cash` الإنجليزية.

**Safety:**
- إبقاء `orders.course_id` و`orders.receipt_url` و`PATCH /api/orders/:id/pay` و`GET/POST/PUT/DELETE /api/admin/payment-methods` كما هي في `api-contract.md` لأن تطبيق Flutter المثبّت يعتمد عليها.

---

## المرحلة 4 — مزامنة إعدادات الشهادات والاستبيان مع السياسة الفعلية

**المشكلة:**
- قالب الشهادة الرسمي (`certificates.ts` + `docs/certificate-design/`) لا يقرأ سوى `directorName` من إعدادات الشهادة، بينما 4 حقول في الواجهة (`certificateTitle`, `certificateTitleEn`, `directorTitle`, `footerText`) لم تعد تُستخدم، وإعدادات الحضور/الإصدار التلقائي في الإعدادات متناقضة مع الإصدار التلقائي بعد الاستبيان.
- مدة إغلاق الاستبيان (`openDays`, `survey_closes_at`, زر تمديد المدة) لم تعد مطلوبة؛ يُترك الاستبيان مفتوحاً دائماً بعد إنهاء المجموعة.

**الإجراء:**
1. **`admin-ui/app/settings/page.tsx`**: إزالة تبويب «الشهادات» من الإعدادات ونقل حقل `directorName` (اسم مدير الوحدة للتوقيع) إلى تبويب «العلامة التجارية» مع حفظه في `/api/settings/certificate`، وإزالة حقل `openDays` من تبويب «الاستبيان».
2. **`admin-ui/app/certificates/page.tsx`**: جعل تبويب «جميع الشهادات» (السحب/الاستعادة/التصدير/البحث) هو التبويب الافتراضي، وتبويب «إصدار يدوي» ثانوياً.
3. **`backend/src/services/surveyService.ts` + `admin-ui/app/courses/[id]/page.tsx` + `user-ui` (`dashboard` و`survey/[groupId]`)**: إبقاء الاستبيان مفتوحاً دائماً بعد إنهاء المجموعة (`is_closed: false`, `closes_at: null`, `days_left: 0`) مع بقاء التذكيرات وإزالة زر/نافذة تمديد المدة وعدّاد الأيام المتبقية.

---

## المرحلة 5 — توحيد ألوان الحالات مع نظام التصميم (Material 3)

**المشكلة:**
- ألوان `statusStyles` / `statusColorMap` / `getProgressColor` مكتوبة كـ hex ثابتة في `user-ui` بدل متغيرات Material 3.

**الإجراء:**
1. **`user-ui/app/(dashboard)/orders/page.tsx`** و**`user-ui/app/(dashboard)/my-courses/page.tsx`**: استبدال ألوان الحالات والتقدّم بمتغيرات `--md-sys-color-*-container` و`--md-sys-color-on-*-container`.

---

## المرحلة 6 — بنود اختيارية تنتظر قرار المالك (لا تُنفّذ بدون تأكيد)

| البند | الملف / المكان | السبب للتريّث |
|-------|-----------------|---------------|
| روابط Vercel القديمة (`x2-hims`) في CORS | `backend/src/index.ts` (أسطر 43-46) | التأكد أن الدومينات القديمة لم تعد قيد التشغيل في الإنتاج |
| حزم غير مستخدمة (`pdfkit`, `node-cron`) | `backend/package.json` | 0 استيرادات في `backend/src` — إزالتها تتطلب تحديث lockfile |
| أعمدة الطلبات القديمة (`orders.course_id`, `orders.receipt_url`) | `backend/src/db/schema.ts`, `orders.ts` | تطبيق Flutter المثبّت (`order_model.dart`) ما زال يقرأها |
| مسار `/employees` التحويلي | `admin-ui/app/employees/page.tsx`, `TopAppBar.tsx` | محفوظ فقط للتوافق مع الروابط المحفوظة القديمة |

---

## Checklist التنفيذ

- [x] مرحلة 1 — إزالة الملفات والمجلدات والأكواد الميتة (2026-11-28)
- [x] مرحلة 2 — توحيد وتزامن فورم الكورس (`CourseForm`) وتبويب تفاصيل الكورس والباك إند (2026-11-28)
- [x] مرحلة 3 — مزامنة مسار الدفع الكاش وإزالة `sender_phone` وبقايا الدفع الرقمي من الواجهة (2026-11-28)
- [x] مرحلة 4 — مزامنة إعدادات الشهادات مع القالب الرسمي والسياسة الحالية (2026-11-28)
- [x] مرحلة 5 — استبدال ألوان الحالات الثابتة بمتغيرات Material 3 في `user-ui` (2026-11-28)
- [ ] مرحلة 6 — البنود الاختيارية المنتظرة لقرار المالك (CORS القديمة، `package.json`, توافق Flutter)
