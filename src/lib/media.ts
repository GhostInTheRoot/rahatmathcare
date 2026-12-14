import { supabase } from './supabase'

export const MAX_EXAM_IMAGE_BYTES = 5 * 1024 * 1024
const MAX_EDGE = 1800
const RESIZE_EDGE = 1600
const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp']

export function examMediaUrl(path: string | null | undefined): string | null {
  if (!path || !supabase) return null
  return supabase.storage.from('exam-media').getPublicUrl(path).data.publicUrl
}

function extensionFor(type: string): string {
  if (type === 'image/png') return 'png'
  if (type === 'image/webp') return 'webp'
  return 'jpg'
}

async function compressImage(file: File): Promise<Blob> {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return file

  const bitmap = await createImageBitmap(file)
  const edge = Math.max(bitmap.width, bitmap.height)
  if (edge <= MAX_EDGE && file.size <= 1.8 * 1024 * 1024) {
    bitmap.close()
    return file
  }

  const scale = Math.min(1, RESIZE_EDGE / edge)
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) {
    bitmap.close()
    return file
  }

  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/webp', 0.9),
  )
  return blob && blob.size < file.size ? blob : file
}

export async function uploadExamImage(file: File, examId: string): Promise<string> {
  if (!supabase) throw new Error('NOT_CONFIGURED')
  if (!ACCEPTED.includes(file.type)) throw new Error('IMAGE_TYPE')
  // Allow larger source images/canvas exports; compression below enforces the final limit.
  if (file.size > MAX_EXAM_IMAGE_BYTES * 8) throw new Error('IMAGE_TOO_LARGE')

  const blob = await compressImage(file)
  if (blob.size > MAX_EXAM_IMAGE_BYTES) throw new Error('IMAGE_TOO_LARGE')
  const type = blob.type === 'image/webp' ? 'image/webp' : file.type
  const path = `${examId}/${crypto.randomUUID()}.${extensionFor(type)}`

  const { error } = await supabase.storage.from('exam-media').upload(path, blob, {
    contentType: type,
    cacheControl: '31536000',
    upsert: false,
  })
  if (error) throw error
  return path
}

export async function removeExamImage(path: string): Promise<void> {
  if (!supabase || !path) return
  await supabase.storage.from('exam-media').remove([path])
}

const ANSWER_ACCEPTED = ['image/jpeg', 'image/png', 'image/webp']

export async function uploadAnswerSheet(file: File, attemptId: string, questionId: string): Promise<string> {
  if (!supabase) throw new Error('NOT_CONFIGURED')
  if (!ANSWER_ACCEPTED.includes(file.type)) throw new Error('IMAGE_TYPE')
  if (file.size > 10 * 1024 * 1024) throw new Error('IMAGE_TOO_LARGE')

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('NOT_AUTHENTICATED')

  const blob = await compressImage(file)
  if (blob.size > 10 * 1024 * 1024) throw new Error('IMAGE_TOO_LARGE')
  const type = blob.type === 'image/webp' ? 'image/webp' : (ACCEPTED.includes(file.type) ? file.type : 'image/jpeg')
  const path = `${user.id}/${attemptId}/${questionId}-${Date.now()}.${extensionFor(type)}`

  const { error } = await supabase.storage.from('answer-sheets').upload(path, blob, {
    contentType: type,
    cacheControl: '3600',
    upsert: true,
  })
  if (error) throw error
  return path
}

export async function signedAnswerSheetUrl(path: string | null | undefined): Promise<string | null> {
  if (!path || !supabase) return null
  const { data, error } = await supabase.storage.from('answer-sheets').createSignedUrl(path, 3600)
  if (error || !data?.signedUrl) return null
  return data.signedUrl
}

