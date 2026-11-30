'use client'

import { ReactNode } from 'react'
import { SessionProvider } from 'next-auth/react'
import '@/lib/fetchCache'
import DecimalGuard from '@/components/DecimalGuard'
import UpdateGuard from '@/components/UpdateGuard'

export function Providers({ children }: { children: ReactNode }) {
  return <SessionProvider><DecimalGuard /><UpdateGuard />{children}</SessionProvider>
}
