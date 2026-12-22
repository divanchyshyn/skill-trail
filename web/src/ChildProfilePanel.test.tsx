import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError, api } from './api'
import { ChildProfilePanel } from './components/ChildProfilePanel'
import { copyFor } from './i18n'

function renderPanel(onUnauthorized = vi.fn()) {
  render(<ChildProfilePanel copy={copyFor('en')} onUnauthorized={onUnauthorized} />)
  return onUnauthorized
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('editing the child display name', () => {
  it('loads the current name and saves a trimmed replacement', async () => {
    vi.spyOn(api, 'childProfile').mockResolvedValue({ displayName: 'Testleser' })
    const renameChild = vi.spyOn(api, 'renameChild').mockResolvedValue({ displayName: 'Lise' })
    renderPanel()

    expect(screen.getByRole('heading', { name: 'Child profile' })).toBeInTheDocument()
    const input = await screen.findByLabelText('Display name')
    expect(input).toHaveValue('Testleser')

    fireEvent.change(input, { target: { value: '  Lise  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }))

    await waitFor(() => expect(renameChild).toHaveBeenCalledWith('Lise'))
    expect(await screen.findByText('Child name updated.')).toHaveAttribute('role', 'status')
    expect(screen.getByLabelText('Display name')).toHaveValue('Lise')
  })

  it('rejects an empty name before making a request', async () => {
    vi.spyOn(api, 'childProfile').mockResolvedValue({ displayName: 'Testleser' })
    const renameChild = vi.spyOn(api, 'renameChild')
    renderPanel()

    const input = await screen.findByLabelText('Display name')
    fireEvent.change(input, { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }))

    expect(screen.getByText('Enter a display name.')).toHaveAttribute('role', 'alert')
    expect(renameChild).not.toHaveBeenCalled()
  })

  it('recovers from a load failure through the retry button', async () => {
    const childProfile = vi
      .spyOn(api, 'childProfile')
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ displayName: 'Testleser' })
    renderPanel()

    expect(
      await screen.findByText('Could not load the child profile. Try again.'),
    ).toHaveAttribute('role', 'alert')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    const input = await screen.findByLabelText('Display name')
    expect(input).toHaveValue('Testleser')
    expect(input).toHaveFocus()
    expect(childProfile).toHaveBeenCalledTimes(2)
  })

  it('accepts 60 astral code points and trims a padded 60-character name', async () => {
    vi.spyOn(api, 'childProfile').mockResolvedValue({ displayName: 'Testleser' })
    const boundary = '🙂'.repeat(60)
    const padded = 'a'.repeat(60)
    const renameChild = vi
      .spyOn(api, 'renameChild')
      .mockResolvedValueOnce({ displayName: boundary })
      .mockResolvedValueOnce({ displayName: padded })
    renderPanel()
    const input = await screen.findByLabelText('Display name')
    expect(input).not.toHaveAttribute('maxlength')

    fireEvent.change(input, { target: { value: boundary } })
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }))
    await waitFor(() => expect(renameChild).toHaveBeenNthCalledWith(1, boundary))
    expect(await screen.findByText('Child name updated.')).toBeInTheDocument()
    expect(screen.getByLabelText('Display name')).toHaveValue(boundary)

    fireEvent.change(input, { target: { value: `  ${padded}  ` } })
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }))
    await waitFor(() => expect(renameChild).toHaveBeenNthCalledWith(2, padded))
    expect(screen.getByLabelText('Display name')).toHaveValue(padded)
  })

  it('rejects 61 astral characters without truncating or sending them', async () => {
    vi.spyOn(api, 'childProfile').mockResolvedValue({ displayName: 'Testleser' })
    const renameChild = vi.spyOn(api, 'renameChild')
    renderPanel()
    const input = await screen.findByLabelText('Display name')
    const tooLong = '🙂'.repeat(61)

    fireEvent.change(input, { target: { value: tooLong } })
    expect(input).toHaveValue(tooLong)
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }))

    expect(
      await screen.findByText('Use 1 to 60 characters without control characters.'),
    ).toHaveAttribute('role', 'alert')
    expect(renameChild).not.toHaveBeenCalled()
  })

  it('reports a save failure, keeps the draft, and signs in again when expired', async () => {
    vi.spyOn(api, 'childProfile').mockResolvedValue({ displayName: 'Testleser' })
    const renameChild = vi
      .spyOn(api, 'renameChild')
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new ApiError(401, 'unauthorized', 'Sign in to continue.'))
    const onUnauthorized = renderPanel()
    const input = await screen.findByLabelText('Display name')

    fireEvent.change(input, { target: { value: 'Lise' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }))
    expect(
      await screen.findByText("Could not update the child's name. Try again."),
    ).toHaveAttribute('role', 'alert')
    expect(screen.getByLabelText('Display name')).toHaveValue('Lise')

    fireEvent.click(screen.getByRole('button', { name: 'Save name' }))
    await waitFor(() => expect(onUnauthorized).toHaveBeenCalledTimes(1))
    expect(renameChild).toHaveBeenCalledTimes(2)
  })

  it('handles an expired session while loading', async () => {
    vi.spyOn(api, 'childProfile').mockRejectedValue(
      new ApiError(401, 'unauthorized', 'Sign in to continue.'),
    )
    const onUnauthorized = renderPanel()

    await waitFor(() => expect(onUnauthorized).toHaveBeenCalledTimes(1))
  })
})
