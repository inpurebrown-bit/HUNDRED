// 이 기기를 푸시 알림에 등록한다. ask=true 는 사용자가 버튼을 눌렀을 때 (권한 창을 띄운다)
export async function registerPush(ask = false): Promise<'ok' | 'denied' | 'default' | 'unsupported' | 'error'> {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported'
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' })
    await navigator.serviceWorker.ready
    let permission = Notification.permission
    if (permission === 'default' && ask) permission = await Notification.requestPermission()
    if (permission !== 'granted') return permission
    const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!) }))
    const res = await fetch('/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: sub.toJSON() }) })
    return res.ok ? 'ok' : 'error'
  } catch (e) {
    console.error('[Push] 등록 실패:', e)
    return 'error'
  }
}

function toKey(base64: string): ArrayBuffer {
  const raw = atob((base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, c => c.charCodeAt(0)).buffer as ArrayBuffer
}
