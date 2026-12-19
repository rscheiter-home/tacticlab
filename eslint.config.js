// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: [
      'dist/*',
      'ios/*',
      'android/*',
      'pipeline/*',
      'data/*',
      'vendor/*',
      'src/ui/board/pieceSvgs.ts',
      'e2e/output/*',
    ],
  },
]);
