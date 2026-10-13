module.exports = {
  // Forge's development default is 'eval-source-map', which needs 'unsafe-eval'.
  // A separate source map file works under the production Content Security
  // Policy, so development runs with exactly the policy the packaged app has.
  devtool: 'source-map',
  module: {
    rules: [
      {
        test: /\.css$/,
        use: [{ loader: 'style-loader' }, { loader: 'css-loader' }],
      },
      {
        // The logo images. 'asset/resource' copies each file into the build and
        // makes its import the address of the copy; plain 'asset' would turn a
        // small image into a data: URI inside the script instead.
        test: /\.png$/,
        type: 'asset/resource',
        generator: { filename: 'assets/[name][ext]' },
      },
    ],
  },
};
