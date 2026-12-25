import type { IconName } from '@/components/ui'
import type { GroupKey } from './menu'

/** Разделы меню и преимущества брони: одни и те же значки на всех страницах. */
export const GROUP_ICONS: Record<GroupKey, IconName> = { kitchen: 'fork', sushi: 'sushi', dessert: 'cake', drinks: 'coffee' }
export const PERK_ICONS: IconName[] = ['gift', 'telegram', 'fork']
