// University/institute student code (7 digits) — the source of truth for the
// student's department and institutional email. Mirrors
// `backend/src/utils/universityCode.ts`; keep all three in sync.
//   1 → نظم ومعلومات الأعمال → bis<code>@hims.edu.eg
//   2 → إدارة الأعمال        → ba<code>@hims.edu.eg
class UniversityCodeInfo {
  final bool valid;
  final String code;
  final String section;
  final String prefix;
  final String email;
  final String? error;

  const UniversityCodeInfo({
    required this.valid,
    required this.code,
    required this.section,
    required this.prefix,
    required this.email,
    this.error,
  });

  static const String domain = 'hims.edu.eg';

  static const Map<String, String> _prefixByDigit = {
    '1': 'bis',
    '2': 'ba',
  };

  static const Map<String, String> _sectionByDigit = {
    '1': 'نظم ومعلومات الأعمال',
    '2': 'إدارة الأعمال',
  };

  factory UniversityCodeInfo.parse(String raw) {
    final code = raw.replaceAll(RegExp(r'\D'), '');
    if (!RegExp(r'^\d{7}$').hasMatch(code)) {
      return UniversityCodeInfo(
        valid: false,
        code: code,
        section: '',
        prefix: '',
        email: '',
        error: 'الكود الجامعي يجب أن يكون 7 أرقام',
      );
    }
    final digit = code[0];
    final prefix = _prefixByDigit[digit];
    final section = _sectionByDigit[digit];
    if (prefix == null || section == null) {
      return UniversityCodeInfo(
        valid: false,
        code: code,
        section: '',
        prefix: '',
        email: '',
        error: 'الكود غير معروف: يجب أن يبدأ بـ 1 (نظم ومعلومات الأعمال) أو 2 (إدارة الأعمال)',
      );
    }
    return UniversityCodeInfo(
      valid: true,
      code: code,
      section: section,
      prefix: prefix,
      email: '$prefix$code@$domain',
    );
  }
}