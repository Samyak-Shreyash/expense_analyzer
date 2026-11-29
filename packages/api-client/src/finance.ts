import { apiFetch, apiUpload, type UploadFile } from './session'

// Shapes returned by the backend (docs/api/API-CONTRACT.md). Amounts are rupees.

export type Page<T> = {
  items: T[]
  page: number
  size: number
  totalItems: number
  totalPages: number
}

export type StatementStatus =
  'UPLOADED' | 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED'

/** Which app exported the file; picks the parser on the server. */
export type StatementSource = 'BANK' | 'GPAY' | 'CREDIT_CARD'

export const STATEMENT_SOURCES: {
  value: StatementSource
  label: string
  hint: string
}[] = [
  { value: 'BANK', label: 'Bank statement', hint: 'CSV, .xls, .xlsx or PDF' },
  {
    value: 'GPAY',
    label: 'Google Pay',
    hint: 'The PDF statement from Google Pay',
  },
  {
    value: 'CREDIT_CARD',
    label: 'Credit card',
    hint: 'The PDF statement from your card issuer',
  },
]

export type Statement = {
  id: string
  fileName: string
  format: 'CSV' | 'XLS' | 'XLSX' | 'PDF'
  source: StatementSource
  status: StatementStatus
  processingError: string | null
  createdAt: string
  completedAt: string | null
  /** Masked, e.g. "��1234". */
  accountNumber: string | null
  bankName: string | null
  /** Last 4 digits of the account number found in the file, if any. */
  detectedAccount: string | null
  /** False once the original file was deleted after import. */
  fileKept: boolean
}

export type Transaction = {
  id: string
  date: string
  description: string
  normalizedDescription: string | null
  amount: number
  currency: string
  direction: 'DEBIT' | 'CREDIT'
  merchantId: string | null
  merchantName: string | null
  /** Effective category name (override, person, merchant, hint). */
  category: string | null
  categoryId: string | null
  /** True when this transaction has its own category, set by the user. */
  categoryOverridden: boolean
  personId: string | null
  personName: string | null
  statementId: string | null
  /** Name other users suggest for this unmatched payee, or null. */
  suggestedMerchantName: string | null
  /** UPI payee (merchant or person) from the description, set only while there is no merchant or person. */
  payeeName: string | null
  payeeType: 'MERCHANT' | 'PERSON' | null
  /** Money moved between your own accounts; left out of analytics. */
  transfer: boolean
  /** The other half of the transfer, when paired. */
  transferPairId: string | null
  /** The refund of a failed payment, or the payment a refund reversed, when paired; both are left out of analytics. */
  reversalPairId: string | null
  /** Marked as a failed payment (or its refund) whose other half isn't paired yet. */
  reversalPending: boolean
  /** Marked as a duplicate of another of your transactions; left out of analytics. */
  duplicate: boolean
  /** On a Loan EMI payment: the loan (money in categorised Loan) it repays, when linked. */
  loanId: string | null
  /** On a linked EMI: the part paid beyond the loan's principal, counted as spending (interest). */
  loanInterest: number | null
  /** On a loan: closed, so its lender's later payments are no longer linked or categorised as EMIs. */
  loanClosed: boolean
}

type Totals = {
  inflow: number
  outflow: number
  /** Money out that is not counted as spending (e.g. repayments). */
  nonSpendingOutflow: number
  net: number
  transactionCount: number
}

export type Summary = Totals & {
  from: string
  to: string
  previous: Totals & { from: string; to: string }
  inflowChangePercent: number | null
  outflowChangePercent: number | null
  /** Money moved between your own accounts, left out of the figures above. */
  transfersIn: number
  transfersOut: number
  /** Money borrowed (credits categorised Loan): money in, but not income, so left out of inflow. */
  loanReceived: number
}

type Spend = {
  spend: number
  sharePercent: number | null
  transactionCount: number
}

export type MerchantBreakdown = {
  totalSpend: number
  items: (Spend & { merchantId: string | null; name: string })[]
}
export type CategoryBreakdown = {
  totalSpend: number
  items: (Spend & { category: string })[]
}

export type NonSpending = {
  total: number
  items: {
    category: string
    spend: number
    sharePercent: number | null
    transactionCount: number
    people: {
      personId: string
      name: string
      spend: number
      transactionCount: number
    }[]
    merchants: {
      merchantId: string
      name: string
      spend: number
      transactionCount: number
    }[]
    /** Remainder tied to neither a person nor a merchant. */
    other: number
  }[]
}

export type CashFlow = {
  months: { month: string; inflow: number; outflow: number; net: number }[]
}
export type Trends = {
  months: { month: string; outflow: number; changePercent: number | null }[]
}

/** Thrown for non-2xx answers; `message` is safe to show. */
export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function getJson<T>(path: string): Promise<T> {
  const res = await apiFetch(path)
  if (!res.ok)
    throw new ApiError(
      res.status,
      'Could not load this data. Try again in a moment.',
    )
  return res.json()
}

const query = (params: Record<string, string | number | undefined>) => {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') q.set(k, String(v))
  }
  return q.toString()
}

// ---- statements ----

export const listStatements = () =>
  getJson<Page<Statement>>('/statements?size=100')

/** Messages for the backend's upload rejection reasons (ProblemDetail.reason). */
const UPLOAD_REASONS: Record<string, string> = {
  EMPTY_FILE: 'This file is empty.',
  FILE_TOO_LARGE: 'This file is larger than 20 MB.',
  UNSUPPORTED_EXTENSION: 'Choose a CSV, Excel (.xls or .xlsx) or PDF file.',
  PASSWORD_REQUIRED: 'This PDF is password-protected. Enter its password.',
  WRONG_PASSWORD: 'That password is incorrect. Try again.',
  MIME_TYPE_MISMATCH: "This file's type doesn't match its extension.",
  SIGNATURE_MISMATCH: "This file's contents don't match its extension.",
}

export type UploadOutcome =
  | { ok: true; statement: Statement }
  | { ok: false; message: string; existingId?: string; reason?: string }

export async function uploadStatement(
  file: UploadFile,
  onProgress: (fraction: number) => void,
  password?: string,
  source: StatementSource = 'BANK',
): Promise<UploadOutcome> {
  let res
  try {
    res = await apiUpload('/statements', file, onProgress, {
      ...(password ? { password } : {}),
      ...(source !== 'BANK' ? { source } : {}),
    })
  } catch {
    return {
      ok: false,
      message:
        'The upload was interrupted. Check your connection and try again.',
    }
  }
  const body = (res.body ?? {}) as { reason?: string; statementId?: string }
  if (res.status === 201) return { ok: true, statement: res.body as Statement }
  if (res.status === 409) {
    return {
      ok: false,
      message: 'You have already uploaded this file.',
      existingId: body.statementId,
    }
  }
  if (res.status === 503) {
    return {
      ok: false,
      message: 'File storage is unavailable right now. Try again in a minute.',
    }
  }
  return {
    ok: false,
    reason: body.reason,
    message:
      (body.reason && UPLOAD_REASONS[body.reason]) ||
      'This file was not accepted.',
  }
}

export async function deleteStatement(id: string) {
  const res = await apiFetch(`/statements/${id}`, { method: 'DELETE' })
  if (!res.ok && res.status !== 404)
    throw new ApiError(res.status, 'Could not delete the statement.')
}

/** Re-runs merchant and category matching on rows that have none, then transfer and reversal matching. */
export async function rematchTransactions() {
  const res = await apiFetch('/transactions/rematch', { method: 'POST' })
  if (!res.ok)
    throw new ApiError(res.status, 'Could not re-check transactions.')
}

// ---- transactions ----

export type TransactionQuery = {
  q?: string
  from?: string
  to?: string
  direction?: string
  merchantId?: string
  personId?: string
  statementId?: string
  category?: string
  /** 'true' keeps only transfers between your accounts. */
  transfer?: string
  /** 'true' keeps only rows marked as failed or refunded but not paired yet. */
  reversalPending?: string
  /** Keeps only this loan's EMIs. */
  loanId?: string
  /** 'false' hides failed payments paired with their refund; 'true' keeps only those. */
  reversed?: string
  minAmount?: number
  maxAmount?: number
  page?: number
}

export const listTransactions = (filter: TransactionQuery) =>
  getJson<Page<Transaction>>(`/transactions?${query({ ...filter, size: 50 })}`)

// ---- analytics ----

const range = (from: string, to: string) => query({ from, to })

export const getSummary = (from: string, to: string) =>
  getJson<Summary>(`/analytics/summary?${range(from, to)}`)
export const getCategories = (from: string, to: string) =>
  getJson<CategoryBreakdown>(`/analytics/categories?${range(from, to)}`)
export const getMerchants = (from: string, to: string) =>
  getJson<MerchantBreakdown>(`/analytics/merchants?${range(from, to)}&limit=8`)
export const getCashFlow = (from: string, to: string) =>
  getJson<CashFlow>(`/analytics/cash-flow?${range(from, to)}`)
export const getTrends = (from: string, to: string) =>
  getJson<Trends>(`/analytics/trends?${range(from, to)}`)

export const getNonSpending = (from: string, to: string) =>
  getJson<NonSpending>(`/analytics/non-spending?${range(from, to)}`)

// ---- categories and people ----

export type Category = { id: string; name: string; countsAsSpending: boolean }
export type Person = {
  id: string
  name: string
  /** Default category for money out. */
  categoryId: string | null
  /** Default category for money in. */
  creditCategoryId: string | null
  /** UPI payee names grouped under this person (upper-cased, as matched). */
  payees: string[]
}

/** Write call: returns the parsed body (null when empty) or throws with a message safe to show. */
async function write<T>(
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body: unknown,
  messages: Record<number, string>,
): Promise<T> {
  const res = await apiFetch(path, {
    method,
    headers:
      body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok)
    throw new ApiError(
      res.status,
      messages[res.status] ?? 'Could not save that. Try again in a moment.',
    )
  return (res.status === 204 ? null : await res.json()) as T
}

const CATEGORY_ERRORS = {
  400: 'Use a name of 1 to 50 characters. "Uncategorized" is reserved.',
  404: 'That category no longer exists. Reload the page.',
  409: 'That name is taken, or this is the Refund category, which cannot be renamed.',
}
const PERSON_ERRORS = {
  400: 'Use a name of 1 to 100 characters.',
  404: 'That person or category no longer exists. Reload the page.',
  409: 'You already have a person with that name.',
}

export const listCategories = () => getJson<Category[]>('/categories')
/** Transactions per category id; a category with none is absent. */
export const categoryCounts = () =>
  getJson<Record<string, number>>('/transactions/category-counts')
export const createCategory = (name: string, countsAsSpending: boolean) =>
  write<Category>(
    'POST',
    '/categories',
    { name, countsAsSpending },
    CATEGORY_ERRORS,
  )
export const updateCategory = (
  id: string,
  name: string,
  countsAsSpending: boolean,
) =>
  write<Category>(
    'PUT',
    `/categories/${id}`,
    { name, countsAsSpending },
    CATEGORY_ERRORS,
  )
export const deleteCategory = (id: string) =>
  write<null>('DELETE', `/categories/${id}`, undefined, CATEGORY_ERRORS)

export const listPeople = () => getJson<Person[]>('/people')
export const updatePerson = (
  id: string,
  name: string,
  categoryId: string | null,
) => write<Person>('PUT', `/people/${id}`, { name, categoryId }, PERSON_ERRORS)
/** Sets a person's money-in (credit) or money-out default category; null clears it. */
export const setPersonCategory = (
  id: string,
  categoryId: string | null,
  credit: boolean,
) =>
  write<Person>(
    'PUT',
    `/people/${id}/category`,
    { categoryId, credit },
    PERSON_ERRORS,
  )
/** Merges a person into another; returns all your people. */
export const mergePerson = (id: string, intoId: string) =>
  write<Person[]>('POST', `/people/${id}/merge`, { intoId }, PERSON_ERRORS)
/** Moves one payee name to another person, or (personId null) to a person of its own; returns all your people. */
export const movePayee = (id: string, payee: string, personId: string | null) =>
  write<Person[]>(
    'PUT',
    `/people/${id}/payees`,
    { payee, personId },
    PERSON_ERRORS,
  )

/** categoryId null clears the assignment. */
export const setTransactionCategory = (id: string, categoryId: string | null) =>
  write<Transaction>(
    'PUT',
    `/transactions/${id}/category`,
    { categoryId },
    {
      400: 'Could not use that category. Reload the page.',
      404: 'That transaction or category no longer exists. Reload the page.',
    },
  )
/** credit picks the money-in default instead of the money-out one. */
export const setMerchantCategory = (
  id: string,
  categoryId: string | null,
  credit = false,
) =>
  write<null>(
    'PUT',
    `/merchants/${id}/category`,
    { categoryId, credit },
    {
      400: 'Could not use that category. Reload the page.',
      404: 'That merchant or category no longer exists. Reload the page.',
    },
  )
/** share applies only while account sharing is on: omitted or true shares the name, false opts it out. */
export const setTransactionMerchant = (
  id: string,
  name: string,
  share?: boolean,
) =>
  write<Transaction>(
    'PUT',
    `/transactions/${id}/merchant`,
    { name, share },
    {
      400: 'Use a merchant name of 1 to 100 characters.',
      404: 'That transaction no longer exists. Reload the page.',
    },
  )
export const setCounterparty = (
  id: string,
  type: 'PERSON' | 'MERCHANT',
  name?: string,
) =>
  write<Transaction>(
    'PUT',
    `/transactions/${id}/counterparty`,
    { type, name },
    { 400: 'Enter a name that looks like a person, up to 100 characters.' },
  )

/** Marks (or unmarks) a transaction as money moved between your own accounts; pairWithId names the other half. */
export const setTransfer = (
  id: string,
  transfer: boolean,
  pairWithId?: string,
) =>
  write<Transaction>(
    'PUT',
    `/transactions/${id}/transfer`,
    { transfer, pairWithId },
    {
      400: 'A transfer pairs money out and money in of the same amount.',
      404: 'That transaction no longer exists. Reload the page.',
    },
  )

/** Links a Loan EMI payment, and its lender's other EMIs, to a loan; null unlinks this one. */
export const setLoan = (id: string, loanId: string | null) =>
  write<Transaction>(
    'PUT',
    `/transactions/${id}/loan`,
    { loanId },
    {
      400: 'Only a Loan EMI payment can be linked, and only to an open loan.',
      404: 'That transaction no longer exists. Reload the page.',
    },
  )

/** Closes (or reopens) a loan: a closed loan's lender stops having payments linked or categorised as EMIs. */
export const setLoanClosed = (id: string, closed: boolean) =>
  write<Transaction>(
    'PUT',
    `/transactions/${id}/loan-closed`,
    { closed },
    {
      400: 'Only money in categorised as Loan is a loan.',
      404: 'That transaction no longer exists. Reload the page.',
    },
  )

/** Marks (or unmarks) a transaction as a duplicate of another of your transactions. */
export const setDuplicate = (id: string, duplicate: boolean) =>
  write<Transaction>(
    'PUT',
    `/transactions/${id}/duplicate`,
    { duplicate },
    {
      400: 'Unpair this transaction before marking it a duplicate.',
      404: 'That transaction no longer exists. Reload the page.',
    },
  )

/**
 * Pairs a failed payment with the refund that reversed it; null pairWithId unpairs. Unpaired, pending keeps it
 * marked as failed so it is offered when you pair its other half.
 */
export const setReversal = (
  id: string,
  pairWithId: string | null,
  pending = false,
) =>
  write<Transaction>(
    'PUT',
    `/transactions/${id}/reversal`,
    { pairWithId, pending },
    {
      400: 'A refund pairs money out with money in of the same or a smaller amount.',
      404: 'That transaction no longer exists. Reload the page.',
    },
  )

/** Reports the suggestion shown on one of your transactions as offensive or wrong. */
export const reportSuggestion = (id: string) =>
  write<null>('POST', `/transactions/${id}/suggestion-report`, undefined, {
    404: 'That suggestion is no longer shown. Reload the page.',
  })

// ---- merchant names ----

export type NotShareableReason =
  'TRANSFER' | 'NOT_UPI_MERCHANT' | 'NAME_NOT_ALLOWED' | 'NAME_OFFENSIVE'

export type MerchantName = {
  id: string
  name: string
  /** The payee this name matches (your own data). */
  payee: string
  transactionCount: number
  /** True while the name is shared as a suggestion. */
  shared: boolean
  optedOut: boolean
  shareable: boolean
  notShareableReason: NotShareableReason | null
  /** Someone reported this name as offensive or wrong. */
  reported: boolean
  merchantId: string
  /** Your default category for money out to this merchant. */
  categoryId: string | null
  /** Your default category for money in from this merchant. */
  creditCategoryId: string | null
}

export type MerchantNames = {
  shareMerchantNames: boolean
  sharingRevoked: boolean
  items: MerchantName[]
}

const SHARING_ERRORS = {
  403: 'Sharing has been turned off for your account.',
  404: 'That name no longer exists. Reload the page.',
}

export const listMerchantNames = () => getJson<MerchantNames>('/merchant-names')
export const getMerchantNameSettings = () =>
  getJson<Omit<MerchantNames, 'items'>>('/merchant-names/settings')
export const setMerchantNameSharing = (enabled: boolean) =>
  write<MerchantNames>(
    'PUT',
    '/merchant-names/sharing',
    { enabled },
    SHARING_ERRORS,
  )
/** Renames one of your merchant names; every payment to its payee follows. */
export const renameMerchantName = (id: string, name: string) =>
  write<MerchantNames>(
    'PUT',
    `/merchant-names/${id}`,
    { name },
    {
      400: 'Use a merchant name of 1 to 100 characters.',
      404: 'That merchant name no longer exists. Reload the page.',
    },
  )
export const setMerchantNameShared = (id: string, shared: boolean) =>
  write<MerchantName>(
    'PUT',
    `/merchant-names/${id}/sharing`,
    { shared },
    SHARING_ERRORS,
  )

// ---- profile ----

export type Profile = {
  email: string
  fullName: string | null
  role: string
  preferences: {
    theme?: string
    currency?: string
    notifications?: boolean
    /** Delete each uploaded file after import; on unless turned off. */
    stripStatementPii?: boolean
  }
}

export const getProfile = () => getJson<Profile>('/user/me')
/** A null `fullName` leaves the name unchanged. */
export const updateProfile = (
  fullName: string | null,
  preferences: Profile['preferences'],
) =>
  write<Profile>(
    'PUT',
    '/user/me',
    { fullName, preferences },
    {
      400: 'Use a name of 1 to 255 characters.',
    },
  )

/** Also signs out every session: the server revokes all refresh tokens. */
export const changePassword = (currentPassword: string, newPassword: string) =>
  write<null>(
    'PUT',
    '/user/me/password',
    { currentPassword, newPassword },
    {
      400: 'Check your current password. The new one needs at least 8 characters.',
      429: 'Too many attempts. Try again in a few minutes.',
    },
  )

export const deleteAccount = (password: string) =>
  write<null>(
    'DELETE',
    '/user/me',
    { password },
    {
      400: 'That password is not correct.',
      429: 'Too many attempts. Try again in a few minutes.',
      503: 'Could not finish deleting your account, and some statement files may already be gone. Try again in a moment.',
    },
  )

const STATEMENT_ERRORS = {
  400: 'Enter a name, and an account number with at least its last 4 digits.',
  404: 'That statement no longer exists. Reload the page.',
}
/** Fields left out are unchanged; an empty account number clears it. */
export const updateStatement = (
  id: string,
  changes: { fileName?: string; accountNumber?: string; bankName?: string },
) => write<Statement>('PATCH', `/statements/${id}`, changes, STATEMENT_ERRORS)

/** One of the user's own accounts; the number is masked. */
export type OwnAccount = {
  id: string
  accountNumber: string
  bankName: string | null
}
const ACCOUNT_ERRORS = {
  400: 'Enter the account number, at least its last 4 digits.',
  404: 'That account no longer exists. Reload the page.',
}
export const listAccounts = () => getJson<OwnAccount[]>('/accounts')
export const addAccount = (accountNumber: string, bankName: string) =>
  write<OwnAccount>(
    'POST',
    '/accounts',
    { accountNumber, bankName },
    ACCOUNT_ERRORS,
  )
export const deleteAccountNumber = (id: string) =>
  write<null>('DELETE', `/accounts/${id}`, undefined, ACCOUNT_ERRORS)
