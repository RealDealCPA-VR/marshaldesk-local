import { glass, thumbs } from "@dicebear/collection"
import { createAvatar } from "@dicebear/core"

const cache = new Map<string, string>()

/** Owner fallback: the glass style (it does not clip in a round frame). */
export function ownerAvatar(seed: string) {
  const key = `g:${seed}`
  let uri = cache.get(key)
  if (!uri) {
    uri = createAvatar(glass, { seed, size: 64 }).toDataUri()
    cache.set(key, uri)
  }
  return uri
}

/** Visitors stay DiceBear, so unknown people still look different. */
export function visitorAvatar(seed: string) {
  const key = `t:${seed}`
  let uri = cache.get(key)
  if (!uri) {
    uri = createAvatar(thumbs, { seed, size: 64, radius: 50 }).toDataUri()
    cache.set(key, uri)
  }
  return uri
}
