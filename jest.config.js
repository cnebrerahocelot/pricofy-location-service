/**
 * Jest configuration for pricofy-location-service tests
 */

module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/test', '<rootDir>/src'],
  testMatch: ['**/test/**/*.test.ts'],
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.d.ts',
  ],
  coverageThreshold: {
    global: {
      branches: 65,
      functions: 85,
      lines: 80,
      statements: 80,
    },
    './src/handlers/detect-location.ts': {
      branches: 70,
      functions: 100,
      lines: 100,
      statements: 100,
    },
    './src/handlers/geocode-by-postal.ts': {
      branches: 65,
      functions: 100,
      lines: 100,
      statements: 100,
    },
    './src/handlers/reverse-geocode.ts': {
      branches: 50,
      functions: 100,
      lines: 90,
      statements: 90,
    },
    './src/handlers/update-maxmind-db.ts': {
      // Infrastructure code - lower threshold acceptable
      branches: 15,
      functions: 50,
      lines: 45,
      statements: 45,
    },
    './src/services/**/*.ts': {
      branches: 85,
      functions: 100,
      lines: 96,
      statements: 96,
    },
    './src/providers/**/*.ts': {
      branches: 74,
      functions: 75,
      lines: 89,
      statements: 89,
    },
    './src/types/**/*.ts': {
      branches: 90,
      functions: 100,
      lines: 100,
      statements: 100,
    },
    './src/utils/**/*.ts': {
      branches: 54,
      functions: 100,
      lines: 83,
      statements: 83,
    },
  },
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov', 'html', 'json'],
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json', 'node'],
  modulePaths: ['<rootDir>'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  transform: {
    '^.+\\.tsx?$': ['ts-jest', {
      tsconfig: 'tsconfig.json',
      diagnostics: false,
    }],
  },
};
