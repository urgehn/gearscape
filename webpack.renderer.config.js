const buildStamp = require('./webpack.build.js');

module.exports = {
  // Forge's development default is 'eval-source-map', which needs 'unsafe-eval'.
  // A separate source map file works under the production Content Security
  // Policy, so development runs with exactly the policy the packaged app has.
  devtool: 'source-map',
  plugins: [buildStamp()],
  module: {
    rules: [
      {
        test: /\.css$/,
        use: [{ loader: 'style-loader' }, { loader: 'css-loader' }],
      },
      {
        // RuneLite's icons of the bosses (assets/boss-icons), which renderer/index.js takes as
        // one context of their folder. Each is copied into a folder of its own in the build,
        // under its own name, and the context gives the address of each copy.
        test: /[\\/]boss-icons[\\/][^\\/]+\.png$/,
        type: 'asset/resource',
        generator: { filename: 'assets/boss-icons/[name][ext]' },
      },
      {
        // The logo images. 'asset/resource' copies each file into the build and
        // makes its import the address of the copy; plain 'asset' would turn a
        // small image into a data: URI inside the script instead.
        test: /\.png$/,
        exclude: /[\\/]boss-icons[\\/]/,
        type: 'asset/resource',
        generator: { filename: 'assets/[name][ext]' },
      },
    ],
  },
};
