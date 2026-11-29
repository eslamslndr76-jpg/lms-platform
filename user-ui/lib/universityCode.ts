// University/institute student code (7 digits) — the single source of truth for
// the student's department and institutional email. Mirrors
// `backend/src/utils/universityCode.ts`; keep both in sync.
//   1 → نظم ومعلومات الأعمال → bis<code>@hims.edu.eg
//   2 → إدارة الأعمال        → ba<code>@hims.edu.eg

export const UNIVERSITY_EMAIL_DOMAIN = 'hims.edu.eg';

export interface SectionDef {
  digit: string;
  prefix: string;
  name: string;
}

export const SECTIONS: SectionDef[] = [
  { digit: '1', prefix: 'bis', name: 'نظم ومعلومات الأعمال' },
  { digit: '2', prefix: 'ba', name: 'إدارة الأعمال' },
];

export interface UniversityCodeInfo {
  valid: boolean;
  code: string;
  section: string;
  prefix: string;
  email: string;
  error?: string;
}

export function parseUniversityCode(raw: string): UniversityCodeInfo {
  const code = String(raw ?? '').replace(/\D/g, '');
  if (!/^\d{7}$/.test(code)) {
    return { valid: false, code, section: '', prefix: '', email: '', error: 'الكود الجامعي يجب أن يكون 7 أرقام' };
  }
  const def = SECTIONS.find((s) => s.digit === code[0]);
  if (!def) {
    return {
      valid: false,
      code,
      section: '',
      prefix: '',
      email: '',
      error: 'الكود غير معروف: يجب أن يبدأ بـ 1 (نظم ومعلومات الأعمال) أو 2 (إدارة الأعمال)',
    };
  }
  return {
    valid: true,
    code,
    section: def.name,
    prefix: def.prefix,
    email: `${def.prefix}${code}@${UNIVERSITY_EMAIL_DOMAIN}`,
  };
}