'use client'

import dynamic from 'next/dynamic'

const Splash = () => (
  <div className="splash">
    <span className="mark" role="img" aria-label="Mondi" />
  </div>
)

// Всё содержимое панели зависит от входа и живёт в браузере, поэтому на сервере её не рисуем.
export const PanelApp = dynamic(() => import('./Panel').then((m) => m.Panel), { ssr: false, loading: Splash })
