import nextVitals from 'eslint-config-next/core-web-vitals'

export default [
  ...nextVitals,
  {
    // Keep the existing hydration and dialog lifecycle code during the framework upgrade.
    rules: { 'react-hooks/set-state-in-effect': 'off' },
  },
]
