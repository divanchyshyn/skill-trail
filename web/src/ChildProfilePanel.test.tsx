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

    expect(await screen.findByLabelText('Display name')).toHaveValue('Testleser')
    expect(childProfile).toHaveBeenCalledTimes(2)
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
