export const STUDENT_EMAIL_DOMAIN = 'ed.ritsumei.ac.jp';
export function studentEmail(localPart: string): string {
  const local = localPart.trim().toLowerCase();
  if (local.length > 64 || !/^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/.test(local) || local.includes('..')) {
    throw new Error('メールアドレスの@より前を半角英数字で入力してください。');
  }
  return `${local}@${STUDENT_EMAIL_DOMAIN}`;
}
export function isStudentEmail(email: string | undefined): boolean {
  if (!email) return false;
  const [local, domain, extra] = email.toLowerCase().split('@');
  if (!local || domain !== STUDENT_EMAIL_DOMAIN || extra !== undefined) return false;
  try { return studentEmail(local) === email.toLowerCase(); } catch { return false; }
}
export function validateCode(code: string): string {
  const value = code.trim();
  if (!/^\d{6}$/.test(value)) throw new Error('メールに届いた6桁の認証コードを入力してください。');
  return value;
}
