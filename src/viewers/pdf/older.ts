/**
 * What pdf.js takes for granted and an older phone doesn't have: Chromium before 119. It has to run before pdf.js does,
 * so engine.ts names it first.
 */
type Parts = { promise: Promise<unknown>; resolve: (value: unknown) => void; reject: (why?: unknown) => void };

const promises = Promise as unknown as { withResolvers?: () => Parts };
promises.withResolvers ??= () => {
  const parts = {} as Parts;
  parts.promise = new Promise((resolve, reject) => Object.assign(parts, { resolve, reject }));
  return parts;
};

export {};
