module.exports = {
  preset: 'jest-expo',
  testMatch: ['**/tests/**/*.native.test.tsx'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.cjs'],
  testPathIgnorePatterns: ['/node_modules/', '/dist/'],
};
