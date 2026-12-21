process.env.BABEL_ENV = 'production'
process.env.NODE_ENV = 'production'
process.env.REACT_APP_LOCAL_LAB_ART ??= '0'

const configPath = require.resolve('react-scripts/config/webpack.config')
const configure = require(configPath)

require.cache[configPath].exports = (environment) => {
  const config = configure(environment)
  const cssMinimizer = config.optimization.minimizer.find(
    (plugin) => plugin.constructor.name === 'CssMinimizerPlugin'
  )
  // Keep Design Lab's nested CSS math intact. CRA's postcss-calc parser rejects it.
  cssMinimizer.options.minimizer.options.preset = ['default', { calc: false }]
  return config
}

require('react-scripts/scripts/build')
