// What the output of the app may say of an error, or of a text from elsewhere. The message of a file error names the file, and
// with it the folder of the user and the account, so its code has to do. Any other text is cut where a path begins.
export function inLog(error) {
  if (typeof error?.code === 'string') return error.code;
  const [text] = (error instanceof Error ? error.message : String(error)).split('\n');
  return text.replace(/(?:\b[a-z]:[\\/]|\\\\).*/i, '(a path)');
}
