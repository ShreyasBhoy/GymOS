import { supabase } from './supabase'

/** Shrink a photo in the browser before upload (saves storage + loads faster on phones). */
export async function resizeImage(file, maxSize = 900, quality = 0.85) {
  if (!file.type.startsWith('image/')) throw new Error('Please choose an image file (JPG, PNG or WebP).')
  if (file.size > 12 * 1024 * 1024) throw new Error('That photo is too large (max 12 MB).')
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, maxSize / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', quality))
  if (!blob) throw new Error('Could not process that image.')
  return blob
}

export function publicUrl(path) {
  if (!path) return null
  return supabase.storage.from('gym-public').getPublicUrl(path).data.publicUrl
}

/** Upload to the PUBLIC bucket (logos, website photos). Path = <gym_id>/<name> */
export async function uploadPublicImage(gymId, name, file) {
  const blob = await resizeImage(file, 1600)
  const path = `${gymId}/${name}-${Date.now()}.jpg`
  const { error } = await supabase.storage.from('gym-public').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' })
  if (error) throw error
  return path
}

/** Upload to the PRIVATE bucket (member photos). */
export async function uploadMemberPhoto(gymId, memberId, file) {
  const blob = await resizeImage(file, 600)
  const path = `${gymId}/${memberId}.jpg`
  const { error } = await supabase.storage.from('member-photos').upload(path, blob, { contentType: 'image/jpeg', upsert: true, cacheControl: '3600' })
  if (error) throw error
  return path
}

export async function signedMemberPhotoUrls(paths) {
  const list = [...new Set(paths.filter(Boolean))]
  if (!list.length) return {}
  const { data, error } = await supabase.storage.from('member-photos').createSignedUrls(list, 3600)
  if (error) return {}
  return Object.fromEntries((data || []).filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]))
}
