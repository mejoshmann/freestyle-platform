import type { ReactNode } from 'react'
import Sidebar from './Sidebar'

interface LayoutProps {
  children: ReactNode
}

export default function Layout({ children }: LayoutProps) {
  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      <Sidebar />
      <main className="min-h-screen flex-1 overflow-y-auto overflow-x-hidden bg-slate-50 pt-20 lg:pt-0">
        {children}
      </main>
    </div>
  )
}
