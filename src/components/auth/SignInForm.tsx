import { useState } from 'react'

interface SignInFormProps {
  onSubmit: (email: string, password: string) => Promise<void>
  error: string
  onForgotPassword?: () => void
}

export default function SignInForm({ onSubmit, error, onForgotPassword }: SignInFormProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()

    // Fall back to form element values if state is empty (browser autofill case)
    const formData = new FormData(e.currentTarget as HTMLFormElement)
    const emailValue = email || (formData.get('email') as string) || ''
    const passwordValue = password || (formData.get('password') as string) || ''

    await onSubmit(emailValue, passwordValue)
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error && (
        <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded">
          {error}
        </div>
      )}

      <div>
        <label htmlFor="sign-in-email" className="block text-sm font-medium text-gray-700">
          Email
        </label>
        <input
          type="email"
          id="sign-in-email"
          name="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md"
          required
        />
      </div>

      <div>
        <label htmlFor="sign-in-password" className="block text-sm font-medium text-gray-700">
          Password
        </label>
        <input
          type="password"
          id="sign-in-password"
          name="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md"
          required
        />
      </div>

      <button
        type="submit"
        className="w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700"
      >
        Sign In
      </button>

      {onForgotPassword && (
        <div className="text-center">
          <button
            type="button"
            onClick={onForgotPassword}
            className="text-sm text-blue-600 hover:text-blue-500"
          >
            Forgot Password?
          </button>
        </div>
      )}
    </form>
  )
}
