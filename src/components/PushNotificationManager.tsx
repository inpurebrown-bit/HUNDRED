'use client'

import { useEffect } from 'react'
import { useSession } from 'next-auth/react'
import { registerPush } from '@/lib/pushClient'

export default function PushNotificationManager() {
  const { status } = useSession()

  useEffect(() => {
    if (status !== 'authenticated') return
    registerPush(true)
    // CRM을 열어 둔 동안 1분마다 알림 점검을 돌린다
    const tick = () => { fetch('/api/push/tick', { method: 'POST' }).catch(() => {}) }
    tick()
    const id = setInterval(tick, 60_000)
    return () => clearInterval(id)
  }, [status])

  return null
}
