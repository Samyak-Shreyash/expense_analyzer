import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Transaction } from '../../services/finance'
import * as finance from '../../services/finance'
import { TransactionsPage } from './TransactionsPage'

vi.mock('../../services/finance', async (orig) => ({
  ...(await orig<typeof import('../../services/finance')>()),
  listTransactions: vi.fn(),
  listCategories: vi.fn(),
  setTransactionCategory: vi.fn(),
  createCategory: vi.fn(),
  setCounterparty: vi.fn(),
  setMerchantCategory: vi.fn(),
  setTransfer: vi.fn(),
  setLoan: vi.fn(),
  setLoanClosed: vi.fn(),
  setReversal: vi.fn(),
  setPersonCategory: vi.fn(),
  updatePerson: vi.fn(),
  listPeople: vi.fn(),
  setTransactionMerchant: vi.fn(),
  getMerchantNameSettings: vi.fn(),
  reportSuggestion: vi.fn(),
}))

const swiggy: Transaction = {
  id: 't1',
  date: '2026-01-02',
  description: 'UPI-SWIGGY-ORDER-12345678',
  normalizedDescription: 'SWIGGY ORDER',
  amount: 450,
  currency: 'INR',
  direction: 'DEBIT',
  merchantId: 'm1',
  merchantName: 'Swiggy',
  category: 'Food & Dining',
  categoryId: 'c1',
  categoryOverridden: false,
  personId: null,
  personName: null,
  statementId: 's1',
  suggestedMerchantName: null,
  payeeName: null,
  payeeType: null,
  transfer: false,
  transferPairId: null,
  reversalPairId: null,
  reversalPending: false,
  duplicate: false,
  loanId: null,
  loanInterest: null,
  loanClosed: false,
}

const categories: finance.Category[] = [
  { id: 'c1', name: 'Food & Dining', countsAsSpending: true },
  { id: 'c2', name: 'Repayment', countsAsSpending: false },
]

function Location() {
  return <output data-testid="location">{useLocation().search}</output>
}

function renderPage(url = '/transactions') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <TransactionsPage />
      <Location />
    </MemoryRouter>,
  )
}

describe('TransactionsPage', () => {
  beforeEach(() => {
    vi.mocked(finance.listCategories).mockResolvedValue(categories)
    vi.mocked(finance.getMerchantNameSettings).mockResolvedValue({
      shareMerchantNames: false,
      sharingRevoked: false,
    })
    vi.mocked(finance.listTransactions).mockResolvedValue({
      items: [swiggy],
      page: 0,
      size: 50,
      totalItems: 1,
      totalPages: 1,
    })
  })

  it('loads transactions with signed rupee amounts', async () => {
    renderPage()
    expect(await screen.findByText('Swiggy')).toBeTruthy()
    expect(screen.getByText('-₹450.00')).toBeTruthy()
  })

  it('shows the UPI payee for an unmatched row under Merchant / Person', async () => {
    vi.mocked(finance.listTransactions).mockResolvedValue({
      items: [
        {
          ...swiggy,
          merchantId: null,
          merchantName: null,
          payeeName: 'Acme Store',
        },
      ],
      page: 0,
      size: 50,
      totalItems: 1,
      totalPages: 1,
    })
    renderPage()
    expect(await screen.findByText('Acme Store')).toBeTruthy()
    expect(screen.queryByText('Not matched')).toBeNull()
    expect(
      screen.getByRole('columnheader', { name: 'Merchant / Person' }),
    ).toBeTruthy()
  })

  it('links a UPI merchant payee to its transactions and offers to rename it', async () => {
    vi.mocked(finance.listTransactions).mockResolvedValue({
      items: [
        {
          ...swiggy,
          merchantId: null,
          merchantName: null,
          payeeName: 'Parampara',
          payeeType: 'MERCHANT',
        },
      ],
      page: 0,
      size: 50,
      totalItems: 1,
      totalPages: 1,
    })
    renderPage()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Rename merchant Parampara' }),
    )
    expect(
      (screen.getByLabelText('New name for Parampara') as HTMLInputElement)
        .value,
    ).toBe('Parampara')
    expect(screen.queryByText('Add merchant')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Show all transactions with Parampara',
      }),
    )
    await waitFor(() =>
      expect(finance.listTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: 'Parampara' }),
      ),
    )
  })

  it('renames a matched merchant for this payee without sharing it', async () => {
    vi.mocked(finance.listTransactions).mockResolvedValue({
      items: [swiggy],
      page: 0,
      size: 50,
      totalItems: 1,
      totalPages: 1,
    })
    vi.mocked(finance.setTransactionMerchant).mockResolvedValue(swiggy)
    renderPage()
    fireEvent.click(
      await screen.findByRole('button', {
        name: `Rename merchant ${swiggy.merchantName}`,
      }),
    )
    fireEvent.change(
      screen.getByLabelText(`New name for ${swiggy.merchantName}`),
      { target: { value: 'Swiggy Instamart' } },
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(finance.setTransactionMerchant).toHaveBeenCalledWith(
        swiggy.id,
        'Swiggy Instamart',
        undefined,
      ),
    )
  })

  it('shows all payments with a person from their label', async () => {
    vi.mocked(finance.listTransactions).mockResolvedValue({
      items: [
        {
          ...swiggy,
          merchantId: null,
          merchantName: null,
          personId: 'p1',
          personName: 'Miss Trisha',
        },
      ],
      page: 0,
      size: 50,
      totalItems: 1,
      totalPages: 1,
    })
    renderPage()
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Show all payments with Miss Trisha',
      }),
    )
    await waitFor(() =>
      expect(finance.listTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({ personId: 'p1' }),
      ),
    )
    expect(screen.getByText(/Showing one person/)).toBeTruthy()
  })

  it('renames a person, keeping their category', async () => {
    const paid = {
      ...swiggy,
      merchantId: null,
      merchantName: null,
      personId: 'p1',
      personName: 'Miss Trisha',
    }
    vi.mocked(finance.listTransactions).mockResolvedValue({
      items: [paid],
      page: 0,
      size: 50,
      totalItems: 1,
      totalPages: 1,
    })
    vi.mocked(finance.listPeople).mockResolvedValue([
      {
        id: 'p1',
        name: 'Miss Trisha',
        categoryId: 'c2',
        creditCategoryId: null,
        payees: ['MISS TRISHA'],
      },
    ])
    vi.mocked(finance.updatePerson).mockResolvedValue({
      id: 'p1',
      name: 'Trisha',
      categoryId: 'c2',
      creditCategoryId: null,
      payees: ['MISS TRISHA'],
    })
    renderPage()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Rename person Miss Trisha' }),
    )
    fireEvent.change(screen.getByLabelText('New name for Miss Trisha'), {
      target: { value: 'Trisha' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(finance.updatePerson).toHaveBeenCalledWith('p1', 'Trisha', 'c2'),
    )
  })

  it('prefills the person editor with the UPI payee, not the description', async () => {
    vi.mocked(finance.listTransactions).mockResolvedValue({
      items: [
        {
          ...swiggy,
          normalizedDescription: 'UPI P2A 412345678901 RAHUL SHARMA HDFC',
          merchantId: null,
          merchantName: null,
          payeeName: 'Rahul Sharma',
          payeeType: 'PERSON',
        },
      ],
      page: 0,
      size: 50,
      totalItems: 1,
      totalPages: 1,
    })
    renderPage()
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'UPI P2A 412345678901 RAHUL SHARMA HDFC',
      }),
    )
    fireEvent.click(screen.getByLabelText('This is a person'))
    expect(
      (screen.getByLabelText("Person's name") as HTMLInputElement).value,
    ).toBe('Rahul Sharma')
  })

  it('closes the details when pressing outside them', async () => {
    renderPage()
    const toggle = await screen.findByRole('button', {
      name: 'SWIGGY ORDER',
    })
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(screen.getByText('As shown on your statement'))
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    // Dragging the scrollbar or starting a touch scroll must not close them.
    fireEvent.pointerDown(document.body)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(document.body)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
  })

  it('puts filters in the URL and sends them to the API', async () => {
    renderPage()
    await screen.findByText('Swiggy')

    fireEvent.change(
      screen.getByLabelText('Search descriptions, merchants or people'),
      {
        target: { value: 'swiggy' },
      },
    )
    fireEvent.change(screen.getByLabelText('From'), {
      target: { value: '2026-01-01' },
    })
    fireEvent.submit(screen.getByRole('search'))

    await waitFor(() =>
      expect(finance.listTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: 'swiggy', from: '2026-01-01', page: 0 }),
      ),
    )
    expect(screen.getByTestId('location').textContent).toContain('q=swiggy')
  })

  it('reads filters from the URL on load', async () => {
    renderPage('/transactions?merchantId=m1&direction=DEBIT')
    await waitFor(() =>
      expect(finance.listTransactions).toHaveBeenCalledWith(
        expect.objectContaining({ merchantId: 'm1', direction: 'DEBIT' }),
      ),
    )
  })

  it('filters by category from the table and clears it from the form', async () => {
    renderPage()
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Change category, now Food & Dining',
      }),
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Show only Food & Dining' }),
    )
    await waitFor(() =>
      expect(finance.listTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({ category: 'Food & Dining' }),
      ),
    )
    await waitFor(() =>
      expect(
        (screen.getByLabelText('Category') as HTMLSelectElement).value,
      ).toBe('Food & Dining'),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Clear all filters' }))
    await waitFor(() =>
      expect(screen.getByTestId('location').textContent).toBe(''),
    )
  })

  it('filters by amount, category and transfers from the form', async () => {
    renderPage()
    await screen.findByRole('button', {
      name: 'Change category, now Food & Dining',
    })
    fireEvent.change(screen.getByLabelText('Min amount (₹)'), {
      target: { value: '100' },
    })
    fireEvent.change(screen.getByLabelText('Max amount (₹)'), {
      target: { value: '500' },
    })
    fireEvent.change(screen.getByLabelText('Transfers'), {
      target: { value: 'false' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }))
    await waitFor(() =>
      expect(finance.listTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({
          minAmount: '100',
          maxAmount: '500',
          transfer: 'false',
        }),
      ),
    )
  })

  it('rejects a min amount above the max amount', async () => {
    renderPage()
    await screen.findByRole('button', {
      name: 'Change category, now Food & Dining',
    })
    fireEvent.change(screen.getByLabelText('Min amount (₹)'), {
      target: { value: '1000' },
    })
    fireEvent.change(screen.getByLabelText('Max amount (₹)'), {
      target: { value: '100' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }))
    expect((await screen.findByRole('alert')).textContent).toContain(
      "Min amount can't be more than max amount.",
    )
    expect(screen.getByTestId('location').textContent).toBe('')
  })

  it('applies a date shortcut', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-15T12:00:00Z'))
    try {
      renderPage()
      fireEvent.click(await screen.findByRole('button', { name: 'Last month' }))
      await waitFor(() =>
        expect(finance.listTransactions).toHaveBeenLastCalledWith(
          expect.objectContaining({ from: '2026-02-01', to: '2026-02-28' }),
        ),
      )
    } finally {
      vi.useRealTimers()
    }
  })

  it('filters uncategorised transactions', async () => {
    vi.mocked(finance.listTransactions).mockResolvedValue({
      items: [{ ...swiggy, category: null }],
      page: 0,
      size: 50,
      totalItems: 1,
      totalPages: 1,
    })
    renderPage()
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Change category, now Uncategorized',
      }),
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Show only Uncategorized' }),
    )
    await waitFor(() =>
      expect(finance.listTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({ category: 'Uncategorized' }),
      ),
    )
  })

  it('changes a transaction category by picking from the list', async () => {
    vi.mocked(finance.setTransactionCategory).mockResolvedValue({
      ...swiggy,
      category: 'Repayment',
      categoryId: 'c2',
      categoryOverridden: true,
    })
    renderPage()
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Change category, now Food & Dining',
      }),
    )
    fireEvent.change(screen.getByLabelText('Category for this transaction'), {
      target: { value: 'repayment' },
    })
    fireEvent.click(screen.getByLabelText('Only this transaction'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(finance.setTransactionCategory).toHaveBeenCalledWith('t1', 'c2'),
    )
    expect(finance.createCategory).not.toHaveBeenCalled()
    const updated = await screen.findByRole('button', {
      name: 'Change category, now Repayment',
    })
    expect(document.activeElement).toBe(updated)
  })

  it('links an unlinked UPI payee as a merchant, then sets the category for all of it', async () => {
    const acme = {
      ...swiggy,
      merchantId: null,
      merchantName: null,
      payeeName: 'Acme Store',
      payeeType: 'MERCHANT' as const,
    }
    vi.mocked(finance.listTransactions).mockResolvedValue({
      items: [acme],
      page: 0,
      size: 50,
      totalItems: 1,
      totalPages: 1,
    })
    vi.mocked(finance.setTransactionMerchant).mockResolvedValue({
      ...acme,
      merchantId: 'm9',
      merchantName: 'Acme Store',
      payeeName: null,
      payeeType: null,
    })
    vi.mocked(finance.setMerchantCategory).mockResolvedValue(null)
    vi.mocked(finance.setTransactionCategory).mockResolvedValue(acme)
    renderPage()
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Change category, now Food & Dining',
      }),
    )
    fireEvent.change(screen.getByLabelText('Category for this transaction'), {
      target: { value: 'Repayment' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Save for all Acme Store' }),
    )

    await waitFor(() =>
      expect(finance.setMerchantCategory).toHaveBeenCalledWith(
        'm9',
        'c2',
        false,
      ),
    )
    expect(finance.setTransactionMerchant).toHaveBeenCalledWith(
      't1',
      'Acme Store',
      false,
    )
  })

  it('does not offer counts-as-spending for money in', async () => {
    vi.mocked(finance.listTransactions).mockResolvedValue({
      items: [{ ...swiggy, direction: 'CREDIT' }],
      page: 0,
      size: 50,
      totalItems: 1,
      totalPages: 1,
    })
    vi.mocked(finance.createCategory).mockResolvedValue({
      id: 'c9',
      name: 'Salary',
      countsAsSpending: false,
    })
    vi.mocked(finance.setTransactionCategory).mockResolvedValue(swiggy)
    renderPage()
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Change category, now Food & Dining',
      }),
    )
    fireEvent.change(screen.getByLabelText('Category for this transaction'), {
      target: { value: 'Salary' },
    })
    expect(
      screen.queryByLabelText('New category counts as spending'),
    ).toBeNull()
    fireEvent.click(screen.getByLabelText('Only this transaction'))
    fireEvent.click(
      screen.getByRole('button', { name: 'Create "Salary" and use it' }),
    )
    await waitFor(() =>
      expect(finance.createCategory).toHaveBeenCalledWith('Salary', false),
    )
  })

  it('creates a new category when the typed name is not in the list', async () => {
    vi.mocked(finance.createCategory).mockResolvedValue({
      id: 'c9',
      name: 'Gifts',
      countsAsSpending: false,
    })
    vi.mocked(finance.setTransactionCategory).mockResolvedValue({
      ...swiggy,
      category: 'Gifts',
      categoryId: 'c9',
      categoryOverridden: true,
    })
    renderPage()
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Change category, now Food & Dining',
      }),
    )
    fireEvent.change(screen.getByLabelText('Category for this transaction'), {
      target: { value: ' Gifts ' },
    })
    fireEvent.click(screen.getByLabelText('Only this transaction'))
    fireEvent.click(screen.getByLabelText('New category counts as spending'))
    fireEvent.click(
      screen.getByRole('button', { name: 'Create "Gifts" and use it' }),
    )

    await waitFor(() =>
      expect(finance.setTransactionCategory).toHaveBeenCalledWith('t1', 'c9'),
    )
    expect(finance.createCategory).toHaveBeenCalledWith('Gifts', false)
  })

  it('closes the category editor on Escape and returns focus', async () => {
    renderPage()
    const trigger = await screen.findByRole('button', {
      name: 'Change category, now Food & Dining',
    })
    fireEvent.click(trigger)
    const input = screen.getByLabelText('Category for this transaction')
    expect(document.activeElement).toBe(input)
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(document.activeElement?.getAttribute('aria-label')).toBe(
      'Change category, now Food & Dining',
    )
    expect(finance.setTransactionCategory).not.toHaveBeenCalled()
  })

  async function openCategoryEditor() {
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Change category, now Food & Dining',
      }),
    )
  }

  it('saves a category for the whole merchant and refetches', async () => {
    vi.mocked(finance.setMerchantCategory).mockResolvedValue(null)
    vi.mocked(finance.setTransactionCategory).mockResolvedValue(swiggy)
    renderPage()
    await openCategoryEditor()
    const calls = vi.mocked(finance.listTransactions).mock.calls.length
    fireEvent.change(screen.getByLabelText('Category for this transaction'), {
      target: { value: 'Repayment' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save for all Swiggy' }))

    await waitFor(() =>
      expect(finance.setMerchantCategory).toHaveBeenCalledWith(
        'm1',
        'c2',
        false,
      ),
    )
    await waitFor(() =>
      expect(finance.setTransactionCategory).toHaveBeenCalledWith('t1', null),
    )
    await waitFor(() =>
      expect(vi.mocked(finance.listTransactions).mock.calls.length).toBe(
        calls + 1,
      ),
    )
  })

  it('still reloads, without an error, when clearing the own category fails after a merchant-wide save', async () => {
    vi.mocked(finance.setMerchantCategory).mockResolvedValue(null)
    vi.mocked(finance.setTransactionCategory).mockRejectedValue(
      new finance.ApiError(500, 'boom'),
    )
    renderPage()
    await openCategoryEditor()
    const calls = vi.mocked(finance.listTransactions).mock.calls.length
    fireEvent.change(screen.getByLabelText('Category for this transaction'), {
      target: { value: 'Repayment' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save for all Swiggy' }))

    await waitFor(() =>
      expect(finance.setTransactionCategory).toHaveBeenCalledWith('t1', null),
    )
    await waitFor(() =>
      expect(vi.mocked(finance.listTransactions).mock.calls.length).toBe(
        calls + 1,
      ),
    )
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('creates a new category for the whole merchant', async () => {
    vi.mocked(finance.createCategory).mockResolvedValue({
      id: 'c9',
      name: 'Gifts',
      countsAsSpending: true,
    })
    vi.mocked(finance.setMerchantCategory).mockResolvedValue(null)
    vi.mocked(finance.setTransactionCategory).mockResolvedValue(swiggy)
    renderPage()
    await openCategoryEditor()
    fireEvent.change(screen.getByLabelText('Category for this transaction'), {
      target: { value: 'Gifts' },
    })
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Create "Gifts" and use it for all Swiggy',
      }),
    )
    await waitFor(() =>
      expect(finance.setMerchantCategory).toHaveBeenCalledWith(
        'm1',
        'c9',
        false,
      ),
    )
  })

  it('saves only this transaction when asked', async () => {
    vi.mocked(finance.setTransactionCategory).mockResolvedValue({
      ...swiggy,
      category: 'Repayment',
      categoryId: 'c2',
      categoryOverridden: true,
    })
    renderPage()
    await openCategoryEditor()
    fireEvent.change(screen.getByLabelText('Category for this transaction'), {
      target: { value: 'Repayment' },
    })
    fireEvent.click(screen.getByLabelText('Only this transaction'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(finance.setTransactionCategory).toHaveBeenCalledWith('t1', 'c2'),
    )
    expect(finance.setMerchantCategory).not.toHaveBeenCalled()
  })

  it('saves a category for the person on a person row', async () => {
    vi.mocked(finance.listTransactions).mockResolvedValue({
      items: [
        {
          ...swiggy,
          merchantId: null,
          merchantName: null,
          personId: 'p1',
          personName: 'Ravi Kumar',
        },
      ],
      page: 0,
      size: 50,
      totalItems: 1,
      totalPages: 1,
    })
    vi.mocked(finance.setPersonCategory).mockResolvedValue({
      id: 'p1',
      name: 'Ravi Kumar',
      categoryId: 'c2',
      creditCategoryId: null,
      payees: ['RAVI KUMAR'],
    })
    vi.mocked(finance.setTransactionCategory).mockResolvedValue(swiggy)
    renderPage()
    await openCategoryEditor()
    fireEvent.change(screen.getByLabelText('Category for this transaction'), {
      target: { value: 'Repayment' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Save for all Ravi Kumar' }),
    )

    await waitFor(() =>
      expect(finance.setPersonCategory).toHaveBeenCalledWith('p1', 'c2', false),
    )
    expect(finance.setMerchantCategory).not.toHaveBeenCalled()
  })

  describe('unmatched transaction', () => {
    const unmatched = { ...swiggy, merchantId: null, merchantName: null }
    const addMerchant = 'Add merchant for UPI-SWIGGY-ORDER-12345678'

    beforeEach(() => {
      vi.mocked(finance.listTransactions).mockResolvedValue({
        items: [unmatched],
        page: 0,
        size: 50,
        totalItems: 1,
        totalPages: 1,
      })
    })

    it('has no scope checkbox and saves the category for this transaction', async () => {
      vi.mocked(finance.setTransactionCategory).mockResolvedValue(unmatched)
      renderPage()
      await openCategoryEditor()
      expect(screen.queryByLabelText('Only this transaction')).toBeNull()
      fireEvent.change(screen.getByLabelText('Category for this transaction'), {
        target: { value: 'Repayment' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      await waitFor(() =>
        expect(finance.setTransactionCategory).toHaveBeenCalledWith('t1', 'c2'),
      )
    })

    it('names the merchant and refetches', async () => {
      vi.mocked(finance.setTransactionMerchant).mockResolvedValue(unmatched)
      renderPage()
      fireEvent.click(await screen.findByRole('button', { name: addMerchant }))
      const calls = vi.mocked(finance.listTransactions).mock.calls.length
      const input = screen.getByLabelText('Merchant name')
      expect(document.activeElement).toBe(input)
      fireEvent.change(input, { target: { value: ' Acme Store ' } })
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() =>
        expect(finance.setTransactionMerchant).toHaveBeenCalledWith(
          't1',
          'Acme Store',
          undefined,
        ),
      )
      await waitFor(() =>
        expect(vi.mocked(finance.listTransactions).mock.calls.length).toBe(
          calls + 1,
        ),
      )
    })

    it('moves focus to the named merchant after the refetch', async () => {
      vi.mocked(finance.setTransactionMerchant).mockResolvedValue(unmatched)
      renderPage()
      fireEvent.click(await screen.findByRole('button', { name: addMerchant }))
      vi.mocked(finance.listTransactions).mockResolvedValue({
        items: [{ ...unmatched, merchantId: 'm9', merchantName: 'Acme Store' }],
        page: 0,
        size: 50,
        totalItems: 1,
        totalPages: 1,
      })
      fireEvent.change(screen.getByLabelText('Merchant name'), {
        target: { value: 'Acme Store' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() =>
        expect(document.activeElement?.id).toBe('merchant-t1'),
      )
    })

    it('does not steal focus later when the refetch fails', async () => {
      vi.mocked(finance.setTransactionMerchant).mockResolvedValue(unmatched)
      renderPage()
      fireEvent.click(await screen.findByRole('button', { name: addMerchant }))
      vi.mocked(finance.listTransactions).mockRejectedValueOnce(new Error('x'))
      fireEvent.change(screen.getByLabelText('Merchant name'), {
        target: { value: 'Acme Store' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      await screen.findByText(/could not/i)
      const search = screen.getByLabelText(
        'Search descriptions, merchants or people',
      )
      search.focus()

      vi.mocked(finance.listTransactions).mockResolvedValue({
        items: [{ ...unmatched, merchantId: 'm9', merchantName: 'Acme Store' }],
        page: 0,
        size: 50,
        totalItems: 1,
        totalPages: 1,
      })
      fireEvent.change(search, { target: { value: 'acme' } })
      fireEvent.submit(screen.getByRole('search'))
      await screen.findByRole('button', {
        name: 'Show all payments with Acme Store',
      })
      expect(document.activeElement).toBe(search)
    })

    it('hides the share checkbox while sharing is off and links to the setting', async () => {
      renderPage()
      fireEvent.click(await screen.findByRole('button', { name: addMerchant }))
      expect(screen.queryByRole('checkbox', { name: 'Share this name with other users' })).toBeNull()
      const link = screen.getByRole('link', {
        name: 'Sharing is off — manage in Merchant names',
      })
      expect(link.getAttribute('href')).toBe('/categories?tab=merchant-names')
    })

    it('shows the share checkbox, checked, with the warning while sharing is on', async () => {
      vi.mocked(finance.getMerchantNameSettings).mockResolvedValue({
        shareMerchantNames: true,
        sharingRevoked: false,
      })
      vi.mocked(finance.setTransactionMerchant).mockResolvedValue(unmatched)
      renderPage()
      const trigger = await screen.findByRole('button', { name: addMerchant })
      await waitFor(() =>
        expect(finance.getMerchantNameSettings).toHaveBeenCalled(),
      )
      fireEvent.click(trigger)
      const box = (await screen.findByRole('checkbox', {
        name: 'Share this name with other users',
      })) as HTMLInputElement
      expect(box.checked).toBe(true)
      const hint = document.getElementById(
        box.getAttribute('aria-describedby')!,
      )
      expect(hint?.textContent).toMatch(/Offensive names are reported/)
      fireEvent.click(box)
      fireEvent.change(screen.getByLabelText('Merchant name'), {
        target: { value: 'Acme Store' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      await waitFor(() =>
        expect(finance.setTransactionMerchant).toHaveBeenCalledWith(
          't1',
          'Acme Store',
          false,
        ),
      )
    })

    it('reports a suggested name after confirming; Escape cancels', async () => {
      vi.mocked(finance.reportSuggestion).mockResolvedValue(null)
      vi.mocked(finance.listTransactions).mockResolvedValue({
        items: [{ ...unmatched, suggestedMerchantName: 'Acme Store' }],
        page: 0,
        size: 50,
        totalItems: 1,
        totalPages: 1,
      })
      renderPage()
      const report = await screen.findByRole('button', {
        name: 'Report suggested name Acme Store',
      })
      fireEvent.click(report)
      expect(
        screen.getByText(/Report this name as offensive or wrong\?/),
      ).toBeTruthy()
      const cancel = screen.getByRole('button', { name: 'Cancel' })
      expect(document.activeElement).toBe(cancel)
      fireEvent.keyDown(cancel, { key: 'Escape' })
      expect(document.activeElement?.getAttribute('aria-label')).toBe(
        'Report suggested name Acme Store',
      )
      expect(finance.reportSuggestion).not.toHaveBeenCalled()

      fireEvent.click(
        screen.getByRole('button', {
          name: 'Report suggested name Acme Store',
        }),
      )
      fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
      await waitFor(() =>
        expect(finance.reportSuggestion).toHaveBeenCalledWith('t1'),
      )
      await waitFor(() =>
        expect(screen.queryByText(/Suggested: Acme Store/)).toBeNull(),
      )
    })

    it('offers a suggested name that Use applies without sharing', async () => {
      vi.mocked(finance.setTransactionMerchant).mockResolvedValue(unmatched)
      vi.mocked(finance.listTransactions).mockResolvedValue({
        items: [{ ...unmatched, suggestedMerchantName: 'Acme Store' }],
        page: 0,
        size: 50,
        totalItems: 1,
        totalPages: 1,
      })
      renderPage()
      expect(await screen.findByText(/Suggested: Acme Store/)).toBeTruthy()
      expect(screen.getByRole('button', { name: addMerchant })).toBeTruthy()
      expect(screen.getByText('Use Acme Store')).toBeTruthy()
      const calls = vi.mocked(finance.listTransactions).mock.calls.length
      fireEvent.click(
        screen.getByRole('button', {
          name: 'Use Acme Store for UPI-SWIGGY-ORDER-12345678',
        }),
      )
      await waitFor(() =>
        expect(finance.setTransactionMerchant).toHaveBeenCalledWith(
          't1',
          'Acme Store',
          false,
        ),
      )
      await waitFor(() =>
        expect(vi.mocked(finance.listTransactions).mock.calls.length).toBe(
          calls + 1,
        ),
      )
    })

    it('shows the error and returns focus on Escape', async () => {
      vi.mocked(finance.setTransactionMerchant).mockRejectedValue(
        new finance.ApiError(
          400,
          'Use a merchant name of 1 to 100 characters.',
        ),
      )
      renderPage()
      const trigger = await screen.findByRole('button', { name: addMerchant })
      fireEvent.click(trigger)
      const input = screen.getByLabelText('Merchant name')
      fireEvent.change(input, { target: { value: 'x' } })
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      expect((await screen.findByRole('alert')).textContent).toMatch(
        /merchant name/,
      )
      fireEvent.keyDown(input, { key: 'Escape' })
      expect(document.activeElement?.getAttribute('aria-label')).toBe(
        addMerchant,
      )
    })
  })

  it('shows raw and normalised descriptions in the row detail', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /SWIGGY ORDER/ }))

    expect(screen.getByText('UPI-SWIGGY-ORDER-12345678')).toBeTruthy()
    expect(screen.getAllByText('SWIGGY ORDER').length).toBeGreaterThan(1)
  })

  it('overrides one transaction category and clears it again', async () => {
    vi.mocked(finance.setTransactionCategory).mockResolvedValue({
      ...swiggy,
      category: 'Repayment',
      categoryId: 'c2',
      categoryOverridden: true,
    })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /SWIGGY ORDER/ }))
    const picker = (await screen.findByLabelText(
      'Category for this transaction',
    )) as HTMLSelectElement
    await screen.findAllByRole('option', { name: /Repayment/ })

    fireEvent.change(picker, { target: { value: 'c2' } })
    await waitFor(() =>
      expect(finance.setTransactionCategory).toHaveBeenLastCalledWith(
        't1',
        'c2',
      ),
    )
    await waitFor(() => expect(picker.value).toBe('c2'))

    vi.mocked(finance.setTransactionCategory).mockResolvedValue(swiggy)
    fireEvent.change(picker, { target: { value: '' } })
    await waitFor(() =>
      expect(finance.setTransactionCategory).toHaveBeenLastCalledWith(
        't1',
        null,
      ),
    )
    await waitFor(() => expect(picker.value).toBe(''))
  })

  it('marks a transaction as a person, then shows the person in the merchant column', async () => {
    const person = {
      ...swiggy,
      merchantId: null,
      merchantName: null,
      personId: 'p1',
      personName: 'Ravi Kumar',
    }
    // After saving, the refetched list shows the person.
    vi.mocked(finance.setCounterparty).mockImplementation(async () => {
      vi.mocked(finance.listTransactions).mockResolvedValue({
        items: [person],
        page: 0,
        size: 50,
        totalItems: 1,
        totalPages: 1,
      })
      return person
    })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /SWIGGY ORDER/ }))

    fireEvent.click(await screen.findByLabelText('This is a person'))
    fireEvent.change(screen.getByLabelText("Person's name"), {
      target: { value: 'Ravi Kumar' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(finance.setCounterparty).toHaveBeenCalledWith(
        't1',
        'PERSON',
        'Ravi Kumar',
      ),
    )
    expect(
      await screen.findByRole('button', {
        name: 'Show all payments with Ravi Kumar',
      }),
    ).toBeTruthy()
  })

  it('shows the server message when the counterparty is rejected', async () => {
    vi.mocked(finance.setCounterparty).mockRejectedValue(
      new finance.ApiError(400, 'Enter a name that looks like a person.'),
    )
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /SWIGGY ORDER/ }))
    fireEvent.click(await screen.findByLabelText('This is a person'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /looks like a person/,
    )
  })

  describe('detail-row actions', () => {
    const person = {
      ...swiggy,
      merchantId: null,
      merchantName: null,
      personId: 'p1',
      personName: 'Ravi Kumar',
    }
    const only = (t: Transaction) =>
      vi.mocked(finance.listTransactions).mockResolvedValue({
        items: [t],
        page: 0,
        size: 50,
        totalItems: 1,
        totalPages: 1,
      })

    it('links a Loan EMI payment to an open loan, and only offers it for EMIs', async () => {
      const emi = { ...swiggy, category: 'Loan EMI', date: '2026-02-05' }
      const loan = {
        ...swiggy,
        id: 'loan1',
        direction: 'CREDIT' as const,
        category: 'Loan',
        amount: 50000,
        date: '2026-01-01',
        normalizedDescription: 'LOAN DISBURSAL',
      }
      const closed = { ...loan, id: 'loan2', loanClosed: true }
      vi.mocked(finance.listTransactions).mockImplementation(async (q) => ({
        items: q.category === 'Loan' ? [loan, closed] : [emi],
        page: 0,
        size: 50,
        totalItems: 1,
        totalPages: 1,
      }))
      vi.mocked(finance.setLoan).mockResolvedValue({ ...emi, loanId: 'loan1' })
      renderPage()
      fireEvent.click(
        await screen.findByRole('button', { name: /SWIGGY ORDER/ }),
      )
      fireEvent.click(screen.getByRole('button', { name: 'Link to a loan' }))
      const select = await screen.findByLabelText('The loan')
      expect(select.querySelectorAll('option')).toHaveLength(1)
      fireEvent.click(screen.getByRole('button', { name: 'Link' }))
      await waitFor(() =>
        expect(finance.setLoan).toHaveBeenCalledWith('t1', 'loan1'),
      )
    })

    it('tags Loan EMI payments as linked or not linked', async () => {
      vi.mocked(finance.listTransactions).mockResolvedValue({
        items: [
          {
            ...swiggy,
            category: 'Loan EMI',
            loanId: 'loan1',
            loanInterest: 120,
          },
          { ...swiggy, id: 't2', category: 'Loan EMI' },
          { ...swiggy, id: 't3' },
        ],
        page: 0,
        size: 50,
        totalItems: 3,
        totalPages: 1,
      })
      renderPage()
      expect(
        await screen.findByText('EMI · linked · ₹120.00 interest'),
      ).toBeTruthy()
      expect(screen.getByText('EMI · not linked')).toBeTruthy()
      expect(screen.getAllByText(/^EMI ·/)).toHaveLength(2)
    })

    it('offers no loan controls on other payments', async () => {
      only(swiggy)
      renderPage()
      fireEvent.click(
        await screen.findByRole('button', { name: /SWIGGY ORDER/ }),
      )
      expect(
        screen.queryByRole('button', { name: 'Link to a loan' }),
      ).toBeNull()
      expect(screen.queryByRole('button', { name: 'Close loan' })).toBeNull()
    })

    it('marks and unmarks a transfer between own accounts', async () => {
      vi.mocked(finance.setTransfer).mockResolvedValue({
        ...swiggy,
        transfer: true,
      })
      renderPage()
      fireEvent.click(
        await screen.findByRole('button', { name: /SWIGGY ORDER/ }),
      )
      fireEvent.click(
        screen.getByRole('button', {
          name: 'Mark as a transfer between my accounts',
        }),
      )
      await waitFor(() =>
        expect(finance.setTransfer).toHaveBeenCalledWith('t1', true),
      )
      expect(
        await screen.findByText('Marked as a transfer between your accounts.'),
      ).toBeTruthy()
    })

    it('pairs a failed payment with its refund', async () => {
      const refund: Transaction = {
        ...swiggy,
        id: 't2',
        direction: 'CREDIT',
        normalizedDescription: 'SWIGGY REFUND',
      }
      vi.mocked(finance.listTransactions).mockImplementation(async (q) => ({
        items: q.direction === 'CREDIT' ? [refund] : [swiggy],
        page: 0,
        size: 50,
        totalItems: 1,
        totalPages: 1,
      }))
      vi.mocked(finance.setReversal)
        .mockResolvedValueOnce({ ...swiggy, reversalPending: true })
        .mockResolvedValueOnce({ ...swiggy, reversalPairId: 't2' })
      renderPage()
      fireEvent.click(
        await screen.findByRole('button', { name: /SWIGGY ORDER/ }),
      )
      fireEvent.click(
        screen.getByRole('button', { name: 'Mark as failed and refunded' }),
      )
      await waitFor(() =>
        expect(finance.listTransactions).toHaveBeenCalledWith({
          reversalPending: 'true',
          direction: 'CREDIT',
          maxAmount: 450,
          from: '2026-01-02',
        }),
      )
      expect(finance.setReversal).toHaveBeenCalledWith('t1', null, true)
      expect(finance.listTransactions).toHaveBeenCalledWith({
        direction: 'CREDIT',
        minAmount: 450,
        maxAmount: 450,
        from: '2026-01-02',
        to: '2026-03-03',
      })
      expect(
        (await screen.findByRole('combobox', { name: 'The refund' }))
          .textContent,
      ).toContain('SWIGGY REFUND')
      fireEvent.click(screen.getByRole('button', { name: 'Pair them' }))
      await waitFor(() =>
        expect(finance.setReversal).toHaveBeenCalledWith('t1', 't2'),
      )
    })

    it('offers a payment a bit above the refund when no amount matches, with its charges', async () => {
      const refund: Transaction = {
        ...swiggy,
        id: 't2',
        direction: 'CREDIT',
        amount: 440,
        normalizedDescription: 'SWIGGY REFUND',
      }
      vi.mocked(finance.listTransactions).mockImplementation(async (q) => ({
        items: !q.direction
          ? [refund]
          : q.minAmount === 440 && q.maxAmount === 484
            ? [{ ...swiggy, amount: 450 }]
            : [],
        page: 0,
        size: 50,
        totalItems: 1,
        totalPages: 1,
      }))
      vi.mocked(finance.setReversal)
        .mockResolvedValueOnce({ ...refund, reversalPending: true })
        .mockResolvedValueOnce({ ...refund, reversalPairId: 't1' })
      renderPage()
      fireEvent.click(
        await screen.findByRole('button', { name: /SWIGGY REFUND/ }),
      )
      fireEvent.click(
        screen.getByRole('button', {
          name: 'Mark as the refund of a failed payment',
        }),
      )
      expect(
        (await screen.findByRole('combobox', { name: 'The failed payment' }))
          .textContent,
      ).toContain('₹10')
      fireEvent.click(screen.getByRole('button', { name: 'Pair them' }))
      await waitFor(() =>
        expect(finance.setReversal).toHaveBeenCalledWith('t2', 't1'),
      )
    })

    it('offers a payment marked as failed at any earlier date and a flat fee, like IRCTC', async () => {
      const refund: Transaction = {
        ...swiggy,
        id: 't2',
        direction: 'CREDIT',
        amount: 300,
        normalizedDescription: 'IRCTC REFUND',
      }
      const ticket: Transaction = {
        ...swiggy,
        date: '2025-06-07',
        amount: 500,
        normalizedDescription: 'IRCTC TICKET',
        reversalPending: true,
      }
      vi.mocked(finance.listTransactions).mockImplementation(async (q) => ({
        items: !q.direction ? [refund] : q.reversalPending ? [ticket] : [],
        page: 0,
        size: 50,
        totalItems: 1,
        totalPages: 1,
      }))
      vi.mocked(finance.setReversal)
        .mockResolvedValueOnce({ ...refund, reversalPending: true })
        .mockResolvedValueOnce({ ...refund, reversalPairId: 't1' })
      renderPage()
      fireEvent.click(
        await screen.findByRole('button', { name: /IRCTC REFUND/ }),
      )
      fireEvent.click(
        screen.getByRole('button', {
          name: 'Mark as the refund of a failed payment',
        }),
      )
      expect(
        (await screen.findByRole('combobox', { name: 'The failed payment' }))
          .textContent,
      ).toContain('IRCTC TICKET')
      expect(finance.listTransactions).toHaveBeenCalledWith({
        reversalPending: 'true',
        direction: 'DEBIT',
        minAmount: 300,
        to: '2026-01-02',
      })
      fireEvent.click(screen.getByRole('button', { name: 'Pair them' }))
      await waitFor(() =>
        expect(finance.setReversal).toHaveBeenCalledWith('t2', 't1'),
      )
    })

    it('keeps a payment marked as failed when no refund is found yet', async () => {
      vi.mocked(finance.listTransactions).mockImplementation(async (q) => ({
        items: q.direction ? [] : [swiggy],
        page: 0,
        size: 50,
        totalItems: 1,
        totalPages: 1,
      }))
      vi.mocked(finance.setReversal)
        .mockResolvedValueOnce({ ...swiggy, reversalPending: true })
        .mockResolvedValueOnce(swiggy)
      renderPage()
      fireEvent.click(
        await screen.findByRole('button', { name: /SWIGGY ORDER/ }),
      )
      fireEvent.click(
        screen.getByRole('button', { name: 'Mark as failed and refunded' }),
      )
      expect(await screen.findByText(/It stays marked/)).toBeTruthy()
      fireEvent.click(
        screen.getByRole('button', {
          name: 'Not a failed payment and refund',
        }),
      )
      await waitFor(() =>
        expect(finance.setReversal).toHaveBeenLastCalledWith('t1', null),
      )
    })

    it('labels a paired failed payment and can unpair it', async () => {
      only({ ...swiggy, reversalPairId: 't2' })
      vi.mocked(finance.setReversal).mockResolvedValue(swiggy)
      renderPage()
      expect(await screen.findByText('Failed – refunded')).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: /SWIGGY ORDER/ }))
      fireEvent.click(
        screen.getByRole('button', {
          name: 'Not a failed payment and refund',
        }),
      )
      await waitFor(() =>
        expect(finance.setReversal).toHaveBeenCalledWith('t1', null),
      )
    })

    it('labels a transfer and shows both halves around its date', async () => {
      only({ ...swiggy, transfer: true, transferPairId: 't2' })
      renderPage()
      expect(await screen.findByText('Transfer')).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: 'Show both halves' }))
      await waitFor(() =>
        expect(finance.listTransactions).toHaveBeenLastCalledWith(
          expect.objectContaining({
            transfer: 'true',
            from: '2025-12-30',
            to: '2026-01-05',
          }),
        ),
      )
      expect(
        (screen.getByLabelText('Transfers') as HTMLSelectElement).value,
      ).toBe('true')
    })

    it('sets the category for all of a merchant and refetches', async () => {
      vi.mocked(finance.setMerchantCategory).mockResolvedValue(null)
      renderPage()
      fireEvent.click(
        await screen.findByRole('button', { name: /SWIGGY ORDER/ }),
      )
      fireEvent.change(
        await screen.findByLabelText(/Set category for all Swiggy/),
        {
          target: { value: 'c2' },
        },
      )
      fireEvent.click(screen.getByRole('button', { name: 'Apply to all' }))

      await waitFor(() =>
        expect(finance.setMerchantCategory).toHaveBeenCalledWith(
          'm1',
          'c2',
          false,
        ),
      )
      await waitFor(() =>
        expect(finance.listTransactions).toHaveBeenCalledTimes(2),
      )
      const saved = await screen.findByText(
        'Default category saved for Swiggy.',
      )
      expect(saved.getAttribute('role')).toBe('status')
    })

    it('sets the category for all of a person', async () => {
      only(person)
      vi.mocked(finance.setPersonCategory).mockResolvedValue({
        id: 'p1',
        name: 'Ravi Kumar',
        categoryId: 'c2',
        creditCategoryId: null,
        payees: ['RAVI KUMAR'],
      })
      renderPage()
      fireEvent.click(
        await screen.findByRole('button', { name: /SWIGGY ORDER/ }),
      )
      fireEvent.change(
        await screen.findByLabelText(/Set category for all Ravi Kumar/),
        { target: { value: 'c2' } },
      )
      fireEvent.click(screen.getByRole('button', { name: 'Apply to all' }))

      await waitFor(() =>
        expect(finance.setPersonCategory).toHaveBeenCalledWith(
          'p1',
          'c2',
          false,
        ),
      )
      await waitFor(() =>
        expect(finance.listTransactions).toHaveBeenCalledTimes(2),
      )
    })

    it('switches a person back to a merchant', async () => {
      only(person)
      vi.mocked(finance.setTransactionMerchant).mockResolvedValue(swiggy)
      renderPage()
      fireEvent.click(
        await screen.findByRole('button', { name: /SWIGGY ORDER/ }),
      )
      fireEvent.click(await screen.findByLabelText('This is a merchant'))
      const merchant = screen.getByLabelText(
        "Merchant's name",
      ) as HTMLInputElement
      expect(merchant.value).toBe('Ravi Kumar')
      fireEvent.change(merchant, { target: { value: 'Indian Railways' } })
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))

      // Saved as a named merchant, so the payee cannot fall back to a person.
      await waitFor(() =>
        expect(finance.setTransactionMerchant).toHaveBeenCalledWith(
          't1',
          'Indian Railways',
          false,
        ),
      )
      expect(finance.setCounterparty).not.toHaveBeenCalled()
    })

    it('prefills the person name from the cleaned-up description', async () => {
      renderPage()
      fireEvent.click(
        await screen.findByRole('button', { name: /SWIGGY ORDER/ }),
      )
      fireEvent.click(await screen.findByLabelText('This is a person'))
      expect(
        (screen.getByLabelText("Person's name") as HTMLInputElement).value,
      ).toBe('SWIGGY ORDER')
    })

    it('says it applies to one transaction when there is no cleaned-up description', async () => {
      only({ ...swiggy, normalizedDescription: null })
      vi.mocked(finance.setCounterparty).mockResolvedValue(person)
      renderPage()
      fireEvent.click(
        await screen.findByRole('button', { name: /UPI-SWIGGY-ORDER/ }),
      )
      fireEvent.click(await screen.findByLabelText('This is a person'))
      expect(
        (screen.getByLabelText("Person's name") as HTMLInputElement).value,
      ).toBe('UPI-SWIGGY-ORDER-12345678')
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))

      const saved = await screen.findByText('Saved for this transaction.')
      expect(saved.getAttribute('role')).toBe('status')
    })
  })

  it('tells the user when the categories could not be loaded', async () => {
    vi.mocked(finance.listCategories).mockRejectedValue(new Error('down'))
    renderPage()
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /Could not load your categories/,
    )
    expect(await screen.findByText('Swiggy')).toBeTruthy()
  })

  it('invites an upload when there are no transactions at all', async () => {
    vi.mocked(finance.listTransactions).mockResolvedValue({
      items: [],
      page: 0,
      size: 50,
      totalItems: 0,
      totalPages: 0,
    })
    renderPage()
    expect(
      await screen.findByRole('link', { name: 'Upload a statement' }),
    ).toBeTruthy()
  })
})
