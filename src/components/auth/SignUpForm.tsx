import { useState } from 'react'

interface SignUpFormProps {
  onSubmit: (email: string, password: string, fullName: string) => Promise<void>
  error: string
}

export default function SignUpForm({ onSubmit, error }: SignUpFormProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [success, setSuccess] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()

    // Fall back to form element values if state is empty (browser autofill case)
    const formData = new FormData(e.currentTarget as HTMLFormElement)
    const emailValue = email || (formData.get('email') as string) || ''
    const passwordValue = password || (formData.get('password') as string) || ''
    const fullNameValue = fullName || (formData.get('fullName') as string) || ''

    try {
      await onSubmit(emailValue, passwordValue, fullNameValue)
      setSuccess(true)
    } catch (err) {
      // Error is handled by parent
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error && (
        <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded">
          {error}
        </div>
      )}
      
      {success && (
        <div className="bg-green-100 border border-green-400 text-green-700 px-4 py-4 rounded">
          <p className="font-bold text-lg mb-1">Thank you for signing up!</p>
          <p className="text-sm">Please check your email and click the confirmation link to activate your account.</p>
        </div>
      )}

      <div>
        <label htmlFor="sign-up-full-name" className="block text-sm font-medium text-gray-700">
          Full Name
        </label>
        <input
          type="text"
          id="sign-up-full-name"
          name="fullName"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md"
          required
        />
      </div>

      <div>
        <label htmlFor="sign-up-email" className="block text-sm font-medium text-gray-700">
          Email
        </label>
        <input
          type="email"
          id="sign-up-email"
          name="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md"
          required
        />
      </div>

      <div>
        <label htmlFor="sign-up-password" className="block text-sm font-medium text-gray-700">
          Password
        </label>
        <input
          type="password"
          id="sign-up-password"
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
        Sign Up
      </button>
    </form>
  )
}
