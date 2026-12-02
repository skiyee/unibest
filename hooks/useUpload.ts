import { ref } from 'vue'
import { getEnvBaseUrl } from '@/utils/index'
import {
  extractChooseFileFile,
  extractChooseImageFile,
  extractChooseMediaFile,
  isUploadCancelled,
  performUpload,
  toUploadError,
  UploadError,
} from '@/utils/uploadShared'

const VITE_UPLOAD_BASEURL = `${getEnvBaseUrl()}/upload`

type TfileType = 'image' | 'file'
type TImage = 'png' | 'jpg' | 'jpeg' | 'webp' | '*'
type TFile = 'doc' | 'docx' | 'ppt' | 'zip' | 'xls' | 'xlsx' | 'txt' | TImage

interface TOptions<T extends TfileType> {
  formData?: Record<string, unknown>
  maxSize?: number
  accept?: T extends 'image' ? TImage[] : TFile[]
  fileType?: T
  success?: (params: unknown) => void
  error?: (err: Error) => void
  complete?: () => void
}

export default function useUpload<T extends TfileType>(options: TOptions<T> = {}) {
  const {
    formData = {},
    maxSize = 5 * 1024 * 1024,
    fileType = 'image',
    success,
    error: onError,
    complete,
  } = options

  const loading = ref(false)
  const error = ref<Error | null>(null)
  const data = ref<unknown>(null)

  const failSelection = (value: unknown) => {
    const normalizedError = toUploadError(value, '文件选择失败')
    if (isUploadCancelled(normalizedError)) {
      error.value = null
      complete?.()
      return
    }
    error.value = normalizedError
    onError?.(normalizedError)
    complete?.()
  }

  const handleFileChoose = (file: { path: string, size: number }) => {
    if (file.size > maxSize) {
      const sizeError = new UploadError(`文件大小不能超过 ${maxSize / 1024 / 1024}MB`, 'invalid')
      uni.showToast({ title: sizeError.message, icon: 'none' })
      error.value = sizeError
      onError?.(sizeError)
      complete?.()
      return
    }

    loading.value = true
    error.value = null
    data.value = null
    performUpload({
      url: VITE_UPLOAD_BASEURL,
      filePath: file.path,
      formData,
      onSuccess: (response) => {
        data.value = response
        success?.(response)
      },
      onError: (uploadError) => {
        error.value = uploadError
        onError?.(uploadError)
      },
      onComplete: () => {
        loading.value = false
        complete?.()
      },
    })
  }

  const run = () => {
    error.value = null
    try {
      if (fileType === 'image') {
        // #ifdef MP-WEIXIN
        uni.chooseMedia({
          count: 1,
          mediaType: ['image'],
          success: (result) => {
            try {
              handleFileChoose(extractChooseMediaFile(result))
            }
            catch (selectionError) {
              failSelection(selectionError)
            }
          },
          fail: failSelection,
        })
        // #endif

        // #ifndef MP-WEIXIN
        uni.chooseImage({
          count: 1,
          success: (result) => {
            try {
              handleFileChoose(extractChooseImageFile(result))
            }
            catch (selectionError) {
              failSelection(selectionError)
            }
          },
          fail: failSelection,
        })
        // #endif
      }
      else {
        uni.chooseFile({
          count: 1,
          type: 'all',
          success: (result) => {
            try {
              handleFileChoose(extractChooseFileFile(result))
            }
            catch (selectionError) {
              failSelection(selectionError)
            }
          },
          fail: failSelection,
        })
      }
    }
    catch (selectionError) {
      failSelection(selectionError)
    }
  }

  return { loading, error, data, run }
}
