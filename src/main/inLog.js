// What the output of the app may say of an error. The message of a file error names the file, and with it the folder of the user
// and the account, so its code has to do.
export function inLog(error) {
  if (typeof error?.code === 'string') return error.code;
  return error instanceof Error ? error.message : String(error);
}
