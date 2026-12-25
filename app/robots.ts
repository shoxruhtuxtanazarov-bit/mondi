import type { MetadataRoute } from 'next'
import { site } from '@/lib/site'

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', allow: '/', disallow: ['/panel', '/ru/order/', '/uz/order/'] }, sitemap: `${site.url}/sitemap.xml` }
}
