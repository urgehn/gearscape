const buildStamp = require('./webpack.build.js');

module.exports = {
  // The first file that runs in the main process. Everything it imports is
  // plain JavaScript, except the window icon.
  entry: './src/main/index.js',
  plugins: [buildStamp()],
  module: {
    rules: [
      {
        // 'asset/resource' copies the file next to the main bundle, under its
        // own name, and makes its import that file name.
        test: /\.(?:ico|png)$/,
        type: 'asset/resource',
        generator: { filename: '[name][ext]' },
      },
    ],
  },
};
