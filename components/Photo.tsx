import type { Img } from '@/lib/menu'

// Превью есть только у своих копий: у нового блюда до запуска npm run menu фото идёт прямо с backend.
const srcSet = (img: Img) => (img.src.startsWith('/photos/') ? `${img.src.replace('/photos/', '/photos/s/')} 520w, ${img.src} ${img.w}w` : undefined)

/**
 * Фото блюда. Пока картинка грузится, место под неё закрашено её средним цветом,
 * поэтому страница не «прыгает» и не мигает серым.
 */
export function Photo({ img, alt, eager = false, sizes, className }: { img: Img | null; alt: string; eager?: boolean; sizes?: string; className?: string }) {
  return (
    <span className={`photo ${className ?? ''}`} style={{ backgroundColor: img?.c ?? '#e8dccb' }}>
      {img && (
        <img
          // sizes и srcSet идут до src: Safari иначе успевает начать загрузку большого файла
          sizes={sizes}
          srcSet={srcSet(img)}
          src={img.src}
          alt={alt}
          width={img.w}
          height={img.h}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={eager ? 'high' : undefined}
        />
      )}
    </span>
  )
}
