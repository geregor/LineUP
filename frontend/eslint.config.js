const nextConfig = require('eslint-config-next');

/** @type {import('eslint').Linter.Config[]} */
module.exports = [
  ...nextConfig,
  { ignores: ['.next/**', 'node_modules/**'] },
  {
    rules: {
      // Standard pattern in this codebase: setState in effects for data loading / auth checks.
      // react-hooks v5 flags this by default but it's an accepted React pattern.
      'react-hooks/set-state-in-effect': 'off',
    },
  },
];
