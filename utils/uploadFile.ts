import { ref } from 'vue'
import {
  extractChooseImageFile,
  extractChooseMediaFile,
  isUploadCancelled,
  performUpload,
  readLocalFileSize,
  toUploadError,
  UploadError,
} from '@/utils/uploadShared'

/** 上传文件的 URL 配置。 */
export const uploadFileUrl = {
  USER_AVATAR: `${import.meta.env.VITE_SERVER_BASEURL}/user/avatar`,
}

export interface UploadOptions<T = unknown> {
  count?: number
  sizeType?: Array<'original' | 'compressed'>
  sourceType?: Array<'album' | 'camera'>
  /** 最大文件大小，单位 MB。 */
  maxSize?: number
  onProgress?: (progress: number) => void
  onSuccess?: (res: T) => void
  onError?: (err: Error) => void
  onComplete?: () => void
}

/** 直接传入文件路径的便捷上传。 */
export function useFileUpload<T = string>(url: string, filePath: string, formData: Record<string, unknown> = {}, options: Omit<UploadOptions<T>, 'sourceType' | 'sizeType' | 'count'> = {}) {
  return useUpload<T>(
    url,
    formData,
    {
      ...options,
      sourceType: ['album'],
      sizeType: ['original'],
    },
    filePath,
  )
}

export function useUpload<T = string>(url: string, formData: Record<string, unknown> = {}, options: UploadOptions<T> = {},
  /** 直接传入文件路径，跳过选择器。 */
  directFilePath?: string) {
  const loading = ref(false)
  const error = ref(false)
  const data = ref<T>()
  const progress = ref(0)

  const {
    count = 1,
    sizeType = ['original', 'compressed'],
    sourceType = ['album', 'camera'],
    maxSize = 10,
    onProgress,
    onSuccess,
    onError,
    onComplete,
  } = options

  const finishWithError = (value: unknown, fallback: string) => {
    const normalizedError = toUploadError(value, fallback)
    const cancelled = isUploadCancelled(normalizedError)
    error.value = !cancelled
    loading.value = false
    if (!cancelled) {
      onError?.(normalizedError)
    }
    onComplete?.()
  }

  const isValidSize = (size: number) => {
    if (size <= maxSize * 1024 * 1024) {
      return true
    }
    uni.showToast({ title: `文件大小不能超过${maxSize}MB`, icon: 'none' })
    return false
  }

  const startUpload = (filePath: string) => {
    loading.value = true
    error.value = false
    data.value = undefined
    progress.value = 0
    performUpload({
      url,
      filePath,
      formData,
      onSuccess: (response) => {
        data.value = response as T
        onSuccess?.(response as T)
      },
      onError: (uploadError) => {
        error.value = true
        onError?.(uploadError)
      },
      onComplete: () => {
        loading.value = false
        onComplete?.()
      },
      onProgress: (value) => {
        progress.value = value
        onProgress?.(value)
      },
    })
  }

  const handleSelectedFile = (file: { path: string, size: number }) => {
    if (!isValidSize(file.size)) {
      finishWithError(new UploadError(`文件大小不能超过${maxSize}MB`, 'invalid'), '文件大小校验失败')
      return
    }
    startUpload(file.path)
  }

  const run = async () => {
    error.value = false
    if (directFilePath) {
      loading.value = true
      data.value = undefined
      progress.value = 0
      try {
        const size = await readLocalFileSize(directFilePath)
        handleSelectedFile({ path: directFilePath, size })
      }
      catch (fileError) {
        finishWithError(fileError, '读取文件大小失败')
      }
      return
    }

    try {
      // #ifdef MP-WEIXIN
      uni.chooseMedia({
        count,
        mediaType: ['image'],
        sourceType,
        success: (result) => {
          try {
            handleSelectedFile(extractChooseMediaFile(result))
          }
          catch (selectionError) {
            finishWithError(selectionError, '文件选择失败')
          }
        },
        fail: selectionError => finishWithError(selectionError, '文件选择失败'),
      })
      // #endif

      // #ifndef MP-WEIXIN
      uni.chooseImage({
        count,
        sizeType,
        sourceType,
        success: (result) => {
          try {
            handleSelectedFile(extractChooseImageFile(result))
          }
          catch (selectionError) {
            finishWithError(selectionError, '文件选择失败')
          }
        },
        fail: selectionError => finishWithError(selectionError, '文件选择失败'),
      })
      // #endif
    }
    catch (selectionError) {
      finishWithError(selectionError, '文件选择失败')
    }
  }

  return { loading, error, data, progress, run }
}
