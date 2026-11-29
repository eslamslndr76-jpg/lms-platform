// University/institute student code (7 digits). The first digit identifies the
// department and the institutional email prefix:
//   1 → نظم ومعلومات الأعمال → bis<code>@hims.edu.eg
//   2 → إدارة الأعمال        → ba<code>@hims.edu.eg
// The code is the source of truth: the account email and the `section` column
// are always derived from it, never typed by the client.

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

function sectionByDigit(digit: string): SectionDef | undefined {
  return SECTIONS.find((s) => s.digit === digit);
}

/**
 * Parse a 7-digit university code into its derived section and institutional
 * email. Digits only; surrounding spaces are ignored. Returns `valid: false`
 * with an Arabic message when the code is malformed or its leading digit is not
 * a known department.
 */
export function parseUniversityCode(raw: unknown): UniversityCodeInfo {
  const code = String(raw ?? '').replace(/\D/g, '');
  if (!/^\d{7}$/.test(code)) {
    return { valid: false, code, section: '', prefix: '', email: '', error: 'الكود الجامعي يجب أن يكون 7 أرقام' };
  }
  const def = sectionByDigit(code[0]);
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
