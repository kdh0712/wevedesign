// Pure helpers for masked Firestore REST writes: field paths, the PATCH query string, the office-save mask and the
// conflict check. No imports, so tests can load this file directly; firestore.ts does the fetching.

const SIMPLE_FIELD_NAME = /^[A-Za-z_][A-Za-z_0-9]*$/;

// A top-level key as a Firestore field path. A simple name is used as it is; anything else goes in backticks, with ` and \
// escaped by a backslash.
export function quoteFieldPath(key: string): string {
  if (SIMPLE_FIELD_NAME.test(key)) return key;
  return `\`${key.replace(/[`\\]/g, (character) => `\\${character}`)}\``;
}

export type FirestorePrecondition = { updateTime: string } | { exists: boolean };

// The query string of a PATCH that writes only these top-level fields: one updateMask.fieldPaths per field, plus the
// precondition. A PATCH without a mask replaces the whole document, so an empty field list is refused here.
export function buildPatchQuery(fieldKeys: readonly string[], precondition?: FirestorePrecondition): string {
  if (fieldKeys.length === 0) throw new Error('A masked Firestore write needs at least one field in its mask.');
  const params = fieldKeys.map((key) => `updateMask.fieldPaths=${encodeURIComponent(quoteFieldPath(key))}`);
  if (precondition) params.push(buildPreconditionQuery(precondition));
  return params.join('&');
}

// The runQuery body of an equality query on one string field. selectFields, when given, makes Firestore return only those
// fields (the document name still comes back), so large JSON fields are not read or sent.
export function buildFieldEqualityQuery(collection: string, fieldPath: string, value: string, selectFields?: readonly string[]) {
  return {
    structuredQuery: {
      ...(selectFields?.length ? { select: { fields: selectFields.map((field) => ({ fieldPath: quoteFieldPath(field) })) } } : {}),
      from: [{ collectionId: collection }],
      where: { fieldFilter: { field: { fieldPath }, op: 'EQUAL', value: { stringValue: value } } },
    },
  };
}

// The precondition part of a write or delete query string.
export function buildPreconditionQuery(precondition: FirestorePrecondition): string {
  if ('updateTime' in precondition) {
    if (!precondition.updateTime) throw new Error('A Firestore updateTime precondition needs the version that was read.');
    return `currentDocument.updateTime=${encodeURIComponent(precondition.updateTime)}`;
  }
  // exists=false creates the document only if it is still missing.
  return `currentDocument.exists=${precondition.exists ? 'true' : 'false'}`;
}

// An office save writes every field of the merged record except the preserved ones, which stay out of both the mask and the
// body, so the stored values of those fields are never touched.
export function maskedWrite(
  record: Record<string, unknown>,
  preserveFields: readonly string[],
): { fieldPaths: string[]; fields: Record<string, unknown> } {
  const preserved = new Set(preserveFields);
  const fields = Object.fromEntries(Object.entries(record).filter(([key]) => !preserved.has(key)));
  return { fieldPaths: Object.keys(fields), fields };
}

const CONFLICT_STATUSES = new Set(['FAILED_PRECONDITION', 'NOT_FOUND', 'ABORTED', 'ALREADY_EXISTS']);

// A failed precondition (400 FAILED_PRECONDITION), a missing document under exists=true (404 NOT_FOUND), a document
// that appeared under exists=false (409 ALREADY_EXISTS) and contention (409 ABORTED). Without an error status only the HTTP code can tell, and a bare 400 may be anything.
export function isFirestoreConflictResponse(httpStatus: number, errorStatus: unknown): boolean {
  if (typeof errorStatus === 'string' && errorStatus) return CONFLICT_STATUSES.has(errorStatus);
  return httpStatus === 404 || httpStatus === 409;
}

// The write lost to another write (or the document is gone): nothing was saved, and reading again may give a different answer.
export class FirestoreConflictError extends Error {
  firestoreStatus: string;
  detail: string;

  constructor(firestoreStatus: string, detail: string) {
    super('다른 저장과 겹쳐 저장하지 못했습니다. 다시 시도해 주세요.');
    this.name = 'FirestoreConflictError';
    this.firestoreStatus = firestoreStatus;
    this.detail = detail;
  }
}

export function isFirestoreConflictError(error: unknown): error is FirestoreConflictError {
  return error instanceof FirestoreConflictError || (error instanceof Error && error.name === 'FirestoreConflictError');
}

// ---- Several documents at once (현장 대화방) ----

// One document of a commit. Field paths are lists of keys, so a map entry can be written by itself (['rooms', siteId]). A set
// value of undefined removes the field. increment and maximum are worked out by Firestore, not from a value read before.
export type FirestoreDocumentWrite =
  | {
      path: string[];
      set?: Array<[field: string[], value: unknown]>;
      increment?: Array<[field: string[], by: number]>;
      maximum?: Array<[field: string[], atLeast: number]>;
      exists?: boolean;
    }
  | { path: string[]; delete: true };

const fieldPathOf = (field: readonly string[]) => field.map(quoteFieldPath).join('.');

type NestedFields = Record<string, unknown>;

function putNested(fields: NestedFields, field: readonly string[], value: unknown) {
  let target = fields;
  for (const key of field.slice(0, -1)) {
    const next = (target[key] ??= { mapValue: { fields: {} } }) as { mapValue: { fields: NestedFields } };
    target = next.mapValue.fields;
  }
  target[field[field.length - 1]] = value;
}

// The Write of a :commit request. A write that sets nothing is refused: without a mask it would replace the whole document.
export function buildCommitWrite(write: FirestoreDocumentWrite, documentName: (path: string[]) => string, encode: (value: unknown) => unknown) {
  if ('delete' in write) return { delete: documentName(write.path) };
  if (!write.set?.length) throw new Error('A Firestore commit write needs at least one field to set.');
  const fields: NestedFields = {};
  for (const [field, value] of write.set) if (value !== undefined) putNested(fields, field, encode(value));
  const updateTransforms = [
    ...(write.increment || []).map(([field, by]) => ({ fieldPath: fieldPathOf(field), increment: { integerValue: String(by) } })),
    ...(write.maximum || []).map(([field, atLeast]) => ({ fieldPath: fieldPathOf(field), maximum: { integerValue: String(atLeast) } })),
  ];
  return {
    update: { name: documentName(write.path), fields },
    updateMask: { fieldPaths: write.set.map(([field]) => fieldPathOf(field)) },
    ...(updateTransforms.length ? { updateTransforms } : {}),
    ...(write.exists !== undefined ? { currentDocument: { exists: write.exists } } : {}),
  };
}

// Ordered and limited by one integer field, so the automatic single-field index is enough.
export type FirestoreOrderedQuery = { orderBy: string; above?: number; below?: number; desc?: boolean; limit: number };

export function buildOrderedQuery(collectionId: string, { orderBy, above, below, desc, limit }: FirestoreOrderedQuery) {
  const field = { fieldPath: quoteFieldPath(orderBy) };
  const bound = above !== undefined ? { op: 'GREATER_THAN', value: above } : below !== undefined ? { op: 'LESS_THAN', value: below } : null;
  return {
    structuredQuery: {
      from: [{ collectionId }],
      ...(bound ? { where: { fieldFilter: { field, op: bound.op, value: { integerValue: String(bound.value) } } } } : {}),
      orderBy: [{ field, direction: desc ? 'DESCENDING' : 'ASCENDING' }],
      limit,
    },
  };
}

const CONTENTION_ATTEMPTS = 5;
const waitABit = (attempt: number) => new Promise<void>((resolve) => setTimeout(resolve, 40 * 2 ** attempt * (0.5 + Math.random())));

// Runs a transaction again when it lost to another one (ABORTED: nothing was written). Every other failure, 'already exists'
// included, goes to the caller.
export async function retryOnContention<T>(run: () => Promise<T>, options: { wait?: (attempt: number) => Promise<void> } = {}): Promise<T> {
  const wait = options.wait ?? waitABit;
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      const contention = isFirestoreConflictError(error) && error.firestoreStatus === 'ABORTED';
      if (!contention || attempt >= CONTENTION_ATTEMPTS) throw error;
      await wait(attempt);
    }
  }
}
