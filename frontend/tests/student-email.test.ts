import assert from 'node:assert/strict';
import { test } from 'node:test';
import { studentEmail, isStudentEmail, validateCode } from '../src/auth/student-email.ts';
test('student email composes only the fixed student domain', () => {
  assert.equal(studentEmail(' AB123456 '), 'ab123456@ed.ritsumei.ac.jp');
  for (const value of ['', 'a@gmail.com', 'a@ed.ritsumei.ac.jp', 'a b', '学生', 'a..b', 'a'.repeat(65)]) assert.throws(() => studentEmail(value));
  assert.equal(isStudentEmail('student@ed.ritsumei.ac.jp'), true);
  for (const value of [undefined, 'student@gmail.com', 'a@ed.ritsumei.ac.jp.evil.test', 'a@@ed.ritsumei.ac.jp']) assert.equal(isStudentEmail(value), false);
});
test('verification code must be six ASCII digits', () => {
  assert.equal(validateCode('012345'), '012345');
  for (const value of ['', '12345', '1234567', '１２３４５６', 'abcdef']) assert.throws(() => validateCode(value));
});
